import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { GameConfig, GamePhase, ProjectedGameState, PublicEvent } from '@kabbo/shared';
import { RoomController } from './roomController.js';

export interface DrainResult {
  drainedNaturally: boolean;
  remainingActiveRooms: number;
}

const ACTIVE_PHASES = new Set<GamePhase>([
  'INITIAL_PEEK',
  'PLAYING',
  'FINAL_ROUND',
  'FINAL_BURST_WAIT',
]);

export const DEFAULT_DRAIN_GRACE_MS = 60_000;

export interface SessionRecord {
  roomCode: string;
  playerId: string;
  token: string;
}

export interface RoomEntry {
  roomCode: string;
  controller: RoomController;
  tokens: Map<string, string>; // token -> playerId
  reservationTimers: Map<string, ReturnType<typeof setTimeout>>;
  idleTimer: ReturnType<typeof setTimeout> | null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_IDLE_TTL_MS = 15 * 60_000;
const DEFAULT_ENDED_TTL_MS = 15 * 60_000;

export class RoomManager {
  private readonly rooms = new Map<string, RoomEntry>();
  private stopping = false;
  private draining = false;
  private drainWaiters: Array<() => void> = [];
  private drainPromise: Promise<DrainResult> | null = null;

  constructor(
    private readonly hooks: {
      now?: () => number;
      idleTtlMs?: number;
      endedTtlMs?: number;
      onEmitState: (
        roomCode: string,
        playerId: string,
        state: ProjectedGameState,
        events: PublicEvent[],
      ) => void;
      onKickSocket: (socketId: string, reason: string) => void;
      onBindCommitted?: (roomCode: string, playerId: string, socketId: string) => void;
      onRevokeSeat?: (roomCode: string, playerId: string, reason: string) => void;
      onRoomDisposed?: (roomCode: string) => void;
      onRoomCorrupted?: () => void;
    },
  ) {}

  async createRoom(
    nickname: string,
    config?: GameConfig,
  ): Promise<SessionRecord> {
    if (this.stopping || this.draining) throw new Error('SERVER_STOPPING');
    const roomCode = this.generateUniqueCode();
    const playerId = randomUUID();
    const token = randomBytes(32).toString('hex');
    const baseEpoch = Date.now();
    const basePerf = performance.now();
    const nowFn =
      this.hooks.now ?? (() => Math.floor(baseEpoch + (performance.now() - basePerf)));

    const entry: RoomEntry = {
      roomCode,
      controller: null as unknown as RoomController,
      tokens: new Map([[token, playerId]]),
      reservationTimers: new Map(),
      idleTimer: null,
    };

    const controller = new RoomController({
      roomCode,
      ...(config !== undefined ? { config } : {}),
      now: nowFn,
      randomInt: (upper) => randomInt(upper),
      randomId: () => randomUUID(),
      onEmitState: (pid, state, events) =>
        this.hooks.onEmitState(roomCode, pid, state, events),
      onBindCommitted: (pid, sockId) => {
        this.hooks.onBindCommitted?.(roomCode, pid, sockId);
      },
      onKickSocket: this.hooks.onKickSocket,
      onRevokeSeat: (pid, reason) => {
        this.revokeTokensForPlayer(entry, pid);
        const timer = entry.reservationTimers.get(pid);
        if (timer) {
          clearTimeout(timer);
          entry.reservationTimers.delete(pid);
        }
        this.hooks.onRevokeSeat?.(roomCode, pid, reason);
      },
      onStateSettled: (state) => {
        if (this.rooms.get(roomCode) !== entry) return;
        const liveCount = state.players.filter((p) => !p.abandoned && !p.isBot).length;
        if (liveCount === 0) {
          this.disposeRoom(roomCode);
          return;
        }
        if (state.phase === 'LOBBY' || state.phase === 'ENDED') {
          let maxGraceRem = 0;
          const tNow = nowFn();
          for (const p of state.players) {
            if (!p.abandoned && p.graceDeadlineMs !== null) {
              maxGraceRem = Math.max(maxGraceRem, p.graceDeadlineMs - tNow);
            }
          }
          this.resetIdleTimer(entry, state.phase === 'ENDED', maxGraceRem);
        } else if (entry.idleTimer) {
          clearTimeout(entry.idleTimer);
          entry.idleTimer = null;
        }
        if (this.draining && this.drainBlockingRoomCount() === 0) {
          this.notifyDrainWaiters();
        }
      },
      onPendingAdmissionSettled: () => {
        if (this.rooms.get(roomCode) !== entry) return;
        if (this.draining && this.drainBlockingRoomCount() === 0) {
          this.notifyDrainWaiters();
        }
      },
      onCorrupted: () => {
        this.hooks.onRoomCorrupted?.();
        this.disposeRoom(roomCode);
      },
      isDraining: () => this.draining,
    });

    entry.controller = controller;
    this.rooms.set(roomCode, entry);

    await controller.enqueueInternal({
      type: 'JOIN_LOBBY',
      playerId,
      nickname,
    });
    if (this.rooms.get(roomCode) !== entry) throw new Error('ROOM_INVALIDATED');
    const resMs = controller.getConfig().seatReservationDurationMs;
    controller.setReservationDeadline(playerId, nowFn() + resMs);
    this.scheduleReservationExpiry(entry, playerId, token, resMs);

    return { roomCode, playerId, token };
  }

