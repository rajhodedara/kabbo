import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import type { ActionAck, ProjectedGameState, PublicEvent } from '@kabbo/shared';

const ALLOWED_STATE_KEYS = new Set([
  'moveCue',
  'powerCue',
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
  'myInitialPeekSlots',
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
  'isBot',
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
const ALLOWED_CARD_KEYS = new Set(['suit', 'rank']);
const ALLOWED_EVENT_KEYS = new Set(['matchId', 'stateRevision', 'type', 'playerId', 'phase']);
const ALLOWED_ACK_KEYS = new Set([
  'requestId',
  'matchId',
  'accepted',
  'reason',
  'stateRevision',
  'penaltyDealt',
  'duplicate',
]);

function assertAllowlistedCard(card: { suit: string; rank: number }): void {
  for (const k of Object.keys(card)) {
    expect(ALLOWED_CARD_KEYS.has(k), `Unexpected card key: ${k}`).toBe(true);
  }
}

export function assertAllowlistedStateShape(st: ProjectedGameState, viewerId: string): void {
  for (const k of Object.keys(st)) {
    expect(ALLOWED_STATE_KEYS.has(k), `Unexpected state key: ${k}`).toBe(true);
  }
  expect(st.viewerId).toBe(viewerId);
  if (st.powerCue) {
    expect(Object.keys(st.powerCue).sort()).toEqual(['actor', 'power']);
    expect(st.powerCue.actor).toBe(st.currentTurnPlayerId);
    expect(['JACK', 'QUEEN', 'KING']).toContain(st.powerCue.power);
  }
  if (st.moveCue) {
    const move = st.moveCue;
    const publicMoves = ['kingSwap', 'exchange', 'call', 'burst'];
    expect(st.players.some(p => p.id === move.actor && (publicMoves.includes(move.kind) || p.isBot))).toBe(true);
    if (move.kind === 'call') expect(move.actor).toBe(st.kabboCallerId);
    const keys = ['actor', 'kind'];
    if (move.kind === 'kingSwap') keys.push('other', 'otherSlot', 'slot');
    if (move.kind === 'exchange') keys.push('slot');
    expect(Object.keys(move).sort()).toEqual(keys.sort());
  }
  if (st.myInitialPeekSlots) {
    expect(st.phase).toBe('INITIAL_PEEK');
    expect(st.myInitialPeekSlots.length).toBeLessThanOrEqual(2);
    for (const index of st.myInitialPeekSlots) expect([0, 1, 2, 3]).toContain(index);
  }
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
  if (st.topDiscard) assertAllowlistedCard(st.topDiscard);
  if (st.myPendingDraw) assertAllowlistedCard(st.myPendingDraw);
  if (st.myPendingPower) {
    for (const k of Object.keys(st.myPendingPower)) {
      expect(['powerType', 'stage', 'targetPlayerId', 'targetSlotIndex'].includes(k), `Unexpected power key: ${k}`).toBe(true);
    }
  }
  if (st.opportunity) {
    expect(Object.keys(st.opportunity).sort()).toEqual(['card', 'discardId', 'status']);
    assertAllowlistedCard(st.opportunity.card);
  }
  if (st.pendingTransfer) {
    expect(Object.keys(st.pendingTransfer).sort()).toEqual([
      'deadlineMs',
      'giverId',
      'receiverId',
      'targetSlotIndex',
      'transferId',
    ]);
  }
  for (const insp of st.activeInspections) {
    expect(Object.keys(insp).sort()).toEqual(
      ['card', 'expiresAtMs', 'inspectionId', 'slotIndex', 'source', 'targetPlayerId'].sort(),
    );
    assertAllowlistedCard(insp.card);
    if (insp.source === 'INITIAL') {
      expect(insp.targetPlayerId).toBe(viewerId);
    }
  }
  if (st.phase !== 'ENDED') {
    expect(st.results).toBeNull();
  } else if (st.results) {
    for (const k of Object.keys(st.results)) {
      expect(['winners', 'callerId', 'outcome', 'players'].includes(k), `Unexpected results key: ${k}`).toBe(true);
    }
    for (const rp of st.results.players) {
      expect(Object.keys(rp).sort()).toEqual([
        'cards',
        'isCaller',
        'isWinner',
        'nickname',
        'playerId',
        'score',
      ]);
      for (const c of rp.cards) assertAllowlistedCard(c);
    }
  }
}

function assertAllowlistedEvents(events: PublicEvent[]): void {
  for (const ev of events) {
    for (const k of Object.keys(ev)) {
      expect(ALLOWED_EVENT_KEYS.has(k), `Unexpected event key: ${k}`).toBe(true);
    }
    expect(JSON.stringify(ev)).not.toMatch(/suit|rank|spades|hearts|diamonds|clubs/);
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
      assertAllowlistedEvents(p.events);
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
    expect(guestEvents.some((e) => e.type === 'MATCH_STARTED')).toBe(true);

    // Negative control: injecting an extra forbidden field fails the allowlist checker
    const tampered = { ...rebind.state, secretDeck: ['spades:1'] } as unknown as ProjectedGameState;
    expect(() => assertAllowlistedStateShape(tampered, guest.playerId)).toThrow();
  });

  it('5: enforces default same-origin policy on unconfigured startup across HTTP, polling, direct WS, and polling->WS upgrade', async () => {
    server = await startKabboServer(0);
    const baseUrl = `http://127.0.0.1:${server.port}`;

    // Foreign Origin and literal "null" Origin rejected on HTTP room creation
    for (const badOrigin of ['http://evil.example', 'null']) {
      const res = await fetch(`${baseUrl}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: badOrigin },
        body: JSON.stringify({ nickname: 'Bad' }),
      });
      expect(res.status).toBe(403);
    }

    // Same-origin allowed
    const goodRes = await fetch(`${baseUrl}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl },
      body: JSON.stringify({ nickname: 'Good' }),
    });
    expect(goodRes.status).toBe(201);
    const session = (await goodRes.json()) as { roomCode: string; playerId: string; sessionToken: string };

    // Direct WebSocket with foreign Origin rejected
    const badWs = ioClient(baseUrl, {
      transports: ['websocket'],
      extraHeaders: { Origin: 'http://evil.example' },
      auth: session,
      reconnection: false,
    });
    sockets.push(badWs);
    const wsErr = await new Promise<Error>((resolve) => {
      badWs.on('connect_error', resolve);
      badWs.on('connect', () => resolve(new Error('SHOULD_NOT_CONNECT')));
    });
    expect(wsErr.message).not.toBe('SHOULD_NOT_CONNECT');

    // Allowed initial polling session, then disallowed polling-to-WebSocket upgrade origin
    const pollRes = await fetch(
      `${baseUrl}/socket.io/?EIO=4&transport=polling`,
      { headers: { Origin: baseUrl } },
    );
    expect(pollRes.status).toBe(200);
    const pollText = await pollRes.text();
    const sidMatch = /"sid":"([^"]+)"/.exec(pollText);
    expect(sidMatch).not.toBeNull();

    // Attempt raw HTTP upgrade on that existing session with foreign Origin -> 403
    const net = await import('node:net');
    const upgradeStatus = await new Promise<string>((resolve) => {
      const sock = net.connect(server!.port, '127.0.0.1', () => {
        sock.write(
          `GET /socket.io/?EIO=4&transport=websocket&sid=${sidMatch![1]} HTTP/1.1\r\n` +
            `Host: 127.0.0.1:${server!.port}\r\n` +
            `Origin: http://evil.example\r\n` +
            `Connection: Upgrade\r\n` +
            `Upgrade: websocket\r\n` +
            `Sec-WebSocket-Version: 13\r\n` +
            `Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`,
        );
      });
      sock.once('data', (chunk) => {
        resolve(chunk.toString('utf8').split('\r\n')[0] ?? '');
        sock.destroy();
      });
    });
    expect(upgradeStatus).toContain('403');
  });
});
