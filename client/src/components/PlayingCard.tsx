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

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card = null,
  occupied,
  claimedVacancy = false,
  slotIndex,
}) => {
  if (card) {
    const red = isRedSuit(card.suit);
    const rank = formatRank(card.rank);
    const suit = formatSuit(card.suit);
    const pips = PIP_LAYOUT[card.rank];

    return (
      <span
        className={`kabbo-card kabbo-card--face${red ? ' kabbo-card--red' : ''}`}
        aria-hidden="true"
      >
        <span className="kabbo-card__index kabbo-card__index--tl">
          <b>{rank}</b>
          <i>{suit}</i>
        </span>

        {card.rank === 1 ? (
          <span className="kabbo-card__ace">{suit}</span>
        ) : pips ? (
          <span className="kabbo-card__pips">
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
          <span className="kabbo-card__court">
            <span className="kabbo-card__court-frame">
              <b>{rank}</b>
              <i>{suit}</i>
            </span>
          </span>
        )}

        <span className="kabbo-card__index kabbo-card__index--br">
          <b>{rank}</b>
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
