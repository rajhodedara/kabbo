import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { RoomController } from '../../server/src/application/roomController.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('M6 rematch & return-to-lobby', () => {
  it('separates OPT_IN_REMATCH and RETURN_TO_LOBBY withdrawal', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 100, () => 0).state;
    s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 200, () => 0).state;
    expect(s.phase).toBe('ENDED');

    const optIn = apply(s, { type: 'OPT_IN_REMATCH', playerId: 'p1' }, 300, () => 0);
    expect(optIn.accepted).toBe(true);
    expect(optIn.state.rematchOptIns).toEqual(['p1']);

    const ret = apply(optIn.state, { type: 'RETURN_TO_LOBBY', playerId: 'p1' }, 400, () => 0);
    expect(ret.accepted).toBe(true);
    expect(ret.state.rematchOptIns).toEqual([]);
  });

  it('starts and completes Match 2 with host migration, excluded seat revocation, and old-match rejection', async () => {
    let nowMs = 1000;
    const kicked: Array<{ socketId: string; reason: string }> = [];
    const revoked: Array<{ playerId: string; reason: string }> = [];
    let idCounter = 0;
    const ctrl = new RoomController({
      roomCode: 'ABCDEF',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => `id-${++idCounter}`,
      onEmitState: () => {},
      onKickSocket: (socketId, reason) => kicked.push({ socketId, reason }),
      onRevokeSeat: (playerId, reason) => revoked.push({ playerId, reason }),
    });

    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'Bob' });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p3', nickname: 'Charlie' });
    await ctrl.bindSocket('p1', 's1');
    await ctrl.bindSocket('p2', 's2');
    await ctrl.bindSocket('p3', 's3');

    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'PEEK_DONE' } });

    // Complete Match 1
    const t1 = ctrl.getSnapshot('p1').turnId;
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: t1, action: { type: 'DRAW' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 3, turnId: t1, action: { type: 'DISCARD_DRAWN' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: t1, action: { type: 'CALL_KABBO' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 5, turnId: t1, action: { type: 'END_TURN' } });

    nowMs += 2000;
    const t2 = ctrl.getSnapshot('p2').turnId;
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: t2, action: { type: 'DRAW' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 3, turnId: t2, action: { type: 'DISCARD_DRAWN' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: t2, action: { type: 'END_TURN' } });

    nowMs += 2000;
    const t3 = ctrl.getSnapshot('p3').turnId;
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 2, turnId: t3, action: { type: 'DRAW' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 3, turnId: t3, action: { type: 'DISCARD_DRAWN' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 4, turnId: t3, action: { type: 'END_TURN' } });

    nowMs += 3100;
    await ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
    expect(ctrl.getPhase()).toBe('ENDED');

    // Readiness was cleared at deal
    expect(ctrl.getSnapshot('p2').players.every((p) => !p.ready)).toBe(true);

    // p1 opts in then withdraws; p3 opts in before p2
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 6, action: { type: 'OPT_IN_REMATCH' } });
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 7, action: { type: 'RETURN_TO_LOBBY' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 1, actionSeq: 5, action: { type: 'OPT_IN_REMATCH' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 5, action: { type: 'OPT_IN_REMATCH' } });

    // Opt-in alone must NOT authorize start without fresh readiness
    const optInOnlyStart = await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 6, action: { type: 'START_MATCH' } });
    expect(optInOnlyStart.accepted).toBe(false);
    expect(optInOnlyStart.reason).toBe('MIN_PLAYERS_REQUIRED');

    // Play again marks already opted-in players ready in one action.
    for (const [socket, seq] of [['s2', 7], ['s3', 6]] as const) {
      const playAgain = await ctrl.enqueueAction(socket, {
        requestId: randomUUID(), matchId: 1, actionSeq: seq,
        action: { type: 'OPT_IN_REMATCH', ready: true },
      });
      expect(playAgain.accepted).toBe(true);
    }

    // Former host p1 cannot start rematch; p2 (earliest eligible) starts Match 2
    const badStart = await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 8, action: { type: 'START_MATCH' } });
    expect(badStart.accepted).toBe(false);

    const start2 = await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 8, action: { type: 'START_MATCH' } });
    expect(start2.accepted).toBe(true);
    expect(start2.matchId).toBe(2);
    expect(revoked.some((r) => r.playerId === 'p1' && r.reason === 'EXCLUDED_FROM_REMATCH')).toBe(true);
    expect(kicked.some((k) => k.socketId === 's1' && k.reason === 'EXCLUDED_FROM_REMATCH')).toBe(true);

    // Old matchId command from p2 is rejected with STALE_MATCH
    const oldMatchAck = await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 1, actionSeq: 9, action: { type: 'PEEK_DONE' } });
    expect(oldMatchAck.accepted).toBe(false);
    expect(oldMatchAck.reason).toBe('STALE_MATCH');

    // Complete Match 2
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 2, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 2, actionSeq: 1, action: { type: 'PEEK_DONE' } });
    const m2t1 = ctrl.getSnapshot('p2').turnId;
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 2, actionSeq: 2, turnId: m2t1, action: { type: 'DRAW' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 2, actionSeq: 3, turnId: m2t1, action: { type: 'DISCARD_DRAWN' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 2, actionSeq: 4, turnId: m2t1, action: { type: 'CALL_KABBO' } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 2, actionSeq: 5, turnId: m2t1, action: { type: 'END_TURN' } });

    nowMs += 2000;
    const m2t2 = ctrl.getSnapshot('p3').turnId;
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 2, actionSeq: 2, turnId: m2t2, action: { type: 'DRAW' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 2, actionSeq: 3, turnId: m2t2, action: { type: 'DISCARD_DRAWN' } });
    await ctrl.enqueueAction('s3', { requestId: randomUUID(), matchId: 2, actionSeq: 4, turnId: m2t2, action: { type: 'END_TURN' } });

    nowMs += 3100;
    await ctrl.enqueueInternal({ type: 'ADVANCE_DEADLINES' });
    expect(ctrl.getPhase()).toBe('ENDED');
    const finalSnap = ctrl.getSnapshot('p2');
    expect(finalSnap.matchId).toBe(2);
    expect(finalSnap.players).toHaveLength(2);
    expect(finalSnap.results).not.toBeNull();
    ctrl.dispose();
  });
});
