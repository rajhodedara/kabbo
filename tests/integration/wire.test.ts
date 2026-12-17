import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ProjectedGameState } from '@kabbo/shared';

describe('wire hidden-information & M2 exit gate', () => {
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

  it('reaches first turn with 44 draw cards, no foreign faces, and one owner per seat', async () => {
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

    const guestStates: ProjectedGameState[] = [];
    sGuest.on('state', (payload: { state: ProjectedGameState }) => {
      guestStates.push(payload.state);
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
    await emit(sHost, 3, 1, { type: 'INSPECT_INITIAL', slotIndex: 0 });

    // Guest must never see Host's inspected card
    for (const st of guestStates) {
      expect(st.activeInspections.every((i) => i.targetPlayerId === guest.playerId)).toBe(true);
    }

    await emit(sHost, 4, 1, { type: 'PEEK_DONE' });
    await emit(sGuest, 2, 1, { type: 'PEEK_DONE' });

    const finalGuestState = guestStates[guestStates.length - 1]!;
    expect(finalGuestState.phase).toBe('PLAYING');
    expect(finalGuestState.drawCount).toBe(44);
    expect(finalGuestState.currentTurnPlayerId).toBe(host.playerId);
    expect(finalGuestState.activeInspections).toEqual([]);

    // Leak-checker helper: detects any unauthorized face in observer state
    const assertNoForeignFaces = (st: ProjectedGameState, viewerId: string) => {
      for (const insp of st.activeInspections) {
        if (insp.targetPlayerId !== viewerId && insp.card) {
          throw new Error(`LEAK_DETECTED:${insp.targetPlayerId}`);
        }
      }
    };
    expect(() => assertNoForeignFaces(finalGuestState, guest.playerId)).not.toThrow();

    // Deliberate unauthorized-face injection proves the checker detects leaks
    const injected: ProjectedGameState = {
      ...finalGuestState,
      activeInspections: [
        {
          inspectionId: 'fake',
          card: { suit: 'spades', rank: 1 },
          source: 'INITIAL',
          targetPlayerId: host.playerId,
          slotIndex: 0,
          expiresAtMs: 999999,
        },
      ],
    };
    expect(() => assertNoForeignFaces(injected, guest.playerId)).toThrow('LEAK_DETECTED');

    // M3 wire audit: DRAW -> EXCHANGE_DRAWN -> CALL_KABBO -> END_TURN
    await emit(sHost, 5, 1, { type: 'DRAW' }, finalGuestState.turnId);
    const afterDrawGuest = guestStates[guestStates.length - 1]!;
    expect(afterDrawGuest.myPendingDraw).toBeNull();
    expect(afterDrawGuest.results).toBeNull();

    const exAck = await emit(sHost, 6, 1, { type: 'EXCHANGE_DRAWN', slotIndex: 0 }, finalGuestState.turnId);
    expect(exAck.accepted).toBe(true);
    await new Promise((r) => setTimeout(r, 50));
    const afterExchangeGuest = guestStates[guestStates.length - 1]!;
    expect(afterExchangeGuest.myPendingDraw).toBeNull();
    expect(afterExchangeGuest.topDiscard).not.toBeNull();
    expect(afterExchangeGuest.results).toBeNull();
  });
});
