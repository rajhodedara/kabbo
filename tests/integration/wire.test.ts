import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ProjectedGameState, PublicEvent } from '@kabbo/shared';

const ALLOWED_STATE_KEYS = new Set([
  'roomCode',
  'matchId',
  'turnId',
  'stateRevision',
  'phase',
  'serverNowMs',
  'viewerId',
  'players',
  'drawCount',
  'topDiscard',
  'myPendingDraw',
  'myPendingPower',
  'currentTurnPlayerId',
  'peekDeadlineMs',
  'turnDeadlineMs',
  'preDrawLockUntilMs',
  'postActionDeadlineMs',
  'finalBurstDeadlineMs',
  'kabboCallerId',
  'rematchOptIns',
  'opportunity',
  'pendingTransfer',
  'activeInspections',
  'results',
]);

const ALLOWED_PLAYER_KEYS = new Set([
  'id',
  'nickname',
  'connected',
  'ready',
  'abandoned',
  'isHost',
  'slots',
  'peekDone',
]);

const ALLOWED_SLOT_KEYS = new Set(['slotIndex', 'occupied']);
const ALLOWED_ACK_KEYS = new Set([
  'requestId',
  'matchId',
  'accepted',
  'reason',
  'stateRevision',
  'penaltyDealt',
  'duplicate',
]);

function assertAllowlistedStateShape(st: ProjectedGameState, viewerId: string): void {
  for (const k of Object.keys(st)) {
    expect(ALLOWED_STATE_KEYS.has(k), `Unexpected state key: ${k}`).toBe(true);
  }
  expect(st.viewerId).toBe(viewerId);
  for (const p of st.players) {
    for (const k of Object.keys(p)) {
      expect(ALLOWED_PLAYER_KEYS.has(k), `Unexpected player key: ${k}`).toBe(true);
    }
    for (const sl of p.slots) {
      for (const k of Object.keys(sl)) {
        expect(ALLOWED_SLOT_KEYS.has(k), `Unexpected slot key: ${k}`).toBe(true);
      }
    }
  }
  for (const insp of st.activeInspections) {
    expect(Object.keys(insp).sort()).toEqual(
      ['card', 'expiresAtMs', 'inspectionId', 'slotIndex', 'source', 'targetPlayerId'].sort(),
    );
    if (insp.source === 'INITIAL') {
      expect(insp.targetPlayerId).toBe(viewerId);
    }
  }
  if (st.phase !== 'ENDED') {
    expect(st.results).toBeNull();
  }
}

function assertAllowlistedAckShape(ack: ActionAck): void {
  for (const k of Object.keys(ack)) {
    expect(ALLOWED_ACK_KEYS.has(k), `Unexpected ack key: ${k}`).toBe(true);
  }
  expect(JSON.stringify(ack)).not.toMatch(/suit|rank|spades|hearts|diamonds|clubs/);
}

describe('wire hidden-information & M2/M4 exit gate', () => {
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

  it('audits complete allowlisted payload shapes across peek, draw, burst, penalty, and reconnect', async () => {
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

    const hostStates: ProjectedGameState[] = [];
    const guestStates: ProjectedGameState[] = [];
    const guestEvents: PublicEvent[] = [];

    sHost.on('state', (p: { state: ProjectedGameState }) => {
      assertAllowlistedStateShape(p.state, host.playerId);
      hostStates.push(p.state);
    });
    sGuest.on('state', (p: { state: ProjectedGameState; events: PublicEvent[] }) => {
      assertAllowlistedStateShape(p.state, guest.playerId);
      guestStates.push(p.state);
      guestEvents.push(...p.events);
    });

    await Promise.all([
      new Promise((r) => sHost.once('bind', r)),
      new Promise((r) => sGuest.once('bind', r)),
    ]);

    const emit = async (s: Socket, seq: number, matchId: number, action: unknown, turnId?: number) => {
      const ack = await new Promise<ActionAck>((resolve) => {
        s.emit(
          'action',
          { requestId: randomUUID(), matchId, actionSeq: seq, ...(turnId !== undefined ? { turnId } : {}), action },
          resolve,
        );
      });
      assertAllowlistedAckShape(ack);
      return ack;
    };

    await emit(sHost, 1, 0, { type: 'SET_READY', ready: true });
    await emit(sGuest, 1, 0, { type: 'SET_READY', ready: true });
    await emit(sHost, 2, 0, { type: 'START_MATCH' });
    await emit(sHost, 3, 1, { type: 'INSPECT_INITIAL', slotIndex: 0 });

    // Guest must never see Host's initial inspection
    for (const st of guestStates) {
      expect(st.activeInspections).toEqual([]);
    }

    await emit(sHost, 4, 1, { type: 'PEEK_DONE' });
    await emit(sGuest, 2, 1, { type: 'PEEK_DONE' });
    await new Promise((r) => setTimeout(r, 30));

    const firstPlayGuest = guestStates[guestStates.length - 1]!;
    expect(firstPlayGuest.phase).toBe('PLAYING');
    expect(firstPlayGuest.drawCount).toBe(44);
    expect(firstPlayGuest.activeInspections).toEqual([]);

    // Draw & discard -> burst attempt (either OK or MISMATCH penalty)
    await emit(sHost, 5, 1, { type: 'DRAW' }, firstPlayGuest.turnId);
    const afterDrawGuest = guestStates[guestStates.length - 1]!;
    expect(afterDrawGuest.myPendingDraw).toBeNull();
    expect(hostStates[hostStates.length - 1]!.myPendingDraw).not.toBeNull();

    await emit(sHost, 6, 1, { type: 'DISCARD_DRAWN' }, firstPlayGuest.turnId);
    await new Promise((r) => setTimeout(r, 30));
    const opp = guestStates[guestStates.length - 1]!.opportunity!;
    expect(Object.keys(opp).sort()).toEqual(['card', 'discardId', 'status']);

    const burstAck = await emit(sGuest, 3, 1, {
      type: 'BURST_ATTEMPT',
      discardId: opp.discardId,
      targetPlayerId: host.playerId,
      slotIndex: 0,
    });
    expect(burstAck.accepted).toBe(true);
    await new Promise((r) => setTimeout(r, 30));

    // Reconnect guest on fresh socket -> must receive allowlisted snapshot without leaked faces
    const sGuest2 = ioClient(baseUrl, {
      auth: { roomCode: guest.roomCode, playerId: guest.playerId, sessionToken: guest.sessionToken },
    });
    sockets.push(sGuest2);
    const rebind = await new Promise<{ state: ProjectedGameState }>((resolve) =>
      sGuest2.once('bind', resolve),
    );
    assertAllowlistedStateShape(rebind.state, guest.playerId);
    expect(rebind.state.myPendingDraw).toBeNull();
  });
});
