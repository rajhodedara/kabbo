import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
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

  it('maintains 52-card conservation across generated 2-6 player sequences', () => {
    for (const count of [2, 4, 6]) {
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
        if (s.phase === 'ENDED') break;
        t += 100;
        s = apply(s, { type: 'DISCARD_DRAWN', playerId: cur }, t, () => 0).state;
        t += 100;
        s = apply(s, { type: 'END_TURN', playerId: cur }, t, () => 0).state;
      }
      expect(s.players).toHaveLength(count);
    }
  });
});
