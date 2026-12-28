import type { ProjectedGameState } from '@kabbo/shared';
import type { InternalGameState } from './model.js';

export function projectStateForPlayer(
  state: InternalGameState,
  viewerId: string,
  nowMs: number,
): ProjectedGameState {
  const topDiscard =
    state.discardPile.length > 0
      ? {
          suit: state.discardPile[state.discardPile.length - 1]!.suit,
          rank: state.discardPile[state.discardPile.length - 1]!.rank,
        }
      : null;

  const activeInspections = state.activeInspections
    .filter((insp) => insp.viewerId === viewerId && nowMs < insp.expiresAtMs)
    .map((insp) => ({
      inspectionId: insp.inspectionId,
      card: { suit: insp.card.suit, rank: insp.card.rank },
      source: insp.source,
      targetPlayerId: insp.targetPlayerId,
      slotIndex: insp.slotIndex,
      expiresAtMs: insp.expiresAtMs,
    }));

  const myPendingDraw =
    state.pendingDraw && state.pendingDraw.playerId === viewerId
      ? { suit: state.pendingDraw.card.suit, rank: state.pendingDraw.card.rank }
      : null;

  const viewer = state.phase === 'INITIAL_PEEK'
    ? state.players.find(p => p.id === viewerId && !p.abandoned && !p.peekDone)
    : undefined;
  const power = state.pendingPower?.playerId === viewerId ? state.pendingPower : null;
  const myPendingPower: ProjectedGameState['myPendingPower'] = !power ? null
    : power.stage === 'SELECT_TARGET'
      ? { stage: power.stage, powerType: power.powerType }
      : { stage: power.stage, powerType: power.powerType,
          targetPlayerId: power.targetPlayerId, targetSlotIndex: power.targetSlotIndex };

  return {
    roomCode: state.roomCode,
    matchId: state.matchId,
    turnId: state.turnId,
    stateRevision: state.stateRevision,
    phase: state.phase,
    serverNowMs: nowMs,
    viewerId,
    players: state.players.map((p) => ({
      id: p.id,
      ...(p.isBot ? { isBot: true } : {}),
      nickname: p.nickname,
      connected: p.connected,
      ready: p.ready,
      abandoned: p.abandoned,
      isHost: p.isHost,
      peekDone: p.peekDone,
      slots: p.slots.map((s) => ({
        slotIndex: s.slotIndex,
        occupied: s.card !== null,
      })),
    })),
    drawCount: state.drawPile.length,
    topDiscard,
    myPendingDraw,
    myPendingPower,
    ...(viewer ? { myInitialPeekSlots: [...viewer.inspectedInitialSlots] } : {}),
    currentTurnPlayerId: state.currentTurnPlayerId,
    peekDeadlineMs: state.peekDeadlineMs,
    turnDeadlineMs: state.turnDeadlineMs,
    preDrawLockUntilMs: state.preDrawLockUntilMs,
    postActionDeadlineMs: state.postActionDeadlineMs,
    finalBurstDeadlineMs: state.finalBurstDeadlineMs,
    kabboCallerId: state.kabboCallerId,
    rematchOptIns: state.rematchOptIns,
    opportunity: state.opportunity
      ? {
          discardId: state.opportunity.discardId,
          status: state.opportunity.status,
          card: { suit: state.opportunity.card.suit, rank: state.opportunity.card.rank },
        }
      : null,
    pendingTransfer: state.pendingTransfer
      ? {
          transferId: state.pendingTransfer.transferId,
          giverId: state.pendingTransfer.giverId,
          receiverId: state.pendingTransfer.receiverId,
          targetSlotIndex: state.pendingTransfer.targetSlotIndex,
          deadlineMs: state.pendingTransfer.deadlineMs,
        }
      : null,
    activeInspections,
    results:
      state.phase === 'ENDED' && state.results
        ? {
            winners: [...state.results.winners],
            callerId: state.results.callerId,
            ...(state.results.outcome !== undefined ? { outcome: state.results.outcome } : {}),
            players: state.results.players.map((p) => ({
              playerId: p.playerId,
              nickname: p.nickname,
              score: p.score,
              cards: p.cards.map((c) => ({ suit: c.suit, rank: c.rank })),
              isWinner: p.isWinner,
              isCaller: p.isCaller,
            })),
          }
        : null,
  };
}
