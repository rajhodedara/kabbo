export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface Card {
  id: number; // 0..51 unique
  suit: Suit;
  rank: Rank;
}

export interface CardSlot {
  slotIndex: number;
  card: Card | null;
}

export interface PlayerState {
  id: string;
  name: string;
  seatIndex: number;
  slots: CardSlot[];
  initialPeeksRemaining: number;
  initialPeekedSlots: number[];
  ready: boolean;
  connected: boolean;
  abandoned: boolean;
}

export type MatchPhase =
  | 'LOBBY'
  | 'INITIAL_PEEK'
  | 'PLAYING'
  | 'FINAL_BURST_WAIT'
  | 'ENDED';

export interface DiscardEntry {
  discardId: number;
  card: Card;
  byPlayerId: string;
  isBurstCard: boolean;
}

export interface BurstWindowState {
  discardId: number;
  card: Card;
  claimed: boolean;
  claimedByPlayerId: string | null;
  expiresAtMs: number | null; // Used in FINAL_BURST_WAIT
}

export interface PendingDrawState {
  playerId: string;
  card: Card;
}

export interface PendingPowerState {
  playerId: string;
  powerType: 'JACK' | 'QUEEN' | 'KING';
  powerCard: Card;
  inspectedTarget: { playerId: string; slotIndex: number } | null;
}

export interface PendingTransferState {
  fromPlayerId: string;
  toPlayerId: string;
  targetSlotIndex: number;
  startedAtMs: number;
  expiresAtMs: number;
  pausedTurnRemainingMs: number | null;
}

export interface GameConfig {
  maxPlayers: number;
  preDrawLockMs: number;
  initialPeekMs: number;
  turnTimeoutMs: number;
  disconnectedTurnTimeoutMs: number;
  transferTimeoutMs: number;
  finalBurstMs: number;
  reconnectGraceMs: number;
}

export const DEFAULT_GAME_CONFIG: GameConfig = {
  maxPlayers: 6,
  preDrawLockMs: 1500,
  initialPeekMs: 15000,
  turnTimeoutMs: 30000,
  disconnectedTurnTimeoutMs: 10000,
  transferTimeoutMs: 10000,
  finalBurstMs: 3000,
  reconnectGraceMs: 90000,
};

export interface GameState {
  roomId: string;
  config: GameConfig;
  phase: MatchPhase;
  hostPlayerId: string;
  players: PlayerState[];
  drawPile: Card[];
  discardPile: DiscardEntry[];
  nextDiscardId: number;
  currentTurnIndex: number;
  turnActionCompleted: boolean;
  turnDeadlineMs: number | null;
  peekDeadlineMs: number | null;
  preDrawLockUntilMs: number | null;
  burstWindow: BurstWindowState | null;
  pendingDraw: PendingDrawState | null;
  pendingPower: PendingPowerState | null;
  pendingTransfer: PendingTransferState | null;
  kabboCallerId: string | null;
  finalTurnsRemaining: string[];
  winnerIds: string[];
  scores: Record<string, number> | null;
  rngState: number;
}

export type GameCommand =
  | { type: 'START_MATCH'; actorId: string }
  | { type: 'REMATCH'; actorId: string }
  | { type: 'INSPECT_INITIAL'; actorId: string; slotIndex: number }
  | { type: 'MARK_READY'; actorId: string }
  | { type: 'DRAW'; actorId: string }
  | { type: 'EXCHANGE_DRAWN'; actorId: string; slotIndex: number }
  | { type: 'DISCARD_DRAWN'; actorId: string }
  | { type: 'USE_POWER'; actorId: string }
  | { type: 'POWER_INSPECT'; actorId: string; targetPlayerId: string; slotIndex: number }
  | { type: 'KING_SWAP'; actorId: string; ownSlotIndex: number | null }
  | { type: 'BURST_ATTEMPT'; actorId: string; discardId: number; targetPlayerId: string; slotIndex: number }
  | { type: 'TRANSFER_CARD'; actorId: string; slotIndex: number }
  | { type: 'CALL_KABBO'; actorId: string }
  | { type: 'TURN_TIMEOUT' }
  | { type: 'PEEK_TIMEOUT' }
  | { type: 'TRANSFER_TIMEOUT' }
  | { type: 'FINAL_BURST_TIMEOUT' }
  | { type: 'SET_PLAYER_CONNECTION'; actorId: string; connected: boolean }
  | { type: 'ABANDON_PLAYER'; actorId: string };

export interface PrivateEvent {
  targetPlayerId: string;
  type: 'INSPECT_RESULT';
  payload: {
    source: 'INITIAL' | 'JACK' | 'QUEEN' | 'KING';
    targetPlayerId: string;
    slotIndex: number;
    card: Card;
  };
}

export interface PublicEvent {
  type:
    | 'MATCH_STARTED'
    | 'PLAY_STARTED'
    | 'CARD_DRAWN'
    | 'CARD_DISCARDED'
    | 'BURST_SUCCESS'
    | 'BURST_PENALTY'
    | 'BURST_STALE_REJECTED'
    | 'TRANSFER_COMPLETED'
    | 'KABBO_CALLED'
    | 'MATCH_ENDED'
    | 'PLAYER_ABANDONED'
    | 'ACTION_REJECTED';
  payload: Record<string, unknown>;
}

export interface TransitionResult {
  state: GameState;
  privateEvents: PrivateEvent[];
  publicEvents: PublicEvent[];
}

export interface ProjectedSlot {
  slotIndex: number;
  occupied: boolean;
  card?: Card; // Only present when phase === 'ENDED'
}

export interface ProjectedPlayer {
  id: string;
  name: string;
  seatIndex: number;
  slots: ProjectedSlot[];
  ready: boolean;
  connected: boolean;
  abandoned: boolean;
  initialPeeksRemaining: number;
}

export interface ProjectedGameState {
  roomId: string;
  phase: MatchPhase;
  hostPlayerId: string;
  players: ProjectedPlayer[];
  drawPileCount: number;
  topDiscard: DiscardEntry | null;
  currentTurnPlayerId: string | null;
  turnActionCompleted: boolean;
  turnDeadlineMs: number | null;
  peekDeadlineMs: number | null;
  preDrawLockUntilMs: number | null;
  burstAvailable: boolean;
  activeDiscardId: number | null;
  myPendingDraw: Card | null;
  pendingPower: {
    playerId: string;
    powerType: 'JACK' | 'QUEEN' | 'KING';
    hasInspected: boolean;
  } | null;
  pendingTransfer: {
    fromPlayerId: string;
    toPlayerId: string;
    targetSlotIndex: number;
    expiresAtMs: number;
  } | null;
  kabboCallerId: string | null;
  winnerIds: string[];
  scores: Record<string, number> | null;
}
