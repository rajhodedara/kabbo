import crypto from 'node:crypto';
import {
  applyGameCommand,
  createInitialGameState,
  endTurnCommand,
  projectStateForPlayer,
} from './kabboEngine.js';
import {
  GameCommand,
  GameConfig,
  GameState,
  PrivateEvent,
  ProjectedGameState,
  PublicEvent,
} from './types.js';

export interface RoomControllerCallbacks {
  onStateUpdated: (state: GameState) => void;
  onPrivateEvent: (event: PrivateEvent) => void;
  onPublicEvent: (event: PublicEvent) => void;
  onKickConnection: (playerId: string, oldConnectionId: string, reason: string) => void;
}

export class RoomController {
  private state: GameState;
  private queue: Promise<void> = Promise.resolve();
  private seenRequestIds = new Map<string, Set<string>>();
  private sessionTokens = new Map<string, string>(); // playerId -> token
  private activeConnectionByPlayer = new Map<string, string>(); // playerId -> connectionId
  private timers = new Map<string, NodeJS.Timeout>();
  private callbacks: RoomControllerCallbacks;

  constructor(
    roomId: string,
    players: { id: string; name: string }[],
    callbacks: RoomControllerCallbacks,
    seed = 12345,
    config: Partial<GameConfig> = {}
  ) {
    this.state = createInitialGameState(roomId, players, seed, config);
    this.callbacks = callbacks;
    for (const p of players) {
      this.sessionTokens.set(p.id, crypto.randomBytes(16).toString('hex'));
      this.seenRequestIds.set(p.id, new Set());
    }
  }

  getTokenForPlayer(playerId: string): string | undefined {
    return this.sessionTokens.get(playerId);
  }

  getState(): GameState {
    return this.state;
  }

  getProjectedState(playerId: string): ProjectedGameState {
    return projectStateForPlayer(this.state, playerId);
  }

  validateSession(playerId: string, token: string): boolean {
    const expected = this.sessionTokens.get(playerId);
    if (!expected || expected !== token) return false;
    const p = this.state.players.find((pl) => pl.id === playerId);
    return Boolean(p && !p.abandoned);
  }

  connectPlayer(playerId: string, token: string, connectionId: string): Promise<{ ok: boolean; reason?: string }> {
    return this.enqueue(async () => {
      if (!this.validateSession(playerId, token)) {
        return { ok: false, reason: 'INVALID_SESSION_OR_ABANDONED' };
      }
      const prevConn = this.activeConnectionByPlayer.get(playerId);
      if (prevConn && prevConn !== connectionId) {
        this.callbacks.onKickConnection(playerId, prevConn, 'REPLACED_BY_NEW_SESSION');
      }
      this.activeConnectionByPlayer.set(playerId, connectionId);
      this.clearTimer(`grace:${playerId}`);
      const res = applyGameCommand(
        this.state,
        { type: 'SET_PLAYER_CONNECTION', actorId: playerId, connected: true },
        Date.now()
      );
      this.applyResult(res);
      return { ok: true };
    });
  }

  disconnectPlayer(playerId: string, connectionId: string): Promise<void> {
    return this.enqueue(async () => {
      const currentConn = this.activeConnectionByPlayer.get(playerId);
      if (currentConn !== connectionId) {
        return; // Ignore stale connection close after replacement
      }
      this.activeConnectionByPlayer.delete(playerId);
      const res = applyGameCommand(
        this.state,
        { type: 'SET_PLAYER_CONNECTION', actorId: playerId, connected: false },
        Date.now()
      );
      this.applyResult(res);

      const p = this.state.players.find((pl) => pl.id === playerId);
      if (p && !p.abandoned && this.state.phase !== 'ENDED') {
        this.scheduleTimer(`grace:${playerId}`, this.state.config.reconnectGraceMs, () => {
          void this.enqueue(async () => {
            if (this.activeConnectionByPlayer.has(playerId)) return;
            const abandonRes = applyGameCommand(
              this.state,
              { type: 'ABANDON_PLAYER', actorId: playerId },
              Date.now()
            );
            this.applyResult(abandonRes);
          });
        });
      }
    });
  }

