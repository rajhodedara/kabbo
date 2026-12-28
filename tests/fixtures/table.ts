import React, { useState } from 'react';
import { GameTable, TableSeat } from '../../client/src/components/GameTable';

function buildSeats(count: number, longNames: boolean): TableSeat[] {
  return Array.from({ length: count }, (_, i) => {
    const id = `p${i + 1}`;
    const nickname = longNames
      ? `Player_${i + 1}_VeryLongNicknameForWrappingTest`
      : i === 0
        ? 'You (P1)'
        : `Player ${i + 1}`;
    return {
      playerId: id,
      nickname,
      connected: i !== 2,
      abandoned: false,
      slots: [0, 1, 2, 3].map((slotIndex) => ({ slotIndex, occupied: true })),
    };
  });
}

export const TableFixtureApp: React.FC = () => {
  const [seatCount, setSeatCount] = useState(6);
  const [longNames, setLongNames] = useState(false);
  const [seats, setSeats] = useState<TableSeat[]>(() => buildSeats(6, false));
  const [selection, setSelection] = useState<string>('none');
  const [commandCount, setCommandCount] = useState<number>(0);

  const handleSeatCountChange = (count: number) => {
    setSeatCount(count);
    setSeats(buildSeats(count, longNames));
  };

  const handleToggleLongNames = () => {
    const next = !longNames;
    setLongNames(next);
    setSeats((prev) =>
      prev.map((s, i) => ({
        ...s,
        nickname: next
          ? `Player_${i + 1}_VeryLongNicknameForWrappingTest`
          : i === 0
            ? 'You (P1)'
            : `Player ${i + 1}`,
      })),
    );
  };

  const handleRemoveSlot1 = () => {
    setSeats((prev) =>
      prev.map((s, i) =>
        i === 0
          ? {
              ...s,
              slots: s.slots.map((sl) =>
                sl.slotIndex === 1 ? { ...sl, occupied: false } : sl,
              ),
            }
          : s,
      ),
    );
  };

  const handleForfeitSeat = () => {
    setSeats((prev) =>
      prev.map((s, i) => (i === 1 ? { ...s, abandoned: true } : s)),
    );
  };

  const handleAppendPenalty = () => {
    setSeats((prev) =>
      prev.map((s, i) => {
        if (i !== 0) return s;
        const maxIdx = s.slots.reduce((m, sl) => Math.max(m, sl.slotIndex), 3);
        return {
          ...s,
          slots: [...s.slots, { slotIndex: maxIdx + 1, occupied: true }],
        };
      }),
    );
  };

  const handleOverflow = () => {
    setSeats((prev) =>
      prev.map((s) => {
        const extra = [4, 5, 6, 53].map((slotIndex) => ({
          slotIndex,
          occupied: true,
        }));
        return {
          ...s,
          slots: [
            ...s.slots.filter((sl) => sl.slotIndex < 4),
            ...extra,
          ],
        };
      }),
    );
  };

  const handleReset = () => {
    setSeats(buildSeats(seatCount, longNames));
    setSelection('none');
    setCommandCount(0);
  };

  const handleSelectSlot = (playerId: string, slotIndex: number) => {
    setSelection(`${playerId}-${slotIndex}`);
    setCommandCount((c) => c + 1);
  };

  return React.createElement(
    'div',
    { className: 'kabbo-fixture-shell' },
    React.createElement(
      'div',
      { className: 'kabbo-fixture-toolbar' },
      React.createElement(
        'label',
        null,
        'Seats ',
        React.createElement(
          'select',
          {
            'aria-label': 'Seat count',
            value: seatCount,
            onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
              handleSeatCountChange(Number(e.target.value)),
          },
          [2, 3, 4, 5, 6].map((n) =>
            React.createElement('option', { key: n, value: n }, String(n)),
          ),
        ),
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleToggleLongNames },
        longNames ? 'Short names' : 'Long names',
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleRemoveSlot1 },
        'Remove slot 1',
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleForfeitSeat },
        'Forfeit seat',
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleAppendPenalty },
        'Append penalty',
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleOverflow },
        'Overflow',
      ),
      React.createElement(
        'button',
        { type: 'button', onClick: handleReset },
        'Reset',
      ),
      React.createElement(
        'div',
        { className: 'kabbo-fixture-status' },
        React.createElement(
          'span',
          null,
          'Selected: ',
          React.createElement('strong', { 'data-testid': 'selection' }, selection),
        ),
        React.createElement(
          'span',
          null,
          'Commands: ',
          React.createElement('strong', { 'data-testid': 'command-count' }, String(commandCount)),
        ),
      ),
    ),
    React.createElement(GameTable, {
      seats,
      localPlayerId: 'p1',
      activePlayerId: 'p1',
      drawCount: 32,
      topDiscard: { suit: 'hearts', rank: 10 },
      turnSecondsLeft: 24,
      onSelectSlot: handleSelectSlot,
    }),
  );
};