  async joinRoom(
    roomCode: string,
    nickname: string,
  ): Promise<{ ok: true; session: SessionRecord } | { ok: false; status: number; error: string }> {
    if (this.stopping || this.draining) {
      return { ok: false, status: 503, error: 'SHUTTING_DOWN' };
    }
    const entry = this.rooms.get(roomCode.toUpperCase());
    if (!entry) {
      return { ok: false, status: 404, error: 'ROOM_NOT_FOUND' };
    }

    const playerId = randomUUID();
    const joinRes = await entry.controller.enqueueJoin(playerId, nickname);
    if (this.rooms.get(entry.roomCode) !== entry) {
      return { ok: false, status: 404, error: 'ROOM_NOT_FOUND' };
    }
    if (!joinRes.accepted) {
      const error =
        joinRes.reason === 'INVALID_PHASE' ? 'MATCH_ALREADY_STARTED' : 'ROOM_FULL';
      return { ok: false, status: 409, error };
    }

    const token = randomBytes(32).toString('hex');
    entry.tokens.set(token, playerId);
    const resMs = entry.controller.getConfig().seatReservationDurationMs;
    const baseEpoch = Date.now();
    const basePerf = performance.now();
    const nowFn =
      this.hooks.now ?? (() => Math.floor(baseEpoch + (performance.now() - basePerf)));
    entry.controller.setReservationDeadline(playerId, nowFn() + resMs);
    this.scheduleReservationExpiry(entry, playerId, token, resMs);

    return { ok: true, session: { roomCode: entry.roomCode, playerId, token } };
  }

  authenticate(roomCode: string, token: string): { entry: RoomEntry; playerId: string } | null {
    const entry = this.rooms.get(roomCode.toUpperCase());
    if (!entry) return null;
    const playerId = entry.tokens.get(token);
    if (!playerId) return null;
    return { entry, playerId };
  }

  disposeRoom(roomCode: string): void {
    const code = roomCode.toUpperCase();
    const entry = this.rooms.get(code);
    if (!entry) return;
    this.rooms.delete(code);
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    for (const t of entry.reservationTimers.values()) clearTimeout(t);
    entry.reservationTimers.clear();
    for (const pid of new Set(entry.tokens.values())) {
      this.hooks.onRevokeSeat?.(code, pid, 'ROOM_DISPOSED');
    }
    entry.tokens.clear();
    entry.controller.dispose();
    this.hooks.onRoomDisposed?.(code);
    if (this.draining && this.drainBlockingRoomCount() === 0) {
      this.notifyDrainWaiters();
    }
  }

  disposeAll(): void {
    for (const code of [...this.rooms.keys()]) {
      this.disposeRoom(code);
    }
  }

  isDraining(): boolean {
    return this.draining;
  }

  isRoomActive(roomCode: string): boolean {
    const entry = this.rooms.get(roomCode.toUpperCase());
    if (!entry) return false;
    return ACTIVE_PHASES.has(entry.controller.getPhase());
  }

  activeRoomCount(): number {
    let count = 0;
    for (const entry of this.rooms.values()) {
      if (ACTIVE_PHASES.has(entry.controller.getPhase())) {
        count++;
      }
    }
    return count;
  }