  dispatchClientAction(
    playerId: string,
    connectionId: string,
    requestId: string | undefined,
    action: GameCommand | { type: 'END_TURN'; actorId: string }
  ): Promise<{ accepted: boolean; duplicate?: boolean; reason?: string }> {
    return this.enqueue(async () => {
      if (this.activeConnectionByPlayer.get(playerId) !== connectionId) {
        return { accepted: false, reason: 'UNAUTHORIZED_CONNECTION' };
      }
      if (!('actorId' in action) || action.actorId !== playerId) {
        return { accepted: false, reason: 'ACTOR_MISMATCH' };
      }
      if (requestId) {
        const seen = this.seenRequestIds.get(playerId);
        if (seen?.has(requestId)) {
          return { accepted: true, duplicate: true };
        }
        seen?.add(requestId);
        if (seen && seen.size > 500) {
          const first = seen.values().next().value;
          if (first) seen.delete(first);
        }
      }

      const nowMs = Date.now();
      const res =
        action.type === 'END_TURN'
          ? endTurnCommand(this.state, playerId, nowMs)
          : applyGameCommand(this.state, action, nowMs);
      this.applyResult(res);
      const rejected = res.publicEvents.find((e) => e.type === 'ACTION_REJECTED');
      if (rejected) {
        return { accepted: false, reason: String(rejected.payload.reason) };
      }
      return { accepted: true };
    });
  }

  dispose(): void {
    for (const t of this.timers.values()) {
      clearTimeout(t);
    }
    this.timers.clear();
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private applyResult(res: ReturnType<typeof applyGameCommand>): void {
    this.state = res.state;
    this.syncTimers();
    for (const priv of res.privateEvents) {
      this.callbacks.onPrivateEvent(priv);
    }
    for (const pub of res.publicEvents) {
      this.callbacks.onPublicEvent(pub);
    }
    this.callbacks.onStateUpdated(this.state);
  }

  private scheduleTimer(key: string, delayMs: number, fn: () => void): void {
    this.clearTimer(key);
    const ms = Math.max(0, delayMs);
    const handle = setTimeout(() => {
      this.timers.delete(key);
      fn();
    }, ms);
    this.timers.set(key, handle);
  }

  private clearTimer(key: string): void {
    const existing = this.timers.get(key);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(key);
    }
  }

  private syncTimers(): void {
    const now = Date.now();

    if (this.state.phase === 'INITIAL_PEEK' && this.state.peekDeadlineMs !== null) {
      this.scheduleTimer('phase:peek', this.state.peekDeadlineMs - now, () => {
        void this.enqueue(async () => {
          this.applyResult(applyGameCommand(this.state, { type: 'PEEK_TIMEOUT' }, Date.now()));
        });
      });
    } else {
      this.clearTimer('phase:peek');
    }

    if (this.state.pendingTransfer) {
      this.scheduleTimer('phase:transfer', this.state.pendingTransfer.expiresAtMs - now, () => {
        void this.enqueue(async () => {
          this.applyResult(applyGameCommand(this.state, { type: 'TRANSFER_TIMEOUT' }, Date.now()));
        });
      });
    } else {
      this.clearTimer('phase:transfer');
    }

    if (this.state.phase === 'PLAYING' && !this.state.pendingTransfer && this.state.turnDeadlineMs !== null) {
      this.scheduleTimer('phase:turn', this.state.turnDeadlineMs - now, () => {
        void this.enqueue(async () => {
          this.applyResult(applyGameCommand(this.state, { type: 'TURN_TIMEOUT' }, Date.now()));
        });
      });
    } else {
      this.clearTimer('phase:turn');
    }

    if (
      this.state.phase === 'FINAL_BURST_WAIT' &&
      !this.state.pendingTransfer &&
      this.state.burstWindow?.expiresAtMs
    ) {
      this.scheduleTimer('phase:finalBurst', this.state.burstWindow.expiresAtMs - now, () => {
        void this.enqueue(async () => {
          this.applyResult(applyGameCommand(this.state, { type: 'FINAL_BURST_TIMEOUT' }, Date.now()));
        });
      });
    } else {
      this.clearTimer('phase:finalBurst');
    }
  }
}
