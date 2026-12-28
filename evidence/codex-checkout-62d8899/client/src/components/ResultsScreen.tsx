import React from 'react';
import type { MatchResults, ProjectedGameState } from '@kabbo/shared';
import { formatCardLabel } from '../state/view';

export interface ResultsScreenProps {
  results: MatchResults;
  state: ProjectedGameState;
  onOptInRematch: () => void;
  onToggleReady: (ready: boolean) => void;
  onStartRematch: () => void;
  onReturnToLobby: () => void;
  onLeaveRoom: () => void;
  feedback?: string | null;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({
  results,
  state,
  onOptInRematch,
  onToggleReady,
  onStartRematch,
  onReturnToLobby,
  onLeaveRoom,
  feedback,
}) => {
  const me = state.players.find((p) => p.id === state.viewerId);
  const optedIn = state.rematchOptIns.includes(state.viewerId);
  const livePlayers = state.players.filter((p) => !p.abandoned);
  const eligible = livePlayers.filter(
    (p) => p.connected && p.ready && state.rematchOptIns.includes(p.id),
  );
  const eligibleHost = eligible.find((p) => p.isHost) ?? eligible[0] ?? null;
  const canStartRematch = eligible.length >= 2 && eligibleHost?.id === state.viewerId;
  const isStartAuthority =
    eligibleHost?.id === state.viewerId || (!eligibleHost && me?.isHost);

  return (
    <main
      className="kabbo-screen"
      data-testid="results"
      style={{ padding: '24px', maxWidth: '520px', margin: '0 auto' }}
    >
      <h2>Match Results</h2>
      <p data-testid="results-outcome">
        {results.outcome === 'NO_WINNER'
          ? 'No winner'
          : results.outcome === 'FORFEIT'
            ? 'Forfeit win: '
            : 'Winner(s): '}
        <strong>
          {results.players
            .filter((p) => p.isWinner)
            .map((p) => p.nickname)
            .join(', ')}
        </strong>
      </p>
      <ol>
        {results.players.map((p) => (
          <li key={p.playerId} data-testid={`result-${p.playerId}`}>
            <strong>{p.nickname}</strong>: {p.score} pts{' '}
            {p.isCaller ? '(Kabbo caller)' : ''}{' '}
            <span>[{p.cards.map(formatCardLabel).join(' ') || 'Empty'}]</span>
          </li>
        ))}
      </ol>

      <section aria-label="Rematch controls" style={{ marginTop: '20px' }}>
        <h3>Rematch</h3>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          {livePlayers.map((p) => {
            const pOpted = state.rematchOptIns.includes(p.id);
            return (
              <li
                key={p.id}
                data-testid={`rematch-player-${p.id}`}
                style={{ padding: '4px 0', display: 'flex', gap: '8px' }}
              >
                <span>{p.nickname}</span>
                <span>{eligibleHost?.id === p.id ? '(Rematch Host)' : p.isHost ? '(Host)' : ''}</span>
                <span>{p.connected ? 'Online' : 'Offline'}</span>
                <span>{pOpted ? 'Opted in' : 'Not opted in'}</span>
                <span>{p.ready ? 'Ready' : 'Not ready'}</span>
              </li>
            );
          })}
        </ul>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
          {!optedIn ? (
            <button type="button" onClick={onOptInRematch}>
              Opt in to rematch
            </button>
          ) : (
            <button type="button" onClick={onReturnToLobby}>
              Withdraw rematch
            </button>
          )}
          {me && !me.abandoned && (
            <button type="button" onClick={() => onToggleReady(!me.ready)}>
              {me.ready ? 'Unready' : 'Ready'}
            </button>
          )}
          {isStartAuthority && (
            <button
              type="button"
              disabled={!canStartRematch}
              onClick={onStartRematch}
            >
              Start rematch
            </button>
          )}
          <button type="button" onClick={onLeaveRoom}>
            Leave room
          </button>
        </div>
        {feedback && (
          <p data-testid="ack-feedback" role="status" style={{ marginTop: '8px' }}>
            {feedback}
          </p>
        )}
      </section>
    </main>
  );
};
