import type { GamePhase } from './types.js';

export type ClientAction =
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'START_MATCH' }
  | { type: 'INSPECT_INITIAL'; slotIndex: number }
  | { type: 'DISMISS_INSPECTION'; inspectionId: string }
  | { type: 'PEEK_DONE' };

export interface ActionEnvelope {
  requestId: string;
  matchId: number;
  actionSeq: number;
  action: ClientAction;
  inspectionId?: string;
}

export type ReasonCode =
  | 'OK'
  | 'INVALID_PAYLOAD'
  | 'UNAUTHORIZED'
  | 'STALE_MATCH'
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
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

export interface ActionAck {
  requestId: string;
  matchId: number;
  accepted: boolean;
  reason: ReasonCode;
  stateRevision: number;
}

export interface PublicEvent {
  matchId: number;
  stateRevision: number;
  type: 'MATCH_STARTED' | 'PHASE_CHANGED' | 'PLAYER_JOINED' | 'PLAYER_READY';
  phase?: GamePhase;
  playerId?: string;
}
