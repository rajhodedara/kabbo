import React from 'react';
import type { MatchResults } from '@kabbo/shared';
import { formatCardLabel } from '../state/view';

export interface ResultsScreenProps {
  results: MatchResults;
}

export const ResultsScreen: React.FC<ResultsScreenProps> = ({ results }) => {
  return (
    <main
      className="kabbo-screen"
      data-testid="results"
      style={{ padding: '24px', maxWidth: '520px', margin: '0 auto' }}
    >
      <h2>Match Results</h2>
      <p>
        Winner(s):{' '}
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
    </main>
  );
};
