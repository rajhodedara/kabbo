import { TableBot, thinkTime } from './tableBot.js';
import { describeTableMove } from './tableMoves.js';
import type { TableMove } from '@kabbo/shared';
import {
  type ActionAck,
  type ActionEnvelope,
  type GameConfig,
  type ProjectedGameState,
  type PublicEvent,
  type ReasonCode,
} from '@kabbo/shared';
import { CommandLedger } from './commandLedger.js';
import { getEarliestDeadline } from '../domain/deadlines.js';
import { apply, createInitialLobbyState } from '../domain/kabboEngine.js';
import type { Command, InternalGameState } from '../domain/model.js';
import { projectStateForPlayer } from '../domain/projection.js';

export interface RoomControllerDeps {
  roomCode: string;
  config?: GameConfig;
  now: () => number;
  randomInt: (upper: number) => number;
  randomId: () => string;
  onEmitState: (playerId: string, state: ProjectedGameState, events: PublicEvent[]) => void;
  onKickSocket: (socketId: string, reason: string) => void;
  onBindCommitted?: (playerId: string, socketId: string) => void;
  onRevokeSeat?: (playerId: string, reason: string) => void;
  onStateSettled?: (state: InternalGameState) => void;
  onPendingAdmissionSettled?: () => void;
  onCorrupted?: () => void;
  isDraining?: () => boolean;
}

const TURN_SCOPED_ACTIONS = new Set([
  'DRAW',
  'DISCARD_DRAWN',
  'EXCHANGE_DRAWN',
  'USE_POWER',
  'POWER_INSPECT',
  'KING_SWAP',
  'KING_SKIP',
  'END_TURN',
  'CALL_KABBO',
]);

export class RoomController {
  private state: InternalGameState;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly socketByPlayer = new Map<string, string>();
  private readonly playerBySocket = new Map<string, string>();
  private readonly hasBoundEver = new Set<string>();
  private readonly reservationDeadlines = new Map<string, number>();
  private readonly ledger = new CommandLedger();
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private wakeGeneration = 0;
  private lastStampedAt = 0;
  private nextIngressSeq = 0;
  private queuedActions = 0;
  private queuedTasks = 0;
  private pendingStartAdmissions = 0;
  private disposed = false;
  private corrupted = false;
  private readonly bots = new Map<string, TableBot>();
  private readonly botTimers = new Map<string, { key: string; timer: ReturnType<typeof setTimeout> }>();

  constructor(private readonly deps: RoomControllerDeps) {
    this.state = createInitialLobbyState(deps.roomCode, deps.config);
  }

  operationalCounts() {
    return {
      timers: Number(this.wakeTimer !== null) + this.botTimers.size,
      queuedActions: this.queuedActions,
      queuedTasks: this.queuedTasks,
    };
  }

  hasPendingStartAdmission(): boolean {
    return this.pendingStartAdmissions > 0;
  }

  private schedule<T>(run: () => T): Promise<T> {
    this.queuedTasks++;
    return this.queue.then(() => {
      this.queuedTasks--;
      return run();
    });
  }

  private stampNow(): number {
    const t = this.deps.now();
    if (t > this.lastStampedAt) {
      this.lastStampedAt = t;
    }
    this.nextIngressSeq++;
    return this.lastStampedAt;
  }

  getConfig(): GameConfig {
    return this.state.config;
  }

  getSnapshot(viewerId: string, now = this.deps.now()): ProjectedGameState {
    return projectStateForPlayer(this.state, viewerId, now);
  }

  getNextActionSeq(playerId: string): number {
    return this.ledger.getNextActionSeq(playerId, this.state.matchId);
  }

  getPhase() {
    return this.state.phase;
  }

  getPlayerCount() {
    return this.state.players.length;
  }

  getLivePlayerCount() {
    return this.state.players.filter((p) => !p.abandoned).length;
  }

  setReservationDeadline(playerId: string, deadlineMs: number): void {
    this.reservationDeadlines.set(playerId, deadlineMs);
  }

  peekDuplicate(socketId: string, envelope: ActionEnvelope): ActionAck | null {
    if (this.disposed || this.corrupted) return null;
    const playerId = this.playerBySocket.get(socketId);
    if (!playerId || this.socketByPlayer.get(playerId) !== socketId) return null;
    if (envelope.matchId !== this.state.matchId) return null;
    return this.ledger.lookup(playerId, envelope, this.state.stateRevision);
  }

