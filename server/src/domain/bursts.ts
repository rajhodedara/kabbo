import { shuffleDeck } from './cards.js';
import type { InternalGameState, Transition } from './model.js';

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

function dealPenaltyCard(
  state: InternalGameState,
  playerId: string,
  randomInt: (upper: number) => number,
): { state: InternalGameState; penaltyDealt: boolean } {
  let drawPile = state.drawPile;
  let discardPile = state.discardPile;

  if (drawPile.length === 0) {
    if (discardPile.length <= 1) {
      return { state, penaltyDealt: false };
    }
    const physicalTop = discardPile[discardPile.length - 1]!;
    const recyclable = discardPile.slice(0, -1);
    drawPile = shuffleDeck(recyclable, randomInt);
    discardPile = [physicalTop];
  }

  const penaltyCard = drawPile[drawPile.length - 1]!;
  const nextDrawPile = drawPile.slice(0, -1);

  const nextPlayers = state.players.map((p) => {
    if (p.id !== playerId) return p;
    const maxSlot = p.slots.reduce((m, s) => Math.max(m, s.slotIndex), 3);
    return {
      ...p,
      slots: [...p.slots, { slotIndex: maxSlot + 1, card: penaltyCard }],
    };
  });

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      drawPile: nextDrawPile,
      discardPile,
      players: nextPlayers,
    },
    penaltyDealt: true,
  };
}

export function handleBurstAttempt(
  state: InternalGameState,
  playerId: string,
  discardId: string,
  targetPlayerId: string,
  slotIndex: number,
  at: number,
  randomInt: (upper: number) => number,
  randomId: () => string,
): Transition {
  if (
    state.phase !== 'PLAYING' &&
    state.phase !== 'FINAL_ROUND' &&
    state.phase !== 'FINAL_BURST_WAIT'
  ) {
    return reject(state, 'INVALID_PHASE');
  }

  const actor = state.players.find((p) => p.id === playerId);
  if (!actor || actor.abandoned) return reject(state, 'UNAUTHORIZED');
  const actorHasCards = actor.slots.some((s) => s.card !== null);
  if (!actorHasCards) return reject(state, 'ZERO_CARDS');

  const opp = state.opportunity;
  if (!opp) return reject(state, 'EXPIRED_OPPORTUNITY');
  if (opp.discardId !== discardId) return reject(state, 'WRONG_DISCARD_ID');
  if (opp.status === 'EXPIRED') return reject(state, 'EXPIRED_OPPORTUNITY');

  const targetPlayer = state.players.find((p) => p.id === targetPlayerId);
  if (!targetPlayer || targetPlayer.abandoned) return reject(state, 'INVALID_SLOT');
  const targetSlot = targetPlayer.slots.find((s) => s.slotIndex === slotIndex);
  if (!targetSlot) return reject(state, 'INVALID_SLOT');

  if (opp.status === 'CLAIMED_OPEN') {
    const { state: afterPenalty, penaltyDealt } = dealPenaltyCard(state, playerId, randomInt);
    return {
      state: afterPenalty,
      accepted: true,
      reason: 'LATE',
      events: [],
      penaltyDealt,
    };
  }

  // A departure can create a new discard while an older gift is still owed.
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');

  // UNCLAIMED: target slot must be occupied
  if (!targetSlot.card) return reject(state, 'INVALID_SLOT');

  // Rank-only match
  if (targetSlot.card.rank !== opp.card.rank) {
    const { state: afterPenalty, penaltyDealt } = dealPenaltyCard(state, playerId, randomInt);
    return {
      state: afterPenalty,
      accepted: true,
      reason: 'MISMATCH',
      events: [],
      penaltyDealt,
    };
  }

  // Success on UNCLAIMED!
  const burstCard = targetSlot.card;
  const nextPlayers = state.players.map((p) =>
    p.id === targetPlayerId
      ? {
          ...p,
          slots: p.slots.map((s) =>
            s.slotIndex === slotIndex ? { ...s, card: null } : s,
          ),
        }
      : p,
  );

  const baseNext: InternalGameState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    players: nextPlayers,
    discardPile: [...state.discardPile, burstCard],
    opportunity: {
      ...opp,
      status: 'CLAIMED_OPEN',
    },
  };

  // Own-card burst: leave hole, no transfer
  if (targetPlayerId === playerId) {
    return { state: baseNext, accepted: true, reason: 'OK', events: [] };
  }

  // Opponent-card burst: mandatory transfer
  const actorOccupied = baseNext.players
    .find((p) => p.id === playerId)!
    .slots.filter((s) => s.card !== null);

  if (actorOccupied.length === 1) {
    // Auto-transfer immediately if giver has 1 card
    const onlySlot = actorOccupied[0]!;
    const transferredCard = onlySlot.card!;
    const afterAuto: InternalGameState = {
      ...baseNext,
      players: baseNext.players.map((p) => {
        if (p.id === playerId) {
          return {
            ...p,
            slots: p.slots.map((s) =>
              s.slotIndex === onlySlot.slotIndex ? { ...s, card: null } : s,
            ),
          };
        }
        if (p.id === targetPlayerId) {
          return {
            ...p,
            slots: p.slots.map((s) =>
              s.slotIndex === slotIndex ? { ...s, card: transferredCard } : s,
            ),
          };
        }
        return p;
      }),
    };
    return { state: afterAuto, accepted: true, reason: 'OK', events: [] };
  }

  // Pause turn and post-action budgets; start 10s transfer deadline
  return {
    state: {
      ...baseNext,
      pendingTransfer: {
        transferId: randomId(),
        giverId: playerId,
        receiverId: targetPlayerId,
        targetSlotIndex: slotIndex,
        deadlineMs: at + state.config.transferDurationMs,
        pausedAtMs: at,
      },
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}
