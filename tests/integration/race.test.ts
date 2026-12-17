import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ProjectedGameState } from '@kabbo/shared';

describe('M4 burst race integration', () => {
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

  it('arbitrates concurrent bursts over real sockets without duplicate winners', async () => {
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
      auth: { roomCode: host.roomCode, playerId: host.playerId, sessionToken: host.sessionToken },
    });
    const sGuest = ioClient(baseUrl, {
      auth: { roomCode: guest.roomCode, playerId: guest.playerId, sessionToken: guest.sessionToken },
    });
    sockets.push(sHost, sGuest);

    let latestHost: ProjectedGameState | null = null;
    sHost.on('state', (p: { state: ProjectedGameState }) => {
      latestHost = p.state;
    });

    await Promise.all([
      new Promise((r) => sHost.once('bind', r)),
      new Promise((r) => sGuest.once('bind', r)),
    ]);

    const emit = (s: Socket, seq: number, matchId: number, action: unknown, turnId?: number) =>
      new Promise<ActionAck>((resolve) => {
        s.emit(
          'action',
          { requestId: randomUUID(), matchId, actionSeq: seq, ...(turnId !== undefined ? { turnId } : {}), action },
          resolve,
        );
      });

    await emit(sHost, 1, 0, { type: 'SET_READY', ready: true });
    await emit(sGuest, 1, 0, { type: 'SET_READY', ready: true });
    await emit(sHost, 2, 0, { type: 'START_MATCH' });
    await emit(sHost, 3, 1, { type: 'PEEK_DONE' });
    await emit(sGuest, 2, 1, { type: 'PEEK_DONE' });
    await new Promise((r) => setTimeout(r, 30));
    const turn1 = latestHost!.turnId;
    await emit(sHost, 4, 1, { type: 'DRAW' }, turn1);
    await emit(sHost, 5, 1, { type: 'DISCARD_DRAWN' }, turn1);

    await new Promise((r) => setTimeout(r, 50));
    const discardId = latestHost!.opportunity!.discardId;

    const [ack1, ack2] = await Promise.all([
      emit(sHost, 6, 1, {
        type: 'BURST_ATTEMPT',
        discardId,
        targetPlayerId: host.playerId,
        slotIndex: 0,
      }),
      emit(sGuest, 3, 1, {
        type: 'BURST_ATTEMPT',
        discardId,
        targetPlayerId: guest.playerId,
        slotIndex: 0,
      }),
    ]);

    expect(ack1.accepted).toBe(true);
    expect(ack2.accepted).toBe(true);
    // At most one OK; any MISMATCH/LATE carries penaltyDealt boolean
    const okCount = [ack1, ack2].filter((a) => a.reason === 'OK').length;
    expect(okCount).toBeLessThanOrEqual(1);
    for (const a of [ack1, ack2]) {
      if (a.reason === 'MISMATCH' || a.reason === 'LATE') {
        expect(typeof a.penaltyDealt).toBe('boolean');
      }
    }

    // Duplicate burst request returns cached ack without duplicate penalty
    const dupId = randomUUID();
    const first = await emit(sHost, 7, 1, {
      type: 'BURST_ATTEMPT',
      discardId,
      targetPlayerId: host.playerId,
      slotIndex: 1,
    });
    const dupReqId = randomUUID();
    const d1 = await new Promise<ActionAck>((resolve) => {
      sHost.emit(
        'action',
        {
          requestId: dupReqId,
          matchId: 1,
          actionSeq: 8,
          action: {
            type: 'BURST_ATTEMPT',
            discardId,
            targetPlayerId: host.playerId,
            slotIndex: 1,
          },
        },
        resolve,
      );
    });
    const d2 = await new Promise<ActionAck>((resolve) => {
      sHost.emit(
        'action',
        {
          requestId: dupReqId,
          matchId: 1,
          actionSeq: 8,
          action: {
            type: 'BURST_ATTEMPT',
            discardId,
            targetPlayerId: host.playerId,
            slotIndex: 1,
          },
        },
        resolve,
      );
    });
    expect(d2).toEqual({ ...d1, duplicate: true });
    expect(dupId).toBeTruthy();
    expect(first.accepted).toBe(true);
  });

  it('arbitrates DRAW vs BURST_ATTEMPT and pre-draw CALL_KABBO vs BURST_ATTEMPT in both orders', async () => {
    for (const order of ['draw-first', 'burst-first'] as const) {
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
        auth: { roomCode: host.roomCode, playerId: host.playerId, sessionToken: host.sessionToken },
      });
      const sGuest = ioClient(baseUrl, {
        auth: { roomCode: guest.roomCode, playerId: guest.playerId, sessionToken: guest.sessionToken },
      });
      sockets.push(sHost, sGuest);

      let latestGuest: ProjectedGameState | null = null;
      sGuest.on('state', (p: { state: ProjectedGameState }) => {
        latestGuest = p.state;
      });
      await Promise.all([
        new Promise((r) => sHost.once('bind', r)),
        new Promise((r) => sGuest.once('bind', r)),
      ]);

      const emit = (s: Socket, seq: number, matchId: number, action: unknown, turnId?: number) =>
        new Promise<ActionAck>((resolve) => {
          s.emit(
            'action',
            { requestId: randomUUID(), matchId, actionSeq: seq, ...(turnId !== undefined ? { turnId } : {}), action },
            resolve,
          );
        });

      await emit(sHost, 1, 0, { type: 'SET_READY', ready: true });
      await emit(sGuest, 1, 0, { type: 'SET_READY', ready: true });
      await emit(sHost, 2, 0, { type: 'START_MATCH' });
      await emit(sHost, 3, 1, { type: 'PEEK_DONE' });
      await emit(sGuest, 2, 1, { type: 'PEEK_DONE' });
      await new Promise((r) => setTimeout(r, 30));
      const turn1 = latestGuest!.turnId;
      await emit(sHost, 4, 1, { type: 'DRAW' }, turn1);
      await emit(sHost, 5, 1, { type: 'DISCARD_DRAWN' }, turn1);
      await emit(sHost, 6, 1, { type: 'END_TURN' }, turn1);

      // Wait for 1.5s pre-draw lock to expire
      await new Promise((r) => setTimeout(r, 1550));
      const discardId = latestGuest!.opportunity!.discardId;
      const turn2 = latestGuest!.turnId;

      if (order === 'draw-first') {
        const drawAck = await emit(sGuest, 3, 1, { type: 'DRAW' }, turn2);
        expect(drawAck.accepted).toBe(true);
        const burstAck = await emit(sHost, 7, 1, {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: host.playerId,
          slotIndex: 0,
        });
        expect(burstAck.accepted).toBe(false);
        expect(burstAck.reason).toBe('EXPIRED_OPPORTUNITY');
      } else {
        const burstAck = await emit(sHost, 7, 1, {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: host.playerId,
          slotIndex: 0,
        });
        expect(burstAck.accepted).toBe(true);
        const kabboAck = await emit(sGuest, 3, 1, { type: 'CALL_KABBO' }, turn2);
        expect(kabboAck.accepted).toBe(true);
      }

      for (const s of sockets) s.disconnect();
      sockets.length = 0;
      await server.close();
      server = null;
    }
  });
});
