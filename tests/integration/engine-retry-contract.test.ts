import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import { LIMITS, type ActionAck, type ProjectedGameState, type PublicEvent } from '@kabbo/shared';
import { RoomController } from '../../server/src/application/roomController.js';
import { startKabboServer } from '../../server/src/index.js';

describe('S1 engine retry contract', () => {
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

  function makeController(initialNow = 1000) {
    let nowMs = initialNow;
    let rngCalls = 0;
    let idCounter = 0;
    const emitted: Array<{ playerId: string; state: ProjectedGameState; events: PublicEvent[] }> = [];
    const kicked: Array<{ socketId: string; reason: string }> = [];

    const ctrl = new RoomController({
      roomCode: 'S1TEST',
      now: () => nowMs,
      randomInt: (upper) => {
        rngCalls++;
        return Math.min(0, Math.max(0, upper - 1));
      },
      randomId: () => `id-${++idCounter}`,
      onEmitState: (playerId, state, events) => emitted.push({ playerId, state, events }),
      onKickSocket: (socketId, reason) => kicked.push({ socketId, reason }),
    });

    return {
      ctrl,
      setNow: (t: number) => {
        nowMs = t;
      },
      getRngCalls: () => rngCalls,
      resetRngCalls: () => {
        rngCalls = 0;
      },
      emitted,
      kicked,
    };
  }

  it('identical START_MATCH sent twice performs one shuffle/deal, one match increment, and returns STALE_MATCH on retry', async () => {
    const { ctrl, getRngCalls, resetRngCalls, emitted } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl.bindSocket('p1', 's1');
    await ctrl.bindSocket('p2', 's2');
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    await ctrl.enqueueAction('s2', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });

    const startEnvelope = {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' as const },
    };

    resetRngCalls();
    emitted.length = 0;

    const first = await ctrl.enqueueAction('s1', startEnvelope);
    expect(first.accepted).toBe(true);
    expect(first.reason).toBe('OK');
    expect(first.matchId).toBe(1);
    const dealRngCalls = getRngCalls();
    expect(dealRngCalls).toBeGreaterThan(0);

    const revAfterStart = ctrl.getSnapshot('p1').stateRevision;
    expect(ctrl.getSnapshot('p1').matchId).toBe(1);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');
    expect(emitted.filter((e) => e.events.some((ev) => ev.type === 'MATCH_STARTED'))).toHaveLength(2);

    // Retry identical START_MATCH envelope with old epoch matchId=0
    resetRngCalls();
    emitted.length = 0;
    const retry = await ctrl.enqueueAction('s1', startEnvelope);
    expect(retry).toEqual({
      requestId: startEnvelope.requestId,
      matchId: 0,
      accepted: false,
      reason: 'STALE_MATCH',
      stateRevision: revAfterStart,
    });
    expect(getRngCalls()).toBe(0);
    expect(ctrl.getSnapshot('p1').matchId).toBe(1);
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revAfterStart);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');
    expect(emitted).toHaveLength(0);
    ctrl.dispose();
  });

  it('identical rematch START_MATCH from ENDED returns STALE_MATCH on old-epoch retry without a second deal', async () => {
    const { ctrl, getRngCalls, resetRngCalls } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl.bindSocket('p1', 's1');
    await ctrl.bindSocket('p2', 's2');
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    await ctrl.enqueueAction('s2', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    expect(ctrl.getSnapshot('p1').matchId).toBe(1);

    // End match 1 by having p2 abandon (p1 stays; not enough for rematch -> need 3 players)
    ctrl.dispose();

    const m = makeController();
    await m.ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await m.ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await m.ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p3', nickname: 'Carol' });
    await m.ctrl.bindSocket('p1', 's1');
    await m.ctrl.bindSocket('p2', 's2');
    await m.ctrl.bindSocket('p3', 's3');
    for (const [sock, ready] of [
      ['s1', true],
      ['s2', true],
      ['s3', true],
    ] as const) {
      await m.ctrl.enqueueAction(sock, {
        requestId: randomUUID(),
        matchId: 0,
        actionSeq: 1,
        action: { type: 'SET_READY', ready },
      });
    }
    await m.ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    // Force match 1 to ENDED by having p3 and p2 leave? Leaving leaves 1 -> ENDED; need 2 left -> end via CALL_KABBO or exhaust.
    // Easiest: run CALL_KABBO + turns until ENDED, or check with 2 players + bots? No, 2 players + 1 bot ends? No, bot stays.
    // Let's play one fast round via CALL_KABBO on p1 and p2 ending their turn.
    await m.ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await m.ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await m.ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });

    const seqs: Record<string, number> = { p1: 2, p2: 2, p3: 2 };
    const sockById: Record<string, string> = { p1: 's1', p2: 's2', p3: 's3' };
    // p1 calls Kabbo immediately (pre-draw)
    const snapStart = m.ctrl.getSnapshot('p1');
    const kabboAck = await m.ctrl.enqueueAction(sockById[snapStart.currentTurnPlayerId!]!, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: seqs[snapStart.currentTurnPlayerId!]!++,
      turnId: snapStart.turnId,
      action: { type: 'CALL_KABBO' },
    });
    expect(kabboAck.accepted).toBe(true);

    // Remaining players draw & discard & end turn until ENDED
    for (let i = 0; i < 6 && m.ctrl.getPhase() !== 'ENDED'; i++) {
      const snap = m.ctrl.getSnapshot('p1');
      if (snap.phase === 'FINAL_BURST_WAIT') {
        m.setNow(snap.finalBurstDeadlineMs ?? snap.serverNowMs + 5000);
        await m.ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
        break;
      }
      const cur = snap.currentTurnPlayerId!;
      const sock = sockById[cur]!;
      m.setNow(snap.serverNowMs + 2000);
      await m.ctrl.enqueueAction(sock, {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seqs[cur]!++,
        turnId: snap.turnId,
        action: { type: 'DRAW' },
      });
      await m.ctrl.enqueueAction(sock, {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seqs[cur]!++,
        turnId: snap.turnId,
        action: { type: 'DISCARD_DRAWN' },
      });
      await m.ctrl.enqueueAction(sock, {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seqs[cur]!++,
        turnId: snap.turnId,
        action: { type: 'END_TURN' },
      });
    }
    if (m.ctrl.getPhase() === 'FINAL_BURST_WAIT') {
      const snap = m.ctrl.getSnapshot('p1');
      m.setNow((snap.finalBurstDeadlineMs ?? snap.serverNowMs) + 1);
      await m.ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
    }
    expect(m.ctrl.getPhase()).toBe('ENDED');

    // Opt in & ready p1 and p2
    for (const pid of ['p1', 'p2'] as const) {
      await m.ctrl.enqueueAction(sockById[pid]!, {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seqs[pid]!++,
        action: { type: 'OPT_IN_REMATCH' },
      });
      await m.ctrl.enqueueAction(sockById[pid]!, {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: seqs[pid]!++,
        action: { type: 'SET_READY', ready: true },
      });
    }

    const rematchEnvelope = {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: seqs.p1!++,
      action: { type: 'START_MATCH' as const },
    };
    m.resetRngCalls();
    const rematchAck = await m.ctrl.enqueueAction('s1', rematchEnvelope);
    expect(rematchAck.accepted).toBe(true);
    expect(rematchAck.matchId).toBe(2);
    expect(m.getRngCalls()).toBeGreaterThan(0);
    const revAfterRematch = m.ctrl.getSnapshot('p1').stateRevision;

    m.resetRngCalls();
    const rematchRetry = await m.ctrl.enqueueAction('s1', rematchEnvelope);
    expect(rematchRetry).toEqual({
      requestId: rematchEnvelope.requestId,
      matchId: 1,
      accepted: false,
      reason: 'STALE_MATCH',
      stateRevision: revAfterRematch,
    });
    expect(m.getRngCalls()).toBe(0);
    expect(m.ctrl.getSnapshot('p1').matchId).toBe(2);
    expect(m.ctrl.getSnapshot('p1').stateRevision).toBe(revAfterRematch);
    m.ctrl.dispose();
  });

  it('replays same-match duplicates with duplicate=true and rejects altered reuse with PAYLOAD_MISMATCH', async () => {
    const { ctrl } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.bindSocket('p1', 's1');

    // Rejected same-match duplicate replay
    const rejEnvelope = {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'START_MATCH' as const },
    };
    const rej1 = await ctrl.enqueueAction('s1', rejEnvelope);
    expect(rej1.accepted).toBe(false);
    expect(rej1.reason).toBe('MIN_PLAYERS_REQUIRED');
    const rejDup = await ctrl.enqueueAction('s1', rejEnvelope);
    expect(rejDup).toEqual({ ...rej1, duplicate: true });

    // Accepted same-match duplicate replay
    const readyEnvelope = {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY' as const, ready: true },
    };
    const ok1 = await ctrl.enqueueAction('s1', readyEnvelope);
    expect(ok1.accepted).toBe(true);
    const revAfterOk = ctrl.getSnapshot('p1').stateRevision;
    const okDup = await ctrl.enqueueAction('s1', readyEnvelope);
    expect(okDup).toEqual({ ...ok1, duplicate: true });
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revAfterOk);

    // Altered action payload
    const alteredAction = await ctrl.enqueueAction('s1', {
      ...readyEnvelope,
      action: { type: 'SET_READY', ready: false },
    });
    expect(alteredAction.accepted).toBe(false);
    expect(alteredAction.reason).toBe('PAYLOAD_MISMATCH');
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revAfterOk);

    // Altered actionSeq
    const alteredSeq = await ctrl.enqueueAction('s1', {
      ...readyEnvelope,
      actionSeq: 99,
    });
    expect(alteredSeq.accepted).toBe(false);
    expect(alteredSeq.reason).toBe('PAYLOAD_MISMATCH');
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revAfterOk);

    // Altered turnId
    const alteredTurn = await ctrl.enqueueAction('s1', {
      ...readyEnvelope,
      turnId: 7,
    });
    expect(alteredTurn.accepted).toBe(false);
    expect(alteredTurn.reason).toBe('PAYLOAD_MISMATCH');
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revAfterOk);
    ctrl.dispose();
  });

  it('rejects replayed evicted request with STALE_SEQUENCE while preserving high-water mark', async () => {
    const { ctrl } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.bindSocket('p1', 's1');

    const oldestReqId = randomUUID();
    const first = await ctrl.enqueueAction('s1', {
      requestId: oldestReqId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect(first.accepted).toBe(true);

    // Push LIMITS.dedupCacheSize new unique requests to evict oldestReqId
    for (let i = 0; i < LIMITS.dedupCacheSize; i++) {
      const ack = await ctrl.enqueueAction('s1', {
        requestId: randomUUID(),
        matchId: 0,
        actionSeq: 2 + i,
        action: { type: 'SET_READY', ready: i % 2 === 0 },
      });
      expect(ack.accepted).toBe(true);
    }

    const revBeforeReplay = ctrl.getSnapshot('p1').stateRevision;
    const replay = await ctrl.enqueueAction('s1', {
      requestId: oldestReqId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect(replay.accepted).toBe(false);
    expect(replay.reason).toBe('STALE_SEQUENCE');
    expect(ctrl.getSnapshot('p1').stateRevision).toBe(revBeforeReplay);
    expect(ctrl.getNextActionSeq('p1')).toBe(LIMITS.dedupCacheSize + 2);
    ctrl.dispose();
  });

  it('reconciles a dropped accepted START_MATCH ack over Socket.IO without false failure, second start, or state rollback', async () => {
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
    sHost.on('state', (p: { state: ProjectedGameState }) => {
      hostStates.push(p.state);
    });

    await Promise.all([
      new Promise((r) => sHost.once('bind', r)),
      new Promise((r) => sGuest.once('bind', r)),
    ]);

    const emit = (s: Socket, envelope: unknown) =>
      new Promise<ActionAck>((resolve) => {
        s.emit('action', envelope, resolve);
      });

    const readyHost = await emit(sHost, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect(readyHost.accepted).toBe(true);
    const readyGuest = await emit(sGuest, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    expect(readyGuest.accepted).toBe(true);

    // Send START_MATCH and simulate dropping its acknowledgement on the client side
    const startEnvelope = {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' as const },
    };
    const droppedAckPromise = new Promise<void>((resolve) => {
      sHost.emit('action', startEnvelope, (_droppedAck: ActionAck) => {
        // Intentionally discard ack to simulate network drop after server commit
        resolve();
      });
    });

    // Wait for authoritative state broadcast advancing to matchId 1 / INITIAL_PEEK
    await droppedAckPromise;
    await new Promise((r) => setTimeout(r, 30));

    // Reconcile via authoritative resync (client recovery contract)
    const resynced = await new Promise<{ state: ProjectedGameState } | null>((resolve) => {
      sHost.emit('resync', resolve);
    });
    expect(resynced).not.toBeNull();
    const authoritative = resynced!.state;
    expect(authoritative.matchId).toBe(1);
    expect(authoritative.phase).toBe('INITIAL_PEEK');
    expect(hostStates.some((s) => s.matchId === 1 && s.phase === 'INITIAL_PEEK')).toBe(true);

    // If the old-epoch START_MATCH envelope is retried anyway, server returns STALE_MATCH
    // without a second deal, second match increment, or state rollback
    const staleRetry = await emit(sHost, startEnvelope);
    expect(staleRetry.accepted).toBe(false);
    expect(staleRetry.reason).toBe('STALE_MATCH');
    expect(staleRetry.matchId).toBe(0);
    expect(staleRetry.stateRevision).toBe(authoritative.stateRevision);

    const afterRetry = await new Promise<{ state: ProjectedGameState } | null>((resolve) => {
      sHost.emit('resync', resolve);
    });
    expect(afterRetry!.state.matchId).toBe(1);
    expect(afterRetry!.state.phase).toBe('INITIAL_PEEK');
    expect(afterRetry!.state.stateRevision).toBe(authoritative.stateRevision);
  });
});
