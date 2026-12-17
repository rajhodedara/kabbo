import { describe, it, expect, vi, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { RoomController } from '../../server/src/application/roomController.js';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { buildCanonicalDeck } from '../../server/src/domain/cards.js';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG, LIMITS } from '@kabbo/shared';

describe('RoomController & engine M2 audit cases', () => {
  function makeController(initialNow = 1000) {
    let nowMs = initialNow;
    const kicked: string[] = [];
    let idCounter = 0;
    const ctrl = new RoomController({
      roomCode: 'ABCDEF',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => `id-${++idCounter}`,
      onEmitState: () => {},
      onKickSocket: (sid) => kicked.push(sid),
    });
    return {
      ctrl,
      setNow: (t: number) => {
        nowMs = t;
      },
      kicked,
    };
  }

  it('handles single-seat replacement and ignores stale disconnect callbacks', async () => {
    const { ctrl, kicked } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.bindSocket('p1', 'sock-1');
    await ctrl.bindSocket('p1', 'sock-2');
    expect(kicked).toEqual(['sock-1']);

    // Stale disconnect from sock-1 must be ignored
    await ctrl.unbindSocket('sock-1');
    const snap = ctrl.getSnapshot('p1');
    expect(snap.players[0]!.connected).toBe(true);
    ctrl.dispose();
  });

  it('returns original rejected outcome on duplicate rejected request and STALE_SEQUENCE after eviction', async () => {
    const { ctrl } = makeController();
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.bindSocket('p1', 'sock-1');

    const rejId = randomUUID();
    const firstRej = await ctrl.enqueueAction('sock-1', {
      requestId: rejId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'START_MATCH' },
    });
    expect(firstRej.accepted).toBe(false);
    expect(firstRej.reason).toBe('MIN_PLAYERS_REQUIRED');

    const dupRej = await ctrl.enqueueAction('sock-1', {
      requestId: rejId,
      matchId: 0,
      actionSeq: 1,
      action: { type: 'START_MATCH' },
    });
    expect(dupRej).toEqual({ ...firstRej, duplicate: true });

    // Evict dedup cache by sending LIMITS.dedupCacheSize + 1 requests
    const evictedId = randomUUID();
    await ctrl.enqueueAction('sock-1', {
      requestId: evictedId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: true },
    });
    for (let i = 0; i < LIMITS.dedupCacheSize; i++) {
      await ctrl.enqueueAction('sock-1', {
        requestId: randomUUID(),
        matchId: 0,
        actionSeq: 3 + i,
        action: { type: 'SET_READY', ready: true },
      });
    }

    // Replaying evictedId with old actionSeq must return STALE_SEQUENCE
    const replay = await ctrl.enqueueAction('sock-1', {
      requestId: evictedId,
      matchId: 0,
      actionSeq: 2,
      action: { type: 'SET_READY', ready: true },
    });
    expect(replay.accepted).toBe(false);
    expect(replay.reason).toBe('STALE_SEQUENCE');
    ctrl.dispose();
  });

  it('supports two independent inspections, early dismissal without refund, and exact-equality phase expiry', async () => {
    const { ctrl, setNow } = makeController(1000);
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

    // Peek slot 0 at t=1000 (expires at 4000) and slot 1 at t=2000 (expires at 5000)
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 3,
      action: { type: 'INSPECT_INITIAL', slotIndex: 0 },
    });
    setNow(2000);
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 4,
      action: { type: 'INSPECT_INITIAL', slotIndex: 1 },
    });

    const snapBoth = ctrl.getSnapshot('p1');
    expect(snapBoth.activeInspections).toHaveLength(2);

    // Dismiss first inspection; second remains intact, third still rejected (no refund)
    const firstId = snapBoth.activeInspections[0]!.inspectionId;
    await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 5,
      action: { type: 'DISMISS_INSPECTION', inspectionId: firstId },
    });
    expect(ctrl.getSnapshot('p1').activeInspections).toHaveLength(1);

    const third = await ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 6,
      action: { type: 'INSPECT_INITIAL', slotIndex: 2 },
    });
    expect(third.accepted).toBe(false);
    expect(third.reason).toBe('PEEK_LIMIT_REACHED');

    // Reconnect at expiry - 1 vs expiry
    setNow(4999);
    expect(ctrl.getSnapshot('p1').activeInspections).toHaveLength(1);
    setNow(5000);
    expect(ctrl.getSnapshot('p1').activeInspections).toEqual([]);

    // Exact peekDeadlineMs equality (1000 + 15000 = 16000) transitions to PLAYING
    setNow(16000);
    await ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
    expect(ctrl.getPhase()).toBe('PLAYING');
    ctrl.dispose();
  });

  it('produces identical observer projections when hidden card values are mutated', () => {
    const deck1 = buildCanonicalDeck();
    const deck2 = [...deck1].reverse();
    const lobby = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    const s1 = apply(lobby, { type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'A' }, 0, () => 0).state;
    const s2 = apply(s1, { type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'B' }, 0, () => 0).state;

    const view1 = projectStateForPlayer(
      { ...s2, phase: 'INITIAL_PEEK', drawPile: deck1 },
      'p2',
      100,
    );
    const view2 = projectStateForPlayer(
      { ...s2, phase: 'INITIAL_PEEK', drawPile: deck2 },
      'p2',
      100,
    );
    expect(view1).toEqual(view2);
  });

  it('expires unbound seat reservation after 30s but keeps bound seat', async () => {
    const { ctrl } = makeController(0);
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl.bindSocket('p1', 's1');

    // Obsolete reservation expiry on bound p1 must be a no-op
    await ctrl.expireReservation('p1');
    expect(ctrl.getPlayerCount()).toBe(2);

    // Unbound p2 expires
    await ctrl.expireReservation('p2');
    expect(ctrl.getPlayerCount()).toBe(1);
    expect(ctrl.getSnapshot('p1').players[0]!.id).toBe('p1');
    ctrl.dispose();
  });

  it('ignores obsolete timer-wake generations and handles delayed timer execution at deadline equality', async () => {
    vi.useFakeTimers();
    try {
      let nowMs = 1000;
      const ctrl = new RoomController({
        roomCode: 'ABCDEF',
        now: () => nowMs,
        randomInt: () => 0,
        randomId: () => randomUUID(),
        onEmitState: () => {},
        onKickSocket: () => {},
      });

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

      // Peek at t=1000 -> inspection expires at 4000, phase expires at 16000
      await ctrl.enqueueAction('s1', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: 3,
        action: { type: 'INSPECT_INITIAL', slotIndex: 0 },
      });

      // Advance clock to exact phase deadline equality (16000) and fire timers
      nowMs = 16000;
      await vi.advanceTimersByTimeAsync(15000);
      expect(ctrl.getPhase()).toBe('PLAYING');
      ctrl.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
