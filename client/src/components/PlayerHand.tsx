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
}

const SCROLL_THRESHOLD_PX = 8;

export const PlayerHand: React.FC<PlayerHandProps> = ({
  playerId,
  slots,
  abandoned,
  onSelectSlot,
  compact = false,
}) => {
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const scrolledRef = useRef(false);

  const baseSlots: TableSlot[] = [0, 1, 2, 3].map((idx) => {
    const found = slots.find((s) => s.slotIndex === idx);
    return found ?? { slotIndex: idx, occupied: false };
  });

  const penaltySlots = slots
    .filter((s) => s.slotIndex >= 4)
    .sort((a, b) => a.slotIndex - b.slotIndex);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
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

  const handleClick = (slot: TableSlot) => {
    if (abandoned || !slot.occupied || scrolledRef.current) {
      scrolledRef.current = false;
      pointerStartRef.current = null;
      return;
    }
    pointerStartRef.current = null;
    onSelectSlot(playerId, slot.slotIndex);
  };

  const renderSlotButton = (slot: TableSlot, isPenalty: boolean) => {
    const testId = `${playerId}-${slot.slotIndex}`;
    const label = slot.occupied
      ? `${playerId} slot ${slot.slotIndex}${isPenalty ? ' penalty' : ''}`
      : `${playerId} slot ${slot.slotIndex} empty`;

    return (
      <button
        key={slot.slotIndex}
        type="button"
        data-testid={testId}
        aria-label={label}
        disabled={abandoned || !slot.occupied}
        className={[
          'kabbo-slot',
          isPenalty ? 'kabbo-slot--penalty' : 'kabbo-slot--base',
          slot.occupied ? 'kabbo-slot--occupied' : 'kabbo-slot--empty',
          compact ? 'kabbo-slot--compact' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onClick={() => handleClick(slot)}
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
