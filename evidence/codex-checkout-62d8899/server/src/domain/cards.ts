import type { Rank, Suit } from '@kabbo/shared';
import type { InternalCard, InternalGameState } from './model.js';

export type { InternalCard };

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: readonly Rank[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const CANONICAL_KEYS = new Set<string>(
  SUITS.flatMap((s) => RANKS.map((r) => `${s}:${r}`)),
);

export function buildCanonicalDeck(): InternalCard[] {
  const deck: InternalCard[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}:${rank}`,
        suit,
        rank,
      });
    }
  }
  return deck;
}

export function shuffleDeck(
  cards: readonly InternalCard[],
  randomInt: (upper: number) => number,
): InternalCard[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

export function assertCardConservation(state: InternalGameState): void {
  if (state.phase === 'LOBBY') return;

  const seen = new Set<string>();
  const record = (card: InternalCard) => {
    const key = `${card.suit}:${card.rank}`;
    if (!CANONICAL_KEYS.has(key)) {
      throw new Error(`INVARIANT_INVALID_CARD:${key}`);
    }
    if (seen.has(key)) {
      throw new Error(`INVARIANT_DUPLICATE_CARD:${key}`);
    }
    seen.add(key);
  };

  for (const card of state.drawPile) record(card);
  for (const card of state.discardPile) record(card);
  if (state.pendingDraw) record(state.pendingDraw.card);
  if (state.pendingPower) record(state.pendingPower.card);
  for (const player of state.players) {
    for (const slot of player.slots) {
      if (slot.card) record(slot.card);
    }
  }

  if (seen.size !== 52) {
    throw new Error(`INVARIANT_CARD_COUNT:${seen.size}`);
  }
}
