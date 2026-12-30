import React from 'react';

// Seat order is stable across the lobby, the table and the sorted results.
export function portraitIndex(opponents: number, index: number) {
  return [[2], [1, 3], [1, 2, 3], [1, 3, 0, 4], [1, 2, 3, 0, 4]][opponents - 1]?.[index] ?? index;
}

export function assignTableAvatars(players: readonly { id: string }[], viewerId: string, pendingBots = 0) {
  const others = players.filter(p => p.id !== viewerId);
  return new Map(others.map((p, i) => [p.id, portraitIndex(others.length + pendingBots, i)]));
}

export function PlayerAvatar({ position, className = '' }: { position: number | undefined; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`kabbo-avatar ${position == null ? 'avatar-crane' : 'avatar-cast'} ${className}`}
      style={position == null ? undefined : { backgroundPositionX: position * 25 + '%' }}
    />
  );
}
