import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { assertCardConservation } from '../../server/src/domain/cards.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('deck exhaustion under contention', () => {
  it('records MISMATCH with penaltyDealt false when no penalty card is available', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 0, () => 0).state;
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 200, () => 0).state;

    const opp = s.opportunity!;
    // Ensure p2 slot 0 does not match opp.card.rank
    if (s.players[1]!.slots[0]!.card!.rank === opp.card.rank) {
      const idx = s.drawPile.findIndex((c) => c.rank !== opp.card.rank);
      const swapCard = s.drawPile[idx]!;
      const oldCard = s.players[1]!.slots[0]!.card!;
      s = {
        ...s,
        drawPile: s.drawPile.map((c, i) => (i === idx ? oldCard : c)),
        players: s.players.map((p, pi) =>
          pi === 1
            ? {
                ...p,
                slots: p.slots.map((sl) =>
                  sl.slotIndex === 0 ? { ...sl, card: swapCard } : sl,
                ),
              }
            : p,
        ),
      };
    }
    // Exhaust drawPile and keep only 1 card in discardPile
    const exhausted = {
      ...s,
      drawPile: [],
      discardPile: [s.discardPile[s.discardPile.length - 1]!],
      players: s.players.map((p, idx) =>
        idx === 1
          ? {
              ...p,
              slots: [
                ...p.slots,
                ...s.drawPile.map((c, i) => ({ slotIndex: 4 + i, card: c })),
              ],
            }
          : p,
      ),
    };

    const res = apply(
      exhausted,
      { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      300,
      () => 0,
    );
    expect(res.accepted).toBe(true);
    expect(res.reason).toBe('MISMATCH');
    expect(res.penaltyDealt).toBe(false);
    expect(res.state.phase).not.toBe('ENDED');
  });

  it('preserves physical burst top and original discardId across recycling on both normal draw and penalty', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 0, () => 0).state;
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 200, () => 0).state;
    const origOpp = s.opportunity!;

    // Force p1 slot 0 to match opp rank -> own burst puts burstCard on top of discardPile
    const matchIdx = s.drawPile.findIndex((c) => c.rank === origOpp.card.rank);
    const matchCard = s.drawPile[matchIdx]!;
    const p1Old = s.players[0]!.slots[0]!.card!;
    s = {
      ...s,
      drawPile: s.drawPile.map((c, i) => (i === matchIdx ? p1Old : c)),
      players: s.players.map((p, pi) =>
        pi === 0
          ? { ...p, slots: p.slots.map((sl) => (sl.slotIndex === 0 ? { ...sl, card: matchCard } : sl)) }
          : p,
      ),
    };
    s = apply(
      s,
      { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: origOpp.discardId, targetPlayerId: 'p1', slotIndex: 0 },
      300,
      () => 0,
    ).state;

    // Move all drawPile cards to discardPile underneath the physical top so next penalty recycles
    const physicalTop = s.discardPile[s.discardPile.length - 1]!;
    const recycledState = {
      ...s,
      drawPile: [],
      discardPile: [...s.drawPile, ...s.discardPile.slice(0, -1), physicalTop],
    };

    // Penalty burst recycles while keeping physicalTop and origOpp.discardId
    const afterPenalty = apply(
      recycledState,
      { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: origOpp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      400,
      () => 0,
    );
    expect(afterPenalty.accepted).toBe(true);
    expect(afterPenalty.reason).toBe('LATE');
    expect(afterPenalty.penaltyDealt).toBe(true);
    expect(afterPenalty.state.discardPile[afterPenalty.state.discardPile.length - 1]!.id).toBe(physicalTop.id);
    expect(afterPenalty.state.opportunity?.discardId).toBe(origOpp.discardId);
    expect(afterPenalty.state.opportunity?.status).toBe('CLAIMED_OPEN');

    // Normal draw also recycles keeping physicalTop and closes opportunity
    const s2 = apply(afterPenalty.state, { type: 'END_TURN', playerId: 'p1' }, 500, () => 0).state;
    const s2Recycled = {
      ...s2,
      drawPile: [],
      discardPile: [...s2.drawPile, ...s2.discardPile.slice(0, -1), physicalTop],
    };
    const afterDraw = apply(s2Recycled, { type: 'DRAW', playerId: 'p2' }, 2100, () => 0);
    expect(afterDraw.accepted).toBe(true);
    expect(afterDraw.state.discardPile[afterDraw.state.discardPile.length - 1]!.id).toBe(physicalTop.id);
    expect(afterDraw.state.opportunity?.status).toBe('EXPIRED');
    assertCardConservation(afterDraw.state);
  });

  it('maintains 52-card conservation across all 2-6 player counts and interacting transitions', () => {
    for (const count of [2, 3, 4, 5, 6]) {
      let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
      for (let i = 1; i <= count; i++) {
        s = apply(s, { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `P${i}` }, 0, () => 0).state;
        s = apply(s, { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true }, 0, () => 0).state;
        s = apply(s, { type: 'SET_READY', playerId: `p${i}`, ready: true }, 0, () => 0).state;
      }
      s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 100, () => 0).state;
      for (let i = 1; i <= count; i++) {
        s = apply(s, { type: 'PEEK_DONE', playerId: `p${i}` }, 200, () => 0).state;
      }
      let t = 300;
      for (let turn = 0; turn < count * 2; turn++) {
        const cur = s.currentTurnPlayerId!;
        t += 1600;
        s = apply(s, { type: 'DRAW', playerId: cur }, t, () => 0).state;
        assertCardConservation(s);
        if (s.phase === 'ENDED') break;
        t += 100;
        if (s.pendingDraw && s.pendingDraw.card.rank >= 11) {
          const use = apply(s, { type: 'USE_POWER', playerId: cur }, t, () => 0);
          s = use.state;
          if (s.pendingPower) {
            const targetId = s.pendingPower.powerType === 'JACK' ? cur : s.players.find((p) => p.id !== cur && !p.abandoned)!.id;
            t += 50;
            s = apply(
              s,
              { type: 'POWER_INSPECT', playerId: cur, targetPlayerId: targetId, slotIndex: 0, inspectionId: `pi-${turn}` },
              t,
              () => 0,
            ).state;
            if (s.pendingPower?.stage === 'KING_DECISION') {
              t += 50;
              s = apply(s, { type: 'KING_SKIP', playerId: cur }, t, () => 0).state;
            }
          }
        } else if (turn % 2 === 0) {
          s = apply(s, { type: 'EXCHANGE_DRAWN', playerId: cur, slotIndex: 0 }, t, () => 0).state;
        } else {
          s = apply(s, { type: 'DISCARD_DRAWN', playerId: cur }, t, () => 0).state;
        }
        assertCardConservation(s);
        for (const p of s.players) {
          const indices = p.slots.map((sl) => sl.slotIndex);
          for (let k = 1; k < indices.length; k++) {
            expect(indices[k]!).toBeGreaterThan(indices[k - 1]!);
          }
        }
        t += 100;
        s = apply(s, { type: 'END_TURN', playerId: cur }, t, () => 0).state;
      }
      // Exercise departure & rematch on >=3 player tables
      if (count >= 3 && s.phase === 'PLAYING') {
        t += 100;
        s = apply(s, { type: 'LEAVE_ROOM', playerId: `p${count}` }, t, () => 0).state;
        assertCardConservation(s);
      }
      expect(s.players).toHaveLength(count);
    }
  });
});