  private expireDueReservations(stampedAt: number): void {
    if (this.state.phase !== 'LOBBY') return;
    for (const [pid, deadline] of [...this.reservationDeadlines.entries()]) {
      if (!this.hasBoundEver.has(pid) && stampedAt >= deadline) {
        this.reservationDeadlines.delete(pid);
        const prevState = this.state;
        const exp = apply(
          this.state,
          { type: 'EXPIRE_RESERVATION', playerId: pid },
          stampedAt,
          this.deps.randomInt,
        );
        this.commitTransition(prevState, exp.state, exp.accepted, exp.events);
      }
    }
  }

  enqueueJoin(
    playerId: string,
    nickname: string,
  ): Promise<{ accepted: boolean; reason: ReasonCode }> {
    if (this.disposed || this.corrupted) {
      return Promise.resolve({ accepted: false, reason: 'UNAUTHORIZED' });
    }
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (this.disposed || this.corrupted) {
        return { accepted: false, reason: 'UNAUTHORIZED' as ReasonCode };
      }
      this.expireDueReservations(stampedAt);
      if (this.disposed || this.corrupted) {
        return { accepted: false, reason: 'UNAUTHORIZED' as ReasonCode };
      }
      const prevState = this.state;
      const transition = apply(
        this.state,
        { type: 'JOIN_LOBBY', playerId, nickname },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevState, transition.state, transition.accepted, transition.events);
      return { accepted: transition.accepted, reason: transition.reason };
    });
    this.queue = task.catch((err) => this.handleQueueError(err));
    return task;
  }

  enqueueInternal(command: Command): Promise<void> {
    if (this.disposed || this.corrupted) return Promise.resolve();
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (this.disposed || this.corrupted) return;
      const prevState = this.state;
      const transition = apply(this.state, command, stampedAt, this.deps.randomInt);
      this.commitTransition(prevState, transition.state, transition.accepted, transition.events, command, transition.reason);
    });
    const safe = task.catch((err) => this.handleQueueError(err));
    this.queue = safe;
    return safe;
  }

  bindSocket(playerId: string, socketId: string): Promise<ProjectedGameState> {
    if (this.disposed || this.corrupted) {
      this.deps.onKickSocket(socketId, 'ROOM_DISPOSED');
      return Promise.reject(new Error('ROOM_DISPOSED'));
    }
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (this.disposed || this.corrupted) {
        this.deps.onKickSocket(socketId, 'ROOM_DISPOSED');
        throw new Error('ROOM_DISPOSED');
      }

      if (!this.hasBoundEver.has(playerId) && this.state.phase === 'LOBBY') {
        const resDeadline = this.reservationDeadlines.get(playerId);
        if (resDeadline !== undefined && stampedAt >= resDeadline) {
          const prevState = this.state;
          const exp = apply(
            this.state,
            { type: 'EXPIRE_RESERVATION', playerId },
            stampedAt,
            this.deps.randomInt,
          );
          this.commitTransition(prevState, exp.state, exp.accepted, exp.events);
        }
      }

      // Settle any due deadlines up to stampedAt before verifying live seat
      const prevBeforeSettle = this.state;
      const settled = apply(
        this.state,
        { type: 'ADVANCE_DEADLINES' },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevBeforeSettle, settled.state, false, settled.events);

      const live = this.state.players.find((p) => p.id === playerId && !p.abandoned);
      if (!live) {
        this.deps.onKickSocket(socketId, 'UNAUTHORIZED');
        this.deps.onRevokeSeat?.(playerId, 'UNAUTHORIZED');
        throw new Error('SEAT_REVOKED');
      }

      const oldSocketId = this.socketByPlayer.get(playerId);
      if (oldSocketId && oldSocketId !== socketId) {
        this.playerBySocket.delete(oldSocketId);
        this.deps.onKickSocket(oldSocketId, 'REPLACED_BY_NEW_CONNECTION');
      }
      this.socketByPlayer.set(playerId, socketId);
      this.playerBySocket.set(socketId, playerId);
      this.hasBoundEver.add(playerId);
      this.reservationDeadlines.delete(playerId);
      this.deps.onBindCommitted?.(playerId, socketId);

      const prevState = this.state;
      const transition = apply(
        this.state,
        { type: 'SET_CONNECTED', playerId, connected: true },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevState, transition.state, true, transition.events);
      return this.getSnapshot(playerId);
    });
    this.queue = task.catch((err) => {
      if (err instanceof Error && (err.message === 'SEAT_REVOKED' || err.message === 'ROOM_DISPOSED')) {
        return;
      }
      this.handleQueueError(err);
    });
    return task;
  }

  unbindSocket(socketId: string): Promise<void> {
    if (this.disposed || this.corrupted) return Promise.resolve();
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (this.disposed || this.corrupted) return;
      const playerId = this.playerBySocket.get(socketId);
      if (!playerId) return;
      if (this.socketByPlayer.get(playerId) !== socketId) return;

      this.playerBySocket.delete(socketId);
      this.socketByPlayer.delete(playerId);

      const prevState = this.state;
      const transition = apply(
        this.state,
        { type: 'SET_CONNECTED', playerId, connected: false },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevState, transition.state, transition.accepted, transition.events);
    });
    const safe = task.catch((err) => this.handleQueueError(err));
    this.queue = safe;
    return safe;
  }

  enqueueAction(
    socketId: string,
    envelope: ActionEnvelope,
    recordQueueWait?: (ms: number) => void,
  ): Promise<ActionAck> {
    if (this.disposed || this.corrupted) {
      return Promise.resolve({
        requestId: envelope.requestId,
        matchId: envelope.matchId,
        accepted: false,
        reason: 'UNAUTHORIZED',
        stateRevision: this.state.stateRevision,
      });
    }
    if (this.queuedActions >= 128) {
      return Promise.resolve({
        requestId: envelope.requestId,
        matchId: envelope.matchId,
        accepted: false,
        reason: 'RATE_LIMITED',
        stateRevision: this.state.stateRevision,
      });
    }
    const stampedAt = this.stampNow();
    const enqueuedWhileDraining = this.deps.isDraining?.() === true;
    const isPreDrainStart = !enqueuedWhileDraining && envelope.action.type === 'START_MATCH';
    if (isPreDrainStart) {
      this.pendingStartAdmissions++;
    }
    let pendingSettled = false;
    const settlePendingStart = () => {
      if (!isPreDrainStart || pendingSettled) return;
      pendingSettled = true;
      if (this.pendingStartAdmissions > 0) this.pendingStartAdmissions--;
      this.deps.onPendingAdmissionSettled?.();
    };
    const enqueuedAt = performance.now();
    this.queuedActions++;
    const task = this.schedule(() => {
      try {
        this.queuedActions--;
        recordQueueWait?.(performance.now() - enqueuedAt);
        if (this.disposed || this.corrupted) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'UNAUTHORIZED',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }

        const playerId = this.playerBySocket.get(socketId);
        if (!playerId || this.socketByPlayer.get(playerId) !== socketId) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'UNAUTHORIZED',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }

        // Expire any due lobby reservations before START_MATCH / deadlines
        this.expireDueReservations(stampedAt);

        // Settle due deadlines first so turnId, phase, and expired grants are current at stampedAt
        const prevBeforeSettle = this.state;
        const settledTransition = apply(
          this.state,
          { type: 'ADVANCE_DEADLINES' },
          stampedAt,
          this.deps.randomInt,
        );
        this.commitTransition(prevBeforeSettle, settledTransition.state, false, settledTransition.events);

        if (this.disposed || this.socketByPlayer.get(playerId) !== socketId) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'UNAUTHORIZED',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }

        const existingAck = this.ledger.lookup(playerId, envelope, this.state.stateRevision);
        if (existingAck) {
          return existingAck;
        }

        if (envelope.matchId !== this.state.matchId) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'STALE_MATCH',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }

        if (this.ledger.isStaleSequence(playerId, envelope.matchId, envelope.actionSeq)) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'STALE_SEQUENCE',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }
        this.ledger.advanceHighWaterSeq(playerId, envelope.matchId, envelope.actionSeq);

        if (TURN_SCOPED_ACTIONS.has(envelope.action.type)) {
          if (envelope.turnId === undefined || envelope.turnId !== this.state.turnId) {
            const reason: ReasonCode = envelope.turnId === undefined ? 'INVALID_PAYLOAD' : 'STALE_TURN';
            const ack: ActionAck = {
              requestId: envelope.requestId,
              matchId: this.state.matchId,
              accepted: false,
              reason,
              stateRevision: this.state.stateRevision,
            };
            this.ledger.record(playerId, envelope, ack);
            return ack;
          }
        }

        if (
          enqueuedWhileDraining &&
          (envelope.action.type === 'START_MATCH' || envelope.action.type === 'OPT_IN_REMATCH')
        ) {
          const ack: ActionAck = {
            requestId: envelope.requestId,
            matchId: this.state.matchId,
            accepted: false,
            reason: 'INVALID_PHASE',
            stateRevision: this.state.stateRevision,
          };
          this.ledger.record(playerId, envelope, ack);
          return ack;
        }

        const prevState = this.state;
        const cmd = this.toCommand(playerId, envelope);
        const transition = apply(this.state, cmd, stampedAt, this.deps.randomInt);
        this.commitTransition(prevState, transition.state, transition.accepted, transition.events, cmd, transition.reason);

        const ack: ActionAck = {
          requestId: envelope.requestId,
          matchId: this.state.matchId,
          accepted: transition.accepted,
          reason: transition.reason,
          stateRevision: this.state.stateRevision,
          ...(transition.penaltyDealt !== undefined
            ? { penaltyDealt: transition.penaltyDealt }
            : {}),
        };

        // Only record into the ledger when the match epoch did not advance;
        // epoch-advancing transitions retire the old epoch inside commitTransition.
        if (this.state.matchId === envelope.matchId) {
          this.ledger.record(playerId, envelope, ack);
        }

        return ack;
      } finally {
        settlePendingStart();
      }
    });
    this.queue = task.catch((err) => this.handleQueueError(err));
    return task;
  }

  expireReservation(playerId: string): Promise<void> {
    if (this.disposed || this.corrupted) return Promise.resolve();
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (this.disposed || this.corrupted) return;
      if (this.hasBoundEver.has(playerId) || this.state.phase !== 'LOBBY') return;
      const prevState = this.state;
      const transition = apply(
        this.state,
        { type: 'EXPIRE_RESERVATION', playerId },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevState, transition.state, transition.accepted, transition.events);
    });
    const safe = task.catch((err) => this.handleQueueError(err));
    this.queue = safe;
    return safe;
  }

  dispose(): void {
    this.disposed = true;
    this.pendingStartAdmissions = 0;
    this.resetBots();
    this.wakeGeneration++;
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = null;
    }
    this.socketByPlayer.clear();
    this.playerBySocket.clear();
    this.hasBoundEver.clear();
    this.reservationDeadlines.clear();
    this.ledger.clear();
  }

  private commitTransition(
    prevState: InternalGameState,
    nextState: InternalGameState,
    accepted: boolean,
    events: PublicEvent[],
    command?: Command,
    reason: ReasonCode = 'OK',
  ): void {
    this.state = nextState;

    // Revoke any seats removed or abandoned during this transition
    const liveAfter = new Set(
      nextState.players.filter((p) => !p.abandoned).map((p) => p.id),
    );
    for (const prevPlayer of prevState.players) {
      if (!prevPlayer.abandoned && !liveAfter.has(prevPlayer.id)) {
        const reason =
          nextState.matchId !== prevState.matchId ? 'EXCLUDED_FROM_REMATCH' : 'SEAT_REVOKED';
        const sockId = this.socketByPlayer.get(prevPlayer.id);
        if (sockId) {
          this.socketByPlayer.delete(prevPlayer.id);
          this.playerBySocket.delete(sockId);
          this.deps.onKickSocket(sockId, reason);
        }
        this.hasBoundEver.delete(prevPlayer.id);
        this.reservationDeadlines.delete(prevPlayer.id);
        this.ledger.clearPlayer(prevPlayer.id);
        this.deps.onRevokeSeat?.(prevPlayer.id, reason);
      }
    }

    // Retire old epoch dedup & high-water marks when matchId advances
    if (nextState.matchId !== prevState.matchId) {
      this.ledger.clearMatch(prevState.matchId);
    }

    if (nextState.matchId !== prevState.matchId) this.resetBots();
    this.rescheduleWake();

    if (!this.disposed) this.scheduleBots();

    if (accepted) {
      const power = nextState.pendingPower;
      const activation = !prevState.pendingPower && power?.stage === 'SELECT_TARGET'
        ? { actor: power.playerId, power: power.powerType }
        : undefined;
      let moveCue: TableMove | null = null;
      if (command && 'playerId' in command &&
          (command.type === 'KING_SWAP' || command.type === 'EXCHANGE_DRAWN' ||
           command.type === 'CALL_KABBO' || (command.type === 'BURST_ATTEMPT' && reason === 'OK') ||
           this.bots.has(command.playerId))) {
        moveCue = describeTableMove(command, {
          viewerId: command.playerId,
          myPendingPower: prevState.pendingPower,
        }, reason);
      }
      this.broadcastState(events, moveCue, activation);
    } else if (nextState.stateRevision !== prevState.stateRevision) {
      const settledEvents: PublicEvent[] =
        nextState.phase !== prevState.phase
          ? [
              {
                matchId: nextState.matchId,
                stateRevision: nextState.stateRevision,
                type: 'PHASE_CHANGED',
                phase: nextState.phase,
              },
            ]
          : [];
      this.broadcastState(settledEvents);
    }

    if (nextState !== prevState) {
      this.deps.onStateSettled?.(nextState);
    }
  }

  private resetBots() {
    for (const { timer } of this.botTimers.values()) clearTimeout(timer);
    this.botTimers.clear();
    this.bots.clear();
  }

  private scheduleBots() {
    for (const player of this.state.players) {
      if (!player.isBot) continue;
      const id = player.id;
      const bot = this.bots.get(id) ?? new TableBot(player.joinedOrder);
      this.bots.set(id, bot);
      const view = this.getSnapshot(id);
      const command = bot.decide(view);
      const pending = this.botTimers.get(id);
      const key = JSON.stringify([view.matchId, view.turnId, command]);
      // Other seats can act while this bot thinks. Keep its original reaction
      // time unless the available move has changed.
      if (pending?.key === key) continue;
      if (pending) clearTimeout(pending.timer);
      this.botTimers.delete(id);
      if (!command) continue;

      const timer = setTimeout(() => {
        const at = this.stampNow();
        this.queue = this.schedule(() => {
          if (this.disposed || this.botTimers.get(id)?.timer !== timer) return;
          this.botTimers.delete(id);
          const prev = this.state;
          const before = projectStateForPlayer(prev, id, at);
          const result = apply(prev, command, at, this.deps.randomInt);
          bot.record(command, before, result.accepted);
          this.commitTransition(prev, result.state, result.accepted, result.events, command, result.reason);
        }).catch(err => this.handleQueueError(err));
      }, thinkTime(command, view, this.deps.randomInt(480)));
      this.botTimers.set(id, { key, timer });
    }
  }

  private handleQueueError(err: unknown): void {
    if (this.corrupted) return;
    this.corrupted = true;
    this.dispose();
    for (const [playerId, sockId] of this.socketByPlayer.entries()) {
      this.deps.onKickSocket(sockId, 'INTERNAL_ERROR');
      this.deps.onRevokeSeat?.(playerId, 'INTERNAL_ERROR');
    }
    this.socketByPlayer.clear();
    this.playerBySocket.clear();
    this.reservationDeadlines.clear();
    this.ledger.clear();
    this.hasBoundEver.clear();
    this.deps.onCorrupted?.();
    // Safe log without card identities or tokens
    console.error(
      JSON.stringify({
        event: 'room_corrupted',
        ts: this.deps.now(),
        code: err instanceof Error ? 'ENGINE_INVARIANT_OR_TRANSITION_ERROR' : 'UNKNOWN_ERROR',
      }),
    );
  }

  private toCommand(playerId: string, envelope: ActionEnvelope): Command {
    const a = envelope.action;
    switch (a.type) {
      case 'SET_READY':
        return { type: 'SET_READY', playerId, ready: a.ready };
      case 'START_MATCH':
        return { type: 'START_MATCH', playerId, botCount: a.botCount };
      case 'INSPECT_INITIAL':
        return {
          type: 'INSPECT_INITIAL',
          playerId,
          slotIndex: a.slotIndex,
          inspectionId: this.deps.randomId(),
        };
      case 'DISMISS_INSPECTION':
        return {
          type: 'DISMISS_INSPECTION',
          playerId,
          inspectionId: a.inspectionId,
        };
      case 'PEEK_DONE':
        return { type: 'PEEK_DONE', playerId };
      case 'DRAW':
        return { type: 'DRAW', playerId };
      case 'DISCARD_DRAWN':
        return { type: 'DISCARD_DRAWN', playerId };
      case 'EXCHANGE_DRAWN':
        return { type: 'EXCHANGE_DRAWN', playerId, slotIndex: a.slotIndex };
      case 'END_TURN':
        return { type: 'END_TURN', playerId };
      case 'CALL_KABBO':
        return { type: 'CALL_KABBO', playerId };
      case 'BURST_ATTEMPT':
        return {
          type: 'BURST_ATTEMPT',
          playerId,
          discardId: a.discardId,
          targetPlayerId: a.targetPlayerId,
          slotIndex: a.slotIndex,
        };
      case 'TRANSFER_CARD':
        return {
          type: 'TRANSFER_CARD',
          playerId,
          transferId: a.transferId,
          slotIndex: a.slotIndex,
        };
      case 'USE_POWER':
        return { type: 'USE_POWER', playerId };
      case 'POWER_INSPECT':
        return {
          type: 'POWER_INSPECT',
          playerId,
          targetPlayerId: a.targetPlayerId,
          slotIndex: a.slotIndex,
          inspectionId: this.deps.randomId(),
        };
      case 'KING_SWAP':
        return { type: 'KING_SWAP', playerId, ownSlotIndex: a.ownSlotIndex };
      case 'KING_SKIP':
        return { type: 'KING_SKIP', playerId };
      case 'LEAVE_ROOM':
        return { type: 'LEAVE_ROOM', playerId };
      case 'OPT_IN_REMATCH':
        return { type: 'OPT_IN_REMATCH', playerId, ...(a.ready !== undefined ? { ready: a.ready } : {}) };
      case 'RETURN_TO_LOBBY':
        return { type: 'RETURN_TO_LOBBY', playerId };
    }
  }

  private broadcastState(
    events: PublicEvent[],
    moveCue: TableMove | null = null,
    powerCue?: ProjectedGameState['powerCue'],
  ): void {
    if (this.disposed || this.corrupted) return;
    const nowMs = this.deps.now();
    for (const playerId of this.socketByPlayer.keys()) {
      const view = this.getSnapshot(playerId, nowMs);
      if (moveCue) view.moveCue = moveCue;
      if (powerCue) view.powerCue = powerCue;
      this.deps.onEmitState(playerId, view, events);
    }
  }

  private enqueueWake(expectedGen: number, expectedMatchId: number): void {
    if (this.disposed || this.corrupted) return;
    const stampedAt = this.stampNow();
    const task = this.schedule(() => {
      if (
        this.disposed ||
        this.corrupted ||
        expectedGen !== this.wakeGeneration ||
        expectedMatchId !== this.state.matchId
      ) {
        return;
      }
      const prevState = this.state;
      const transition = apply(
        this.state,
        { type: 'ADVANCE_DEADLINES' },
        stampedAt,
        this.deps.randomInt,
      );
      this.commitTransition(prevState, transition.state, false, transition.events);
    });
    this.queue = task.catch((err) => this.handleQueueError(err));
  }

  private rescheduleWake(): void {
    this.wakeGeneration++;
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = null;
    }
    if (this.disposed || this.corrupted) return;
    const earliest = getEarliestDeadline(this.state);
    if (earliest === null) return;

    const delayMs = Math.max(0, earliest - this.deps.now());
    const gen = this.wakeGeneration;
    const matchId = this.state.matchId;
    this.wakeTimer = setTimeout(() => {
      if (this.disposed || this.corrupted || gen !== this.wakeGeneration) return;
      this.enqueueWake(gen, matchId);
    }, delayMs);
  }
}
