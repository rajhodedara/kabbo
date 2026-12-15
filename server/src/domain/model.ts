import type {
  ActiveInspection,
  Card,
  DiscardOpportunity,
  GameConfig,
  GamePhase,
  MatchResults,
  PendingTransfer,
  PublicEvent,
  ReasonCode,
  Rank,
  Suit,
} from '@kabbo/shared';

export interface InternalCard extends Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export interface InternalSlot {
  slotIndex: number;
  card: InternalCard | null;
}

export interface InternalPlayer {
  id: string;
  nickname: string;
  joinedOrder: number;
  connected: boolean;
  ready: boolean;
  abandoned: boolean;
  isHost: boolean;
  slots: InternalSlot[];
  initialPeeksUsed: number;
  inspectedInitialSlots: number[];
  peekDone: boolean;
}

export interface InternalInspection extends ActiveInspection {
  viewerId: string;
}

export interface InternalTransfer extends PendingTransfer {
  pausedAtMs: number;
}

export interface InternalGameState {
  roomCode: string;
  matchId: number;
  stateRevision: number;
  phase: GamePhase;
  config: GameConfig;
  players: InternalPlayer[];
  drawPile: InternalCard[];
  discardPile: InternalCard[];
  pendingDraw: { playerId: string; card: InternalCard } | null;
  pendingPower: { playerId: string; card: InternalCard } | null;
  currentTurnPlayerId: string | null;
  peekDeadlineMs: number | null;
  turnDeadlineMs: number | null;
  preDrawLockUntilMs: number | null;
  postActionDeadlineMs: number | null;
  finalBurstDeadlineMs: number | null;
  kabboCallerId: string | null;
  finalRoundRemainingIds: string[];
  lastTurnProducedDiscard: boolean;
  opportunity: DiscardOpportunity | null;
  pendingTransfer: InternalTransfer | null;
  activeInspections: InternalInspection[];
  results: MatchResults | null;
}

export type Command =
  | { type: 'JOIN_LOBBY'; playerId: string; nickname: string }
  | { type: 'EXPIRE_RESERVATION'; playerId: string }
  | { type: 'SET_CONNECTED'; playerId: string; connected: boolean }
  | { type: 'SET_READY'; playerId: string; ready: boolean }
  | { type: 'START_MATCH'; playerId: string }
  | { type: 'INSPECT_INITIAL'; playerId: string; slotIndex: number; inspectionId: string }
  | { type: 'DISMISS_INSPECTION'; playerId: string; inspectionId: string }
  | { type: 'PEEK_DONE'; playerId: string }
  | { type: 'DRAW'; playerId: string }
  | { type: 'DISCARD_DRAWN'; playerId: string }
  | { type: 'EXCHANGE_DRAWN'; playerId: string; slotIndex: number }
  | { type: 'END_TURN'; playerId: string }
  | { type: 'CALL_KABBO'; playerId: string }
  | {
      type: 'BURST_ATTEMPT';
      playerId: string;
      discardId: string;
      targetPlayerId: string;
      slotIndex: number;
    }
  | { type: 'TRANSFER_CARD'; playerId: string; transferId: string; slotIndex: number }
  | { type: 'ADVANCE_DEADLINES' };

export interface Transition {
  state: InternalGameState;
  accepted: boolean;
  reason: ReasonCode;
  events: PublicEvent[];
  penaltyDealt?: boolean;
}
