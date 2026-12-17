import {
  LIMITS,
  type ActionAck,
  type ActionEnvelope,
  type GameConfig,
  type ProjectedGameState,
  type PublicEvent,
} from '@kabbo/shared';
import { getEarliestDeadline } from './deadlines.js';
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
}

interface DedupEntry {
  payloadHash: string;
  ack: ActionAck;
}

export class RoomController {
  private state: InternalGameState;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly socketByPlayer = new Map<string, string>();
  private readonly playerBySocket = new Map<string, string>();
  private readonly hasBoundEver = new Set<string>();
  private readonly highWaterSeq = new Map<string, number>();
  private readonly dedupBySeat = new Map<string, Map<string, DedupEntry>>();
  private readonly dedupOrderBySeat = new Map<string, string[]>();
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private wakeGeneration = 0;

  constructor(private readonly deps: RoomControllerDeps) {
    this.state = createInitialLobbyState(deps.roomCode, deps.config);
  }

  getSnapshot(viewerId: string): ProjectedGameState {
    return projectStateForPlayer(this.state, viewerId, this.deps.now());
  }

  getNextActionSeq(playerId: string): number {
    return (this.highWaterSeq.get(playerId) ?? 0) + 1;
  }

  getPhase() {
    return this.state.phase;
  }

  getPlayerCount() {
    return this.state.players.length;
  }

  enqueueInternal(command: Command): Promise<void> {
    const stampedAt = this.deps.now();
    const task = this.queue.then(() => {
      const prevRev = this.state.stateRevision;
      const prevPhase = this.state.phase;
      const transition = apply(this.state, command, stampedAt, this.deps.randomInt);
      this.state = transition.state;
      this.rescheduleWake();
      if (transition.accepted) {
        this.broadcastState(transition.events);
      } else if (this.state.stateRevision !== prevRev) {
        const events: PublicEvent[] =
          this.state.phase !== prevPhase
            ? [
                {
                  matchId: this.state.matchId,
                  stateRevision: this.state.stateRevision,
                  type: 'PHASE_CHANGED',
                  phase: this.state.phase,
                },
              ]
            : [];
        this.broadcastState(events);
      }
    });
    this.queue = task.catch(() => {});
    return task;
  }

  bindSocket(playerId: string, socketId: string): Promise<ProjectedGameState> {
    const stampedAt = this.deps.now();
    const task = this.queue.then(() => {
      const oldSocketId = this.socketByPlayer.get(playerId);
      if (oldSocketId && oldSocketId !== socketId) {
        this.playerBySocket.delete(oldSocketId);
        this.deps.onKickSocket(oldSocketId, 'REPLACED_BY_NEW_CONNECTION');
      }
      this.socketByPlayer.set(playerId, socketId);
      this.playerBySocket.set(socketId, playerId);
      this.hasBoundEver.add(playerId);

      const transition = apply(
        this.state,
        { type: 'SET_CONNECTED', playerId, connected: true },
        stampedAt,
        this.deps.randomInt,
      );
      this.state = transition.state;
      this.rescheduleWake();
      this.broadcastState(transition.events);
      return projectStateForPlayer(this.state, playerId, this.deps.now());
    });
    this.queue = task.catch(() => {});
    return task;
  }

  unbindSocket(socketId: string): Promise<void> {
    const stampedAt = this.deps.now();
    const task = this.queue.then(() => {
      const playerId = this.playerBySocket.get(socketId);
      if (!playerId) return;
      if (this.socketByPlayer.get(playerId) !== socketId) return;

      this.playerBySocket.delete(socketId);
      this.socketByPlayer.delete(playerId);

      const transition = apply(
        this.state,
        { type: 'SET_CONNECTED', playerId, connected: false },
        stampedAt,
        this.deps.randomInt,
      );
      this.state = transition.state;
      this.rescheduleWake();
      this.broadcastState(transition.events);
    });
    this.queue = task.catch(() => {});
    return task;
  }

