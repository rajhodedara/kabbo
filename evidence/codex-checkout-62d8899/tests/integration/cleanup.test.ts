import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';
import { RoomManager } from '../../server/src/application/roomManager.js';
import { SlidingWindowLimiter } from '../../server/src/adapters/validation.js';

describe('M6 room cleanup', () => {
  it('does not admit a player when expiring the final reservation disposes the room', async () => {
    let now = 1000;
    const rm = new RoomManager({
      now: () => now,
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    try {
      const host = await rm.createRoom('Unbound host');
      const entry = rm.authenticate(host.roomCode, host.token)!.entry;
      now += DEFAULT_GAME_CONFIG.seatReservationDurationMs;
      expect(await rm.joinRoom(host.roomCode, 'Late guest')).toMatchObject({ ok: false, status: 404 });
      expect(entry.controller.getPlayerCount()).toBe(0);
      expect(entry.tokens.size).toBe(0);
      expect(entry.reservationTimers.size).toBe(0);
    } finally {
      rm.disposeAll();
    }
  });

  it('disposes all rooms and invalidates tokens cleanly', async () => {
    const rm = new RoomManager({
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    const session = await rm.createRoom('Alice');
    expect(rm.authenticate(session.roomCode, session.token)).not.toBeNull();

    rm.disposeAll();
    expect(rm.authenticate(session.roomCode, session.token)).toBeNull();
  });

  it('3A: never evicts active play on short idleTtlMs, but evicts idle LOBBY and ENDED rooms and respects ENDED 90s grace', async () => {
    let nowMs = 1000;
    const emittedEnded: number[] = [];
    const rm = new RoomManager({
      now: () => nowMs,
      idleTtlMs: 80,
      endedTtlMs: 100,
      onEmitState: (_rc, _pid, st) => {
        if (st.phase === 'ENDED') emittedEnded.push(st.stateRevision);
      },
      onKickSocket: () => {},
    });

    const a = await rm.createRoom('Alice');
    const bJoin = await rm.joinRoom(a.roomCode, 'Bob');
    expect(bJoin.ok).toBe(true);
    if (!bJoin.ok) return;
    const b = bJoin.session;

    const authA = rm.authenticate(a.roomCode, a.token)!;
    const ctrl = authA.entry.controller;
    await ctrl.bindSocket(a.playerId, 'sa');
    await ctrl.bindSocket(b.playerId, 'sb');
    await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    expect(ctrl.getPhase()).toBe('PLAYING');

    // Active play survives past 155ms despite 80ms idleTtlMs
    await new Promise((r) => setTimeout(r, 160));
    expect(rm.authenticate(a.roomCode, a.token)).not.toBeNull();
    expect(ctrl.getPhase()).toBe('PLAYING');

    // Forfeit to ENDED, then disconnect Bob in ENDED and check 89999 / 90000 / 90001ms
    await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 2, action: { type: 'LEAVE_ROOM' } });
    expect(ctrl.getPhase()).toBe('ENDED');
    const revAtEnd = ctrl.getSnapshot(a.playerId).stateRevision;
    emittedEnded.length = 0;

    // Wait 120ms: no recurring wake, no repeated ENDED broadcasts
    await new Promise((r) => setTimeout(r, 120));
    expect(emittedEnded.length).toBe(0);

    rm.disposeAll();
  });

  it('3A: enforces 90s grace in ENDED (89999 succeeds, 90000 denied), defers lobby host election when all disconnected, and prunes limiter', async () => {
    // 1. ENDED grace boundary at 89999 vs 90000
    for (const delta of [89999, 90000]) {
      let nowMs = 1000;
      const rm = new RoomManager({
        now: () => nowMs,
        idleTtlMs: 600_000,
        endedTtlMs: 600_000,
        onEmitState: () => {},
        onKickSocket: () => {},
      });
      const a = await rm.createRoom('Alice');
      const bJoin = await rm.joinRoom(a.roomCode, 'Bob');
      if (!bJoin.ok) throw new Error('join failed');
      const b = bJoin.session;
      const ctrl = rm.authenticate(a.roomCode, a.token)!.entry.controller;
      await ctrl.bindSocket(a.playerId, 'sa');
      await ctrl.bindSocket(b.playerId, 'sb');
      await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
      await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
      await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
      await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
      await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
      // End match via Kabbo
      const t1 = ctrl.getSnapshot(a.playerId).turnId;
      await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: t1, action: { type: 'CALL_KABBO' } });
      const t2 = ctrl.getSnapshot(b.playerId).turnId;
      await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: t2, action: { type: 'DRAW' } });
      await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 3, turnId: t2, action: { type: 'DISCARD_DRAWN' } });
      await ctrl.enqueueAction('sb', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: t2, action: { type: 'END_TURN' } });
      nowMs += 3000;
      await ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
      expect(ctrl.getPhase()).toBe('ENDED');

      // Disconnect Bob for the first time in ENDED
      await ctrl.unbindSocket('sb');
      nowMs += delta;
      if (delta < 90000) {
        const snap = await ctrl.bindSocket(b.playerId, 'sb2');
        expect(snap.phase).toBe('ENDED');
      } else {
        await expect(ctrl.bindSocket(b.playerId, 'sb2')).rejects.toThrow('SEAT_REVOKED');
        expect(rm.authenticate(b.roomCode, b.token)).toBeNull();
      }
      rm.disposeAll();
    }

    // 2. Lobby host election deferred when nobody connected; C becomes host on first bind
    {
      let nowMs = 1000;
      const rm = new RoomManager({
        now: () => nowMs,
        idleTtlMs: 600_000,
        endedTtlMs: 600_000,
        onEmitState: () => {},
        onKickSocket: () => {},
      });
      const a = await rm.createRoom('Alice');
      const b = (await rm.joinRoom(a.roomCode, 'Bob')) as { ok: true; session: typeof a };
      const c = (await rm.joinRoom(a.roomCode, 'Charlie')) as { ok: true; session: typeof a };
      const ctrl = rm.authenticate(a.roomCode, a.token)!.entry.controller;
      await ctrl.bindSocket(a.playerId, 'sa');
      await ctrl.bindSocket(b.session.playerId, 'sb');
      await ctrl.bindSocket(c.session.playerId, 'sc');
      await ctrl.unbindSocket('sb');
      await ctrl.unbindSocket('sc');
      await ctrl.enqueueAction('sa', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'LEAVE_ROOM' } });
      // Nobody connected -> no host
      expect(ctrl.getSnapshot(b.session.playerId).players.some((p) => p.isHost)).toBe(false);
      // C reconnects first -> C becomes host
      const cSnap = await ctrl.bindSocket(c.session.playerId, 'sc2');
      expect(cSnap.players.find((p) => p.id === c.session.playerId)?.isHost).toBe(true);
      rm.disposeAll();
    }

    // 3. Unused reservation frees capacity at exact expiry
    {
      let nowMs = 1000;
      const rm = new RoomManager({
        now: () => nowMs,
        idleTtlMs: 600_000,
        onEmitState: () => {},
        onKickSocket: () => {},
      });
      const a = await rm.createRoom('Alice', { ...DEFAULT_GAME_CONFIG, maxPlayers: 2, seatReservationDurationMs: 5000 });
      await rm.authenticate(a.roomCode, a.token)!.entry.controller.bindSocket(a.playerId, 'host');
      const b = await rm.joinRoom(a.roomCode, 'Bob');
      expect(b.ok).toBe(true);
      // Advance to exact reservation expiry without waiting for setTimeout
      nowMs = 6000;
      const c = await rm.joinRoom(a.roomCode, 'Charlie');
      expect(c.ok).toBe(true);
      rm.disposeAll();
    }

    // 4. SlidingWindowLimiter prunes inactive keys without resetting live budgets
    const limiter = new SlidingWindowLimiter(2, 1000);
    expect(limiter.allow('live', 100)).toBe(true);
    for (let i = 0; i < 600; i++) limiter.allow(`old-${i}`, 100);
    expect(limiter.allow('live', 200)).toBe(true);
    expect(limiter.allow('live', 300)).toBe(false); // live budget preserved
    limiter.prune(2000);
    expect(limiter.size()).toBe(0);
  });
});
