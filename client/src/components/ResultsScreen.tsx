import { RoomCast, roomArt } from './RoomCast';
import React, { useEffect, useState } from 'react';
import type { MatchResults, ProjectedGameState } from '@kabbo/shared';
import { formatCardLabel } from '../state/view';
import { PlayingCard } from './PlayingCard';
import { assignTableAvatars, PlayerAvatar } from './PlayerAvatar';
import { TableIdentity } from './TableIdentity';

export interface ResultsScreenProps {
  soundButton: React.ReactNode;
  results: MatchResults;
  state: ProjectedGameState;
  onPlayAgain: () => void;
  onStartRematch: () => void;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
  feedback?: string | null;
  reducedMotion?: boolean;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  soundButton,
  results,
  state,
  onPlayAgain,
  onStartRematch,
  onReturnToLobby,
  onLeaveRoom,
  feedback,
  reducedMotion = false,
}) => {
  const [revealDone, setRevealDone] = useState<boolean>(reducedMotion);

  useEffect(() => {
    if (reducedMotion) {
      setRevealDone(true);
      return;
    }
    setRevealDone(false);
    const totalMs = 500 + results.players.length * 85;
    const timer = setTimeout(() => setRevealDone(true), totalMs);
    return () => clearTimeout(timer);
  }, [state.matchId, results.players.length, reducedMotion]);

  const sortedPlayers = [...results.players].sort((a, b) => a.score - b.score);
  const winners = sortedPlayers.filter((p) => p.isWinner);
  const places = sortedPlayers.map((player, index) => (results.outcome ?? 'NORMAL') === 'NORMAL'
    ? sortedPlayers.findIndex((entry) => entry.score === player.score) + 1
    : index + 1);
  const winningScore = winners[0]?.score;
  const scoreSummary = winningScore === undefined ? 'No score recorded.'
    : `${winners.map(p => p.nickname).join(' and ')} ${winners.length === 1 ? 'wins' : 'tie'} with ${winningScore} ${Math.abs(winningScore) === 1 ? 'point' : 'points'}. Lowest score wins.`;
  const me = state.players.find((p) => p.id === state.viewerId);
  const optedIn = state.rematchOptIns.includes(state.viewerId);
  const livePlayers = state.players.filter((p) => !p.abandoned);
  const avatarMap = assignTableAvatars(state.players, state.viewerId);
  const eligible = livePlayers.filter(
    (p) => p.connected && p.ready && state.rematchOptIns.includes(p.id),
  );
  const eligibleHost = eligible.find((p) => p.isHost) ?? eligible.find(p => !p.isBot) ?? null;
  const canStartRematch = eligible.length >= 2 && eligibleHost?.id === state.viewerId &&
    livePlayers.every(p => !p.isBot || eligible.includes(p));
  const excluded = livePlayers.filter((p) => state.rematchOptIns.includes(p.id) && !eligible.includes(p));
  const exclusionWarning = canStartRematch && excluded.length > 0
    ? `Starting now will leave out ${excluded.map((p) => p.nickname).join(', ')}.`
    : null;
  const isStartAuthority =
    eligibleHost?.id === state.viewerId || (!eligibleHost && me?.isHost);

  return (
    <div className="kabbo-page" style={roomArt(state.players.length)} data-testid="results">
      <RoomCast reduced={reducedMotion} seats={state.players.length} />
      <div className="results-panel">
        <header className="kabbo-header-bar">
          <TableIdentity caption={'Private table · ' + state.roomCode} />
          {soundButton}
          {!revealDone && (
            <button type="button" className="kabbo-btn" onClick={() => setRevealDone(true)}>
              Skip reveal
            </button>
          )}
        </header>
        <section className="results-hero" aria-label="Match outcome">
          {winners.length > 0 && (
            <div className="winner-image">
              {winners.map(p => <PlayerAvatar key={p.playerId} position={avatarMap.get(p.playerId)} />)}
            </div>
          )}
          <h1 data-testid="results-outcome">
            {results.outcome === 'NO_WINNER'
              ? 'Until next time.'
              : results.outcome === 'FORFEIT'
                ? 'Forfeit win · ' + winners.map((p) => p.nickname).join(', ')
                : winners.length > 1
                  ? 'A tie at the table.'
                  : (winners[0]?.nickname ?? 'A player') + ' takes the table.'}
          </h1>
          <p>
            {results.outcome === 'NO_WINNER'
              ? 'No winner this round.'
              : results.outcome === 'FORFEIT'
                ? 'A forfeit win. There’s always another hand.'
                : scoreSummary}
          </p>
          <span className="kabbo-sr-only">{winners.map((p) => p.nickname).join(', ')}</span>
        </section>

        <h2 className="results-panel-title">The final hand</h2>
        <ol className="results-standings">
          {sortedPlayers.map((p, idx) => (
            <li
              key={p.playerId}
              data-testid={'result-' + p.playerId}
              className={
                'results-row' +
                (p.playerId === state.viewerId ? ' results-row--you' : '') +
                (p.isWinner ? ' results-row--winner' : '') +
                (revealDone ? '' : ' kabbo-reveal-item results-row--counting')
              }
              style={revealDone ? undefined : { animationDelay: idx * 85 + 'ms' }}
            >
              <span className="score-place">{places[idx]}</span>
              <div className="results-hand-col">
                <div className="kabbo-roster__identity">
                  <PlayerAvatar position={avatarMap.get(p.playerId)} />
                  <strong className="kabbo-roster__name">{p.nickname}{p.playerId === state.viewerId && ' (you)'}</strong>
                  {p.isWinner && <span className="kabbo-badge kabbo-badge--sage">Winner</span>}
                  {p.isCaller && <span className="kabbo-badge kabbo-badge--gold">Kabbo caller</span>}
                </div>
                <div className="results-hand">
                  {p.cards.length === 0 ? (
                    <span>Empty</span>
                  ) : (
                    p.cards.map((card, ci) => (
                      <span
                        className="result-mini-card"
                        key={ci}
                        role="img"
                        aria-label={formatCardLabel(card)}
                        style={
                          revealDone
                            ? undefined
                            : { animationDelay: idx * 85 + Math.min(ci, 6) * 28 + 'ms' }
                        }
                      >
                        <PlayingCard card={card} occupied />
                      </span>
                    ))
                  )}
                </div>
              </div>
              <span className="score-total kabbo-tabular">
                <span
                  className="score-total__num"
                  style={
                    revealDone
                      ? undefined
                      : ({ '--kabbo-score-target': p.score } as React.CSSProperties)
                  }
                >
                  {p.score}
                </span>
                <small>pts</small>
              </span>
            </li>
          ))}
        </ol>

        <section className="results-rematch" aria-label="Rematch controls">
          <h3 className="results-panel-subtitle">Rematch</h3>
          <ul className="kabbo-roster">
            {livePlayers.map((p) => {
              const pOpted = state.rematchOptIns.includes(p.id);
              return (
                <li key={p.id} data-testid={`rematch-player-${p.id}`} className="kabbo-roster__item">
                  <div className="kabbo-roster__identity">
                    <PlayerAvatar position={avatarMap.get(p.id)} />
                    <span className="kabbo-roster__name">{p.nickname}</span>
                  </div>
                  <div className="kabbo-roster__badges">
                    {eligibleHost?.id === p.id ? (
                      <span className="kabbo-badge kabbo-badge--gold">(Rematch Host)</span>
                    ) : p.isHost ? (
                      <span className="kabbo-badge kabbo-badge--gold">(Host)</span>
                    ) : null}
                    <span className={`kabbo-badge${p.connected ? '' : ' kabbo-badge--coral'}`}>
                      {p.isBot ? 'Bot' : p.connected ? 'Online' : 'Offline'}
                    </span>
                    <span
                      className={`kabbo-badge${pOpted && p.ready ? ' kabbo-badge--sage' : ' kabbo-badge--pending'}`}
                    >
                      {pOpted ? (p.ready ? 'Ready to play again' : 'Opted in � Not ready') : 'Undecided'}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="results-panel-subtitle" role="status">
            {!optedIn || !me?.ready ? 'Choose Play again when you’re ready.'
              : eligible.length < 2 ? 'Waiting for one more player to join the rematch.'
              : canStartRematch ? `You can deal again with ${eligible.length} players.`
              : `Waiting for ${eligibleHost?.nickname ?? 'the host'} to deal again.`}
          </p>
          {exclusionWarning && (
            <p id="rematch-exclusion" role="status" className="kabbo-notice kabbo-notice--info">
              {exclusionWarning}
            </p>
          )}
          <div className="kabbo-actions-row">
            {me && !me.abandoned && (
              optedIn && me.ready ? (
                <button type="button" className="kabbo-btn" onClick={onReturnToLobby}>
                  Withdraw rematch
                </button>
              ) : (
                <button type="button" className="kabbo-btn kabbo-btn--primary" onClick={onPlayAgain}>
                  Play again
                </button>
              )
            )}
            {isStartAuthority && (
              <button
                type="button"
                className="kabbo-btn kabbo-btn--primary"
                disabled={!canStartRematch}
                aria-describedby={exclusionWarning ? "rematch-exclusion" : undefined}
                onClick={onStartRematch}
              >
                Start rematch
              </button>
            )}
            <button type="button" className="kabbo-btn kabbo-btn--danger" onClick={onLeaveRoom}>
              Leave room
            </button>
          </div>
          {feedback && (
            <p data-testid="ack-feedback" role="status" className="kabbo-notice kabbo-notice--info results-feedback">
              {feedback}
            </p>
          )}
        </section>
      </div>
    </div>
  );
};
