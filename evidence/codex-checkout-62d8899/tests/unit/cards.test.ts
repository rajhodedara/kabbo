import { describe, it, expect } from 'vitest';
import {
  buildCanonicalDeck,
  shuffleDeck,
  assertCardConservation,
  type InternalCard,
} from '../../server/src/domain/cards.js';
import type { InternalGameState } from '../../server/src/domain/model.js';

describe('cards & 52-card conservation', () => {
  it('builds 52 unique canonical cards across 4 suits and 13 ranks', () => {
    const deck = buildCanonicalDeck();
    expect(deck).toHaveLength(52);
    const ids = new Set(deck.map((c: InternalCard) => `${c.suit}:${c.rank}`));
    expect(ids.size).toBe(52);
  });

  it('shuffles deterministically with injected randomInt', () => {
    const deck = buildCanonicalDeck();
    const s1 = shuffleDeck(deck, () => 0);
    const s2 = shuffleDeck(deck, () => 0);
    expect(s1).toEqual(s2);
    expect(s1).toHaveLength(52);
  });

  it('rejects duplicate, missing, or substituted card identities in conservation check', () => {
    const deck = buildCanonicalDeck();
    const baseState: InternalGameState = {
      roomCode: 'ABCDEF',
      matchId: 1,
      stateRevision: 1,
      phase: 'INITIAL_PEEK',
      config: {
        maxPlayers: 6,
        peekDurationMs: 15000,
        inspectionDurationMs: 3000,
        turnDurationMs: 30000,
        disconnectedTurnDurationMs: 10000,
        postActionDurationMs: 3000,
        preDrawLockDurationMs: 1500,
        transferDurationMs: 10000,
        finalBurstDurationMs: 3000,
        reconnectGraceDurationMs: 90000,
        seatReservationDurationMs: 30000,
      },
      players: [],
      drawPile: deck,
      discardPile: [],
      pendingDraw: null,
      pendingPower: null,
      currentTurnPlayerId: null,
      peekDeadlineMs: null,
      turnDeadlineMs: null,
      activeInspections: [],
    };

    expect(() => assertCardConservation(baseState)).not.toThrow();

    // Missing card
    const missingState: InternalGameState = {
      ...baseState,
      drawPile: deck.slice(1),
    };
    expect(() => assertCardConservation(missingState)).toThrow();

    // Duplicate card (52 count but duplicate identity)
    const dupState: InternalGameState = {
      ...baseState,
      drawPile: [deck[0]!, ...deck.slice(0, 51)],
    };
    expect(() => assertCardConservation(dupState)).toThrow();

    // Substituted invalid card (52 count with invalid rank/suit)
    const subState: InternalGameState = {
      ...baseState,
      drawPile: [{ id: 'spades:99', suit: 'spades', rank: 99 as unknown as 1 }, ...deck.slice(1)],
    };
    expect(() => assertCardConservation(subState)).toThrow();
  });
});
