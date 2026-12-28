export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export interface Card {
  suit: Suit;
  rank: Rank;
}

export type GamePhase =
  | 'LOBBY'
  | 'INITIAL_PEEK'
  | 'PLAYING'
  | 'FINAL_ROUND'
  | 'FINAL_BURST_WAIT'
  | 'ENDED';

export interface ProjectedSlot {
  slotIndex: number;
  occupied: boolean;
}

export interface ProjectedPlayer {
  isBot?: boolean;
  id: string;
  nickname: string;
  connected: boolean;
  ready: boolean;
  abandoned: boolean;
  isHost: boolean;
  slots: ProjectedSlot[];
  peekDone: boolean;
}

export interface ActiveInspection {
  inspectionId: string;
  card: Card;
  source: 'INITIAL' | 'JACK' | 'QUEEN' | 'KING';
  targetPlayerId: string;
  slotIndex: number;
  expiresAtMs: number;
}

export type BurstOpportunityState = 'UNCLAIMED' | 'CLAIMED_OPEN' | 'EXPIRED';

export interface DiscardOpportunity {
  discardId: string;
  status: BurstOpportunityState;
  card: Card;
}

export interface PendingTransfer {
  transferId: string;
  giverId: string;
  receiverId: string;
  targetSlotIndex: number;
  deadlineMs: number;
}

export interface PlayerScoreResult {
  playerId: string;
  nickname: string;
  score: number;
  cards: Card[];
  isWinner: boolean;
  isCaller: boolean;
}

export interface MatchResults {
  winners: string[];
  players: PlayerScoreResult[];
  callerId: string | null;
  outcome?: 'NORMAL' | 'FORFEIT' | 'NO_WINNER';
}

export type PendingPowerState =
  | { stage: 'SELECT_TARGET'; powerType: 'JACK' | 'QUEEN' | 'KING' }
  | { stage: 'KING_DECISION'; powerType: 'KING'; targetPlayerId: string; targetSlotIndex: number };

/** Completed public moves only. Never include a draw, inspection or card ID. */
export type TableMove = { actor: string } & (
  | { kind: 'jack' | 'queen' | 'kingSkip' | 'discard' | 'call' | 'burst' | 'miss' | 'transfer' }
  | { kind: 'exchange'; slot: number }
  | { kind: 'kingSwap'; slot: number; other: string; otherSlot: number }
);

export interface ProjectedGameState {
  /** Only on the live update for this action. */
  moveCue?: TableMove;
  /** Public activation only. Target, inspection and card stay private. */
  powerCue?: { actor: string; power: PendingPowerState['powerType'] };
  roomCode: string;
  matchId: number;
  turnId: number;
  stateRevision: number;
  phase: GamePhase;
  serverNowMs: number;
  viewerId: string;
  players: ProjectedPlayer[];
  drawCount: number;
  topDiscard: Card | null;
  myPendingDraw: Card | null;
  myPendingPower: PendingPowerState | null;
  /** Viewer only, while selecting initial peeks. Contains no card values. */
  myInitialPeekSlots?: number[];
  currentTurnPlayerId: string | null;
  peekDeadlineMs: number | null;
  turnDeadlineMs: number | null;
  preDrawLockUntilMs: number | null;
  postActionDeadlineMs: number | null;
  finalBurstDeadlineMs: number | null;
  kabboCallerId: string | null;
  rematchOptIns: string[];
  opportunity: DiscardOpportunity | null;
  pendingTransfer: PendingTransfer | null;
  activeInspections: ActiveInspection[];
  results: MatchResults | null;
}
