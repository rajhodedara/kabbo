import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('M6 rematch & return-to-lobby', () => {
  it('separates OPT_IN_REMATCH and RETURN_TO_LOBBY withdrawal', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 100, () => 0).state;
    s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 200, () => 0).state;
    expect(s.phase).toBe('ENDED');

    const optIn = apply(s, { type: 'OPT_IN_REMATCH', playerId: 'p1' }, 300, () => 0);
    expect(optIn.accepted).toBe(true);
    expect(optIn.state.rematchOptIns).toEqual(['p1']);

    const ret = apply(optIn.state, { type: 'RETURN_TO_LOBBY', playerId: 'p1' }, 400, () => 0);
    expect(ret.accepted).toBe(true);
    expect(ret.state.rematchOptIns).toEqual([]);
  });
});
