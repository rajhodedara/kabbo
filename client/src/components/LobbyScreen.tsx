import React, { useEffect, useState } from 'react';
import { inviteUrl } from '../net/invite';
import type { ProjectedGameState } from '@kabbo/shared';
import { TableIdentity } from './TableIdentity';
import { assignTableAvatars, PlayerAvatar, portraitIndex } from './PlayerAvatar';
import { Check, Copy, Link2, Volume2, VolumeX } from 'lucide-react';
import { HowToPlayModal } from './HowToPlayModal';

export interface LobbyScreenProps {
  state: ProjectedGameState;
  onToggleReady: (ready: boolean) => void;
  onStartMatch: (botCount?: number) => void;
  feedback: string | null;
  onLeaveRoom: () => void;
  muted: boolean;
  onToggleSound: () => void;
  reducedMotion?: boolean;
  onToggleReducedMotion?: (next: boolean) => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  state,
  onToggleReady,
  onStartMatch,
  feedback,
  onLeaveRoom,
  muted,
  onToggleSound,
  reducedMotion = false,
  onToggleReducedMotion,
}) => {
  const [howToOpen, setHowToOpen] = useState(false);
  const [copied, setCopied] = useState<'code' | 'link' | 'manual' | null>(null);
  const link = inviteUrl(window.location.origin, state.roomCode);
  useEffect(() => {
    if (!copied || copied === 'manual') return;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const [requestedBots, setRequestedBots] = useState(0);
  const openSeats = 6 - state.players.length;
  const botCount = Math.min(openSeats, requestedBots);
  const avatarMap = assignTableAvatars(state.players, state.viewerId, botCount);
  const me = state.players.find((p) => p.id === state.viewerId);
  const connectedCount = state.players.filter((p) => p.connected).length;
  const readyCount = state.players.filter((p) => p.ready).length;
  const allReady = state.players.length + botCount >= 2 &&
    state.players.every(p => p.connected && (p.ready || state.players.length === 1));

  const disabledReason =
    state.players.length + botCount < 2
      ? 'Invite a friend or add a bot to start.'
      : connectedCount < state.players.length
        ? 'Waiting for disconnected players to reconnect.'
        : !allReady
          ? 'Waiting for all players to mark Ready.'
          : null;

  const copyInvite = async (kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(kind === 'code' ? state.roomCode : link);
      setCopied(kind);
    } catch {
      setCopied('manual');
    }
  };

  return (
    <div className="lobby-page">
      <header className="room-header">
        <TableIdentity caption="Yokohama · 1964" />
        <div className="room-header__tools">
          <button type="button" className="kabbo-btn kabbo-btn--ghost" onClick={() => setHowToOpen(true)}>
            How to play
          </button>
          <button type="button" className="kabbo-btn kabbo-btn--ghost" onClick={onLeaveRoom}>
            Leave room
          </button>
        </div>
      </header>
      <main className="lobby-layout">
        <section className="lobby-gather">
          <div className="lobby-heading">
            <p>Private room</p>
            <h1>Take your seat.</h1>
            <span>{state.players.length} of 6 seats taken · At least 2 to play</span>
          </div>
          <div className="lobby-table" aria-label="Seated players">
            <div className="lobby-table__head">
              <span>Private table · {state.roomCode}</span>
              <p>Stay sharp. Look innocent.</p>
            </div>
            <ul className="lobby-seats">
              {Array.from({ length: 6 }, (_, i) => {
                const p = state.players[i];
                if (!p && i < state.players.length + botCount) {
                  return (
                    <li key={`bot-${i}`} className="lobby-place">
                      <PlayerAvatar className="lobby-place__avatar" position={portraitIndex(state.players.length + botCount - 1, i - 1)} />
                      <strong>Bot</strong>
                      <span className="lobby-place__meta">Joins at deal</span>
                    </li>
                  );
                }
                if (!p) {
                  return (
                    <li key={`empty-${i}`} className="lobby-place lobby-place--empty">
                      <span className="lobby-place__avatar lobby-place__avatar--empty" aria-hidden="true">
                        ＋
                      </span>
                      <span className="lobby-place__meta">Open seat</span>
                    </li>
                  );
                }
                const isSelf = p.id === state.viewerId;
                return (
                  <li
                    key={p.id}
                    className={[
                      'lobby-place',
                      p.ready && p.connected ? 'lobby-place--ready' : '',
                      isSelf ? 'lobby-place--self' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <PlayerAvatar className="lobby-place__avatar" position={avatarMap.get(p.id)} />
                    <strong>
                      {p.nickname}
                      {isSelf ? ' (You)' : ''}
                    </strong>
                    <span className="lobby-place__meta">
                      {p.isHost ? 'Host · ' : ''}
                      {!p.connected ? 'Offline' : p.ready ? 'Ready' : 'Not ready'}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
        <aside className="lobby-invite">
          <span className="entry-panel__suit" aria-hidden="true">
            ♠
          </span>
          <h2>
            Invite friends
          </h2>
          <p>Share the link or send the room code to friends.</p>
          <div className="invite-code">
            <span>Room code</span>
            <strong data-testid="room-code">{state.roomCode}</strong>
            <div className="invite-actions">
              {(['code', 'link'] as const).map(kind => {
                const Icon = copied === kind ? Check : kind === 'code' ? Copy : Link2;
                return (
                  <button key={kind} type="button"
                    className={`kabbo-btn invite-code__copy${copied === kind ? ' invite-code__copy--copied' : ''}`}
                    onClick={() => void copyInvite(kind)}>
                    <Icon size={16} aria-hidden="true" />
                    <span aria-live="polite">{copied === kind ? 'Copied' : 'Copy ' + kind}</span>
                  </button>
                );
              })}
            </div>
            {copied === 'manual' && (
              <label>Copy the invite manually
                <input className="kabbo-input" readOnly value={link} onFocus={e => e.currentTarget.select()} />
              </label>
            )}
          </div>
          {me?.isHost && openSeats > 0 && (
            <label className="lobby-bots">
              Bot opponents
              <select value={botCount} onChange={e => setRequestedBots(Number(e.target.value))}>
                {Array.from({ length: openSeats + 1 }, (_, n) =>
                  <option key={n} value={n}>{n === 0 ? 'None' : n}</option>)}
              </select>
            </label>
          )}
          {feedback && <p role="alert">{feedback}</p>}
          <div className="lobby-ready">
            <strong>
              {readyCount} of {state.players.length} ready{botCount > 0 ? ' · ' + botCount + ' joining at deal' : ''}
            </strong>
            <div className="ready-track" aria-hidden="true">
              <span
                style={{
                  width: (readyCount / Math.max(1, state.players.length)) * 100 + '%',
                }}
              />
            </div>
            <p>{disabledReason ?? 'The table is ready.'}</p>
          </div>
          <div className="lobby-buttons">
            {me && (
              <button
                type="button"
                className="kabbo-btn kabbo-btn--primary"
                onClick={() => onToggleReady(!me.ready)}
              >
                {me.ready ? 'Unready' : 'Ready'}
              </button>
            )}
            {me?.isHost && (
              <button
                type="button"
                className="kabbo-btn kabbo-btn--gold"
                disabled={!allReady}
                onClick={() => onStartMatch(botCount || undefined)}
              >
                Start match
              </button>
            )}
          </div>
          <div className="lobby-settings">
            <button type="button" className="kabbo-btn kabbo-btn--ghost"
              aria-pressed={!muted} onClick={onToggleSound}>
              {muted ? <VolumeX size={17} /> : <Volume2 size={17} />}
              {muted ? 'Sound off' : 'Sound on'}
            </button>
            {onToggleReducedMotion && (
              <button
                type="button"
                className="kabbo-btn kabbo-btn--ghost lobby-motion"
                aria-pressed={reducedMotion}
                onClick={() => onToggleReducedMotion(!reducedMotion)}
              >
                {reducedMotion ? 'Motion: Reduced' : 'Motion: Standard'}
              </button>
            )}
          </div>
        </aside>
      </main>
      <HowToPlayModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
};
