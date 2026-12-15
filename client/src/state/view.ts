import type { ProjectedGameState } from '@kabbo/shared';

export function reconcileState(
  current: ProjectedGameState | null,
  incoming: ProjectedGameState,
): ProjectedGameState {
  if (!current) return incoming;
  if (incoming.matchId > current.matchId) return incoming;
  if (incoming.matchId === current.matchId && incoming.stateRevision >= current.stateRevision) {
    return incoming;
  }
  return current;
}

export function formatCardLabel(card: { suit: string; rank: number }): string {
  const rankMap: Record<number, string> = {
    1: 'A',
    11: 'J',
    12: 'Q',
    13: 'K',
  };
  const suitMap: Record<string, string> = {
    spades: '♠',
    hearts: '♥',
    diamonds: '♦',
    clubs: '♣',
  };
  const r = rankMap[card.rank] ?? String(card.rank);
  const s = suitMap[card.suit] ?? card.suit;
  return `${r}${s}`;
}
