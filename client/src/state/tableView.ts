import type {
  ActiveInspection,
  Card,
  ClientAction,
  ProjectedGameState,
  ProjectedPlayer,
} from '@kabbo/shared';
import { filterVisibleInspections, type ClockBounds } from './clockSync';

export interface TableViewClock {
  clockCertain: boolean;
  bounds: ClockBounds | null;
  perfNowMs: number;
  estimatedServerUpperMs: number | null;
  estimatedServerLowerMs: number | null;
  isConnected: boolean;
  bindingGeneration: number;
  isTabHidden?: boolean;
}

export type ActionPolicyResult =
  | { allowed: true }
  | { allowed: false; reason: 'DISCONNECTED' | 'CLOCK_UNCERTAIN' | 'TAB_HIDDEN' | 'ILLEGAL_STATE' };

/**
 * Actions that remain safe during clock uncertainty because they do not depend
 * on hidden/private card faces or expiring local timers.
 * Safe public actions while connected:
 * - BURST_ATTEMPT (independently legal immediate burst; does not wait for unrelated acks)
 * - SET_READY, START_MATCH, OPT_IN_REMATCH, RETURN_TO_LOBBY (room lifecycle)
 * - LEAVE_ROOM (intentional exit, always usable)
 * - DISMISS_INSPECTION (clears an inspection overlay; never consumes a peek or loses a draw)
 */
export const SAFE_PUBLIC_ACTIONS = new Set<ClientAction['type']>([
  'BURST_ATTEMPT',
  'SET_READY',
  'START_MATCH',
  'OPT_IN_REMATCH',
  'RETURN_TO_LOBBY',
  'LEAVE_ROOM',
  'DISMISS_INSPECTION',
]);

