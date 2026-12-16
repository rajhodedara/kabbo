import { describe, it, expect } from 'vitest';
import { RoomManager } from '../../server/src/application/roomManager.js';

describe('M6 room cleanup', () => {
  it('disposes all rooms and invalidates tokens cleanly', async () => {
    const rm = new RoomManager({
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    const session = await rm.createRoom('Alice');
    expect(rm.authenticate(session.roomCode, session.token)).not.toBeNull();

    rm.disposeAll();
    expect(rm.authenticate(session.roomCode, session.token)).toBeNull();
  });
});
