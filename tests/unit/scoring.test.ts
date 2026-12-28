import { describe, it, expect } from 'vitest';
import { scoreCard, scoreHand, computeMatchResults } from '../../server/src/domain/scoring.js';
import { buildCanonicalDeck } from '../../server/src/domain/cards.js';
import type { InternalPlayer } from '../../server/src/domain/model.js';

describe('scoring', () => {
  it('scores all 52 canonical cards accurately (Ace=-1, K♥=0, other J/Q/K=10, 2-10=face)', () => {
    const deck = buildCanonicalDeck();
    expect(deck).toHaveLength(52);
    for (const card of deck) {
      if (card.rank === 1) {
        expect(scoreCard(card)).toBe(-1);
      } else if (card.suit === 'hearts' && card.rank === 13) {
        expect(scoreCard(card)).toBe(0);
      } else if (card.rank >= 11) {
        expect(scoreCard(card)).toBe(10);
      } else {
        expect(scoreCard(card)).toBe(card.rank);
      }
    }
  });

  it('handles holes, empty hand, and negative totals', () => {
    expect(
      scoreHand([
        { slotIndex: 0, card: { id: 'clubs:1', rank: 1, suit: 'clubs' } },
        { slotIndex: 1, card: null },
        { slotIndex: 2, card: { id: 'hearts:13', rank: 13, suit: 'hearts' } },
      ]),
    ).toBe(-1);

    expect(
      scoreHand([
        { slotIndex: 0, card: { id: 'spades:1', rank: 1, suit: 'spades' } },
        { slotIndex: 1, card: { id: 'hearts:1', rank: 1, suit: 'hearts' } },
      ]),
    ).toBe(-2);

    expect(scoreHand([])).toBe(0);
  });

  it('computes sorted results and tied winners independently of caller', () => {
    const makePlayer = (id: string, cards: Array<{ suit: 'hearts' | 'clubs'; rank: 1 | 5 | 13 }>): InternalPlayer => ({
      id,
      nickname: id,
      joinedOrder: 0,
      connected: true,
      ready: true,
      abandoned: false,
      isHost: false,
      graceDeadlineMs: null,
      slots: cards.map((c, idx) => ({
        slotIndex: idx,
        card: { id: `${c.suit}:${c.rank}`, suit: c.suit, rank: c.rank },
      })),
      initialPeeksUsed: 0,
      inspectedInitialSlots: [],
      peekDone: true,
    });

    const players: InternalPlayer[] = [
      makePlayer('p1', [{ suit: 'clubs', rank: 5 }]), // 5
      makePlayer('p2', [{ suit: 'hearts', rank: 13 }]), // 0 (tie)
      makePlayer('p3', []), // 0 (tie)
    ];

    const results = computeMatchResults(players, 'p1');
    expect(results.winners).toEqual(['p2', 'p3']);
    expect(results.callerId).toBe('p1');
    expect(results.players.map((p) => p.playerId)).toEqual(['p2', 'p3', 'p1']);
  });
});
