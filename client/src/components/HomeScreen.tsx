import React, { useState } from 'react';
import { invitedRoom } from '../net/invite';
import {
  Bot,
  CircleHelp,
  Gauge,
  Plus,
  UserRound,
  ArrowRight,
  LockKeyhole,
} from 'lucide-react';
import type { Card } from '@kabbo/shared';

import { TableArt } from './TableArt';
import { PlayingCard } from './PlayingCard';
import { HowToPlayModal } from './HowToPlayModal';

export interface HomeScreenProps {
  onCreateRoom: (nickname: string, botCount?: number) => Promise<void>;
  onJoinRoom: (roomCode: string, nickname: string) => Promise<void>;
  error: string | null;
  isBusy?: boolean;
  busyLabel?: string | null;
  onCancelPending?: () => void;
  canRetryRestore?: boolean;
  onRetryRestore?: () => void;
  reducedMotion?: boolean;
  onToggleReducedMotion?: (next: boolean) => void;
}

const PREVIEW_CARDS: Array<{
  id: string;
  card: Card;
  label: string;
  pill: string;
  tone: 'mint' | 'royal' | 'brass';
}> = [
  {
    id: 'ace-spades',
    card: { suit: 'spades', rank: 1 },
    label: 'Ace of Spades, minus 1 point',
    pill: '-1',
    tone: 'mint',
  },
  {
    id: 'king-hearts',
    card: { suit: 'hearts', rank: 13 },
    label: 'King of Hearts, 0 points',
    pill: '0',
    tone: 'royal',
  },
  {
    id: 'queen-diamonds',
    card: { suit: 'diamonds', rank: 12 },
    label: 'Queen of Diamonds, peek opponent',
    pill: 'Peek opp',
    tone: 'brass',
  },
  {
    id: 'king-spades',
    card: { suit: 'spades', rank: 13 },
    label: 'King of Spades, swap card',
    pill: 'Swap',
    tone: 'brass',
  },
];

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onCreateRoom,
  onJoinRoom,
  error,
  isBusy = false,
  busyLabel = null,
  onCancelPending,
  canRetryRestore = false,
  onRetryRestore,
  reducedMotion = false,
  onToggleReducedMotion,
}) => {
  const [botCount, setBotCount] = useState(3);
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState(() => invitedRoom(window.location.hash));
  const [localBusy, setLocalBusy] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [peekedIds, setPeekedIds] = useState<string[]>([]);
  const busy = isBusy || localBusy;

  const trimmedNickname = nickname.trim();
  const normalizedCode = roomCode.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);

  const togglePeekCard = (id: string) => {
    setPeekedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 2) return [prev[1]!, id];
      return [...prev, id];
    });
  };

  const handleCreate = async (e: React.FormEvent | React.MouseEvent, solo = false) => {
    e.preventDefault();
    if ((!solo && !trimmedNickname) || busy) return;
    setLocalBusy(true);
    try {
      await onCreateRoom(trimmedNickname || 'Player', solo ? botCount : undefined);
    } finally {
      setLocalBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmedNickname || normalizedCode.length !== 6 || busy) return;
    setLocalBusy(true);
    try {
      await onJoinRoom(normalizedCode, trimmedNickname);
    } finally {
      setLocalBusy(false);
    }
  };

  return (
    <div className="title-screen" data-reduced-motion={reducedMotion}>
      <TableArt />

      <header className="title-bar">
        <button
          type="button"
          className="kabbo-btn kabbo-btn--ghost title-bar__pill"
          onClick={() => setHowToOpen(true)}
        >
          <CircleHelp size={16} aria-hidden="true" />
          How to play
        </button>
        {onToggleReducedMotion && (
          <button
            type="button"
            className="kabbo-btn kabbo-btn--ghost title-bar__pill"
            aria-pressed={reducedMotion}
            onClick={() => onToggleReducedMotion(!reducedMotion)}
          >
            <Gauge size={16} aria-hidden="true" />
            {reducedMotion ? 'Motion: Reduced' : 'Motion: Standard'}
          </button>
        )}
      </header>

      <main className="title-main">
        <section className="title-hero" aria-label="Kabbo title centerpiece">
          <p className="title-eyebrow">2–6 PLAYERS · MEMORY · REAL-TIME BURST</p>
          <h1 className="title-wordmark">Kabbo</h1>
          <h2 className="title-tagline">A card game of memory and nerve.</h2>

          <div className="fan-stage">
            <div className="fan-hand" role="group" aria-label="Interactive Kabbo preview cards">
              {PREVIEW_CARDS.map((item, idx) => {
                const flipped = peekedIds.includes(item.id);
                return (
                  <div key={item.id} className={`fan-slot fan-slot--${idx}`}>
                    <button
                      type="button"
                      className={`fan-peek-card${flipped ? ' fan-peek-card--flipped' : ''}`}
                      aria-pressed={flipped}
                      aria-label={flipped ? item.label : 'Face-down Kabbo card, tap to peek'}
                      onClick={() => togglePeekCard(item.id)}
                    >
                      <span className="fan-peek-card__inner" aria-hidden="true">
                        <span className="fan-peek-card__face fan-peek-card__face--back">
                          <PlayingCard occupied />
                        </span>
                        <span className="fan-peek-card__face fan-peek-card__face--front">
                          <PlayingCard card={item.card} occupied />
                        </span>
                      </span>
                    </button>
                    <span
                      className={`peek-pill peek-pill--${item.tone}${flipped ? ' peek-pill--visible' : ''}`}
                      aria-hidden={!flipped}
                    >
                      {item.pill}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="fan-caption" aria-live="polite">
              {peekedIds.length === 0
                ? 'Tap any card to peek · up to 2 at once'
                : `${peekedIds.length} of 2 peeked · tap to flip back`}
            </p>
          </div>
        </section>

        <section className="launch-bar" aria-label="Launch game">
          <form className="launch-row launch-row--primary" onSubmit={normalizedCode.length === 6 ? handleJoin : handleCreate}>
            <div className="launch-nick">
              <label className="kabbo-sr-only" htmlFor="kabbo-nickname">
                Nickname
              </label>
              <UserRound size={17} aria-hidden="true" />
              <input
                id="kabbo-nickname"
                className="kabbo-input"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                maxLength={24}
                autoComplete="nickname"
                placeholder="Your nickname"
              />
            </div>

            <button
              type="button"
              onClick={handleCreate}
              className="kabbo-btn kabbo-btn--primary launch-create"
              disabled={busy || !trimmedNickname}
            >
              <Plus size={19} strokeWidth={2.8} aria-hidden="true" />
              {busy ? (busyLabel ?? 'Working…') : 'Create room'}
            </button>

            <div className="launch-bots">
              <button
                type="button"
                disabled={busy}
                className="kabbo-btn solo-button"
                onClick={(e) => void handleCreate(e, true)}
              >
                <Bot size={18} aria-hidden="true" />
                Play vs bots
              </button>
              <select
                aria-label="Bot opponents"
                value={botCount}
                disabled={busy}
                onChange={(e) => setBotCount(Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'bot' : 'bots'}
                  </option>
                ))}
              </select>
            </div>
          </form>

          <form className="launch-row launch-row--join" onSubmit={handleJoin}>
            <label className="kabbo-sr-only" htmlFor="kabbo-room-code">
              Room code
            </label>
            <input
              id="kabbo-room-code"
              className="kabbo-input kabbo-input--code launch-code-input"
              placeholder="Room code"
              value={normalizedCode}
              onChange={(e) =>
                setRoomCode(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6))
              }
              maxLength={6}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
            />
            <button
              type="submit"
              className="kabbo-btn launch-join-btn"
              disabled={busy || !trimmedNickname || normalizedCode.length !== 6}
            >
              Join room <ArrowRight size={16} aria-hidden="true" />
            </button>
            <span className="launch-meta">
              <LockKeyhole size={13} aria-hidden="true" />
              {normalizedCode.length !== 6 ? 'Private rooms · No account'
                : trimmedNickname ? 'Ready to join' : 'Enter a nickname to join'}
            </span>
          </form>

          {busy && onCancelPending && (
            <div className="launch-hint" role="status">
              <span>{busyLabel ?? 'Connecting…'}</span>{' '}
              <button
                type="button"
                className="kabbo-btn kabbo-btn--ghost"
                onClick={onCancelPending}
              >
                Cancel
              </button>
            </div>
          )}
          {normalizedCode && (!trimmedNickname || normalizedCode.length < 6) && (
            <p className="launch-hint">
              {!trimmedNickname
                ? 'Choose a nickname to take your seat.'
                : 'Enter all 6 characters of the room code.'}
            </p>
          )}
          {error && (
            <div role="alert" className="kabbo-notice kabbo-notice--error launch-error">
              <span>{error}</span>
              {!busy && canRetryRestore && onRetryRestore && (
                <>
                  {' '}
                  <button
                    type="button"
                    className="kabbo-btn kabbo-btn--ghost"
                    data-testid="retry-restore-btn"
                    onClick={onRetryRestore}
                  >
                    Retry
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      </main>

      <HowToPlayModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
};
