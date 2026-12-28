import type { ProjectedGameState } from '@kabbo/shared';

export interface ReconcileOptions {
  /**
   * True for a fresh authoritative `bind` snapshot from the server.
   * Establishes the active room and viewer identity unconditionally.
   */
  authoritative?: boolean;
}

export function reconcileState(
  current: ProjectedGameState | null,
  incoming: ProjectedGameState,
  options?: ReconcileOptions,
): ProjectedGameState {
  if (options?.authoritative || !current) return incoming;

  // Ignore foreign incremental snapshots outside the established room and viewer scope.
  if (
    (current.roomCode !== undefined &&
      incoming.roomCode !== undefined &&
      incoming.roomCode !== current.roomCode) ||
    (current.viewerId !== undefined &&
      incoming.viewerId !== undefined &&
      incoming.viewerId !== current.viewerId)
  ) {
    return current;
  }

  // A newer match can reset its revision.
  if (incoming.matchId > current.matchId) return incoming;

  // Preserve same-revision refresh for time-dependent projections.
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
