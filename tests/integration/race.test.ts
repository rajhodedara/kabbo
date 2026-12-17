import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { startKabboServer } from '../../server/src/index.js';
import { RoomController } from '../../server/src/application/roomController.js';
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

  it('deterministically forces matching cards and verifies recorded ingress order and exact effects', async () => {
    // With randomInt = () => 0, deck order is deterministic:
    // find the exact matching slot after DRAW/DISCARD_DRAWN by inspecting with a deterministic RoomController
    let nowMs = 1000;
    let idCounter = 0;
    const ctrl = new RoomController({
      roomCode: 'RACE01',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => `id-${++idCounter}`,
      onEmitState: () => {},
      onKickSocket: () => {},
    });

    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl.bindSocket('p1', 's1');
    await ctrl.bindSocket('p2', 's2');
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });

    // With randomInt = () => 0, shuffle reverses/rotates deterministically; find matching slot via initial peeks or draw until match
    // Even simpler: loop turns with deterministic randomInt=0 until topDiscard rank matches one of p1/p2 slots,
    // or inspect p1/p2 slot 0 in INITIAL_PEEK? No, in PLAYING we can draw & discard until topDiscard matches p1 slot 0:
    // With randomInt = () => 0, p1's 4 cards are at indices 0..3, p2's at 4..7; drawPile has 44 cards including the 3 other cards of p1 slot 0's rank!
    let opp = null as ProjectedGameState['opportunity'];
    let seq1 = 2;
    let seq2 = 2;
    // Inspect p1 slot 0 during a fresh setup? We can just draw/discard until rank matches, or check:
    // Let's draw & discard p1, then p2, etc. up to 44 draws until a match is guaranteed!
    // Actually with 52 cards, 8 in hands, 44 in drawPile: 3 cards in drawPile match p1 slot 0, and 3 match p2 slot 0.
    // Let's find which card is in p1 slot 0 by checking how many turns it takes, or even faster:
    // p1 draws & discards; if we inspect p1 slot 0 in INITIAL_PEEK first, we know its exact rank!
    ctrl.dispose();

    const ctrl2 = new RoomController({
      roomCode: 'RACE02',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => `id-${++idCounter}`,
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    await ctrl2.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl2.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl2.bindSocket('p1', 's1');
    await ctrl2.bindSocket('p2', 's2');
    await ctrl2.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl2.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl2.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await ctrl2.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'INSPECT_INITIAL', slotIndex: 0 } });
    const p1Slot0Rank = ctrl2.getSnapshot('p1').activeInspections[0]!.card.rank;
    await ctrl2.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 2, action: { type: 'PEEK_DONE' } });
    await ctrl2.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });

    seq1 = 3;
    seq2 = 2;
    for (let step = 0; step < 30; step++) {
      const snap = ctrl2.getSnapshot('p1');
      const cur = snap.currentTurnPlayerId!;
      const sock = cur === 'p1' ? 's1' : 's2';
      const seq = cur === 'p1' ? seq1++ : seq2++;
      nowMs += 1600;
      await ctrl2.enqueueAction(sock, { requestId: randomUUID(), matchId: 1, actionSeq: seq, turnId: snap.turnId, action: { type: 'DRAW' } });
      const seqDisc = cur === 'p1' ? seq1++ : seq2++;
      await ctrl2.enqueueAction(sock, { requestId: randomUUID(), matchId: 1, actionSeq: seqDisc, turnId: snap.turnId, action: { type: 'DISCARD_DRAWN' } });
      opp = ctrl2.getSnapshot('p1').opportunity;
      if (opp && opp.card.rank === p1Slot0Rank) break;
      const seqEnd = cur === 'p1' ? seq1++ : seq2++;
      await ctrl2.enqueueAction(sock, { requestId: randomUUID(), matchId: 1, actionSeq: seqEnd, turnId: snap.turnId, action: { type: 'END_TURN' } });
    }
    expect(opp?.card.rank).toBe(p1Slot0Rank);

    // Now fire concurrent bursts at p1 slot 0: p1 (first in FIFO) succeeds OK, p2 (second) gets LATE + penaltyDealt: true
    const [a1, a2] = await Promise.all([
      ctrl2.enqueueAction('s1', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seq1++,
        action: { type: 'BURST_ATTEMPT', discardId: opp!.discardId, targetPlayerId: 'p1', slotIndex: 0 },
      }),
      ctrl2.enqueueAction('s2', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seq2++,
        action: { type: 'BURST_ATTEMPT', discardId: opp!.discardId, targetPlayerId: 'p1', slotIndex: 0 },
      }),
    ]);

    expect(a1.accepted).toBe(true);
    expect(a1.reason).toBe('OK');
    expect(a2.accepted).toBe(true);
    expect(a2.reason).toBe('LATE');
    expect(a2.penaltyDealt).toBe(true);

    const afterRace = ctrl2.getSnapshot('p1');
    expect(afterRace.players.find((p) => p.id === 'p1')!.slots[0]!.occupied).toBe(false);
    expect(afterRace.players.find((p) => p.id === 'p2')!.slots.length).toBe(5);
    expect(afterRace.opportunity?.status).toBe('CLAIMED_OPEN');
    ctrl2.dispose();
  });

  it('arbitrates repeated uncontrolled concurrent bursts over real sockets without duplicate winners', async () => {
    for (let run = 0; run < 3; run++) {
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
      expect([ack1, ack2].filter((a) => a.reason === 'OK').length).toBeLessThanOrEqual(1);

      for (const s of sockets) s.disconnect();
      sockets.length = 0;
      await server.close();
      server = null;
    }
  });

  it('arbitrates all 4 orderings: DRAW vs BURST and pre-draw CALL_KABBO vs BURST', async () => {
    for (const order of ['draw-first', 'burst-before-draw', 'kabbo-first', 'burst-before-kabbo'] as const) {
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
      } else if (order === 'kabbo-first') {
        const kabboAck = await emit(sGuest, 3, 1, { type: 'CALL_KABBO' }, turn2);
        expect(kabboAck.accepted).toBe(true);
        const burstAck = await emit(sHost, 7, 1, {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: host.playerId,
          slotIndex: 0,
        });
        expect(burstAck.accepted).toBe(false);
        expect(burstAck.reason).toBe('EXPIRED_OPPORTUNITY');
      } else if (order === 'burst-before-draw') {
        const burstAck = await emit(sHost, 7, 1, {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: host.playerId,
          slotIndex: 0,
        });
        expect(burstAck.accepted).toBe(true);
        // Whether burst succeeded (maybe transfer pending) or mismatched, if no transfer pending DRAW succeeds
        await new Promise((r) => setTimeout(r, 30));
        if (!latestGuest!.pendingTransfer) {
          const drawAck = await emit(sGuest, 3, 1, { type: 'DRAW' }, turn2);
          expect(drawAck.accepted).toBe(true);
        }
      } else {
        const burstAck = await emit(sHost, 7, 1, {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: host.playerId,
          slotIndex: 0,
        });
        expect(burstAck.accepted).toBe(true);
        await new Promise((r) => setTimeout(r, 30));
        if (!latestGuest!.pendingTransfer) {
          const kabboAck = await emit(sGuest, 3, 1, { type: 'CALL_KABBO' }, turn2);
          expect(kabboAck.accepted).toBe(true);
        }
      }

      for (const s of sockets) s.disconnect();
      sockets.length = 0;
      await server.close();
      server = null;
    }
  }, 15000);
});
