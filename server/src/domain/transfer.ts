import type { InternalGameState, Transition } from './model.js';
import { computeMatchResults } from './scoring.js';

function finalizeIfFinalBurstSettled(state: InternalGameState): InternalGameState {
  if (
    state.phase === 'FINAL_BURST_WAIT' &&
    state.finalBurstDeadlineMs === null &&
    state.pendingTransfer === null
  ) {
    return {
      ...state,
      phase: 'ENDED',
      results: computeMatchResults(state.players, state.kabboCallerId),
    };
  }
  return state;
}

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

function applyTransfer(
  state: InternalGameState,
  giverSlotIndex: number,
  at: number,
): InternalGameState {
  const tr = state.pendingTransfer!;
  const giver = state.players.find((p) => p.id === tr.giverId)!;
  const giverSlot = giver.slots.find((s) => s.slotIndex === giverSlotIndex)!;
  const card = giverSlot.card!;

  const pauseDelta = Math.max(0, at - tr.pausedAtMs);

  return {
    ...state,
    stateRevision: state.stateRevision + 1,
    turnDeadlineMs: state.turnDeadlineMs !== null ? state.turnDeadlineMs + pauseDelta : null,
    postActionDeadlineMs:
      state.postActionDeadlineMs !== null ? state.postActionDeadlineMs + pauseDelta : null,
    pendingTransfer: null,
    players: state.players.map((p) => {
      if (p.id === tr.giverId) {
        return {
          ...p,
          slots: p.slots.map((s) =>
            s.slotIndex === giverSlotIndex ? { ...s, card: null } : s,
          ),
        };
      }
      if (p.id === tr.receiverId) {
        return {
          ...p,
          slots: p.slots.map((s) =>
            s.slotIndex === tr.targetSlotIndex ? { ...s, card: card } : s,
          ),
        };
      }
      return p;
    }),
  };
}

export function handleTransferCard(
  state: InternalGameState,
  playerId: string,
  transferId: string,
  slotIndex: number,
  at: number,
): Transition {
  const tr = state.pendingTransfer;
  if (!tr || tr.transferId !== transferId) return reject(state, 'TRANSFER_NOT_FOUND');
  if (tr.giverId !== playerId) return reject(state, 'NOT_TRANSFER_GIVER');

  const giver = state.players.find((p) => p.id === playerId);
  const slot = giver?.slots.find((s) => s.slotIndex === slotIndex);
  if (!giver || !slot || !slot.card) return reject(state, 'INVALID_SLOT');

  return {
    state: finalizeIfFinalBurstSettled(applyTransfer(state, slotIndex, at)),
    accepted: true,
    reason: 'OK',
    events: [],
  };
}

export function settleTransferTimeout(
  state: InternalGameState,
  at: number,
  randomInt: (upper: number) => number,
): InternalGameState {
  const tr = state.pendingTransfer;
  if (!tr || at < tr.deadlineMs) return state;

  const giver = state.players.find((p) => p.id === tr.giverId);
  const occupied = giver?.slots.filter((s) => s.card !== null) ?? [];
  if (occupied.length === 0) {
    const pauseDelta = Math.max(0, tr.deadlineMs - tr.pausedAtMs);
    return finalizeIfFinalBurstSettled({
      ...state,
      stateRevision: state.stateRevision + 1,
      turnDeadlineMs: state.turnDeadlineMs !== null ? state.turnDeadlineMs + pauseDelta : null,
      postActionDeadlineMs:
        state.postActionDeadlineMs !== null ? state.postActionDeadlineMs + pauseDelta : null,
      pendingTransfer: null,
    });
  }
  const picked = occupied[randomInt(occupied.length)]!;
  return finalizeIfFinalBurstSettled(applyTransfer(state, picked.slotIndex, tr.deadlineMs));
}
