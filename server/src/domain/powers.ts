import type { InternalGameState, Transition } from './model.js';

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

function isPlayPhase(phase: InternalGameState['phase']): boolean {
  return phase === 'PLAYING' || phase === 'FINAL_ROUND';
}

export function completePowerDiscard(
  state: InternalGameState,
  at: number,
  discardId: string,
): InternalGameState {
  const powerCard = state.pendingPower!.card;
  const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
  const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);

  return {
    ...state,
    stateRevision: state.stateRevision + 1,
    pendingPower: null,
    discardPile: [...state.discardPile, powerCard],
    preDrawLockUntilMs: at + state.config.preDrawLockDurationMs,
    postActionDeadlineMs: postDeadline,
    lastTurnProducedDiscard: true,
    opportunity: {
      discardId,
      status: 'UNCLAIMED',
      card: { suit: powerCard.suit, rank: powerCard.rank },
    },
  };
}

export function handleUsePower(
  state: InternalGameState,
  playerId: string,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  if (state.currentTurnPlayerId !== playerId) return reject(state, 'NOT_YOUR_TURN');
  if (state.pendingPower !== null || state.postActionDeadlineMs !== null) {
    return reject(state, 'UNRESOLVED_ACTION');
  }
  if (!state.pendingDraw || state.pendingDraw.playerId !== playerId) {
    return reject(state, 'NO_PENDING_DRAW');
  }

  const card = state.pendingDraw.card;
  let powerType: 'JACK' | 'QUEEN' | 'KING';
  if (card.rank === 11) powerType = 'JACK';
  else if (card.rank === 12) powerType = 'QUEEN';
  else if (card.rank === 13) powerType = 'KING';
  else return reject(state, 'NOT_A_POWER_CARD');

  const actor = state.players.find((p) => p.id === playerId)!;
  if (powerType === 'JACK') {
    const hasOwn = actor.slots.some((s) => s.card !== null);
    if (!hasOwn) return reject(state, 'ZERO_CARDS');
  } else {
    const hasOpponentCard = state.players.some(
      (p) => p.id !== playerId && !p.abandoned && p.slots.some((s) => s.card !== null),
    );
    if (!hasOpponentCard) {
      // No valid target: discard normally without inspection
      const turnEnd = state.turnDeadlineMs ?? at + state.config.turnDurationMs;
      const postDeadline = Math.min(turnEnd, at + state.config.postActionDurationMs);
      return {
        state: {
          ...state,
          stateRevision: state.stateRevision + 1,
          pendingDraw: null,
          discardPile: [...state.discardPile, card],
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
  }

  return {
    state: {
      ...state,
      stateRevision: state.stateRevision + 1,
      pendingDraw: null,
      pendingPower: {
        playerId,
        card,
        powerType,
        stage: 'SELECT_TARGET',
      },
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handlePowerInspect(
  state: InternalGameState,
  playerId: string,
  targetPlayerId: string,
  slotIndex: number,
  inspectionId: string,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  const pp = state.pendingPower;
  if (!pp || pp.playerId !== playerId || pp.stage !== 'SELECT_TARGET') {
    return reject(state, 'NO_PENDING_POWER');
  }

  if (pp.powerType === 'JACK' && targetPlayerId !== playerId) {
    return reject(state, 'INVALID_POWER_TARGET');
  }
  if ((pp.powerType === 'QUEEN' || pp.powerType === 'KING') && targetPlayerId === playerId) {
    return reject(state, 'INVALID_POWER_TARGET');
  }

  const targetPlayer = state.players.find((p) => p.id === targetPlayerId);
  if (!targetPlayer || targetPlayer.abandoned) return reject(state, 'INVALID_POWER_TARGET');
  const targetSlot = targetPlayer.slots.find((s) => s.slotIndex === slotIndex);
  if (!targetSlot || !targetSlot.card) return reject(state, 'INVALID_POWER_TARGET');

  const expiresAtMs = at + state.config.inspectionDurationMs;
  const newInspection = {
    inspectionId,
    viewerId: playerId,
    card: { suit: targetSlot.card.suit, rank: targetSlot.card.rank },
    source: pp.powerType,
    targetPlayerId,
    slotIndex,
    expiresAtMs,
  };

  if (pp.powerType === 'KING') {
    return {
      state: {
        ...state,
        stateRevision: state.stateRevision + 1,
        activeInspections: [...state.activeInspections, newInspection],
        pendingPower: {
          ...pp,
          powerType: 'KING',
          stage: 'KING_DECISION',
          targetPlayerId,
          targetSlotIndex: slotIndex,
          inspectedCardId: targetSlot.card.id,
        },
      },
      accepted: true,
      reason: 'OK',
      events: [],
    };
  }

  // Jack / Queen complete immediately with public discard
  const completed = completePowerDiscard(state, at, discardId);
  return {
    state: {
      ...completed,
      activeInspections: [...completed.activeInspections, newInspection],
    },
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleKingSwap(
  state: InternalGameState,
  playerId: string,
  ownSlotIndex: number,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  const pp = state.pendingPower;
  if (!pp || pp.playerId !== playerId || pp.powerType !== 'KING' || pp.stage !== 'KING_DECISION') {
    return reject(state, 'NO_PENDING_POWER');
  }

  const actor = state.players.find((p) => p.id === playerId);
  const ownSlot = actor?.slots.find((s) => s.slotIndex === ownSlotIndex);
  if (!actor || !ownSlot || !ownSlot.card) return reject(state, 'ZERO_CARDS');

  const targetPlayer = state.players.find((p) => p.id === pp.targetPlayerId);
  const targetSlot = targetPlayer?.slots.find((s) => s.slotIndex === pp.targetSlotIndex);
  if (
    !targetPlayer ||
    targetPlayer.abandoned ||
    !targetSlot ||
    !targetSlot.card ||
    targetSlot.card.id !== pp.inspectedCardId
  ) {
    return reject(state, 'POWER_TARGET_INVALIDATED');
  }

  const ownCard = ownSlot.card;
  const targetCard = targetSlot.card;

  const swappedPlayers = state.players.map((p) => {
    if (p.id === playerId) {
      return {
        ...p,
        slots: p.slots.map((s) =>
          s.slotIndex === ownSlotIndex ? { ...s, card: targetCard } : s,
        ),
      };
    }
    if (p.id === pp.targetPlayerId) {
      return {
        ...p,
        slots: p.slots.map((s) =>
          s.slotIndex === pp.targetSlotIndex ? { ...s, card: ownCard } : s,
        ),
      };
    }
    return p;
  });

  // Neither slot still contains the inspected card after the exchange.
  const activeInspections = state.activeInspections.filter(i =>
    !(i.targetPlayerId === playerId && i.slotIndex === ownSlotIndex) &&
    !(i.targetPlayerId === pp.targetPlayerId && i.slotIndex === pp.targetSlotIndex));
  const completed = completePowerDiscard({ ...state, players: swappedPlayers, activeInspections }, at, discardId);
  return {
    state: completed,
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function handleKingSkip(
  state: InternalGameState,
  playerId: string,
  at: number,
  discardId: string,
): Transition {
  if (state.pendingTransfer !== null) return reject(state, 'TRANSFER_PENDING');
  if (!isPlayPhase(state.phase)) return reject(state, 'INVALID_PHASE');
  const pp = state.pendingPower;
  if (!pp || pp.playerId !== playerId || pp.powerType !== 'KING' || pp.stage !== 'KING_DECISION') {
    return reject(state, 'NO_PENDING_POWER');
  }

  return {
    state: completePowerDiscard(state, at, discardId),
    accepted: true,
    reason: 'OK',
    events: [],
  };
}
