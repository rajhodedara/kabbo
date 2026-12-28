import React from 'react';

export interface PlayerAvatarProps {
  name: string;
  isBot?: boolean;
  variant?: 'local' | 'human' | 'bot';
  className?: string;
  /** Optional collision-free avatar path computed by `assignTableAvatars`. */
  src?: string;
}

const HUMAN_AVATARS = [
  '/avatars/human-1.svg',
  '/avatars/human-2.svg',
  '/avatars/human-3.svg',
  '/avatars/human-4.svg',
  '/avatars/human-5.svg',
  '/avatars/human-6.svg',
  '/avatars/human-7.svg',
  '/avatars/human-8.svg',
] as const;

const BOT_AVATARS = [
  '/avatars/bot-1.svg',
  '/avatars/bot-2.svg',
  '/avatars/bot-3.svg',
  '/avatars/bot-4.svg',
  '/avatars/bot-5.svg',
  '/avatars/bot-6.svg',
  '/avatars/bot-7.svg',
  '/avatars/bot-8.svg',
] as const;

function hashName(input: string): number {
  const s = input.trim().toLowerCase() || 'kabbo';
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministically assigns a unique SVG avatar to every player/bot in a room.
 * Sorts by id so every connected client renders the exact same collision-free mapping.
 * Since max seats = 6 and each pool has 8 unique SVGs, duplicates cannot happen.
 */
export function assignTableAvatars(
  players: ReadonlyArray<{ id: string; nickname: string; isBot?: boolean }>,
): Map<string, string> {
  const ordered = [...players].sort((a, b) => a.id.localeCompare(b.id));
  const usedHuman = new Set<number>();
  const usedBot = new Set<number>();
  const map = new Map<string, string>();

  for (const p of ordered) {
    const isBot = Boolean(p.isBot);
    const pool = isBot ? BOT_AVATARS : HUMAN_AVATARS;
    const used = isBot ? usedBot : usedHuman;
    let idx = hashName(p.nickname) % pool.length;
    for (let step = 0; step < pool.length; step++) {
      if (!used.has(idx)) break;
      idx = (idx + 1) % pool.length;
    }
    used.add(idx);
    map.set(p.id, pool[idx]!);
  }

  return map;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  name,
  isBot = false,
  variant,
  className,
  src,
}) => {
  const pool = isBot ? BOT_AVATARS : HUMAN_AVATARS;
  const resolvedSrc = src ?? pool[hashName(name) % pool.length]!;
  const resolvedVariant = variant ?? (isBot ? 'bot' : 'human');

  return (
    <span
      className={['kabbo-avatar', `kabbo-avatar--${resolvedVariant}`, className]
        .filter(Boolean)
        .join(' ')}
      aria-hidden="true"
    >
      <img src={resolvedSrc} alt="" draggable={false} decoding="async" />
    </span>
  );
};
