import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ActionEnvelope } from '@kabbo/shared';

describe('lobby & initial peek integration', () => {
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

  function emitAction(socket: Socket, env: ActionEnvelope): Promise<ActionAck> {
    return new Promise((resolve) => {
      socket.emit('action', env, (ack: ActionAck) => resolve(ack));
    });
  }

  it('validates HTTP bootstrap, nickname rules, and no-store header', async () => {
    server = await startKabboServer(0);
    const baseUrl = `http://127.0.0.1:${server.port}`;

    const badNick = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: '   ' }),
    });
    expect(badNick.status).toBe(400);

    const bidiNick = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Alice\u202E' }),
    });
    expect(bidiNick.status).toBe(400);

    const createRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Alice' }),
    });
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get('cache-control')).toBe('no-store');
    const created = (await createRes.json()) as {
      roomCode: string;
      playerId: string;
      sessionToken: string;
    };
    expect(created.roomCode).toMatch(/^[A-Z0-9]{6}$/);
    expect(created.sessionToken).toHaveLength(64);

    // >4 KiB payload -> 413
    const hugeRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'A'.repeat(5000) }),
    });
    expect(hugeRes.status).toBe(413);
  });

  it('enforces readiness, start authority, 2-peek limit, dismissal, and dedup', async () => {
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

    const sHost = ioClient(baseUrl, {
      auth: { roomCode: host.roomCode, sessionToken: host.sessionToken },
    });
    const sGuest = ioClient(baseUrl, {
      auth: { roomCode: guest.roomCode, sessionToken: guest.sessionToken },
    });
    sockets.push(sHost, sGuest);

    await Promise.all([
      new Promise((r) => sHost.once('bind', r)),
      new Promise((r) => sGuest.once('bind', r)),
    ]);

    // Unready start fails
    const earlyStart = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'START_MATCH' },
    });
    expect(earlyStart.accepted).toBe(false);
    expect(earlyStart.reason).toBe('PLAYERS_NOT_READY');

    // Ready both
    const readyReqId = randomUUID();
    const r1 = await emitAction(sHost, {
      requestId: readyReqId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: true },
    });
    expect(r1.accepted).toBe(true);

    // Identical retry returns cached ack
    const r1Retry = await emitAction(sHost, {
      requestId: readyReqId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: true },
    });
    expect(r1Retry).toEqual(r1);

    // Same requestId with changed payload -> PAYLOAD_MISMATCH
    const r1Mismatch = await emitAction(sHost, {
      requestId: readyReqId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: false },
    });
    expect(r1Mismatch.accepted).toBe(false);
    expect(r1Mismatch.reason).toBe('PAYLOAD_MISMATCH');

    await emitAction(sGuest, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });

    // Non-host start fails
    const guestStart = await emitAction(sGuest, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    expect(guestStart.accepted).toBe(false);
    expect(guestStart.reason).toBe('NOT_HOST');

    // Host starts match
    const hostStart = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 3,
      action: { type: 'START_MATCH' },
    });
    expect(hostStart.accepted).toBe(true);
    expect(hostStart.matchId).toBe(1);

    // Peek 2 slots, 3rd rejected
    const p1 = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 4,
      action: { type: 'INSPECT_INITIAL', slotIndex: 0 },
    });
    expect(p1.accepted).toBe(true);

    const p2 = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 5,
      action: { type: 'INSPECT_INITIAL', slotIndex: 1 },
    });
    expect(p2.accepted).toBe(true);

    const p3 = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 6,
      action: { type: 'INSPECT_INITIAL', slotIndex: 2 },
    });
    expect(p3.accepted).toBe(false);
    expect(p3.reason).toBe('PEEK_LIMIT_REACHED');
  });
});
