import React from 'react';
import { PlayerHand, TableSlot } from './PlayerHand';

export interface TableSeat {
  playerId: string;
  nickname: string;
  connected: boolean;
  abandoned: boolean;
  slots: TableSlot[];
}

export interface GameTableProps {
  seats: TableSeat[];
  localPlayerId: string;
  activePlayerId?: string;
  onSelectSlot: (playerId: string, slotIndex: number) => void;
  gestureScopeKey?: string;
  claimedVacancy?: { playerId: string; slotIndex: number } | null;
}

/**
 * Compute clockwise seat angles starting from bottom (90deg in CSS screen coords)
 * for the local player, distributing opponents evenly around the circle.
 */
function getSeatPositionStyle(indexFromLocal: number, totalSeats: number): React.CSSProperties {
  const angleDeg = 90 + (360 * indexFromLocal) / totalSeats;
  const angleRad = (angleDeg * Math.PI) / 180;
  // Elliptical radii (% of table container) with edge clearance for all viewports
  const rx = totalSeats >= 5 ? 34 : 33;
  const ry = totalSeats >= 5 ? 32 : 31;
  const leftPct = 50 + rx * Math.cos(angleRad);
  const topPct = 50 + ry * Math.sin(angleRad);
  return {
    left: `${leftPct.toFixed(2)}%`,
    top: `${topPct.toFixed(2)}%`,
  };
}

export const GameTable: React.FC<GameTableProps> = ({
  seats,
  localPlayerId,
  activePlayerId,
  onSelectSlot,
  gestureScopeKey,
  claimedVacancy = null,
}) => {
  const localIndex = Math.max(
    0,
    seats.findIndex((s) => s.playerId === localPlayerId),
  );
  const orderedSeats = seats.map((_, offset) => seats[(localIndex + offset) % seats.length]!);
  const compact = seats.length >= 5;

  return (
    <div
      className={`kabbo-table kabbo-table--seats-${seats.length}`}
      data-testid="game-table"
      role="region"
      aria-label="Kabbo circular game table"
    >
      <div className="kabbo-table__ring" aria-hidden="true" />

      <div className="kabbo-center-piles" data-testid="center-piles">
        <div className="kabbo-pile kabbo-pile--draw" aria-label="Draw pile">
          <span className="kabbo-pile__label">DRAW</span>
          <span className="kabbo-pile__count">32</span>
        </div>
        <div className="kabbo-pile kabbo-pile--discard" aria-label="Discard pile">
          <span className="kabbo-pile__label">DISC</span>
          <span className="kabbo-pile__face">K♠</span>
        </div>
      </div>

      {orderedSeats.map((seat, idx) => {
        const isLocal = seat.playerId === localPlayerId;
        const isActive = seat.playerId === activePlayerId;
        const posStyle = getSeatPositionStyle(idx, orderedSeats.length);
        const statusText = seat.abandoned
          ? 'Forfeited'
          : seat.connected
            ? 'Online'
            : 'Offline';

        return (
          <section
            key={seat.playerId}
            data-testid={`seat-${seat.playerId}`}
            style={posStyle}
            className={[
              'kabbo-seat',
              isLocal ? 'kabbo-seat--local' : 'kabbo-seat--opponent',
              isActive ? 'kabbo-seat--active' : '',
              seat.abandoned ? 'kabbo-seat--abandoned' : '',
              !seat.connected ? 'kabbo-seat--disconnected' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            aria-label={`${seat.nickname} (${statusText})`}
          >
            <header className="kabbo-seat__header">
              <span className="kabbo-seat__name" title={seat.nickname}>
                {seat.nickname}
              </span>
              <span className="kabbo-seat__status" aria-label={`Status: ${statusText}`}>
                {seat.abandoned ? '✕' : seat.connected ? '●' : '○'}
              </span>
            </header>
            <PlayerHand
              playerId={seat.playerId}
              slots={seat.slots}
              abandoned={seat.abandoned}
              onSelectSlot={onSelectSlot}
              compact={compact}
              {...(gestureScopeKey !== undefined ? { gestureScopeKey } : {})}
              claimedVacancySlotIndex={
                claimedVacancy && claimedVacancy.playerId === seat.playerId
                  ? claimedVacancy.slotIndex
                  : null
              }
            />
          </section>
        );
      })}
    </div>
  );
};
