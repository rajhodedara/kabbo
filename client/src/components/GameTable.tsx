import { RoomCast, roomArt } from './RoomCast';
import { PlayerAvatar, portraitIndex } from './PlayerAvatar';
import React from 'react';
import type { Card, ActiveInspection, TableMove } from '@kabbo/shared';
import { PlayerHand, TableSlot } from './PlayerHand';
import { PlayingCard } from './PlayingCard';

export interface TableSeat {
  isBot?: boolean;
  playerId: string;
  nickname: string;
  connected: boolean;
  abandoned: boolean;
  slots: TableSlot[];
}

export interface GameTableProps {
  animateCast?: boolean;
  highlightedMove?: TableMove | null;
  seats: TableSeat[];
  centerContent?: React.ReactNode;
  canDraw?: boolean;
  onDraw?: () => void;
  inspections?: ActiveInspection[];
  localPlayerId: string;
  activePlayerId?: string;
  drawCount?: number;
  topDiscard?: Card | null;
  turnSecondsLeft?: number | null;
  onSelectSlot: (playerId: string, slotIndex: number) => void;
  gestureScopeKey?: string;
  claimedVacancy?: { playerId: string; slotIndex: number } | null;
  isSlotTargetable?: (playerId: string, slotIndex: number) => boolean;
  /** Content pinned beside the local hand, such as the drawn card. */
  heroAside?: React.ReactNode;
  /** Instruction pill attached to the local hand while a power targets it. */
  heroHint?: string | null;
  /** Instruction pill attached to the opponent rail while a power targets it. */
  opponentHint?: string | null;
}

export function getInitials(nickname: string): string {
  const cleaned = nickname.trim();
  if (!cleaned) return '?';
  const parts = cleaned
    .split(/[\s_-]+/)
    .map((p) => p.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
  }
  const alnum = cleaned.replace(/[^a-zA-Z0-9]/g, '');
  if (alnum.length >= 2) return alnum.slice(0, 2).toUpperCase();
  return (alnum[0] ?? cleaned[0] ?? '?').toUpperCase();
}

function seatStatus(seat: TableSeat, isActive: boolean): string {
  const base = seat.abandoned ? 'Forfeited' : seat.connected ? 'Online' : 'Offline';
  return `${seat.nickname} (${base}${isActive ? ', active turn' : ''})`;
}

