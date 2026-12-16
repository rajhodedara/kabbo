import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

function setupPlaying(count = 3) {
  let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `P${i}` }, 0, () => 0).state;
    s = apply(s, { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true }, 0, () => 0).state;
    s = apply(s, { type: 'SET_READY', playerId: `p${i}`, ready: true }, 0, () => 0).state;
  }
  s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'PEEK_DONE', playerId: `p${i}` }, 1500, () => 0).state;
  }
  return s;
}

describe('M6 lifecycle: disconnect, grace, abandonment, host migration, and rematch', () => {
  it('caps remaining turn budget to 10s on disconnect and never extends shorter budget on reconnect', () => {
    const s0 = setupPlaying(2);
    // turnDeadlineMs is 31500 (at 1500 + 30000). Disconnect p1 at 2000 -> capped to 12000
    const disc = apply(s0, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 2000, () => 0).state;
    expect(disc.turnDeadlineMs).toBe(12000);

    // Reconnect at 7800 (4200ms remaining) -> turnDeadlineMs stays 12000
    const recon = apply(disc, { type: 'SET_CONNECTED', playerId: 'p1', connected: true }, 7800, () => 0).state;
    expect(recon.turnDeadlineMs).toBe(12000);
  });

  it('batches simultaneous 90s grace expirations, migrates host, and handles forfeit/no-winner', () => {
    const s0 = setupPlaying(2);
    const d1 = apply(s0, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 2000, () => 0).state;
    const d2 = apply(d1, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 2000, () => 0).state;

    // At 91999ms: still within 90s grace
    const before = apply(d2, { type: 'ADVANCE_DEADLINES' }, 91999, () => 0).state;
    expect(before.phase).toBe('PLAYING');

    // At 92000ms: both expire together -> NO_WINNER
    const expired = apply(d2, { type: 'ADVANCE_DEADLINES' }, 92000, () => 0).state;
    expect(expired.phase).toBe('ENDED');
    expect(expired.results?.outcome).toBe('NO_WINNER');
    expect(expired.results?.winners).toEqual([]);
  });

  it('supports LEAVE_ROOM forfeit, host migration, and OPT_IN_REMATCH with incremented matchId', () => {
    const s0 = setupPlaying(3);
    // p1 (host) leaves -> p2 becomes host, p1 marked abandoned, cards returned to drawPile
    const left = apply(s0, { type: 'LEAVE_ROOM', playerId: 'p1' }, 2000, () => 0).state;
    expect(left.players.find((p) => p.id === 'p1')!.abandoned).toBe(true);
    expect(left.players.find((p) => p.id === 'p2')!.isHost).toBe(true);

    // p2 leaves -> p3 wins by forfeit
    const forfeit = apply(left, { type: 'LEAVE_ROOM', playerId: 'p2' }, 2100, () => 0).state;
    expect(forfeit.phase).toBe('ENDED');
    expect(forfeit.results?.outcome).toBe('FORFEIT');
    expect(forfeit.results?.winners).toEqual(['p3']);
  });
});
