import { shuffleDeck } from './cards.js';
import type { InternalGameState, Transition } from './model.js';
import { computeMatchResults } from './scoring.js';

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

function isPlayPhase(phase: InternalGameState['phase']): boolean {
  return phase === 'PLAYING' || phase === 'FINAL_ROUND';
}

function nextActivePlayerId(state: InternalGameState, currentId: string): string | null {
  const idx = state.players.findIndex((p) => p.id === currentId);
  if (idx === -1) return null;
  for (let offset = 1; offset <= state.players.length; offset++) {
    const candidate = state.players[(idx + offset) % state.players.length]!;
    if (!candidate.abandoned) return candidate.id;
  }
  return null;
}

export function endMatch(state: InternalGameState): InternalGameState {
  const extraReturned = [];
  if (state.pendingDraw) extraReturned.push(state.pendingDraw.card);
  if (state.pendingPower) extraReturned.push(state.pendingPower.card);
  return {
    ...state,
    stateRevision: state.stateRevision + 1,
    phase: 'ENDED',
    // Keep the bot roster atomic even if the host immediately requests a rematch.
    players: state.players.map(p => p.isBot ? { ...p, ready: true } : p),
    rematchOptIns: state.players.filter(p => p.isBot && !p.abandoned).map(p => p.id),
    drawPile: extraReturned.length > 0 ? [...state.drawPile, ...extraReturned] : state.drawPile,
    currentTurnPlayerId: null,
    turnDeadlineMs: null,
    postActionDeadlineMs: null,
    peekDeadlineMs: null,
    preDrawLockUntilMs: null,
    finalBurstDeadlineMs: null,
    pendingDraw: null,
    pendingPower: null,
    activeInspections: [],
    opportunity: state.opportunity ? { ...state.opportunity, status: 'EXPIRED' } : null,
    results: computeMatchResults(state.players, state.kabboCallerId),
  };
}

export function advanceTurn(state: InternalGameState, at: number): InternalGameState {
  if (state.phase === 'FINAL_ROUND') {
    const remaining = state.finalRoundRemainingIds.filter(
      (id) => id !== state.currentTurnPlayerId,
    );
    if (remaining.length === 0) {
      if (state.lastTurnProducedDiscard) {
        return {
          ...state,
          stateRevision: state.stateRevision + 1,
          phase: 'FINAL_BURST_WAIT',
          finalRoundRemainingIds: [],
          currentTurnPlayerId: null,
          turnDeadlineMs: null,
          postActionDeadlineMs: null,
          finalBurstDeadlineMs: at + state.config.finalBurstDurationMs,
        };
      }
      if (state.pendingTransfer !== null) {
        return {
          ...state,
          stateRevision: state.stateRevision + 1,
          phase: 'FINAL_BURST_WAIT',
          finalRoundRemainingIds: [],
          currentTurnPlayerId: null,
          turnDeadlineMs: null,
          postActionDeadlineMs: null,
          finalBurstDeadlineMs: null,
        };
      }
      return endMatch({ ...state, finalRoundRemainingIds: [] });
    }
    const nextId = remaining[0]!;
    const nextPlayer = state.players.find((p) => p.id === nextId);
    const budget = nextPlayer?.connected
      ? state.config.turnDurationMs
      : state.config.disconnectedTurnDurationMs;
    return {
      ...state,
      stateRevision: state.stateRevision + 1,
      turnId: state.turnId + 1,
      finalRoundRemainingIds: remaining,
    currentTurnPlayerId: nextId,
    turnDeadlineMs: at + budget,
    postActionDeadlineMs: null,
    lastTurnProducedDiscard: false,
    ...(state.pendingTransfer
      ? { pendingTransfer: { ...state.pendingTransfer, pausedAtMs: at } }
      : {}),
  };
  }

  const nextId = state.currentTurnPlayerId
    ? nextActivePlayerId(state, state.currentTurnPlayerId)
    : null;
  if (!nextId) return endMatch(state);
  const nextPlayer = state.players.find((p) => p.id === nextId);
  const budget = nextPlayer?.connected
    ? state.config.turnDurationMs
    : state.config.disconnectedTurnDurationMs;

  return {
    ...state,
    stateRevision: state.stateRevision + 1,
    turnId: state.turnId + 1,
    currentTurnPlayerId: nextId,
    turnDeadlineMs: at + budget,
    postActionDeadlineMs: null,
    lastTurnProducedDiscard: false,
    ...(state.pendingTransfer
      ? { pendingTransfer: { ...state.pendingTransfer, pausedAtMs: at } }
      : {}),
  };
}

