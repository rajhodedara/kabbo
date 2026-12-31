import React from 'react';
import type { Card } from '@kabbo/shared';

export interface PlayingCardProps {
  /** Authorized public or private card face. Omit for face-down or empty slots. */
  card?: Card | null;
  /** True when the slot holds a card (face-up if `card` is provided, otherwise face-down). */
  occupied: boolean;
  /** True when an opponent-burst just vacated this slot and transfer is pending. */
  claimedVacancy?: boolean;
  /** Slot number pill, shown only while the slot is a legal target or a claimed vacancy. */
  slotIndex?: number | null;
}

const RANK_TEXT: Record<number, string> = {
  1: 'A',
  11: 'J',
  12: 'Q',
  13: 'K',
};

const SUIT_GLYPH: Record<string, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

/**
 * Traditional pip positions in percent of the card field. Pips below the middle
 * are rotated 180deg, which is what makes a real deck read as a deck.
 */
const PIP_LAYOUT: Record<number, Array<[number, number]>> = {
  2: [[50, 17], [50, 83]],
  3: [[50, 17], [50, 50], [50, 83]],
  4: [[28, 17], [72, 17], [28, 83], [72, 83]],
  5: [[28, 17], [72, 17], [50, 50], [28, 83], [72, 83]],
  6: [[28, 17], [72, 17], [28, 50], [72, 50], [28, 83], [72, 83]],
  7: [[28, 17], [72, 17], [50, 33], [28, 50], [72, 50], [28, 83], [72, 83]],
  8: [
    [28, 17], [72, 17], [50, 33], [28, 50],
    [72, 50], [50, 67], [28, 83], [72, 83],
  ],
  9: [
    [28, 17], [72, 17], [28, 39], [72, 39], [50, 50],
    [28, 61], [72, 61], [28, 83], [72, 83],
  ],
  10: [
    [28, 17], [72, 17], [50, 28], [28, 39], [72, 39],
    [28, 61], [72, 61], [50, 72], [28, 83], [72, 83],
  ],
};

export function isRedSuit(suit: string): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function formatRank(rank: number): string {
  return RANK_TEXT[rank] ?? String(rank);
}

export function formatSuit(suit: string): string {
  return SUIT_GLYPH[suit] ?? suit;
}

const suitPaths: Record<string, string> = {
  hearts: 'M10 19C8 16 1 11 1 6A5 5 0 0 1 10 3.5 5 5 0 0 1 19 6C19 11 12 16 10 19Z',
  diamonds: 'M10 0 18 10 10 20 2 10Z',
  spades: 'M10 0C8 3 1 7 1 11A4.6 4.6 0 0 0 9.2 14Q9 17 6 19H14Q11 17 10.8 14A4.6 4.6 0 0 0 19 11C19 7 12 3 10 0Z',
  clubs: 'M7 9A5 5 0 1 1 13 9 4.5 4.5 0 1 1 11 14Q11 17 14 19H6Q9 17 9 14A4.5 4.5 0 1 1 7 9Z',
};

// Two rotationally symmetric portraits share one small set of paths.
function Court({ rank }: { rank: number }) {
  const crown = rank === 13 ? 'M5 3 12 8 17 1 22 8 29 3 26 13H8Z'
    : rank === 12 ? 'M6 6Q12 1 14 7L17 1 20 7Q22 1 28 6L25 13H9Z'
    : 'M5 10Q13 -4 27 7L29 12H6Z';
  return (
    <svg className="kabbo-card__portrait" viewBox="0 0 40 76" fill="currentColor">
      {[0, 180].map(angle => (
        <g key={angle} transform={`rotate(${angle} 20 38)`}>
          <path d="M7 12H25L20 29 36 33 40 38H0L3 31 10 27Z" />
          <path fill="#e8ad62" d={crown} />
          <path fill="#ffe2ac" d="M14 14H25L29 21H26L25 26H20L18 30 13 25 17 20Z" />
          <path d="M19 16H25L22 19Z" />
          <path stroke="#e8ad62" strokeWidth="2" fill="none" d="M4 37 12 30 21 37 30 32M10 13 6 24" />
          <path fill="#ac2836" d="M15 9 17 5 19 9 17 12Z" />
        </g>
      ))}
    </svg>
  );
}

const PlayingCardBase: React.FC<PlayingCardProps> = ({
  card = null,
  occupied,
  claimedVacancy = false,
  slotIndex,
}) => {
  if (card) {
    const red = isRedSuit(card.suit);
    const isHeroKing = card.suit === 'hearts' && card.rank === 13;
    const rank = formatRank(card.rank);
    const suit = (
      <svg viewBox="0 0 20 20" width="1em" height="1em" fill="currentColor">
        <path d={suitPaths[card.suit]} />
      </svg>
    );
    const pips = PIP_LAYOUT[card.rank];

    return (
      <span
        className={`kabbo-card kabbo-card--face${red ? ' kabbo-card--red' : ''}${isHeroKing ? ' kabbo-card--hero-king' : ''}`}
        aria-hidden="true"
      >
        <span className="kabbo-card__index kabbo-card__index--tl">
          <b className={card.rank === 6 || card.rank === 9 ? 'kabbo-card__rank-bar' : undefined}>{rank}</b>
          <i>{suit}</i>
        </span>

        {card.rank === 1 ? (
          <span className="kabbo-card__ace">{suit}</span>
        ) : pips ? (
          <span className="kabbo-card__pips" data-rank={card.rank}>
            {pips.map(([x, y], i) => (
              <i
                key={i}
                className="kabbo-card__pip"
                style={
                  {
                    left: `${x}%`,
                    top: `${y}%`,
                    transform: `translate(-50%, -50%) rotate(${y > 50 ? 180 : 0}deg)`,
                  } as React.CSSProperties
                }
              >
                {suit}
              </i>
            ))}
          </span>
        ) : (
          <span className="kabbo-card__court" data-rank={card.rank}>
            <Court rank={card.rank} />
          </span>
        )}

        <span className="kabbo-card__index kabbo-card__index--br">
          <b className={card.rank === 6 || card.rank === 9 ? 'kabbo-card__rank-bar' : undefined}>{rank}</b>
          <i>{suit}</i>
        </span>
      </span>
    );
  }

  if (occupied) {
    return (
      <span className="kabbo-card kabbo-card--back" aria-hidden="true">
        <span className="kabbo-card__back-star" />
        {slotIndex != null && (
          <span className="kabbo-card__slot-pill">{slotIndex + 1}</span>
        )}
      </span>
    );
  }

  return (
    <span
      className={`kabbo-card kabbo-card--empty-mark${claimedVacancy ? ' kabbo-card--claimed' : ''}`}
      aria-hidden="true"
    />
  );
};

export const PlayingCard = React.memo(
  PlayingCardBase,
  (prev, next) =>
    prev.occupied === next.occupied &&
    prev.claimedVacancy === next.claimedVacancy &&
    prev.slotIndex === next.slotIndex &&
    prev.card?.suit === next.card?.suit &&
    prev.card?.rank === next.card?.rank,
);
