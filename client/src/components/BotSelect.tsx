import React from 'react';
import { ChevronDown } from 'lucide-react';

interface BotSelectProps {
  value: number;
  onChange: (count: number) => void;
  disabled?: boolean;
  openSeats?: number;
}

export function BotSelect({ value, onChange, disabled, openSeats }: BotSelectProps) {
  const min = openSeats === undefined ? 1 : 0;
  const max = openSeats ?? 5;
  return (
    <span className="bot-select">
      <select
        aria-label="Bot opponents"
        value={value}
        disabled={disabled}
        onChange={event => onChange(Number(event.target.value))}
      >
        {Array.from({ length: max - min + 1 }, (_, index) => {
          const count = min + index;
          return (
            <option key={count} value={count}>
              {count === 0 ? 'None' : count === 1 ? '1 bot' : count + ' bots'}
            </option>
          );
        })}
      </select>
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  );
}
