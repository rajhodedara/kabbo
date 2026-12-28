import type { Card, MatchResults, PlayerScoreResult } from '@kabbo/shared';
import type { InternalPlayer, InternalSlot } from './model.js';

export function scoreCard(card: Pick<Card, 'suit' | 'rank'>): number {
  if (card.rank === 1) return -1;
  if (card.suit === 'hearts' && card.rank === 13) return 0;
  if (card.rank >= 11) return 10;
  return card.rank;
}

export function scoreHand(slots: readonly InternalSlot[]): number {
  let total = 0;
  for (const slot of slots) {
    if (slot.card) {
      total += scoreCard(slot.card);
    }
  }
  return total;
}

export function computeMatchResults(
  players: readonly InternalPlayer[],
  callerId: string | null,
): MatchResults {
  const active = players.filter((p) => !p.abandoned);
  const scored = active.map((p) => ({
    playerId: p.id,
    nickname: p.nickname,
    score: scoreHand(p.slots),
    cards: p.slots
      .filter((s) => s.card !== null)
      .map((s) => ({ suit: s.card!.suit, rank: s.card!.rank })),
    isCaller: p.id === callerId,
  }));

  scored.sort((a, b) => a.score - b.score);
  const minScore = scored.length > 0 ? scored[0]!.score : null;
  const winners =
    minScore === null ? [] : scored.filter((p) => p.score === minScore).map((p) => p.playerId);

  const resultPlayers: PlayerScoreResult[] = scored.map((p) => ({
    ...p,
    isWinner: minScore !== null && p.score === minScore,
  }));

  return {
    winners,
    players: resultPlayers,
    callerId,
  };
}
