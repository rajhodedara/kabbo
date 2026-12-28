import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

function setupWithOpportunity() {
  let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (const id of ['p1', 'p2', 'p3']) {
    s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
    s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
    s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
  }
  s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  for (const id of ['p1', 'p2', 'p3']) {
    s = apply(s, { type: 'PEEK_DONE', playerId: id }, 1500, () => 0).state;
  }
  s = apply(s, { type: 'DRAW', playerId: 'p1' }, 2000, () => 0).state;
  s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 2500, () => 0).state;
  return s;
}

describe('bursts', () => {
  it('matches rank only (not suit/score), leaves hole on own burst, and rejects stale/expired without penalty', () => {
    const s0 = setupWithOpportunity();
    const opp = s0.opportunity!;
    expect(opp.status).toBe('UNCLAIMED');

    // Swap p2 slot 0 with a matching-rank card from drawPile, and p3 slot 0 with a mismatching-rank card
    const matchingRank = opp.card.rank;
    const swapSlotWithDraw = (
      st: typeof s0,
      pid: string,
      pred: (rank: number) => boolean,
    ) => {
      const idx = st.drawPile.findIndex((c) => pred(c.rank));
      const drawCard = st.drawPile[idx]!;
      const p = st.players.find((pl) => pl.id === pid)!;
      const oldCard = p.slots[0]!.card!;
      return {
        ...st,
        drawPile: st.drawPile.map((c, i) => (i === idx ? oldCard : c)),
        players: st.players.map((pl) =>
          pl.id === pid
            ? {
                ...pl,
                slots: pl.slots.map((sl) =>
                  sl.slotIndex === 0 ? { ...sl, card: drawCard } : sl,
                ),
              }
            : pl,
        ),
      };
    };

    let s1 = swapSlotWithDraw(s0, 'p2', (r) => r === matchingRank);
    s1 = swapSlotWithDraw(s1, 'p3', (r) => r !== matchingRank);

    // Mismatch on UNCLAIMED -> accepted MISMATCH with penaltyDealt: true, opportunity stays UNCLAIMED
    const mis = apply(
      s1,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: opp.discardId, targetPlayerId: 'p3', slotIndex: 0 },
      2600,
      () => 0,
    );
    expect(mis.accepted).toBe(true);
    expect(mis.reason).toBe('MISMATCH');
    expect(mis.penaltyDealt).toBe(true);
    expect(mis.state.opportunity!.status).toBe('UNCLAIMED');
    expect(mis.state.players.find((p) => p.id === 'p3')!.slots).toHaveLength(5);

    // Own-card rank match -> CLAIMED_OPEN, hole left at slot 0, physical top updated, discardId unchanged
    const own = apply(
      mis.state,
      { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      2700,
      () => 0,
    );
    expect(own.accepted).toBe(true);
    expect(own.reason).toBe('OK');
    expect(own.state.opportunity!.status).toBe('CLAIMED_OPEN');
    expect(own.state.opportunity!.discardId).toBe(opp.discardId);
    expect(own.state.players.find((p) => p.id === 'p2')!.slots[0]!.card).toBeNull();

    // Late attempt on CLAIMED_OPEN -> accepted LATE with penaltyDealt: true
    const late = apply(
      own.state,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: opp.discardId, targetPlayerId: 'p3', slotIndex: 0 },
      2800,
      () => 0,
    );
    expect(late.accepted).toBe(true);
    expect(late.reason).toBe('LATE');
    expect(late.penaltyDealt).toBe(true);

    // Wrong discardId -> rejected without penalty
    const wrongId = apply(
      late.state,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: 'wrong-id', targetPlayerId: 'p3', slotIndex: 0 },
      2900,
      () => 0,
    );
    expect(wrongId.accepted).toBe(false);
    expect(wrongId.reason).toBe('WRONG_DISCARD_ID');
    expect(wrongId.state).toEqual(late.state);

    // Zero-card player burst rejection without penalty
    const zeroCardState = {
      ...s1,
      players: s1.players.map((p) =>
        p.id === 'p3'
          ? { ...p, slots: p.slots.map((sl) => ({ ...sl, card: null })) }
          : p,
      ),
      discardPile: [
        ...s1.discardPile,
        ...s1.players.find((p) => p.id === 'p3')!.slots.map((sl) => sl.card!),
      ],
    };
    const zeroBurst = apply(
      zeroCardState,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      2950,
      () => 0,
    );
    expect(zeroBurst.accepted).toBe(false);
    expect(zeroBurst.reason).toBe('ZERO_CARDS');
  });

  it('matches K♥ with other Kings regardless of score and penalizes late attempts on vacant slot', () => {
    const s0 = setupWithOpportunity();
    // Put hearts:13 in discardPile/opportunity and spades:13 in p2 slot 0
    const allCards = [
      ...s0.drawPile,
      ...s0.discardPile,
      ...s0.players.flatMap((p) => p.slots.map((sl) => sl.card!).filter(Boolean)),
    ];
    const kHearts = allCards.find((c) => c.suit === 'hearts' && c.rank === 13)!;
    const kSpades = allCards.find((c) => c.suit === 'spades' && c.rank === 13)!;

    // Swap opp.card with kHearts and p2 slot 0 with kSpades
    const swapIn = (st: typeof s0, target: typeof kHearts, pid: string) => {
      const p = st.players.find((pl) => pl.id === pid)!;
      const old = p.slots[0]!.card!;
      if (old.id === target.id) return st;
      return {
        ...st,
        drawPile: st.drawPile.map((c) => (c.id === target.id ? old : c)),
        discardPile: st.discardPile.map((c) => (c.id === target.id ? old : c)),
        players: st.players.map((pl) =>
          pl.id === pid
            ? { ...pl, slots: pl.slots.map((sl) => (sl.slotIndex === 0 ? { ...sl, card: target } : sl)) }
            : { ...pl, slots: pl.slots.map((sl) => (sl.card?.id === target.id ? { ...sl, card: old } : sl)) },
        ),
      };
    };

    let s1 = swapIn(s0, kSpades, 'p2');
    s1 = {
      ...s1,
      opportunity: { ...s1.opportunity!, card: { suit: 'hearts', rank: 13 } },
    };

    const kMatch = apply(
      s1,
      { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: s1.opportunity!.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      2600,
      () => 0,
    );
    expect(kMatch.accepted).toBe(true);
    expect(kMatch.reason).toBe('OK');

    // Second eligible tap on the now-vacant slot p2-0 incurs LATE penalty once
    const lateVacant = apply(
      kMatch.state,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: s1.opportunity!.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      2700,
      () => 0,
    );
    expect(lateVacant.accepted).toBe(true);
    expect(lateVacant.reason).toBe('LATE');
    expect(lateVacant.penaltyDealt).toBe(true);
  });
});