export function forceDiscardPendingDraw(
  state: InternalGameState,
  playerId: string,
  at: number,
  discardId: string,
): InternalGameState {
  if (!state.pendingDraw || state.pendingDraw.playerId !== playerId) return state;
  const card = state.pendingDraw.card;
  const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
  const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);
  return {
    ...state,
    stateRevision: state.stateRevision + 1,
    discardPile: [...state.discardPile, card],
    pendingDraw: null,
    preDrawLockUntilMs: at + state.config.preDrawLockDurationMs,
    postActionDeadlineMs: postDeadline,
    lastTurnProducedDiscard: true,
    opportunity: {
      discardId,
      status: 'UNCLAIMED',
      card: { suit: card.suit, rank: card.rank },
    },
  };
}

export function forceTimeoutDrawAndDiscard(
  state: InternalGameState,
  playerId: string,
  at: number,
  randomInt: (upper: number) => number,
): InternalGameState | null {
  if (!isPlayPhase(state.phase) || state.currentTurnPlayerId !== playerId) return state;
  let drawPile = state.drawPile;
  let discardPile = state.discardPile;

  if (drawPile.length === 0) {
    if (discardPile.length <= 1) {
      return null;
    }
    const physicalTop = discardPile[discardPile.length - 1]!;
    const recyclable = discardPile.slice(0, -1);
    drawPile = shuffleDeck(recyclable, randomInt);
    discardPile = [physicalTop];
  }

  const drawn = drawPile[drawPile.length - 1]!;
  const nextDrawPile = drawPile.slice(0, -1);
  const nextRev = state.stateRevision + 1;
  const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
  const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);

  return {
    ...state,
    stateRevision: nextRev,
    drawPile: nextDrawPile,
    discardPile: [...discardPile, drawn],
    pendingDraw: null,
    preDrawLockUntilMs: at + state.config.preDrawLockDurationMs,
    postActionDeadlineMs: postDeadline,
    lastTurnProducedDiscard: true,
    opportunity: {
      discardId: `disc-${nextRev}`,
      status: 'UNCLAIMED',
      card: { suit: drawn.suit, rank: drawn.rank },
    },
  };
}

