import React from 'react';
import type { ProjectedGameState } from '@kabbo/shared';

export interface LobbyScreenProps {
  state: ProjectedGameState;
  onToggleReady: (ready: boolean) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

export const LobbyScreen: React.FC<LobbyScreenProps> = ({
  state,
  onToggleReady,
  onStartMatch,
  onLeaveRoom,
}) => {
  const me = state.players.find((p) => p.id === state.viewerId);
  const allReady = state.players.length >= 2 && state.players.every((p) => p.connected && p.ready);

  return (
    <main className="kabbo-screen" style={{ padding: '24px', maxWidth: '480px', margin: '0 auto' }}>
      <h2>
        Room <strong data-testid="room-code">{state.roomCode}</strong>
      </h2>
      <ul style={{ listStyle: 'none', padding: 0 }}>
        {state.players.map((p) => (
          <li key={p.id} style={{ padding: '6px 0', display: 'flex', gap: '8px' }}>
            <span>{p.nickname}</span>
            <span>{p.isHost ? '(Host)' : ''}</span>
            <span>{p.connected ? 'Online' : 'Offline'}</span>
            <span>{p.ready ? 'Ready' : 'Not ready'}</span>
          </li>
        ))}
      </ul>

      <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
        {me && (
          <button type="button" onClick={() => onToggleReady(!me.ready)}>
            {me.ready ? 'Unready' : 'Ready'}
          </button>
        )}
        {me?.isHost && (
          <button type="button" disabled={!allReady} onClick={onStartMatch}>
            Start match
          </button>
        )}
        <button type="button" onClick={onLeaveRoom}>
          Leave room
        </button>
      </div>
    </main>
  );
};