export function evaluateActionPolicy(
  state: ProjectedGameState,
  clock: TableViewClock,
  action: ClientAction,
): ActionPolicyResult {
  if (!clock.isConnected) {
    return { allowed: false, reason: 'DISCONNECTED' };
  }

  const requiresCertainty = !SAFE_PUBLIC_ACTIONS.has(action.type);
  if (requiresCertainty) {
    if (clock.isTabHidden) {
      return { allowed: false, reason: 'TAB_HIDDEN' };
    }
    if (!clock.clockCertain) {
      return { allowed: false, reason: 'CLOCK_UNCERTAIN' };
    }
  }

  const isMyTurn = state.currentTurnPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);
  const meHasCards = Boolean(me && !me.abandoned && me.slots.some((s) => s.occupied));
  const transferPending = state.pendingTransfer !== null;

  switch (action.type) {
    case 'INSPECT_INITIAL': {
      const used = state.myInitialPeekSlots ?? [];
      return state.phase === 'INITIAL_PEEK' && me && !me.abandoned && !me.peekDone &&
        used.length < 2 && !used.includes(action.slotIndex) &&
        me.slots.some(s => s.slotIndex === action.slotIndex && s.occupied)
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    }
    case 'PEEK_DONE':
      return state.phase === 'INITIAL_PEEK' && !me?.peekDone
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    case 'DRAW': {
      const lockClear =
        state.preDrawLockUntilMs === null ||
        (clock.estimatedServerLowerMs !== null &&
          clock.estimatedServerLowerMs >= state.preDrawLockUntilMs);
      return !transferPending &&
        isMyTurn &&
        (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
        !state.myPendingDraw &&
        !state.myPendingPower &&
        state.postActionDeadlineMs === null &&
        lockClear
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    }
    case 'DISCARD_DRAWN':
    case 'EXCHANGE_DRAWN':
      return !transferPending && isMyTurn && state.myPendingDraw !== null
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    case 'USE_POWER': {
      const usable =
        state.myPendingDraw !== null &&
        (state.myPendingDraw.rank === 12 ||
          state.myPendingDraw.rank === 13 ||
          (state.myPendingDraw.rank === 11 && meHasCards));
      return !transferPending && isMyTurn && usable
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    }
    case 'POWER_INSPECT': {
      if (!state.myPendingPower || state.myPendingPower.stage !== 'SELECT_TARGET') {
        return { allowed: false, reason: 'ILLEGAL_STATE' };
      }
      const isJack = state.myPendingPower.powerType === 'JACK';
      const targetPlayer = state.players.find((p) => p.id === action.targetPlayerId);
      if (!targetPlayer || targetPlayer.abandoned) {
        return { allowed: false, reason: 'ILLEGAL_STATE' };
      }
      if (isJack && action.targetPlayerId !== state.viewerId) {
        return { allowed: false, reason: 'ILLEGAL_STATE' };
      }
      if (!isJack && action.targetPlayerId === state.viewerId) {
        return { allowed: false, reason: 'ILLEGAL_STATE' };
      }
      return { allowed: true };
    }
    case 'KING_SWAP':
    case 'KING_SKIP':
      return state.myPendingPower?.stage === 'KING_DECISION'
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    case 'TRANSFER_CARD':
      return state.pendingTransfer?.giverId === state.viewerId &&
        state.pendingTransfer.transferId === action.transferId
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    case 'END_TURN':
      return !transferPending &&
        isMyTurn &&
        (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
        state.postActionDeadlineMs !== null &&
        !state.myPendingDraw &&
        !state.myPendingPower
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    case 'CALL_KABBO': {
      const lockClear =
        state.postActionDeadlineMs !== null ||
        state.preDrawLockUntilMs === null ||
        (clock.estimatedServerLowerMs !== null &&
          clock.estimatedServerLowerMs >= state.preDrawLockUntilMs);
      return !transferPending &&
        isMyTurn &&
        state.phase === 'PLAYING' &&
        state.kabboCallerId === null &&
        !state.myPendingDraw &&
        !state.myPendingPower &&
        lockClear
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    }
    case 'BURST_ATTEMPT':
      return meHasCards &&
        state.opportunity &&
        state.opportunity.discardId === action.discardId &&
        (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
        ? { allowed: true }
        : { allowed: false, reason: 'ILLEGAL_STATE' };
    default:
      return { allowed: true };
  }
}

export interface DerivedTableView {
  isMyTurn: boolean;
  me: ProjectedPlayer | undefined;
  meHasCards: boolean;
  transferPending: boolean;
  isTransferGiver: boolean;
  canDraw: boolean;
  canCallKabbo: boolean;
  canEndTurn: boolean;
  canPeekDone: boolean;
  canDiscardDrawn: boolean;
  canUsePower: boolean;
  canKingSkip: boolean;
  isUsablePowerCard: boolean;
  visibleInspections: ActiveInspection[];
  visiblePendingDraw: Card | null;
  gestureScopeKey: string;
  claimedVacancy: { playerId: string; slotIndex: number } | null;
  deadline: { label: string; seconds: number } | null;
  activePlayer: ProjectedPlayer | undefined;
  activeName: string | null;
  peekPending: boolean;
  tableInstruction: { lead: string; support: string };
  heroHint: string | null;
  opponentHint: string | null;
  showDock: boolean;
  turnSecondsLeft: number | null;
}

export function resolveSlotAction(
  state: ProjectedGameState,
  playerId: string,
  slotIndex: number,
  clock: TableViewClock,
): { action: ClientAction; scope: { matchId: number; turnId: number } } | null {
  const isMyTurn = state.currentTurnPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);
  const meHasCards = Boolean(me && !me.abandoned && me.slots.some((s) => s.occupied));
  const scope = { matchId: state.matchId, turnId: state.turnId };

  let candidate: ClientAction | null = null;

  if (state.pendingTransfer) {
    if (state.pendingTransfer.giverId === state.viewerId && playerId === state.viewerId) {
      candidate = {
        type: 'TRANSFER_CARD',
        transferId: state.pendingTransfer.transferId,
        slotIndex,
      };
    } else if (meHasCards && state.opportunity && state.opportunity.status === 'CLAIMED_OPEN') {
      candidate = {
        type: 'BURST_ATTEMPT',
        discardId: state.opportunity.discardId,
        targetPlayerId: playerId,
        slotIndex,
      };
    }
  } else if (state.myPendingPower) {
    if (state.myPendingPower.stage === 'SELECT_TARGET') {
      const isJack = state.myPendingPower.powerType === 'JACK';
      const targetPlayer = state.players.find((p) => p.id === playerId);
      if (
        targetPlayer &&
        !targetPlayer.abandoned &&
        ((isJack && playerId === state.viewerId) || (!isJack && playerId !== state.viewerId))
      ) {
        candidate = {
          type: 'POWER_INSPECT',
          targetPlayerId: playerId,
          slotIndex,
        };
      }
    } else if (state.myPendingPower.stage === 'KING_DECISION' && playerId === state.viewerId) {
      candidate = { type: 'KING_SWAP', ownSlotIndex: slotIndex };
    }
  } else if (state.phase === 'INITIAL_PEEK' && playerId === state.viewerId && !me?.peekDone) {
    candidate = { type: 'INSPECT_INITIAL', slotIndex };
  } else if (isMyTurn && state.myPendingDraw && playerId === state.viewerId) {
    candidate = { type: 'EXCHANGE_DRAWN', slotIndex };
  } else if (
    meHasCards &&
    state.opportunity &&
    (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
  ) {
    candidate = {
      type: 'BURST_ATTEMPT',
      discardId: state.opportunity.discardId,
      targetPlayerId: playerId,
      slotIndex,
    };
  }

  if (!candidate) return null;
  if (!evaluateActionPolicy(state, clock, candidate).allowed) {
    return null;
  }
  return { action: candidate, scope };
}

export function isSlotTargetableForState(
  state: ProjectedGameState,
  playerId: string,
  slotIndex: number,
  claimedVacancy: { playerId: string; slotIndex: number } | null,
  clock: TableViewClock,
): boolean {
  const targetPlayer = state.players.find((p) => p.id === playerId);
  if (!targetPlayer || targetPlayer.abandoned) return false;
  const slot = targetPlayer.slots.find((s) => s.slotIndex === slotIndex);
  const occupied = Boolean(slot?.occupied);
  const isClaimedVacancy =
    claimedVacancy?.playerId === playerId && claimedVacancy?.slotIndex === slotIndex;
  if (!occupied && !isClaimedVacancy) return false;
  return resolveSlotAction(state, playerId, slotIndex, clock) !== null;
}

export function deriveTableView(
  state: ProjectedGameState,
  clock: TableViewClock,
  feedback: string | null,
): DerivedTableView {
  const {
    clockCertain,
    bounds,
    perfNowMs,
    estimatedServerUpperMs,
    estimatedServerLowerMs,
    isConnected,
    bindingGeneration,
    isTabHidden = false,
  } = clock;

  const isMyTurn = state.currentTurnPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);
  const meHasCards = Boolean(me && !me.abandoned && me.slots.some((s) => s.occupied));
  const transferPending = state.pendingTransfer !== null;
  const isTransferGiver = state.pendingTransfer?.giverId === state.viewerId;

  const canDraw = evaluateActionPolicy(state, clock, { type: 'DRAW' }).allowed;
  const canCallKabbo = evaluateActionPolicy(state, clock, { type: 'CALL_KABBO' }).allowed;
  const canEndTurn = evaluateActionPolicy(state, clock, { type: 'END_TURN' }).allowed;
  const canPeekDone = evaluateActionPolicy(state, clock, { type: 'PEEK_DONE' }).allowed;
  const canDiscardDrawn = evaluateActionPolicy(state, clock, { type: 'DISCARD_DRAWN' }).allowed;
  const canUsePower = evaluateActionPolicy(state, clock, { type: 'USE_POWER' }).allowed;
  const canKingSkip = evaluateActionPolicy(state, clock, { type: 'KING_SKIP' }).allowed;

  const isUsablePowerCard =
    state.myPendingDraw !== null &&
    (state.myPendingDraw.rank === 12 ||
      state.myPendingDraw.rank === 13 ||
      (state.myPendingDraw.rank === 11 && meHasCards));

  const visibleInspections = filterVisibleInspections(
    state.activeInspections,
    bounds,
    perfNowMs,
    clockCertain && !isTabHidden,
  );
  const visiblePendingDraw = clockCertain && !isTabHidden ? state.myPendingDraw : null;

  const gestureMode = (() => {
    if (state.pendingTransfer?.giverId === state.viewerId) {
      return `M${state.matchId}:TRANSFER:${state.pendingTransfer.transferId}`;
    }
    if (transferPending && state.opportunity?.status !== 'CLAIMED_OPEN') {
      return `M${state.matchId}:NONE`;
    }
    if (state.myPendingPower) {
      return `M${state.matchId}:POWER:${state.turnId}:${state.myPendingPower.stage}`;
    }
    if (state.phase === 'INITIAL_PEEK' && !me?.peekDone) {
      return `M${state.matchId}:PEEK`;
    }
    if (isMyTurn && state.myPendingDraw) {
      return `M${state.matchId}:EXCHANGE:${state.turnId}`;
    }
    if (
      meHasCards &&
      state.opportunity &&
      (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
    ) {
      return `M${state.matchId}:BURST:${state.opportunity.discardId}`;
    }
    return `M${state.matchId}:NONE`;
  })();
  const gestureScopeKey = `${isConnected}:${bindingGeneration}:${clockCertain}:${isTabHidden}:${gestureMode}`;

  const claimedVacancy =
    meHasCards &&
    state.pendingTransfer &&
    state.opportunity?.status === 'CLAIMED_OPEN' &&
    !isTransferGiver
      ? {
          playerId: state.pendingTransfer.receiverId,
          slotIndex: state.pendingTransfer.targetSlotIndex,
        }
      : null;

  const preDrawLocked =
    state.preDrawLockUntilMs !== null &&
    (estimatedServerLowerMs === null || estimatedServerLowerMs < state.preDrawLockUntilMs);

  const deadline = (() => {
    if (estimatedServerUpperMs === null) return null;
    const calc = (deadlineMs: number, label: string) => {
      const seconds = Math.max(0, Math.ceil((deadlineMs - estimatedServerUpperMs) / 1000));
      return { label, seconds };
    };
    if (state.pendingTransfer) return calc(state.pendingTransfer.deadlineMs, 'Transfer');
    if (state.phase === 'INITIAL_PEEK' && state.peekDeadlineMs !== null) {
      return calc(state.peekDeadlineMs, 'Peek');
    }
    if (state.phase === 'FINAL_BURST_WAIT' && state.finalBurstDeadlineMs !== null) {
      return calc(state.finalBurstDeadlineMs, 'Final burst');
    }
    if (preDrawLocked && state.preDrawLockUntilMs !== null) {
      return calc(state.preDrawLockUntilMs, 'Lock');
    }
    if (state.postActionDeadlineMs !== null) {
      return calc(state.postActionDeadlineMs, 'Decide');
    }
    return null;
  })();

  const activePlayer = state.players.find((p) => p.id === state.currentTurnPlayerId);
  const activeName = activePlayer?.nickname ?? null;
  const peekPending = state.phase === 'INITIAL_PEEK' && !me?.peekDone;
  const transferReceiver = state.players.find(
    (p) => p.id === state.pendingTransfer?.receiverId,
  );

  const tableInstruction = (() => {
    if (!isConnected) return { lead: 'Reconnecting…', support: 'Keep this tab open to reclaim your seat.' };
    if (!clockCertain) return { lead: 'Waiting for sync', support: 'Private cards stay hidden until the clock is ready.' };
    if (transferPending && !isTransferGiver) {
      return { lead: 'Transfer pending', support: 'Waiting for the card transfer.' };
    }
    if (isTransferGiver) {
      return {
        lead: `Give one card to ${transferReceiver?.nickname ?? 'the claimant'}.`,
        support: 'Tap a card in your hand.',
      };
    }
    if (state.phase === 'FINAL_BURST_WAIT') {
      return {
        lead: 'Last chance to burst.',
        support: 'Watch the top discard until the final card is claimed.',
      };
    }
    if (peekPending) {
      const count = state.myInitialPeekSlots?.length ?? 0;
      if (count >= 2) return { lead: 'Both peeks used.', support: 'Remember your cards, then tap Peek done.' };
      if (count === 1) return { lead: 'One peek left.', support: 'Pick a different card or tap Peek done.' };
      return {
        lead: 'Peek at two of your cards.',
        support: 'Tap up to two face-down cards, then choose Peek done.',
      };
    }
    if (state.myPendingPower) {
      if (state.myPendingPower.stage === 'KING_DECISION') {
        return {
          lead: 'King swap',
          support: 'Tap one of your cards to swap, or skip',
        };
      }
      return {
        lead: state.myPendingPower.powerType === 'JACK' ? 'Jack power'
          : state.myPendingPower.powerType === 'QUEEN' ? 'Queen power' : 'King power',
        support: state.myPendingPower.powerType === 'JACK' ? 'Tap one of your cards to peek privately.'
          : state.myPendingPower.powerType === 'QUEEN' ? 'Tap an opponent’s card to peek privately.'
          : 'Peek at an opponent’s card, then swap it with yours or skip.',
      };
    }
    if (visiblePendingDraw && isUsablePowerCard) {
      const rank = visiblePendingDraw.rank;
      return {
        lead: rank === 11 ? 'Jack power available' : rank === 12 ? 'Queen power available' : 'King power available',
        support: rank === 11 ? 'Use power to peek at your own card.'
          : rank === 12 ? 'Use power to peek at an opponent’s card.'
          : 'Use power to peek at an opponent’s card, then swap or skip.',
      };
    }
    if (visiblePendingDraw) {
      return {
        lead: 'Your move',
        support: 'Tap a card to swap',
      };
    }
    if (canDraw) {
      return { lead: 'Draw a card.', support: 'The deck is ready.' };
    }
    if (canEndTurn) {
      return { lead: 'Your move is done.', support: canCallKabbo ? 'End your turn, or call Kabbo.' : 'End your turn to continue.' };
    }
    if (state.phase === 'INITIAL_PEEK') {
      return { lead: 'Getting ready…', support: 'The other players are finishing their peeks.' };
    }
    if (activePlayer?.isBot) {
      const discarded = state.postActionDeadlineMs !== null;
      return {
        lead: discarded ? activeName + ' played a card.' : activeName + ' is thinking…',
        support:
          state.opportunity?.status === 'UNCLAIMED'
            ? 'Tap a matching card to burst.'
            : 'Watch the discard pile for a match.',
      };
    }
    if (activeName) {
      return {
        lead: `Waiting for ${activeName}.`,
        support: 'Tap a matching card when a burst opens.',
      };
    }
    return { lead: 'Watch the table.', support: 'Tap a matching card when a burst opens.' };
  })();

  const powerHint = state.myPendingPower
    ? state.myPendingPower.stage === 'SELECT_TARGET'
      ? state.myPendingPower.powerType === 'JACK'
        ? 'JACK · Look at one of your cards.'
        : `${state.myPendingPower.powerType} · Choose an opponent's card.`
      : 'KING · Swap it with one of yours, or skip.'
    : null;
  const heroHint =
    powerHint &&
    (state.myPendingPower?.powerType === 'JACK' ||
      state.myPendingPower?.stage === 'KING_DECISION')
      ? powerHint
      : null;
  const opponentHint =
    powerHint &&
    state.myPendingPower?.powerType !== 'JACK' &&
    state.myPendingPower?.stage === 'SELECT_TARGET'
      ? powerHint
      : null;

  const showDock =
    peekPending ||
    Boolean(visiblePendingDraw && !transferPending) ||
    state.myPendingPower?.stage === 'KING_DECISION' ||
    canEndTurn ||
    canCallKabbo ||
    visibleInspections.length > 0 ||
    Boolean(feedback);

  const turnSecondsLeft =
    state.turnDeadlineMs !== null && estimatedServerUpperMs !== null
      ? Math.max(0, Math.ceil((state.turnDeadlineMs - estimatedServerUpperMs) / 1000))
      : null;

  return {
    isMyTurn,
    me,
    meHasCards,
    transferPending,
    isTransferGiver,
    canDraw,
    canCallKabbo,
    canEndTurn,
    canPeekDone,
    canDiscardDrawn,
    canUsePower,
    canKingSkip,
    isUsablePowerCard,
    visibleInspections,
    visiblePendingDraw,
    gestureScopeKey,
    claimedVacancy,
    deadline,
    activePlayer,
    activeName,
    peekPending,
    tableInstruction,
    heroHint,
    opponentHint,
    showDock,
    turnSecondsLeft,
  };
}