export const GameTable: React.FC<GameTableProps> = ({
  animateCast = false,
  highlightedMove = null,
  seats,
  centerContent,
  canDraw = false,
  onDraw,
  inspections = [],
  localPlayerId,
  activePlayerId,
  drawCount = 0,
  topDiscard = null,
  turnSecondsLeft = null,
  onSelectSlot,
  gestureScopeKey,
  claimedVacancy = null,
  isSlotTargetable,
  heroAside,
  heroHint = null,
  opponentHint = null,
}) => {
  const localIndex = Math.max(
    0,
    seats.findIndex((s) => s.playerId === localPlayerId),
  );
  const localSeat = seats[localIndex]!;
  const opponents = seats.filter((_, offset) => offset !== localIndex);
  const isLocalActive = localSeat.playerId === activePlayerId;


  return (
    <div
      className={`kabbo-table salon-table kabbo-table--seats-${seats.length}`}
      style={roomArt(seats.length)}
      data-testid="game-table"
      role="region"
      aria-label="Kabbo game table"
    >
      {animateCast && <RoomCast
        reduced={false}
        seats={seats.length}
        active={opponents.findIndex(s => s.playerId === activePlayerId)}
        actor={opponents.findIndex(s => s.playerId === highlightedMove?.actor)}
        other={highlightedMove?.kind === 'kingSwap' ? opponents.findIndex(s => s.playerId === highlightedMove.other) : -1}
        move={highlightedMove}
      />}
      <div className="kabbo-hero">
      <section
        className={[
          'kabbo-seat',
          'kabbo-seat--local',
          isLocalActive ? 'kabbo-seat--active' : '',
          highlightedMove?.kind === 'burst' && highlightedMove.actor === localSeat.playerId ? 'burst-seat' : '',
          localSeat.abandoned ? 'kabbo-seat--abandoned' : '',
          !localSeat.connected ? 'kabbo-seat--disconnected' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-testid={`seat-${localSeat.playerId}`}
        aria-label={seatStatus(localSeat, isLocalActive)}
      >
        <header className="kabbo-seat__header kabbo-seat__header--hero">
          <span className="kabbo-hero__identity">
            <span className="kabbo-seat__name" title={localSeat.nickname}>
              {localSeat.nickname}
            </span>
            <span className="kabbo-hero__label">Your hand</span>
          </span>
          {isLocalActive && (
            <span className="kabbo-seat__turn-pill">
              {turnSecondsLeft !== null ? `${turnSecondsLeft}s` : 'Your turn'}
            </span>
          )}
          <span className="kabbo-seat__status" aria-hidden="true">
            {localSeat.abandoned ? '✕' : localSeat.connected ? '●' : '○'}
          </span>
        </header>

        {heroHint && (
          <span className="seat-hint seat-hint--hero" data-testid="power-status">
            {heroHint}
          </span>
        )}

        <div className="kabbo-hero__row">
          <PlayerHand
            highlightedMove={highlightedMove}
            playerId={localSeat.playerId}
            playerName={localSeat.nickname}
            inspections={inspections.filter((i) => i.targetPlayerId === localSeat.playerId)}
            slots={localSeat.slots}
            abandoned={localSeat.abandoned}
            onSelectSlot={onSelectSlot}
            compact={false}
            layout="row"
            {...(gestureScopeKey !== undefined ? { gestureScopeKey } : {})}
            claimedVacancySlotIndex={
              claimedVacancy && claimedVacancy.playerId === localSeat.playerId
                ? claimedVacancy.slotIndex
                : null
            }
            {...(isSlotTargetable ? { isSlotTargetable } : {})}
          />
          {heroAside && <div className="kabbo-hero__aside">{heroAside}</div>}
        </div>
      </section>
      </div>

      <div className="kabbo-tray">
        <div className="kabbo-tray__keyline" aria-hidden="true" />
        <div className="felt-print" aria-hidden="true"><span>♠</span><span>♥</span><span>♣</span><span>♦</span></div>

        {opponentHint && (
          <span className="seat-hint seat-hint--opponents" data-testid="power-status">
            {opponentHint}
          </span>
        )}

        <div className="kabbo-opponents" role="group" aria-label="Other players">
          {[0, 1].map((railIndex) => {
            const half = opponents.length <= 3 ? opponents.length : Math.ceil(opponents.length / 2);
            const railSeats =
              opponents.length === 0
                ? []
                : railIndex === 0
                  ? opponents.slice(0, half)
                  : opponents.slice(half);
            if (railSeats.length === 0) return null;
            return (
              <div
                key={railIndex}
                className={`kabbo-opponents__rail kabbo-opponents__rail--${
                  railIndex === 0 ? 'left' : 'right'
                }`}
              >
                {railSeats.map((seat) => {
                  const isActive = seat.playerId === activePlayerId;
                  const statusText = seat.isBot ? 'Bot' : seat.abandoned
                    ? 'Forfeited'
                    : seat.connected
                      ? 'Online'
                      : 'Offline';

                  return (
                    <section
                      key={seat.playerId}
                      data-testid={`seat-${seat.playerId}`}
                      className={[
                        'kabbo-seat',
                        'kabbo-seat--opponent',
                        isActive ? 'kabbo-seat--active' : '',
                        highlightedMove?.kind === 'burst' && highlightedMove.actor === seat.playerId ? 'burst-seat' : '',
                        seat.isBot ? 'bot-seat' : '',
                        seat.abandoned ? 'kabbo-seat--abandoned' : '',
                        !seat.connected ? 'kabbo-seat--disconnected' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-label={`${seat.nickname} (${statusText}${isActive ? ', active turn' : ''})`}
                    >
                      <header className="kabbo-seat__header">
                        <PlayerAvatar position={portraitIndex(opponents.length, opponents.indexOf(seat))} />
                        <span className="kabbo-seat__name" title={seat.nickname}>
                          {seat.nickname}
                        </span>
                        {seat.isBot && <span className="bot-tag">Bot</span>}
                        {isActive && (
                          <span className="kabbo-seat__turn-pill">
                            {turnSecondsLeft !== null ? `${turnSecondsLeft}s` : 'Turn'}
                          </span>
                        )}
                        <span className="kabbo-seat__status" aria-hidden="true" title={statusText}>
                          {seat.abandoned ? '✕' : seat.connected ? '●' : '○'}
                        </span>
                      </header>
                      <PlayerHand
                        highlightedMove={highlightedMove}
                        playerId={seat.playerId}
                        playerName={seat.nickname}
                        inspections={inspections.filter(
                          (i) => i.targetPlayerId === seat.playerId,
                        )}
                        slots={seat.slots}
                        abandoned={seat.abandoned}
                        onSelectSlot={onSelectSlot}
                        compact={seats.length >= 5}
                        {...(gestureScopeKey !== undefined ? { gestureScopeKey } : {})}
                        claimedVacancySlotIndex={
                          claimedVacancy && claimedVacancy.playerId === seat.playerId
                            ? claimedVacancy.slotIndex
                            : null
                        }
                        {...(isSlotTargetable ? { isSlotTargetable } : {})}
                      />
                    </section>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="table-center">
          <div className="table-center__copy">
            {centerContent ?? (
              <div className="table-message">
                <span className="table-message__turn">Your turn</span>
                <strong>Draw a card.</strong>
                <span>The deck is ready.</span>
              </div>
            )}
          </div>

          <div
            className="kabbo-center-piles"
            data-testid="center-piles"
            role="group"
            aria-label="Center piles"
          >
            <div className="table-deck">
              <button
                type="button"
                aria-label="Draw"
                disabled={!canDraw}
                onClick={onDraw}
                className="kabbo-pile kabbo-pile--draw"
                style={{ '--stack-depth': Math.ceil(drawCount / 6) + 'px' } as React.CSSProperties}
                data-testid="table-draw-pile"
              >
                <PlayingCard occupied={drawCount > 0} />
              </button>
              {drawCount > 0 && <span className="pile-count kabbo-tabular">{drawCount}</span>}
              <span className="pile-caption">{canDraw ? 'Draw' : 'Deck'}</span>
            </div>
            <div className="table-deck">
              <div className="kabbo-pile kabbo-pile--discard" data-testid="table-discard-pile">
                <PlayingCard card={topDiscard} occupied={Boolean(topDiscard)} />
              </div>
              <span className="pile-caption">Discard</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
