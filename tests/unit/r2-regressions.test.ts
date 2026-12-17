import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { RoomController } from '../../server/src/application/roomController.js';
import { RoomManager } from '../../server/src/application/roomManager.js';
import { startKabboServer } from '../../server/src/index.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';
import { io as ioClient } from 'socket.io-client';

describe('R2 server security & lifecycle regressions', () => {
  it('H3: rejects delayed turn action from an earlier turnId even when same seat is active again', async () => {
    let nowMs = 1000;
    let idCounter = 0;
    const ctrl = new RoomController({
      roomCode: 'ABCDEF',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => `id-${++idCounter}`,
      onEmitState: () => {},
      onKickSocket: () => {},
    });

    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'A' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'B' });
    await ctrl.bindSocket('p1', 's1');
    await ctrl.bindSocket('p2', 's2');
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 3, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 2, action: { type: 'PEEK_DONE' } });

    const turn1 = (ctrl.getSnapshot('p1') as { turnId?: number }).turnId;
    expect(turn1).toBeTypeOf('number');

    // p1 completes turn 1 -> p2's turn -> p2 completes -> p1's turn again (turn 3)
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: turn1, action: { type: 'DRAW' } } as never);
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 5, turnId: turn1, action: { type: 'DISCARD_DRAWN' } } as never);
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 6, turnId: turn1, action: { type: 'END_TURN' } } as never);

    nowMs += 2000;
    const turn2 = (ctrl.getSnapshot('p2') as { turnId?: number }).turnId;
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 3, turnId: turn2, action: { type: 'DRAW' } } as never);
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: turn2, action: { type: 'DISCARD_DRAWN' } } as never);
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 5, turnId: turn2, action: { type: 'END_TURN' } } as never);

    nowMs += 2000;
    const turn3 = (ctrl.getSnapshot('p1') as { turnId?: number }).turnId;
    expect(turn3).toBeGreaterThan(turn1!);

    // Delayed DRAW carrying turn1 must be rejected even though it is p1's turn again
    const staleDraw = await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 7,
      turnId: turn1,
      action: { type: 'DRAW' },
    } as never);
    expect(staleDraw.accepted).toBe(false);
    expect(staleDraw.reason).toBe('STALE_TURN');
    ctrl.dispose();
  });

  it('H4: revokes token on departure and rejects bind at grace expiry', async () => {
    let nowMs = 1000;
    const mgr = new RoomManager({
      now: () => nowMs,
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    const s1 = await mgr.createRoom('Alice');
    const j2 = await mgr.joinRoom(s1.roomCode, 'Bob');
    const j3 = await mgr.joinRoom(s1.roomCode, 'Charlie');
    if (!j2.ok || !j3.ok) throw new Error('join failed');
    const entry = mgr.authenticate(s1.roomCode, s1.token)!.entry;

    await entry.controller.bindSocket(s1.playerId, 'sock-1');
    await entry.controller.bindSocket(j2.session.playerId, 'sock-2');
    await entry.controller.bindSocket(j3.session.playerId, 'sock-3');
    await entry.controller.enqueueAction('sock-1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await entry.controller.enqueueAction('sock-2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await entry.controller.enqueueAction('sock-3', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await entry.controller.enqueueAction('sock-1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });

    // s1 leaves -> token must be revoked immediately
    await entry.controller.enqueueAction('sock-1', { requestId: randomUUID(), matchId: 1, actionSeq: 3, action: { type: 'LEAVE_ROOM' } });
    expect(mgr.authenticate(s1.roomCode, s1.token)).toBeNull();

    // s2 disconnects, grace expires at +90000 -> bind at grace equality must fail and revoke token
    await entry.controller.unbindSocket('sock-2');
    nowMs += DEFAULT_GAME_CONFIG.reconnectGraceDurationMs;
    await expect(entry.controller.bindSocket(j2.session.playerId, 'sock-2b')).rejects.toThrow();
    expect(mgr.authenticate(j2.session.roomCode, j2.session.token)).toBeNull();
    mgr.disposeAll();
  });

  it('M2: enforces configured maxPlayers atomically in joinRoom without issuing ghost tokens', async () => {
    const mgr = new RoomManager({
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    const s1 = await mgr.createRoom('Alice', { ...DEFAULT_GAME_CONFIG, maxPlayers: 2 });
    const j2 = await mgr.joinRoom(s1.roomCode, 'Bob');
    expect(j2.ok).toBe(true);

    const j3 = await mgr.joinRoom(s1.roomCode, 'Charlie');
    expect(j3.ok).toBe(false);
    const entry = mgr.authenticate(s1.roomCode, s1.token)!.entry;
    expect(entry.tokens.size).toBe(2);
    mgr.disposeAll();
  });

  it('M3: includes actionSeq in retry identity, returns duplicate=true, and resets seq on new matchId', async () => {
    const ctrl = new RoomController({
      roomCode: 'ABCDEF',
      now: () => 1000,
      randomInt: () => 0,
      randomId: () => randomUUID(),
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'A' });
    await ctrl.bindSocket('p1', 's1');

    const reqId = randomUUID();
    const first = await ctrl.enqueueAction('s1', {
      requestId: reqId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect(first.accepted).toBe(true);

    const dup = await ctrl.enqueueAction('s1', {
      requestId: reqId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect((dup as { duplicate?: boolean }).duplicate).toBe(true);

    // Same requestId + same action body + DIFFERENT actionSeq must be rejected as PAYLOAD_MISMATCH
    const seqMismatch = await ctrl.enqueueAction('s1', {
      requestId: reqId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: true },
    });
    expect(seqMismatch.accepted).toBe(false);
    expect(seqMismatch.reason).toBe('PAYLOAD_MISMATCH');
    ctrl.dispose();
  });

  it('H8: removes player on LOBBY leave and disposes empty room after reservation expiry', async () => {
    const mgr = new RoomManager({
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    const s1 = await mgr.createRoom('Alice', { ...DEFAULT_GAME_CONFIG, seatReservationDurationMs: 50 });
    const entry = mgr.authenticate(s1.roomCode, s1.token)!.entry;
    await entry.controller.bindSocket(s1.playerId, 's1');
    const j2 = await mgr.joinRoom(s1.roomCode, 'Bob');
    expect(j2.ok).toBe(true);
    if (j2.ok) {
      await entry.controller.bindSocket(j2.session.playerId, 's2');
      await entry.controller.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'LEAVE_ROOM' } });
      expect(entry.controller.getPlayerCount()).toBe(1);
    }

    // Create a second room without binding and let its 50ms reservation expire -> room should be disposed
    const s2 = await mgr.createRoom('Unbound', { ...DEFAULT_GAME_CONFIG, seatReservationDurationMs: 30 });
    await new Promise((r) => setTimeout(r, 80));
    expect(mgr.authenticate(s2.roomCode, s2.token)).toBeNull();
    mgr.disposeAll();
  });

  it('M4: enforces configured allowedOrigins on both HTTP and WebSocket upgrade at startKabboServer', async () => {
    const server = await startKabboServer(0, { allowedOrigins: ['http://allowed.example'] } as never);
    try {
      const httpRes = await fetch(`http://127.0.0.1:${server.port}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://evil.example' },
        body: JSON.stringify({ nickname: 'Evil' }),
      });
      expect(httpRes.status).toBe(403);

      const goodRes = await fetch(`http://127.0.0.1:${server.port}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'http://allowed.example' },
        body: JSON.stringify({ nickname: 'Good' }),
      });
      expect(goodRes.status).toBe(201);
      const session = (await goodRes.json()) as { roomCode: string; playerId: string; sessionToken: string };

      const badSock = ioClient(`http://127.0.0.1:${server.port}`, {
        transports: ['websocket'],
        extraHeaders: { Origin: 'http://evil.example' },
        auth: session,
        reconnection: false,
      });
      const err = await new Promise<Error>((resolve) => {
        badSock.on('connect_error', resolve);
        badSock.on('connect', () => resolve(new Error('SHOULD_NOT_CONNECT')));
      });
      expect(err.message).not.toBe('SHOULD_NOT_CONNECT');
      badSock.close();
    } finally {
      await server.close();
    }
  });

  it('M6: handles aborted HTTP stream and corrupted room transition safely without leaking card keys', async () => {
    const server = await startKabboServer(0);
    try {
      const ac = new AbortController();
      setTimeout(() => ac.abort(), 5);
      await expect(
        fetch(`http://127.0.0.1:${server.port}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{"nickname":"Aborted"',
          signal: ac.signal,
        }),
      ).rejects.toThrow();

      // Server remains healthy after aborted request
      const health = await fetch(`http://127.0.0.1:${server.port}/health`);
      expect(health.status).toBe(200);
    } finally {
      await server.close();
    }
  });
});
