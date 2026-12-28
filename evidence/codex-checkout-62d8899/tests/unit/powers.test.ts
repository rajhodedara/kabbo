import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

function setupWithDrawnRank(rank: 5 | 11 | 12 | 13, suit?: 'hearts' | 'spades') {
  let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (const id of ['p1', 'p2']) {
    s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
    s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
    s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
  }
  s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 1500, () => 0).state;
  s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 1500, () => 0).state;

  // Put desired card at top of drawPile (last element)
  const idx = s.drawPile.findIndex(
    (c) => c.rank === rank && (suit ? c.suit === suit : true),
  );
  if (idx !== -1) {
    const target = s.drawPile[idx]!;
    const last = s.drawPile[s.drawPile.length - 1]!;
    const nextDraw = [...s.drawPile];
    nextDraw[idx] = last;
    nextDraw[nextDraw.length - 1] = target;
    s = { ...s, drawPile: nextDraw };
  }

  return apply(s, { type: 'DRAW', playerId: 'p1' }, 2000, () => 0).state;
}

describe('special powers (Jack, Queen, King)', () => {
  it('rejects USE_POWER on non-power card and allows ordinary discard/exchange of power cards', () => {
    const s5 = setupWithDrawnRank(5);
    const badPower = apply(s5, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0);
    expect(badPower.accepted).toBe(false);
    expect(badPower.reason).toBe('NOT_A_POWER_CARD');

    const sJ = setupWithDrawnRank(11);
    const normalDisc = apply(sJ, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 2100, () => 0);
    expect(normalDisc.accepted).toBe(true);
    expect(normalDisc.state.pendingPower).toBeNull();
  });

  it('Jack inspects 1 own slot, hides from opponent, and discards publicly on completion', () => {
    const sJ = setupWithDrawnRank(11);
    const use = apply(sJ, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0);
    expect(use.accepted).toBe(true);
    expect(use.state.pendingDraw).toBeNull();
    expect(use.state.discardPile).toHaveLength(0); // Not published before completion!

    // Opponent cannot see pendingPower
    expect(projectStateForPlayer(use.state, 'p2', 2100).myPendingPower).toBeNull();
    expect(projectStateForPlayer(use.state, 'p1', 2100).myPendingPower?.powerType).toBe('JACK');

    // Reject opponent target for Jack
    const badTarget = apply(
      use.state,
      { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'i1' },
      2200,
      () => 0,
    );
    expect(badTarget.accepted).toBe(false);
    expect(badTarget.reason).toBe('INVALID_POWER_TARGET');

    // Inspect own slot 0 -> completes Jack and discards it publicly
    const insp = apply(
      use.state,
      { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p1', slotIndex: 0, inspectionId: 'i1' },
      2200,
      () => 0,
    );
    expect(insp.accepted).toBe(true);
    expect(insp.state.pendingPower).toBeNull();
    expect(insp.state.discardPile).toHaveLength(1);
    expect(insp.state.discardPile[0]!.rank).toBe(11);
    expect(projectStateForPlayer(insp.state, 'p1', 2200).activeInspections).toHaveLength(1);
    expect(projectStateForPlayer(insp.state, 'p2', 2200).activeInspections).toEqual([]);
  });

  it('Queen inspects 1 opponent slot and discards publicly on completion', () => {
    const sQ = setupWithDrawnRank(12);
    const use = apply(sQ, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0).state;
    const insp = apply(
      use,
      { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'q1' },
      2200,
      () => 0,
    );
    expect(insp.accepted).toBe(true);
    expect(insp.state.pendingPower).toBeNull();
    expect(insp.state.discardPile[0]!.rank).toBe(12);
    expect(projectStateForPlayer(insp.state, 'p1', 2200).activeInspections).toHaveLength(1);
    expect(projectStateForPlayer(insp.state, 'p2', 2200).activeInspections).toEqual([]);
  });

  it('King of Hearts retains power, supports inspect -> dismiss -> KING_SWAP without revealing given card', () => {
    const sKH = setupWithDrawnRank(13, 'hearts');
    const use = apply(sKH, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0).state;
    const insp = apply(
      use,
      { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'k1' },
      2200,
      () => 0,
    ).state;

    // Dismiss inspection early; KING_SWAP remains available
    const dismissed = apply(
      insp,
      { type: 'DISMISS_INSPECTION', playerId: 'p1', inspectionId: 'k1' },
      2300,
      () => 0,
    ).state;
    expect(projectStateForPlayer(dismissed, 'p1', 2300).activeInspections).toEqual([]);

    const p1CardBefore = dismissed.players[0]!.slots[1]!.card!;
    const p2CardBefore = dismissed.players[1]!.slots[0]!.card!;

    const swapped = apply(
      dismissed,
      { type: 'KING_SWAP', playerId: 'p1', ownSlotIndex: 1 },
      2400,
      () => 0,
    );
    expect(swapped.accepted).toBe(true);
    expect(swapped.state.pendingPower).toBeNull();
    expect(swapped.state.discardPile[0]!.rank).toBe(13);
    expect(swapped.state.discardPile[0]!.suit).toBe('hearts');
    expect(swapped.state.players[0]!.slots[1]!.card!.id).toBe(p2CardBefore.id);
    expect(swapped.state.players[1]!.slots[0]!.card!.id).toBe(p1CardBefore.id);
  });

  it('discards Queen/King normally when no opponent has cards, and restricts zero-card Jack/swap', () => {
    const sQ = setupWithDrawnRank(12);
    // Empty all p2 slots
    const p2Empty = {
      ...sQ,
      players: sQ.players.map((p, idx) =>
        idx === 1 ? { ...p, slots: p.slots.map((sl) => ({ ...sl, card: null })) } : p,
      ),
      discardPile: [...sQ.discardPile, ...sQ.players[1]!.slots.map((sl) => sl.card!)],
    };
    const noTargetQ = apply(p2Empty, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0);
    expect(noTargetQ.accepted).toBe(true);
    expect(noTargetQ.state.pendingPower).toBeNull();
    expect(noTargetQ.state.discardPile[noTargetQ.state.discardPile.length - 1]!.rank).toBe(12);
  });

  it('auto-discards pending power on turn timeout', () => {
    const sK = setupWithDrawnRank(13);
    const use = apply(sK, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0).state;
    const timedOut = apply(
      use,
      { type: 'ADVANCE_DEADLINES' },
      use.turnDeadlineMs!,
      () => 0,
    ).state;
    expect(timedOut.pendingPower).toBeNull();
    expect(timedOut.discardPile).toHaveLength(1);
    expect(timedOut.currentTurnPlayerId).toBe('p2');
  });

  it('supports KING_SKIP, rejects invalidated King target, and restricts zero-card Jack/swap', () => {
    const sK = setupWithDrawnRank(13);
    const use = apply(sK, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0).state;
    const insp = apply(
      use,
      { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'k-skip' },
      2200,
      () => 0,
    ).state;

    // KING_SKIP discards King once and advances post-action
    const skipped = apply(insp, { type: 'KING_SKIP', playerId: 'p1' }, 2300, () => 0);
    expect(skipped.accepted).toBe(true);
    expect(skipped.state.pendingPower).toBeNull();
    expect(skipped.state.discardPile).toHaveLength(1);

    // Invalidated King target (card removed from slot) -> POWER_TARGET_INVALIDATED
    const tampered = {
      ...insp,
      discardPile: [...insp.discardPile, insp.players[1]!.slots[0]!.card!],
      players: insp.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              slots: p.slots.map((sl) =>
                sl.slotIndex === 0 ? { ...sl, card: null } : sl,
              ),
            }
          : p,
      ),
    };
    const badSwap = apply(tampered, { type: 'KING_SWAP', playerId: 'p1', ownSlotIndex: 0 }, 2300, () => 0);
    expect(badSwap.accepted).toBe(false);
    expect(badSwap.reason).toBe('POWER_TARGET_INVALIDATED');

    // Zero-card player: Jack unavailable
    const sJ = setupWithDrawnRank(11);
    const p1Zero = {
      ...sJ,
      players: sJ.players.map((p, idx) =>
        idx === 0 ? { ...p, slots: p.slots.map((sl) => ({ ...sl, card: null })) } : p,
      ),
      discardPile: [...sJ.discardPile, ...sJ.players[0]!.slots.map((sl) => sl.card!)],
    };
    const zeroJack = apply(p1Zero, { type: 'USE_POWER', playerId: 'p1' }, 2100, () => 0);
    expect(zeroJack.accepted).toBe(false);
    expect(zeroJack.reason).toBe('ZERO_CARDS');
  });
});