export function handleDraw(
  state: InternalGameState,
  playerId: string,
  at: number,
  randomInt: (upper: number) => number,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingDraw !== null) return reject(state, 'ALREADY_DRAWN');
  if (state.pendingPower !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (state.postActionDeadlineMs !== null) return reject(state, 'ALREADY_DRAWN');
  if (state.preDrawLockUntilMs !== null && at < state.preDrawLockUntilMs) {
    return reject(state, 'PRE_DRAW_LOCKED');
  }

  let drawPile = state.drawPile;
  let discardPile = state.discardPile;

  if (drawPile.length === 0) {
    if (discardPile.length <= 1) {
      return { state: endMatch(state), accepted: true, reason: 'OK', events: [] };
    }
    const physicalTop = discardPile[discardPile.length - 1]!;
    const recyclable = discardPile.slice(0, -1);
    drawPile = shuffleDeck(recyclable, randomInt);
    discardPile = [physicalTop];
  }

  const drawn = drawPile[drawPile.length - 1]!;
  const nextDrawPile = drawPile.slice(0, -1);

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      drawPile: nextDrawPile,
      discardPile,
      pendingDraw: { playerId, card: drawn },
      opportunity: state.opportunity
        ? { ...state.opportunity, status: 'EXPIRED' }
        : null,
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleDiscardDrawn(
  state: InternalGameState,
  playerId: string,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingPower !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (!state.pendingDraw || state.pendingDraw.playerId !== playerId) {
    return reject(state, 'NO_PENDING_DRAW');
  }

  const card = state.pendingDraw.card;
  const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
  const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      discardPile: [...state.discardPile, card],
      pendingDraw: null,
      preDrawLockUntilMs: at + state.config.preDrawLockDurationMs,
      postActionDeadlineMs: postDeadline,
      lastTurnProducedDiscard: true,
      opportunity: {
        discardId,
        status: 'UNCLAIMED',
        card: { suit: card.suit, rank: card.rank },
      },
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleExchangeDrawn(
  state: InternalGameState,
  playerId: string,
  slotIndex: number,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingPower !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (!state.pendingDraw || state.pendingDraw.playerId !== playerId) {
    return reject(state, 'NO_PENDING_DRAW');
  }

  const player = state.players.find((p) => p.id === playerId);
  const slot = player?.slots.find((s) => s.slotIndex === slotIndex);
  if (!player || !slot || !slot.card) return reject(state, 'INVALID_SLOT');

  const outgoing = slot.card;
  const incoming = state.pendingDraw.card;
  const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
  const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      players: state.players.map((p) =>
        p.id === playerId
          ? {
              ...p,
              slots: p.slots.map((s) =>
                s.slotIndex === slotIndex ? { ...s, card: incoming } : s,
              ),
            }
          : p,
      ),
      activeInspections: state.activeInspections.filter(i =>
        i.targetPlayerId !== playerId || i.slotIndex !== slotIndex),
      discardPile: [...state.discardPile, outgoing],
      pendingDraw: null,
      preDrawLockUntilMs: at + state.config.preDrawLockDurationMs,
      postActionDeadlineMs: postDeadline,
      lastTurnProducedDiscard: true,
      opportunity: {
        discardId,
        status: 'UNCLAIMED',
        card: { suit: outgoing.suit, rank: outgoing.rank },
      },
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleEndTurn(
  state: InternalGameState,
  playerId: string,
  at: number,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingDraw !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (state.pendingPower !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (state.postActionDeadlineMs === null) return reject(state, 'UNRESOLVED_ACTION');

  return {
    state: advanceTurn(state, at),
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleCallKabbo(
  state: InternalGameState,
  playerId: string,
  at: number,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (state.phase !== 'PLAYING') return reject(state, 'INVALID_PHASE');
  if (state.kabboCallerId !== null) return reject(state, 'KABBO_ALREADY_CALLED');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingDraw !== null) return reject(state, 'UNRESOLVED_ACTION');
  if (state.pendingPower !== null) return reject(state, 'UNRESOLVED_ACTION');

  const isPostAction = state.postActionDeadlineMs !== null;
  if (!isPostAction && state.preDrawLockUntilMs !== null && at < state.preDrawLockUntilMs) {
    return reject(state, 'PRE_DRAW_LOCKED');
  }

  // Build clockwise order of other active players for FINAL_ROUND
  const idx = state.players.findIndex((p) => p.id === playerId);
  const remaining: string[] = [];
  for (let offset = 1; offset < state.players.length; offset++) {
    const p = state.players[(idx + offset) % state.players.length]!;
    if (!p.abandoned) remaining.push(p.id);
  }

  const nextState: InternalGameState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    phase: 'FINAL_ROUND',
    kabboCallerId: playerId,
    finalRoundRemainingIds: remaining,
  };

  // Pre-draw Kabbo ends caller's turn immediately and closes previous opportunity
  if (!isPostAction) {
    const closedOpp = nextState.opportunity
      ? { ...nextState.opportunity, status: 'EXPIRED' as const }
      : null;
    return {
      state: advanceTurn({ ...nextState, opportunity: closedOpp }, at),
      accepted: true,
      reason: 'OK',
      events: [],
    };
  }

  return {
    state: nextState,
    accepted: true,
    reason: 'OK',
    events: [],
  };
}
