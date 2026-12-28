import React, { useState } from 'react';

export interface HomeScreenProps {
  onCreateRoom: (nickname: string) => Promise<void>;
  onJoinRoom: (roomCode: string, nickname: string) => Promise<void>;
  error: string | null;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  onCreateRoom,
  onJoinRoom,
  error,
}) => {
  const [nickname, setNickname] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim() || busy) return;
    setBusy(true);
    try {
      await onCreateRoom(nickname.trim());
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nickname.trim() || !roomCode.trim() || busy) return;
    setBusy(true);
    try {
      await onJoinRoom(roomCode.trim().toUpperCase(), nickname.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="kabbo-screen" style={{ padding: '24px', maxWidth: '420px', margin: '0 auto' }}>
      <h1>Kabbo</h1>
      <p style={{ color: 'var(--text-secondary)' }}>Private multiplayer card table</p>

      <label style={{ display: 'block', marginBottom: '12px' }}>
        <span>Nickname</span>
        <input
          type="text"
          aria-label="Nickname"
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={24}
          style={{ display: 'block', width: '100%', padding: '8px', marginTop: '4px' }}
        />
      </label>

      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
        <button
          type="button"
          disabled={busy || !nickname.trim()}
          onClick={handleCreate}
        >
          Create room
        </button>
      </div>

      <form onSubmit={handleJoin} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <input
          type="text"
          aria-label="Room code"
          placeholder="6-char code"
          value={roomCode}
          onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
          maxLength={6}
          style={{ padding: '8px', width: '130px' }}
        />
        <button type="submit" disabled={busy || !nickname.trim() || roomCode.trim().length !== 6}>
          Join room
        </button>
      </form>

      {error && (
        <p role="alert" style={{ color: 'var(--penalty)', marginTop: '12px' }}>
          {error}
        </p>
      )}
    </main>
  );
};
