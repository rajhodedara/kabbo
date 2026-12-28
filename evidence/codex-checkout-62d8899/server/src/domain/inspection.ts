import type { InternalGameState, Transition } from './model.js';

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

export function handleInspectInitial(
  state: InternalGameState,
  playerId: string,
  slotIndex: number,
  inspectionId: string,
  at: number,
): Transition {
  if (state.phase !== 'INITIAL_PEEK') return reject(state, 'INVALID_PHASE');
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.abandoned) return reject(state, 'UNAUTHORIZED');
  if (player.peekDone) return reject(state, 'PEEK_ALREADY_DONE');
  if (player.initialPeeksUsed >= 2) return reject(state, 'PEEK_LIMIT_REACHED');
  if (player.inspectedInitialSlots.includes(slotIndex)) {
    return reject(state, 'ALREADY_INSPECTED_SLOT');
  }
  const slot = player.slots.find((s) => s.slotIndex === slotIndex);
  if (!slot || !slot.card) return reject(state, 'INVALID_SLOT');

  const phaseEnd = state.peekDeadlineMs ?? at + state.config.peekDurationMs;
  const expiresAtMs = Math.min(phaseEnd, at + state.config.inspectionDurationMs);

  const nextPlayers = state.players.map((p) =>
    p.id === playerId
      ? {
          ...p,
          initialPeeksUsed: p.initialPeeksUsed + 1,
          inspectedInitialSlots: [...p.inspectedInitialSlots, slotIndex],
        }
      : p,
  );

  const nextState: InternalGameState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    players: nextPlayers,
    activeInspections: [
      ...state.activeInspections,
      {
        inspectionId,
        viewerId: playerId,
        card: { suit: slot.card.suit, rank: slot.card.rank },
        source: 'INITIAL',
        targetPlayerId: playerId,
        slotIndex,
        expiresAtMs,
      },
    ],
  };

  return { state: nextState, accepted: true, reason: 'OK', events: [] };
}

export function handleDismissInspection(
  state: InternalGameState,
  playerId: string,
  inspectionId: string,
): Transition {
  const target = state.activeInspections.find(
    (i) => i.inspectionId === inspectionId && i.viewerId === playerId,
  );
  if (!target) return reject(state, 'INSPECTION_NOT_FOUND');

  const nextState: InternalGameState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    activeInspections: state.activeInspections.filter((i) => i.inspectionId !== inspectionId),
  };

  return { state: nextState, accepted: true, reason: 'OK', events: [] };
}

export function handlePeekDone(
  state: InternalGameState,
  playerId: string,
  at: number,
): Transition {
  if (state.phase !== 'INITIAL_PEEK') return reject(state, 'INVALID_PHASE');
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.abandoned) return reject(state, 'UNAUTHORIZED');
  if (player.peekDone) return reject(state, 'PEEK_ALREADY_DONE');

  const nextPlayers = state.players.map((p) =>
    p.id === playerId ? { ...p, peekDone: true } : p,
  );
  const remainingInspections = state.activeInspections.filter((i) => i.viewerId !== playerId);

  const allDone = nextPlayers.filter((p) => !p.abandoned).every((p) => p.peekDone);
  if (allDone) {
    const firstActive = nextPlayers
      .filter((p) => !p.abandoned)
      .sort((a, b) => a.joinedOrder - b.joinedOrder)[0];
    const nextRev = state.stateRevision + 1;
    const firstBudget = firstActive
      ? firstActive.connected
        ? state.config.turnDurationMs
        : state.config.disconnectedTurnDurationMs
      : 0;
    const nextState: InternalGameState = {
      ...state,
      stateRevision: nextRev,
      phase: 'PLAYING',
      turnId: firstActive ? 1 : 0,
      players: nextPlayers,
      activeInspections: [],
      peekDeadlineMs: null,
      currentTurnPlayerId: firstActive ? firstActive.id : null,
      turnDeadlineMs: firstActive ? at + firstBudget : null,
    };
    return {
      state: nextState,
      accepted: true,
      reason: 'OK',
      events: [
        {
          matchId: state.matchId,
          stateRevision: nextRev,
          type: 'PHASE_CHANGED',
          phase: 'PLAYING',
        },
      ],
    };
  }

  const nextState: InternalGameState = {
    ...state,
    stateRevision: state.stateRevision + 1,
    players: nextPlayers,
    activeInspections: remainingInspections,
  };
  return { state: nextState, accepted: true, reason: 'OK', events: [] };
}
