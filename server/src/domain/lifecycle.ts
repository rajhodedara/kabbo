import { shuffleDeck } from './cards.js';
import type { InternalCard, InternalGameState, Transition } from './model.js';
import { advanceTurn } from './turns.js';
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

  const nextPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          connected,
          graceDeadlineMs:
            !connected && state.phase !== 'LOBBY' && state.phase !== 'ENDED' && !p.abandoned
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
          .filter((p) => !p.abandoned && p.connected)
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
    activeInspections: next.activeInspections.filter((i) => !departedSet.has(i.viewerId)),
    finalRoundRemainingIds: next.finalRoundRemainingIds.filter((id) => !departedSet.has(id)),
  };

  if (next.phase === 'LOBBY') {
    return next;
  }

  const survivors = next.players.filter((p) => !p.abandoned);
  if (survivors.length === 0) {
    return {
      ...next,
      phase: 'ENDED',
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: null,
      results: {
        winners: [],
        players: [],
        callerId: next.kabboCallerId,
        outcome: 'NO_WINNER',
      },
    };
  }
  if (survivors.length === 1 && next.phase !== 'ENDED') {
    const winner = survivors[0]!;
    return {
      ...next,
      phase: 'ENDED',
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: null,
      results: {
        winners: [winner.id],
        players: [
          {
            playerId: winner.id,
            nickname: winner.nickname,
            score: 0,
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

  if (next.currentTurnPlayerId && departedSet.has(next.currentTurnPlayerId)) {
    next = advanceTurn(next, at);
  }

  return next;
}

export function handleOptInRematch(
  state: InternalGameState,
  playerId: string,
): Transition {
  if (state.phase !== 'ENDED') return reject(state, 'INVALID_PHASE');
  const player = state.players.find((p) => p.id === playerId && !p.abandoned);
  if (!player) return reject(state, 'UNAUTHORIZED');
  if (state.rematchOptIns.includes(playerId)) {
    return { state, accepted: true, reason: 'OK', events: [] };
  }
  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      rematchOptIns: [...state.rematchOptIns, playerId],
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
