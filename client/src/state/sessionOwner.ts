import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';
import {
  clearRoomSession,
  KabboClientConnection,
  loadActiveRoomSession,
  saveRoomSession,
  type RoomSession,
  type SessionConnection,
} from '../net/session';
import { createRoomHttp, DEFAULT_HTTP_TIMEOUT_MS, joinRoomHttp } from '../net/http';
import { reconcileState } from './view';

export const TURN_SCOPED_VERBS = new Set<ClientAction['type']>([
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

const actionMessages: Partial<Record<ActionAck['reason'], string>> = {
  STALE_MATCH: 'A new match has started.',
  STALE_TURN: 'The turn changed before your move arrived.',
  NOT_YOUR_TURN: 'Wait for your turn to draw.',
  ALREADY_INSPECTED_SLOT: 'You already peeked at this card. Pick another.',
  PEEK_LIMIT_REACHED: 'Both peeks used. Tap Peek done.',
  EXPIRED_OPPORTUNITY: 'The burst window closed.',
  WRONG_DISCARD_ID: 'The discard changed. Check the top card.',
  PRE_DRAW_LOCKED: 'Wait for the burst window to finish.',
  TRANSFER_PENDING: 'Finish the card transfer first.',
  POWER_TARGET_INVALIDATED: 'That card moved. Skip the swap.',
  PLAYERS_DISCONNECTED: 'Waiting for everyone to reconnect.',
  PLAYERS_NOT_READY: 'Everyone needs to mark Ready first.',
  RATE_LIMITED: 'Too many moves at once. Wait a moment.',
};

export function formatAckFeedback(ack: ActionAck): string | null {
  if (ack.reason === 'MISMATCH') {
    return ack.penaltyDealt
      ? 'Burst mismatch (+1 penalty)'
      : 'Burst mismatch (no penalty card available)';
  }
  if (ack.reason === 'LATE') {
    return ack.penaltyDealt
      ? 'Too late — already claimed (+1 penalty)'
      : 'Too late — already claimed';
  }
  if (!ack.accepted) {
    return actionMessages[ack.reason] ?? 'That move is unavailable. Check the table and try again.';
  }
  return null;
}

export type SessionPhase = 'idle' | 'fetching' | 'binding' | 'bound';

export interface SessionSnapshot {
  phase: SessionPhase;
  busy: boolean;
  busyLabel: string | null;
  state: ProjectedGameState | null;
  isConnected: boolean;
  error: string | null;
  feedback: string | null;
  bindingGeneration: number;
  canRetryRestore: boolean;
}

export interface SessionStorageAdapter {
  save: (session: RoomSession) => void;
  loadActive: () => RoomSession | null;
  clear: (roomCode: string) => void;
}

export interface SessionOwnerOptions {
  storage?: SessionStorageAdapter;
  createConnection?: () => SessionConnection;
  fetchFn?: typeof fetch;
  httpTimeoutMs?: number;
  bindTimeoutMs?: number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  onConnectedChange?: (connected: boolean, conn: SessionConnection | null) => void;
  onAcceptedAction?: (action: ClientAction) => void;
}

const DEFAULT_BIND_TIMEOUT_MS = 10_000;

export class SessionOwnershipController {
  private readonly storage: SessionStorageAdapter;
  private readonly createConnection: () => SessionConnection;
  private readonly fetchFn: typeof fetch;
  private readonly httpTimeoutMs: number;
  private readonly bindTimeoutMs: number;
  private readonly setTimeoutFn: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimeoutFn: (id: ReturnType<typeof setTimeout>) => void;
  private readonly onConnectedChange?: (connected: boolean, conn: SessionConnection | null) => void;
  private readonly onAcceptedAction?: (action: ClientAction) => void;

  private attemptId = 0;
  private disposed = false;
  private abortController: AbortController | null = null;
  private bindTimer: ReturnType<typeof setTimeout> | null = null;
  private activeConn: SessionConnection | null = null;
  private activeSession: RoomSession | null = null;
  private retryableSession: RoomSession | null = null;
  private leavingAttemptId: number | null = null;
  private listeners = new Set<(snap: SessionSnapshot) => void>();

  private snapshot: SessionSnapshot = {
    phase: 'idle',
    busy: false,
    busyLabel: null,
    state: null,
    isConnected: false,
    error: null,
    feedback: null,
    bindingGeneration: 0,
    canRetryRestore: false,
  };

  constructor(options: SessionOwnerOptions = {}) {
    this.storage = options.storage ?? {
      save: saveRoomSession,
      loadActive: loadActiveRoomSession,
      clear: clearRoomSession,
    };
    this.createConnection = options.createConnection ?? (() => new KabboClientConnection());
    this.fetchFn = options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.httpTimeoutMs = options.httpTimeoutMs ?? DEFAULT_HTTP_TIMEOUT_MS;
    this.bindTimeoutMs = options.bindTimeoutMs ?? DEFAULT_BIND_TIMEOUT_MS;
    this.setTimeoutFn = options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimeoutFn = options.clearTimeoutFn ?? ((id) => clearTimeout(id));
    if (options.onConnectedChange) {
      this.onConnectedChange = options.onConnectedChange;
    }
    if (options.onAcceptedAction) {
      this.onAcceptedAction = options.onAcceptedAction;
    }
  }

  getSnapshot(): SessionSnapshot {
    return this.snapshot;
  }

  getActiveConnection(): SessionConnection | null {
    return this.activeConn;
  }

  getBindingGeneration(): number {
    return this.activeConn?.getBindingGeneration() ?? 0;
  }

  subscribe(listener: (snap: SessionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<SessionSnapshot>): void {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private isCurrent(id: number, conn?: SessionConnection): boolean {
    if (this.disposed || this.attemptId !== id) return false;
    if (conn !== undefined && this.activeConn !== conn) return false;
    return true;
  }

  private clearBindTimer(): void {
    if (this.bindTimer !== null) {
      this.clearTimeoutFn(this.bindTimer);
      this.bindTimer = null;
    }
  }

  private abortPendingFetch(): void {
    if (this.abortController) {
      this.abortController.abort();
      this.abortController = null;
    }
  }

  private teardownActiveConnection(): void {
    this.clearBindTimer();
    this.leavingAttemptId = null;
    if (this.activeConn) {
      const prev = this.activeConn;
      this.activeConn = null;
      prev.disconnect();
    }
    this.activeSession = null;
  }

  /**
   * Starts a new user intent, immediately invalidating any earlier fetch,
   * bind timer, or socket connection.
   */
  private beginIntent(label: string, phase: SessionPhase): { id: number; controller: AbortController } {
    const id = ++this.attemptId;
    this.abortPendingFetch();
    this.teardownActiveConnection();
    const controller = new AbortController();
    this.abortController = controller;
    this.retryableSession = null;
    this.onConnectedChange?.(false, null);
    this.emit({
      phase,
      busy: true,
      busyLabel: label,
      isConnected: false,
      error: null,
      feedback: null,
      bindingGeneration: 0,
      canRetryRestore: false,
    });
    return { id, controller };
  }

  restoreExisting(): boolean {
    if (this.disposed) return false;
    const existing = this.storage.loadActive();
    if (!existing) return false;
    this.connectWithSession(existing, {
      soloCount: 0,
      label: 'Restoring session…',
      persist: true,
      origin: 'restore',
    });
    return true;
  }

  retryRestore(): boolean {
    if (this.disposed) return false;
    const session = this.retryableSession ?? this.storage.loadActive();
    if (!session) return false;
    this.connectWithSession(session, {
      soloCount: 0,
      label: 'Restoring session…',
      persist: true,
      origin: 'restore',
    });
    return true;
  }

  async createRoom(nickname: string, botCount = 0): Promise<void> {
    if (this.disposed) return;
    const { id, controller } = this.beginIntent(
      botCount > 0 ? 'Starting solo room…' : 'Creating room…',
      'fetching',
    );
    const result = await createRoomHttp(nickname, {
      fetchFn: this.fetchFn,
      signal: controller.signal,
      timeoutMs: this.httpTimeoutMs,
      setTimeoutFn: this.setTimeoutFn,
      clearTimeoutFn: this.clearTimeoutFn,
    });
    if (!this.isCurrent(id)) return;
    this.abortController = null;
    if (!result.ok) {
      if (result.kind === 'aborted') return;
      this.emit({
        phase: 'idle',
        busy: false,
        busyLabel: null,
        error: result.message,
      });
      return;
    }
    this.attachSession(
      id,
      result.session,
      botCount,
      botCount > 0 ? 'Dealing cards…' : 'Connecting to room…',
      true,
    );
  }

  async joinRoom(roomCode: string, nickname: string): Promise<void> {
    if (this.disposed) return;
    const { id, controller } = this.beginIntent('Joining room…', 'fetching');
    const result = await joinRoomHttp(roomCode, nickname, {
      fetchFn: this.fetchFn,
      signal: controller.signal,
      timeoutMs: this.httpTimeoutMs,
      setTimeoutFn: this.setTimeoutFn,
      clearTimeoutFn: this.clearTimeoutFn,
    });
    if (!this.isCurrent(id)) return;
    this.abortController = null;
    if (!result.ok) {
      if (result.kind === 'aborted') return;
      this.emit({
        phase: 'idle',
        busy: false,
        busyLabel: null,
        error: result.message,
      });
      return;
    }
    this.attachSession(id, result.session, 0, 'Connecting to room…', true);
  }

  connectWithSession(
    session: RoomSession,
    options: {
      soloCount?: number;
      label?: string;
      persist?: boolean;
      origin?: 'new' | 'restore';
    } = {},
  ): void {
    if (this.disposed) return;
    const { id } = this.beginIntent(options.label ?? 'Connecting to room…', 'binding');
    this.abortController = null;
    this.attachSession(
      id,
      session,
      options.soloCount ?? 0,
      options.label ?? 'Connecting to room…',
      options.persist ?? true,
      options.origin ?? 'new',
    );
  }

  private attachSession(
    id: number,
    session: RoomSession,
    soloCount: number,
    label: string,
    persist: boolean,
    origin: 'new' | 'restore' = 'new',
  ): void {
    if (!this.isCurrent(id)) return;

    if (persist) {
      this.storage.save(session);
    }
    this.activeSession = session;

    const conn = this.createConnection();
    this.activeConn = conn;
    let remainingSoloCount = soloCount;
    let hasBound = false;

    this.emit({
      phase: 'binding',
      busy: true,
      busyLabel: label,
      isConnected: false,
      canRetryRestore: false,
    });

    this.clearBindTimer();
    this.bindTimer = this.setTimeoutFn(() => {
      if (!this.isCurrent(id, conn) || hasBound) return;
      if (origin === 'restore') {
        // Preserve saved credential during server grace period so user can retry or reload.
        this.attemptId++;
        this.clearBindTimer();
        this.leavingAttemptId = null;
        this.activeConn = null;
        this.activeSession = null;
        this.retryableSession = session;
        conn.disconnect();
        this.onConnectedChange?.(false, null);
        this.emit({
          phase: 'idle',
          busy: false,
          busyLabel: null,
          isConnected: false,
          error: 'Connection timed out. Please try again.',
          feedback: null,
          bindingGeneration: 0,
          canRetryRestore: true,
        });
        return;
      }
      this.cancelPending('Connection timed out. Please try again.');
    }, this.bindTimeoutMs);

    conn.connect(session, {
      onConnectionChange: (connected) => {
        if (!this.isCurrent(id, conn)) return;
        this.onConnectedChange?.(connected, conn);
        this.emit({
          isConnected: connected,
          bindingGeneration: conn.getBindingGeneration(),
        });
      },
      onState: (incoming, meta) => {
        if (!this.isCurrent(id, conn)) return;
        const authoritative = meta?.authoritative ?? !hasBound;

        if (authoritative) {
          hasBound = true;
          this.clearBindTimer();
        }

        if (authoritative && remainingSoloCount > 0 && incoming.phase === 'LOBBY') {
          if (!conn.isConnected()) return;
          const botCount = remainingSoloCount;
          remainingSoloCount = 0;
          void conn.sendAction(incoming.matchId, { type: 'START_MATCH', botCount }).then((ack) => {
            if (!this.isCurrent(id, conn)) return;
            if (!ack) {
              // Ambiguous/dropped ack: reconcile from authoritative state rather than failing falsely or resubmitting.
              void conn.resync().then((fresh) => {
                if (!this.isCurrent(id, conn)) return;
                if (!fresh) {
                  const current = this.snapshot.state;
                  this.emit({
                    phase: 'bound',
                    busy: false,
                    busyLabel: null,
                    state: current ?? incoming,
                    bindingGeneration: conn.getBindingGeneration(),
                  });
                  return;
                }
                const nextState = reconcileState(this.snapshot.state, fresh, { authoritative: false });
                this.emit({
                  phase: 'bound',
                  busy: false,
                  busyLabel: null,
                  state: nextState,
                  bindingGeneration: conn.getBindingGeneration(),
                });
              });
              return;
            }
            if (!ack.accepted) {
              this.emit({
                phase: 'bound',
                busy: false,
                busyLabel: null,
                state: reconcileState(this.snapshot.state, incoming, { authoritative: true }),
                feedback: 'Could not deal. Choose your opponents and try again.',
                bindingGeneration: conn.getBindingGeneration(),
              });
            }
          });
          return;
        }

        const nextState = reconcileState(this.snapshot.state, incoming, { authoritative });
        this.emit({
          phase: hasBound ? 'bound' : this.snapshot.phase,
          busy: hasBound ? false : this.snapshot.busy,
          busyLabel: hasBound ? null : this.snapshot.busyLabel,
          state: nextState,
          bindingGeneration: conn.getBindingGeneration(),
        });
      },
      onKicked: (reason) => {
        if (!this.isCurrent(id, conn)) return;
        const wasLeaving = this.leavingAttemptId === id;
        this.storage.clear(session.roomCode);
        this.clearBindTimer();
        this.leavingAttemptId = null;
        this.activeConn = null;
        this.activeSession = null;
        this.retryableSession = null;
        this.attemptId++;
        this.onConnectedChange?.(false, null);
        this.emit({
          phase: 'idle',
          busy: false,
          busyLabel: null,
          isConnected: false,
          error: wasLeaving && reason === 'SEAT_REVOKED' ? null : `Disconnected: ${reason}`,
          state: null,
          feedback: null,
          bindingGeneration: 0,
          canRetryRestore: false,
        });
      },
      onConnectError: (reason) => {
        if (!this.isCurrent(id, conn)) return;
        if (reason === 'UNAUTHORIZED') {
          this.storage.clear(session.roomCode);
          this.clearBindTimer();
          this.activeConn = null;
          this.activeSession = null;
          this.retryableSession = null;
          this.attemptId++;
          conn.disconnect();
          this.onConnectedChange?.(false, null);
          this.emit({
            phase: 'idle',
            busy: false,
            busyLabel: null,
            isConnected: false,
            error: 'Session expired or invalid',
            state: null,
            feedback: null,
            bindingGeneration: 0,
            canRetryRestore: false,
          });
        } else if (reason === 'SHUTTING_DOWN') {
          this.clearBindTimer();
          this.activeConn = null;
          this.activeSession = null;
          this.retryableSession = session;
          this.attemptId++;
          conn.disconnect();
          this.onConnectedChange?.(false, null);
          this.emit({
            phase: 'idle',
            busy: false,
            busyLabel: null,
            isConnected: false,
            error: 'Server is restarting. Please try again shortly.',
            state: null,
            feedback: null,
            bindingGeneration: 0,
            canRetryRestore: true,
          });
        }
      },
    });
  }

  cancelPending(errorMessage: string | null = null): void {
    if (this.disposed) return;
    if (this.snapshot.phase === 'bound') return;
    const prevSession = this.activeSession;
    this.attemptId++;
    this.abortPendingFetch();
    this.teardownActiveConnection();
    this.retryableSession = null;
    if (prevSession) {
      this.storage.clear(prevSession.roomCode);
    }
    this.onConnectedChange?.(false, null);
    this.emit({
      phase: 'idle',
      busy: false,
      busyLabel: null,
      isConnected: false,
      error: errorMessage,
      feedback: null,
      bindingGeneration: 0,
      canRetryRestore: false,
    });
  }

  sendAction(action: ClientAction, overrideScope?: { matchId: number; turnId: number }): void {
    const conn = this.activeConn;
    const state = this.snapshot.state;
    const id = this.attemptId;
    if (this.disposed || !state || !conn || !conn.isConnected()) return;

    const matchId = overrideScope?.matchId ?? state.matchId;
    const turnId = TURN_SCOPED_VERBS.has(action.type)
      ? (overrideScope?.turnId ?? state.turnId)
      : undefined;

    void conn.sendAction(matchId, action, turnId).then((ack) => {
      if (!ack || !this.isCurrent(id, conn)) return;
      const msg = formatAckFeedback(ack);
      if (msg) {
        this.emit({ feedback: msg });
      } else if (ack.accepted) {
        this.onAcceptedAction?.(action);
        this.emit({ feedback: null });
      }
    });
  }

  async leaveRoom(): Promise<void> {
    const conn = this.activeConn;
    const state = this.snapshot.state;
    const id = this.attemptId;
    if (this.disposed || !state || !conn?.isConnected()) return;

    const code = state.roomCode;
    this.leavingAttemptId = id;
    const ack = await conn.sendAction(state.matchId, { type: 'LEAVE_ROOM' });
    if (this.leavingAttemptId === id) {
      this.leavingAttemptId = null;
    }
    if (!this.isCurrent(id, conn) || !this.activeSession) return;
    if (!ack?.accepted) {
      this.emit({
        feedback: ack ? formatAckFeedback(ack) : 'Leave was not confirmed. Please try again.',
      });
      return;
    }
    this.attemptId++;
    this.teardownActiveConnection();
    this.retryableSession = null;
    this.storage.clear(code);
    this.onConnectedChange?.(false, null);
    this.emit({
      phase: 'idle',
      busy: false,
      busyLabel: null,
      isConnected: false,
      state: null,
      feedback: null,
      bindingGeneration: 0,
      canRetryRestore: false,
    });
  }

  async resync(): Promise<{ conn: SessionConnection; state: ProjectedGameState } | null> {
    const conn = this.activeConn;
    const id = this.attemptId;
    if (this.disposed || !conn || !conn.isConnected()) return null;
    const fresh = await conn.resync();
    if (!fresh || !this.isCurrent(id, conn)) return null;
    // Validate projection timing BEFORE applying it to local state.
    if (
      typeof fresh !== 'object' ||
      typeof fresh.serverNowMs !== 'number' ||
      !Number.isFinite(fresh.serverNowMs)
    ) {
      return null;
    }
    const nextState = reconcileState(this.snapshot.state, fresh, { authoritative: false });
    this.emit({ state: nextState });
    return { conn, state: nextState };
  }

  async syncClock(): Promise<{ conn: SessionConnection; serverNowMs: number } | null> {
    const conn = this.activeConn;
    const id = this.attemptId;
    if (this.disposed || !conn || !conn.isConnected()) return null;
    const res = await conn.syncClock();
    if (!res || !this.isCurrent(id, conn)) return null;
    return { conn, serverNowMs: res.serverNowMs };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.attemptId++;
    this.abortPendingFetch();
    this.teardownActiveConnection();
    this.listeners.clear();
  }
}
