import React, { useRef } from 'react';
import type { ActiveInspection, TableMove } from '@kabbo/shared';
import { formatCardLabel } from '../state/view';
import { PlayingCard } from './PlayingCard';

export interface TableSlot {
  slotIndex: number;
  occupied: boolean;
}

export interface PlayerHandProps {
  highlightedMove?: TableMove | null;
  playerId: string;
  inspections?: ActiveInspection[];
  playerName?: string;
  slots: TableSlot[];
  abandoned: boolean;
  onSelectSlot: (playerId: string, slotIndex: number) => void;
  compact?: boolean;
  /** `row` is the hero hand; `grid` is the compact opponent formation. */
  layout?: 'grid' | 'row';
  gestureScopeKey?: string;
  claimedVacancySlotIndex?: number | null;
  isSlotTargetable?: (playerId: string, slotIndex: number) => boolean;
}

const SCROLL_THRESHOLD_PX = 8;

export const PlayerHand: React.FC<PlayerHandProps> = ({
  highlightedMove,
  playerId,
  inspections = [],
  playerName,
  slots,
  abandoned,
  onSelectSlot,
  compact = false,
  layout = 'grid',
  gestureScopeKey = 'default',
  claimedVacancySlotIndex = null,
  isSlotTargetable,
}) => {
  const pointerStartRef = useRef<{
    x: number;
    y: number;
    scopeKey: string;
    slotIndex: number;
  } | null>(null);
  const scrolledRef = useRef(false);
  const handRef = useRef<HTMLDivElement>(null);
  const openSlots = useRef<number[]>([]);
  React.useLayoutEffect(() => {
    const previous = openSlots.current;
    openSlots.current = inspections.map(i => i.slotIndex);
    if (!previous.length || document.hidden || document.documentElement.dataset.reducedMotion === 'true'
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const i of previous) {
      if (openSlots.current.includes(i)) continue;
      // Revoked faces leave the DOM immediately. Only the back folds down.
      const card = handRef.current?.querySelector<HTMLElement>(`[data-slot="${i}"] .kabbo-card--back`);
      card?.animate?.([
        { transform: 'perspective(430px) translateY(-9px) rotateY(86deg) scale(1.08)' },
        { transform: 'perspective(430px) translateY(1px) rotateY(-3deg)', offset: .79 },
        { transform: 'none' },
      ], { duration: 185, easing: 'cubic-bezier(.21,.68,.36,1)', id: 'peek-close' });
    }
  }, [inspections]);

  const baseSlots: TableSlot[] = [0, 1, 2, 3].map((idx) => {
    const found = slots.find((s) => s.slotIndex === idx);
    return found ?? { slotIndex: idx, occupied: false };
  });

  const penaltySlots = slots
    .filter((s) => s.slotIndex >= 4)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const handlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    slotIndex: number,
  ) => {
    pointerStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      scopeKey: gestureScopeKey,
      slotIndex,
    };
    scrolledRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pointerStartRef.current) return;
    const dx = Math.abs(e.clientX - pointerStartRef.current.x);
    const dy = Math.abs(e.clientY - pointerStartRef.current.y);
    if (dx > SCROLL_THRESHOLD_PX || dy > SCROLL_THRESHOLD_PX) {
      scrolledRef.current = true;
    }
  };

  const handlePointerCancel = () => {
    pointerStartRef.current = null;
    scrolledRef.current = true;
  };

  const isTargetable = (slot: TableSlot) =>
    !abandoned && (slot.occupied || claimedVacancySlotIndex === slot.slotIndex);

  const handleClick = (slot: TableSlot, e: React.MouseEvent<HTMLButtonElement>) => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    const cancelled = scrolledRef.current;
    scrolledRef.current = false;
    if (!isTargetable(slot)) return;
    if (
      e.detail !== 0 &&
      (cancelled ||
        !start ||
        start.scopeKey !== gestureScopeKey ||
        start.slotIndex !== slot.slotIndex)
    ) {
      return;
    }
    onSelectSlot(playerId, slot.slotIndex);
  };

  const ownerLabel = playerName ?? playerId;

  const renderSlotButton = (slot: TableSlot, isPenalty: boolean) => {
    const move = highlightedMove;
    const changed = slot.occupied && move && 'slot' in move && (
      (move.actor === playerId && move.slot === slot.slotIndex) ||
      (move.kind === 'kingSwap' && move.other === playerId && move.otherSlot === slot.slotIndex)
    );
    const inspection = inspections.find(i => i.slotIndex === slot.slotIndex);
    const testId = `${playerId}-${slot.slotIndex}`;
    const targetable = isTargetable(slot);
    const claimed = claimedVacancySlotIndex === slot.slotIndex;
    const highlighted = targetable && isSlotTargetable ? isSlotTargetable(playerId, slot.slotIndex) : false;
    const positionLabel = isPenalty ? `penalty card ${slot.slotIndex + 1}` : `card ${slot.slotIndex + 1}`;
    const label = slot.occupied
      ? `${ownerLabel}, ${positionLabel}, face down`
      : claimed
        ? `${ownerLabel}, ${positionLabel}, claimed vacancy`
        : `${ownerLabel}, ${positionLabel}, empty`;

    return (
      <button
        key={slot.slotIndex}
        type="button"
        data-testid={testId}
        data-slot={slot.slotIndex}
        aria-label={inspection ? label.replace('face down', formatCardLabel(inspection.card)) : label}
        disabled={!targetable}
        className={[
          'kabbo-slot',
          isPenalty ? 'kabbo-slot--penalty' : 'kabbo-slot--base',
          slot.occupied ? 'kabbo-slot--occupied' : 'kabbo-slot--empty',
          claimed ? 'kabbo-slot--claimed-vacancy' : '',
          highlighted ? 'kabbo-slot--targetable' : '',
          inspection ? 'kabbo-slot--inspected' : '',
          compact ? 'kabbo-slot--compact' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={(e) => handlePointerDown(e, slot.slotIndex)}
        onPointerMove={handlePointerMove}
        onPointerCancel={handlePointerCancel}
        onClick={(e) => handleClick(slot, e)}
      >
        {changed && <span aria-hidden="true" className="changed-slot">↔ {slot.slotIndex + 1}</span>}
        {inspection && <span className="kabbo-sr-only" data-testid="inspection-face">{formatCardLabel(inspection.card)}</span>}
        {inspection && <span aria-hidden="true" className="kabbo-card kabbo-card--back peek-cover" />}
        <PlayingCard
          key={inspection ? 'face' : 'back'}
          card={inspection?.card ?? null}
          occupied={slot.occupied}
          claimedVacancy={claimed}
          slotIndex={highlighted || claimed ? slot.slotIndex : null}
        />
      </button>
    );
  };

  return (
    <div
      className={`kabbo-hand kabbo-hand--${layout}`}
      ref={handRef}
      data-testid={`hand-${playerId}`}
    >
      <div className="kabbo-hand__base-grid">
        {baseSlots.map((slot) => renderSlotButton(slot, false))}
      </div>
      {penaltySlots.length > 0 && (
        <div
          className="kabbo-hand__penalty-strip"
          data-testid={`penalty-strip-${playerId}`}
          role="region"
          aria-label={`${ownerLabel} penalty cards (${penaltySlots.length})`}
          onScroll={() => {
            scrolledRef.current = true;
          }}
        >
          {penaltySlots.map((slot) => renderSlotButton(slot, true))}
        </div>
      )}
    </div>
  );
};
