import React, { useRef } from 'react';

export interface TableSlot {
  slotIndex: number;
  occupied: boolean;
}

export interface PlayerHandProps {
  playerId: string;
  slots: TableSlot[];
  abandoned: boolean;
  onSelectSlot: (playerId: string, slotIndex: number) => void;
  compact?: boolean;
  gestureScopeKey?: string;
  claimedVacancySlotIndex?: number | null;
}

const SCROLL_THRESHOLD_PX = 8;

export const PlayerHand: React.FC<PlayerHandProps> = ({
  playerId,
  slots,
  abandoned,
  onSelectSlot,
  compact = false,
  gestureScopeKey = 'default',
  claimedVacancySlotIndex = null,
}) => {
  const pointerStartRef = useRef<{
    x: number;
    y: number;
    scopeKey: string;
    slotIndex: number;
  } | null>(null);
  const scrolledRef = useRef(false);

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
    if (e.detail !== 0 && (cancelled || !start ||
        start.scopeKey !== gestureScopeKey || start.slotIndex !== slot.slotIndex)) {
      return;
    }
    onSelectSlot(playerId, slot.slotIndex);
  };

  const renderSlotButton = (slot: TableSlot, isPenalty: boolean) => {
    const testId = `${playerId}-${slot.slotIndex}`;
    const targetable = isTargetable(slot);
    const label = slot.occupied
      ? `${playerId} slot ${slot.slotIndex}${isPenalty ? ' penalty' : ''}`
      : claimedVacancySlotIndex === slot.slotIndex
        ? `${playerId} slot ${slot.slotIndex} claimed vacancy`
        : `${playerId} slot ${slot.slotIndex} empty`;

    return (
      <button
        key={slot.slotIndex}
        type="button"
        data-testid={testId}
        aria-label={label}
        disabled={!targetable}
        className={[
          'kabbo-slot',
          isPenalty ? 'kabbo-slot--penalty' : 'kabbo-slot--base',
          slot.occupied ? 'kabbo-slot--occupied' : 'kabbo-slot--empty',
          compact ? 'kabbo-slot--compact' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={(e) => handlePointerDown(e, slot.slotIndex)}
        onPointerMove={handlePointerMove}
        onPointerCancel={handlePointerCancel}
        onClick={(e) => handleClick(slot, e)}
      >
        <span className="kabbo-slot__index">{slot.slotIndex}</span>
        <span className="kabbo-slot__state" aria-hidden="true">
          {slot.occupied ? '■' : '·'}
        </span>
      </button>
    );
  };

  return (
    <div className="kabbo-hand" data-testid={`hand-${playerId}`}>
      <div className="kabbo-hand__base-grid">
        {baseSlots.map((slot) => renderSlotButton(slot, false))}
      </div>
      {penaltySlots.length > 0 && (
        <div
          className="kabbo-hand__penalty-strip"
          data-testid={`penalty-strip-${playerId}`}
          role="region"
          aria-label={`${playerId} penalty cards (${penaltySlots.length})`}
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
