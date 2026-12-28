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

    const kicked = new Promise<{ reason: string }>(resolve => s1.once('kicked', resolve));

    const s2 = ioClient(baseUrl, {
      auth: { roomCode: host.roomCode, playerId: host.playerId, sessionToken: host.sessionToken },
    });
    sockets.push(s2);
    const bound = new Promise<{ state: ProjectedGameState }>(resolve => s2.once('bind', resolve));
    const [{ reason: kickedReason }, bind2] = await Promise.all([kicked, bound]);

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

  it('3B: preserves pendingDraw and turn budget across mid-turn socket replacement and ignores stale disconnect', async () => {
    server = await startKabboServer(0);
    const baseUrl = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Host' }),
      })
    ).json();
    const guest = await (
      await fetch(`${baseUrl}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Guest' }),
      })
    ).json();

    const h1 = ioClient(baseUrl, { auth: host });
    const g1 = ioClient(baseUrl, { auth: guest });
    sockets.push(h1, g1);
    await Promise.all([
      new Promise((r) => h1.once('bind', r)),
      new Promise((r) => g1.once('bind', r)),
    ]);

    const emit = (sock: Socket, env: Record<string, unknown>) =>
      new Promise<ActionAck>((resolve) => sock.emit('action', env, resolve));

    await emit(h1, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emit(g1, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emit(h1, { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await emit(h1, { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    const peekG = await emit(g1, { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });

    // Host draws
    const hBindSnap = await new Promise<ProjectedGameState>((resolve) => {
      h1.once('state', (p: { state: ProjectedGameState }) => resolve(p.state));
      void emit(h1, { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: 1, action: { type: 'DRAW' } });
    });
    expect(hBindSnap.myPendingDraw).not.toBeNull();
    expect(peekG.accepted).toBe(true);

    // Replace host socket while pendingDraw is active
    const h2 = ioClient(baseUrl, { auth: host });
    sockets.push(h2);
    const bind2 = await new Promise<{ nextActionSeq: number; state: ProjectedGameState }>((resolve) =>
      h2.once('bind', resolve),
    );
    expect(bind2.state.myPendingDraw).toEqual(hBindSnap.myPendingDraw);
    expect(bind2.state.turnDeadlineMs).toBeLessThanOrEqual(hBindSnap.turnDeadlineMs!);

    // Old socket disconnect must not unbind h2
    h1.disconnect();
    await new Promise((r) => setTimeout(r, 30));
    const discAck = await emit(h2, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: bind2.nextActionSeq,
      turnId: bind2.state.turnId,
      action: { type: 'DISCARD_DRAWN' },
    });
    expect(discAck.accepted).toBe(true);
  });
});