  private drainBlockingRoomCount(): number {
    let count = 0;
    for (const entry of this.rooms.values()) {
      if (
        ACTIVE_PHASES.has(entry.controller.getPhase()) ||
        entry.controller.hasPendingStartAdmission()
      ) {
        count++;
      }
    }
    return count;
  }

  idleRoomCount(): number {
    return this.rooms.size - this.activeRoomCount();
  }

  beginDrain(): void {
    this.draining = true;
  }

  waitForActiveRooms(graceMs: number): Promise<DrainResult> {
    this.beginDrain();
    const initialBlocking = this.drainBlockingRoomCount();
    if (initialBlocking === 0 || this.stopping) {
      return Promise.resolve({
        drainedNaturally: initialBlocking === 0,
        remainingActiveRooms: initialBlocking,
      });
    }

    const boundedMs = Math.max(0, Number.isFinite(graceMs) ? graceMs : DEFAULT_DRAIN_GRACE_MS);
    return new Promise<DrainResult>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const idx = this.drainWaiters.indexOf(onChange);
        if (idx !== -1) this.drainWaiters.splice(idx, 1);
        const remaining = this.drainBlockingRoomCount();
        resolve({ drainedNaturally: remaining === 0, remainingActiveRooms: remaining });
      };
      const onChange = () => {
        if (this.drainBlockingRoomCount() === 0 || this.stopping) {
          finish();
        }
      };
      const timer = setTimeout(finish, boundedMs);
      this.drainWaiters.push(onChange);
    });
  }

  drainAndStop(graceMs: number = DEFAULT_DRAIN_GRACE_MS): Promise<DrainResult> {
    if (this.drainPromise) return this.drainPromise;
    this.beginDrain();
    this.drainPromise = this.waitForActiveRooms(graceMs).then((result) => {
      this.stop();
      return result;
    });
    return this.drainPromise;
  }

  stop(): void {
    this.stopping = true;
    this.draining = true;
    this.disposeAll();
    this.notifyDrainWaiters();
  }

  private notifyDrainWaiters(): void {
    if (this.drainWaiters.length === 0) return;
    const waiters = this.drainWaiters.splice(0);
    for (const waiter of waiters) waiter();
  }

  operationalCounts() {
    let timers = 0;
    let queuedActions = 0;
    let queuedTasks = 0;
    let sessions = 0;
    for (const entry of this.rooms.values()) {
      const counts = entry.controller.operationalCounts();
      timers += counts.timers + entry.reservationTimers.size + Number(entry.idleTimer !== null);
      queuedActions += counts.queuedActions;
      queuedTasks += counts.queuedTasks;
      sessions += entry.tokens.size;
    }
    return { rooms: this.rooms.size, timers, queuedActions, queuedTasks, sessions };
  }

  private revokeTokensForPlayer(entry: RoomEntry, playerId: string): void {
    for (const [tok, pid] of entry.tokens.entries()) {
      if (pid === playerId) {
        entry.tokens.delete(tok);
      }
    }
  }

  private resetIdleTimer(entry: RoomEntry, isEnded: boolean, minGraceRemainingMs = 0): void {
    if (entry.idleTimer) {
      clearTimeout(entry.idleTimer);
      entry.idleTimer = null;
    }
    const baseTtl = isEnded
      ? (this.hooks.endedTtlMs ?? DEFAULT_ENDED_TTL_MS)
      : (this.hooks.idleTtlMs ?? DEFAULT_IDLE_TTL_MS);
    const ttl = minGraceRemainingMs > 0 ? Math.max(baseTtl, minGraceRemainingMs + 50) : baseTtl;
    entry.idleTimer = setTimeout(() => {
      this.disposeRoom(entry.roomCode);
    }, ttl);
  }

  private scheduleReservationExpiry(
    entry: RoomEntry,
    playerId: string,
    token: string,
    delayMs: number,
  ): void {
    const timer = setTimeout(() => {
      entry.reservationTimers.delete(playerId);
      void entry.controller.expireReservation(playerId).then(() => {
        if (this.rooms.get(entry.roomCode) !== entry) return;
        if (entry.controller.getSnapshot(playerId).players.every((p) => p.id !== playerId)) {
          entry.tokens.delete(token);
        }
      });
    }, delayMs);
    entry.reservationTimers.set(playerId, timer);
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += CODE_CHARS[randomInt(CODE_CHARS.length)]!;
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('ROOM_CODE_EXHAUSTED');
  }
}
