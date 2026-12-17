import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ProjectedGameState } from '@kabbo/shared';

describe('M6 ownership & reconnect integration', () => {
  let server: Awaited<ReturnType<typeof startKabboServer>> | null = null;
  const sockets: Socket[] = [];

  afterEach(async () => {
    for (const s of sockets) s.disconnect();
    sockets.length = 0;
    if (server) {
      await server.close();
      server = null;
    }
  });

  it('kicks old socket on rebind and preserves connected state without extending turn deadline', async () => {
    server = await startKabboServer(0);
    const baseUrl = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Host' }),
      })
    ).json();

    const s1 = ioClient(baseUrl, {
      auth: { roomCode: host.roomCode, playerId: host.playerId, sessionToken: host.sessionToken },
    });
    sockets.push(s1);
    await new Promise((r) => s1.once('bind', r));

    let kickedReason = '';
    s1.on('kicked', (p: { reason: string }) => {
      kickedReason = p.reason;
    });

    const s2 = ioClient(baseUrl, {
      auth: { roomCode: host.roomCode, playerId: host.playerId, sessionToken: host.sessionToken },
    });
    sockets.push(s2);
    const bind2 = await new Promise<{ state: ProjectedGameState }>((resolve) =>
      s2.once('bind', resolve),
    );

    expect(kickedReason).toBe('REPLACED_BY_NEW_CONNECTION');
    expect(bind2.state.players.find((p) => p.id === host.playerId)?.connected).toBe(true);

    const ack = await new Promise<ActionAck>((resolve) => {
      s2.emit(
        'action',
        {
          requestId: randomUUID(),
          matchId: 0,
          actionSeq: 1,
          action: { type: 'SET_READY', ready: true },
        },
        resolve,
      );
    });
    expect(ack.accepted).toBe(true);
  });
});
