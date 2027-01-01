import type { GamePhase } from './types.js';

export type ClientAction =
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'START_MATCH'; botCount?: number | undefined }
  | { type: 'INSPECT_INITIAL'; slotIndex: number }
  | { type: 'DISMISS_INSPECTION'; inspectionId: string }
  | { type: 'PEEK_DONE' }
  | { type: 'DRAW' }
  | { type: 'DISCARD_DRAWN' }
  | { type: 'EXCHANGE_DRAWN'; slotIndex: number }
  | { type: 'END_TURN' }
  | { type: 'CALL_KABBO' }
  | { type: 'BURST_ATTEMPT'; discardId: string; targetPlayerId: string; slotIndex: number }
  | { type: 'TRANSFER_CARD'; transferId: string; slotIndex: number }
  | { type: 'USE_POWER' }
  | { type: 'POWER_INSPECT'; targetPlayerId: string; slotIndex: number }
  | { type: 'KING_SWAP'; ownSlotIndex: number }
  | { type: 'KING_SKIP' }
  | { type: 'LEAVE_ROOM' }
  | { type: 'OPT_IN_REMATCH'; ready?: boolean | undefined }
  | { type: 'RETURN_TO_LOBBY' };

export interface ActionEnvelope {
  requestId: string;
  matchId: number;
  actionSeq: number;
  turnId?: number | undefined;
  action: ClientAction;
  inspectionId?: string;
}

export type ReasonCode =
  | 'OK'
  | 'INVALID_PAYLOAD'
  | 'UNAUTHORIZED'
  | 'STALE_MATCH'
  | 'STALE_TURN'
  | 'STALE_SEQUENCE'
  | 'DUPLICATE_REQUEST'
  | 'PAYLOAD_MISMATCH'
  | 'INVALID_PHASE'
  | 'NOT_HOST'
  | 'NOT_READY'
  | 'MIN_PLAYERS_REQUIRED'
  | 'PLAYERS_NOT_READY'
  | 'PLAYERS_DISCONNECTED'
  | 'INVALID_SLOT'
  | 'PEEK_LIMIT_REACHED'
  | 'ALREADY_INSPECTED_SLOT'
  | 'PEEK_ALREADY_DONE'
  | 'INSPECTION_NOT_FOUND'
  | 'NOT_YOUR_TURN'
  | 'PRE_DRAW_LOCKED'
  | 'ALREADY_DRAWN'
  | 'NO_PENDING_DRAW'
  | 'KABBO_ALREADY_CALLED'
  | 'UNRESOLVED_ACTION'
  | 'MISMATCH'
  | 'LATE'
  | 'EXPIRED_OPPORTUNITY'
  | 'WRONG_DISCARD_ID'
  | 'ZERO_CARDS'
  | 'TRANSFER_PENDING'
  | 'TRANSFER_NOT_FOUND'
  | 'NOT_TRANSFER_GIVER'
  | 'NO_PENDING_POWER'
  | 'NOT_A_POWER_CARD'
  | 'INVALID_POWER_TARGET'
  | 'POWER_TARGET_INVALIDATED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ActionAck {
  requestId: string;
  matchId: number;
  accepted: boolean;
  reason: ReasonCode;
  stateRevision: number;
  penaltyDealt?: boolean;
  duplicate?: boolean;
}

export interface PublicEvent {
  matchId: number;
  stateRevision: number;
  type: 'MATCH_STARTED' | 'PHASE_CHANGED' | 'PLAYER_JOINED' | 'PLAYER_READY';
  phase?: GamePhase;
  playerId?: string;
}