  enqueueAction(socketId: string, envelope: ActionEnvelope): Promise<ActionAck> {
    const stampedAt = this.deps.now();
    const task = this.queue.then(() => {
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

      if (envelope.matchId !== this.state.matchId) {
        return {
          requestId: envelope.requestId,
          matchId: envelope.matchId,
          accepted: false,
          reason: 'STALE_MATCH',
          stateRevision: this.state.stateRevision,
        } satisfies ActionAck;
      }

      const seatKey = `${playerId}:${envelope.matchId}`;
      const payloadHash = JSON.stringify(envelope.action);
      let cache = this.dedupBySeat.get(seatKey);
      let order = this.dedupOrderBySeat.get(seatKey);
      if (!cache) {
        cache = new Map();
        order = [];
        this.dedupBySeat.set(seatKey, cache);
        this.dedupOrderBySeat.set(seatKey, order);
      }

      const cached = cache.get(envelope.requestId);
      if (cached) {
        if (cached.payloadHash !== payloadHash) {
          return {
            requestId: envelope.requestId,
            matchId: envelope.matchId,
            accepted: false,
            reason: 'PAYLOAD_MISMATCH',
            stateRevision: this.state.stateRevision,
          } satisfies ActionAck;
        }
        return cached.ack;
      }

      const prevSeq = this.highWaterSeq.get(playerId) ?? 0;
      if (envelope.actionSeq <= prevSeq) {
        return {
          requestId: envelope.requestId,
          matchId: envelope.matchId,
          accepted: false,
          reason: 'STALE_SEQUENCE',
          stateRevision: this.state.stateRevision,
        } satisfies ActionAck;
      }
      this.highWaterSeq.set(playerId, envelope.actionSeq);

      const prevRev = this.state.stateRevision;
      const prevPhase = this.state.phase;
      const cmd = this.toCommand(playerId, envelope);
      const transition = apply(this.state, cmd, stampedAt, this.deps.randomInt);
      this.state = transition.state;
      this.rescheduleWake();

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

      cache.set(envelope.requestId, { payloadHash, ack });
      order!.push(envelope.requestId);
      if (order!.length > LIMITS.dedupCacheSize) {
        const evicted = order!.shift()!;
        cache.delete(evicted);
      }

      if (transition.accepted) {
        this.broadcastState(transition.events);
      } else if (this.state.stateRevision !== prevRev) {
        const events: PublicEvent[] =
          this.state.phase !== prevPhase
            ? [
                {
                  matchId: this.state.matchId,
                  stateRevision: this.state.stateRevision,
                  type: 'PHASE_CHANGED',
                  phase: this.state.phase,
                },
              ]
            : [];
        this.broadcastState(events);
      }

      return ack;
    });
    this.queue = task.catch(() => {});
    return task;
  }

  expireReservation(playerId: string): Promise<void> {
    const task = this.queue.then(() => {
      if (this.hasBoundEver.has(playerId) || this.state.phase !== 'LOBBY') return;
      const transition = apply(
        this.state,
        { type: 'EXPIRE_RESERVATION', playerId },
        this.deps.now(),
        this.deps.randomInt,
      );
      this.state = transition.state;
      if (transition.accepted) {
        this.broadcastState(transition.events);
      }
    });
    this.queue = task.catch(() => {});
    return task;
  }

  dispose(): void {
    this.wakeGeneration++;
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = null;
    }
  }

  private toCommand(playerId: string, envelope: ActionEnvelope): Command {
    const a = envelope.action;
    switch (a.type) {
      case 'SET_READY':
        return { type: 'SET_READY', playerId, ready: a.ready };
      case 'START_MATCH':
        return { type: 'START_MATCH', playerId };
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
        return { type: 'OPT_IN_REMATCH', playerId };
      case 'RETURN_TO_LOBBY':
        return { type: 'RETURN_TO_LOBBY', playerId };
    }
  }

  private broadcastState(events: PublicEvent[]): void {
    const nowMs = this.deps.now();
    for (const playerId of this.socketByPlayer.keys()) {
      const view = projectStateForPlayer(this.state, playerId, nowMs);
      this.deps.onEmitState(playerId, view, events);
    }
  }

  private rescheduleWake(): void {
    this.wakeGeneration++;
    if (this.wakeTimer) {
      clearTimeout(this.wakeTimer);
      this.wakeTimer = null;
    }
    const earliest = getEarliestDeadline(this.state);
    if (earliest === null) return;

    const delayMs = Math.max(0, earliest - this.deps.now());
    const gen = this.wakeGeneration;
    this.wakeTimer = setTimeout(() => {
      if (gen !== this.wakeGeneration) return;
      void this.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
    }, delayMs);
  }
}
