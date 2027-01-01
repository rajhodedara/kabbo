import { shuffleDeck } from './cards.js';
import type { InternalCard, InternalGameState, Transition } from './model.js';
import { completePowerDiscard } from './powers.js';
import { scoreHand } from './scoring.js';
import {
  advanceTurn,
  endMatch,
  forceDiscardPendingDraw,
  forceTimeoutDrawAndDiscard,
} from './turns.js';
import { settleTransferTimeout } from './transfer.js';

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

export function handleSetConnected(
  state: InternalGameState,
  playerId: string,
  connected: boolean,
  at: number,
): Transition {
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return reject(state, 'UNAUTHORIZED');

  let nextTurnDeadline = state.turnDeadlineMs;
  let nextPostDeadline = state.postActionDeadlineMs;
  let nextPendingTransfer = state.pendingTransfer;

  if (!connected && state.phase !== 'LOBBY' && state.phase !== 'ENDED' && !player.abandoned) {
    if (state.currentTurnPlayerId === playerId) {
      const cap = state.config.disconnectedTurnDurationMs;
      if (state.pendingTransfer) {
        const pausedAt = state.pendingTransfer.pausedAtMs;
        if (nextTurnDeadline !== null) {
          const rem = Math.max(0, nextTurnDeadline - pausedAt);
          nextTurnDeadline = pausedAt + Math.min(rem, cap);
        }
        if (nextPostDeadline !== null) {
          const rem = Math.max(0, nextPostDeadline - pausedAt);
          nextPostDeadline = pausedAt + Math.min(rem, cap);
        }
      } else {
        if (nextTurnDeadline !== null) {
          const rem = Math.max(0, nextTurnDeadline - at);
          nextTurnDeadline = at + Math.min(rem, cap);
        }
        if (nextPostDeadline !== null) {
          const rem = Math.max(0, nextPostDeadline - at);
          nextPostDeadline = at + Math.min(rem, cap);
        }
      }
    }
  }

  const needsHostElection =
    connected &&
    !player.abandoned &&
    !state.players.some((p) => p.isHost && !p.abandoned);

  const nextPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          connected,
          ...(needsHostElection ? { isHost: true } : {}),
          graceDeadlineMs:
            !connected && !p.abandoned
              ? at + state.config.reconnectGraceDurationMs
              : null,
        }
      : p,
  );

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      players: nextPlayers,
      turnDeadlineMs: nextTurnDeadline,
      postActionDeadlineMs: nextPostDeadline,
      pendingTransfer: nextPendingTransfer,
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function abandonPlayers(
  state: InternalGameState,
  departedIds: readonly string[],
  at: number,
  randomInt: (upper: number) => number,
): InternalGameState {
  if (departedIds.length === 0) return state;
  const departedSet = new Set(departedIds);

  let next = state;
  // Settle pending transfer if either endpoint departed
  if (
    next.pendingTransfer &&
    (departedSet.has(next.pendingTransfer.giverId) ||
      departedSet.has(next.pendingTransfer.receiverId))
  ) {
    next = settleTransferTimeout(
      { ...next, pendingTransfer: { ...next.pendingTransfer, deadlineMs: at } },
      at,
      randomInt,
    );
  }

  let drawExhausted = false;
  // Settle active turn obligations for departing active player using timeout rules
  if (
    next.phase !== 'ENDED' &&
    next.phase !== 'LOBBY' &&
    next.currentTurnPlayerId &&
    departedSet.has(next.currentTurnPlayerId)
  ) {
    if (next.pendingDraw && departedSet.has(next.pendingDraw.playerId)) {
      next = forceDiscardPendingDraw(
        next,
        next.pendingDraw.playerId,
        at,
        `disc-${next.stateRevision + 1}`,
      );
    } else if (next.pendingPower && departedSet.has(next.pendingPower.playerId)) {
      next = completePowerDiscard(next, at, `disc-${next.stateRevision + 1}`);
    } else if (
      (next.phase === 'PLAYING' || next.phase === 'FINAL_ROUND') &&
      next.pendingDraw === null &&
      next.pendingPower === null &&
      next.postActionDeadlineMs === null
    ) {
      const discarded = forceTimeoutDrawAndDiscard(next, next.currentTurnPlayerId, at, randomInt);
      if (discarded) next = discarded;
      else drawExhausted = true;
    }
  }

  const returnedCards: InternalCard[] = [];
  if (next.pendingDraw && departedSet.has(next.pendingDraw.playerId)) {
    returnedCards.push(next.pendingDraw.card);
    next = { ...next, pendingDraw: null };
  }
  if (next.pendingPower && departedSet.has(next.pendingPower.playerId)) {
    returnedCards.push(next.pendingPower.card);
    next = { ...next, pendingPower: null };
  }

  const nextPlayers = next.players.map((p) => {
    if (!departedSet.has(p.id)) return p;
    for (const sl of p.slots) {
      if (sl.card) returnedCards.push(sl.card);
    }
    return {
      ...p,
      abandoned: true,
      connected: false,
      graceDeadlineMs: null,
      isHost: false,
      slots: p.slots.map((sl) => ({ ...sl, card: null })),
    };
  });

  // Host migration: earliest-joined connected survivor
  const hasHost = nextPlayers.some((p) => p.isHost && !p.abandoned);
  const migratedPlayers = hasHost
    ? nextPlayers
    : (() => {
        const candidate = [...nextPlayers]
          .filter((p) => !p.abandoned && p.connected && !p.isBot)
          .sort((a, b) => a.joinedOrder - b.joinedOrder)[0];
        if (!candidate) return nextPlayers;
        return nextPlayers.map((p) =>
          p.id === candidate.id ? { ...p, isHost: true } : p,
        );
      })();

  const nextDrawPile =
    returnedCards.length > 0
      ? shuffleDeck([...next.drawPile, ...returnedCards], randomInt)
      : next.drawPile;

  next = {
    ...next,
    stateRevision: next.stateRevision + 1,
    players: migratedPlayers,
    drawPile: nextDrawPile,
    activeInspections: next.activeInspections.filter(
      (i) => !departedSet.has(i.viewerId) && !departedSet.has(i.targetPlayerId),
    ),
    finalRoundRemainingIds: next.finalRoundRemainingIds.filter((id) => !departedSet.has(id)),
    rematchOptIns: next.rematchOptIns.filter((id) => !departedSet.has(id)),
  };

  if (next.phase === 'LOBBY') {
    const remaining = next.players
      .filter((p) => !departedSet.has(p.id))
      .map((p, idx) => ({ ...p, joinedOrder: idx }));
    return {
      ...next,
      players: remaining,
    };
  }
  if (next.phase === 'ENDED') {
    return next;
  }

  // Auto-skip surviving player's power if target departed or no valid target remains
  if (next.pendingPower) {
    const pp = next.pendingPower;
    if (pp.stage === 'KING_DECISION' && pp.targetPlayerId && departedSet.has(pp.targetPlayerId)) {
      next = completePowerDiscard(next, at, `disc-${next.stateRevision + 1}`);
    } else if (pp.stage === 'SELECT_TARGET') {
      const actor = next.players.find((p) => p.id === pp.playerId);
      const hasValidTarget =
        pp.powerType === 'JACK'
          ? Boolean(actor?.slots.some((s) => s.card !== null))
          : next.players.some(
              (p) => p.id !== pp.playerId && !p.abandoned && p.slots.some((s) => s.card !== null),
            );
      if (!hasValidTarget) {
        next = completePowerDiscard(next, at, `disc-${next.stateRevision + 1}`);
      }
    }
  }

  const survivors = next.players.filter((p) => !p.abandoned);
  if (survivors.length === 0) {
    const extraReturned: InternalCard[] = [];
    if (next.pendingDraw) extraReturned.push(next.pendingDraw.card);
    if (next.pendingPower) extraReturned.push(next.pendingPower.card);
    const finalDrawPile =
      extraReturned.length > 0
        ? shuffleDeck([...next.drawPile, ...extraReturned], randomInt)
        : next.drawPile;
    return {
      ...next,
      phase: 'ENDED',
      drawPile: finalDrawPile,
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      peekDeadlineMs: null,
      preDrawLockUntilMs: null,
      finalBurstDeadlineMs: null,
      pendingDraw: null,
      pendingPower: null,
      activeInspections: [],
      opportunity: next.opportunity ? { ...next.opportunity, status: 'EXPIRED' } : null,
      results: {
        winners: [],
        players: [],
        callerId: next.kabboCallerId,
        outcome: 'NO_WINNER',
      },
    };
  }
  if (survivors.length === 1) {
    const winner = survivors[0]!;
    const extraReturned: InternalCard[] = [];
    if (next.pendingDraw) extraReturned.push(next.pendingDraw.card);
    if (next.pendingPower) extraReturned.push(next.pendingPower.card);
    const finalDrawPile =
      extraReturned.length > 0
        ? shuffleDeck([...next.drawPile, ...extraReturned], randomInt)
        : next.drawPile;
    return {
      ...next,
      phase: 'ENDED',
      drawPile: finalDrawPile,
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      peekDeadlineMs: null,
      preDrawLockUntilMs: null,
      finalBurstDeadlineMs: null,
      pendingDraw: null,
      pendingPower: null,
      activeInspections: [],
      opportunity: next.opportunity ? { ...next.opportunity, status: 'EXPIRED' } : null,
      results: {
        winners: [winner.id],
        players: [
          {
            playerId: winner.id,
            nickname: winner.nickname,
            score: scoreHand(winner.slots),
            cards: winner.slots.filter((s) => s.card !== null).map((s) => ({
              suit: s.card!.suit,
              rank: s.card!.rank,
            })),
            isWinner: true,
            isCaller: winner.id === next.kabboCallerId,
          },
        ],
        callerId: next.kabboCallerId,
        outcome: 'FORFEIT',
      },
    };
  }

  if (drawExhausted) {
    if (next.pendingTransfer === null) return endMatch(next);
    return {
      ...next,
      phase: 'FINAL_BURST_WAIT',
      finalRoundRemainingIds: [],
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: null,
      opportunity: next.opportunity ? { ...next.opportunity, status: 'EXPIRED' } : null,
    };
  }

  if (next.phase === 'INITIAL_PEEK' && survivors.every((p) => p.peekDone)) {
    const firstActive = [...survivors].sort((a, b) => a.joinedOrder - b.joinedOrder)[0]!;
    const firstBudget = firstActive.connected
      ? next.config.turnDurationMs
      : next.config.disconnectedTurnDurationMs;
    return {
      ...next,
      phase: 'PLAYING',
      turnId: 1,
      activeInspections: [],
      peekDeadlineMs: null,
      currentTurnPlayerId: firstActive.id,
      turnDeadlineMs: at + firstBudget,
    };
  }

  if (
    next.phase === 'FINAL_BURST_WAIT' &&
    next.finalBurstDeadlineMs === null &&
    next.pendingTransfer === null
  ) {
    return endMatch(next);
  }

  if (
    (next.phase === 'PLAYING' || next.phase === 'FINAL_ROUND') &&
    next.currentTurnPlayerId &&
    departedSet.has(next.currentTurnPlayerId)
  ) {
    next = advanceTurn(next, at);
  }

  return next;
}

export function handleOptInRematch(
  state: InternalGameState,
  playerId: string,
  ready?: boolean,
): Transition {
  if (state.phase !== 'ENDED') return reject(state, 'INVALID_PHASE');
  const player = state.players.find((p) => p.id === playerId && !p.abandoned);
  if (!player) return reject(state, 'UNAUTHORIZED');
  const optedIn = state.rematchOptIns.includes(playerId);
  if (optedIn && (ready === undefined || player.ready === ready)) {
    return { state, accepted: true, reason: 'OK', events: [] };
  }
  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      rematchOptIns: optedIn ? state.rematchOptIns : [...state.rematchOptIns, playerId],
      players: ready === undefined ? state.players : state.players.map((p) =>
        p.id === playerId ? { ...p, ready } : p,
      ),
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleReturnToLobby(
  state: InternalGameState,
  playerId: string,
): Transition {
  if (state.phase !== 'ENDED') return reject(state, 'INVALID_PHASE');
  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      rematchOptIns: state.rematchOptIns.filter((id) => id !== playerId),
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}
