import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { ActionAck, ActionEnvelope } from '@kabbo/shared';
import { CommandLedger } from '../../server/src/application/commandLedger.js';
import { RoomController } from '../../server/src/application/roomController.js';

function makeEnvelope(overrides: Partial<ActionEnvelope> = {}): ActionEnvelope {
  return {
    requestId: randomUUID(),
    matchId: 1,
    actionSeq: 1,
    action: { type: 'SET_READY', ready: true },
    ...overrides,
  };
}

function makeAck(envelope: ActionEnvelope, overrides: Partial<ActionAck> = {}): ActionAck {
  return {
    requestId: envelope.requestId,
    matchId: envelope.matchId,
    accepted: true,
    reason: 'OK',
    stateRevision: 10,
    ...overrides,
  };
}

describe('S3 CommandLedger', () => {
  it('evicts oldest entries in FIFO order while preserving high-water mark', () => {
    const ledger = new CommandLedger(3);
    const e1 = makeEnvelope({ actionSeq: 1 });
    const e2 = makeEnvelope({ actionSeq: 2 });
    const e3 = makeEnvelope({ actionSeq: 3 });
    const e4 = makeEnvelope({ actionSeq: 4 });

    for (const e of [e1, e2, e3, e4]) {
      expect(ledger.isStaleSequence('p1', 1, e.actionSeq)).toBe(false);
      ledger.advanceHighWaterSeq('p1', 1, e.actionSeq);
      ledger.record('p1', e, makeAck(e));
    }

    // e1 evicted; e2..e4 retained
    expect(ledger.lookup('p1', e1, 10)).toBeNull();
    expect(ledger.lookup('p1', e2, 10)?.duplicate).toBe(true);
    expect(ledger.lookup('p1', e3, 10)?.duplicate).toBe(true);
    expect(ledger.lookup('p1', e4, 10)?.duplicate).toBe(true);

    // High-water mark preserved across eviction
    expect(ledger.isStaleSequence('p1', 1, 1)).toBe(true);
    expect(ledger.isStaleSequence('p1', 1, 4)).toBe(true);
    expect(ledger.isStaleSequence('p1', 1, 5)).toBe(false);
    expect(ledger.getNextActionSeq('p1', 1)).toBe(5);
  });

  it('rejects altered payload reuse with PAYLOAD_MISMATCH', () => {
    const ledger = new CommandLedger();
    const env = makeEnvelope({ turnId: 2 });
    ledger.record('p1', env, makeAck(env));

    expect(
      ledger.lookup('p1', { ...env, action: { type: 'SET_READY', ready: false } }, 99),
    ).toEqual({
      requestId: env.requestId,
      matchId: env.matchId,
      accepted: false,
      reason: 'PAYLOAD_MISMATCH',
      stateRevision: 99,
    });
    expect(ledger.lookup('p1', { ...env, actionSeq: 2 }, 99)?.reason).toBe('PAYLOAD_MISMATCH');
    expect(ledger.lookup('p1', { ...env, turnId: 3 }, 99)?.reason).toBe('PAYLOAD_MISMATCH');
  });

  it('isolates identical requestIds across different seats', () => {
    const ledger = new CommandLedger();
    const sharedRequestId = randomUUID();
    const env1 = makeEnvelope({ requestId: sharedRequestId, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    const env2 = makeEnvelope({ requestId: sharedRequestId, actionSeq: 1, action: { type: 'SET_READY', ready: false } });

    ledger.advanceHighWaterSeq('p1', 1, 1);
    ledger.record('p1', env1, makeAck(env1, { stateRevision: 5 }));
    ledger.advanceHighWaterSeq('p2', 1, 1);
    ledger.record('p2', env2, makeAck(env2, { stateRevision: 6 }));

    expect(ledger.lookup('p1', env1, 10)).toEqual({ ...makeAck(env1, { stateRevision: 5 }), duplicate: true });
    expect(ledger.lookup('p2', env2, 10)).toEqual({ ...makeAck(env2, { stateRevision: 6 }), duplicate: true });
    expect(ledger.lookup('p1', env2, 10)?.reason).toBe('PAYLOAD_MISMATCH');
    expect(ledger.lookup('p2', env1, 10)?.reason).toBe('PAYLOAD_MISMATCH');

    ledger.clearPlayer('p1');
    expect(ledger.lookup('p1', env1, 10)).toBeNull();
    expect(ledger.getNextActionSeq('p1', 1)).toBe(1);
    expect(ledger.lookup('p2', env2, 10)?.duplicate).toBe(true);
    expect(ledger.getNextActionSeq('p2', 1)).toBe(2);
  });

  it('clears old epoch entries on match transition without affecting newer epochs', () => {
    const ledger = new CommandLedger();
    const oldEnv = makeEnvelope({ matchId: 0, actionSeq: 5 });
    const newEnv = makeEnvelope({ matchId: 1, actionSeq: 1 });

    ledger.advanceHighWaterSeq('p1', 0, 5);
    ledger.record('p1', oldEnv, makeAck(oldEnv));
    ledger.advanceHighWaterSeq('p1', 1, 1);
    ledger.record('p1', newEnv, makeAck(newEnv));

    ledger.clearMatch(0);
    expect(ledger.lookup('p1', oldEnv, 20)).toBeNull();
    expect(ledger.getNextActionSeq('p1', 0)).toBe(1);
    expect(ledger.lookup('p1', newEnv, 20)?.duplicate).toBe(true);
    expect(ledger.getNextActionSeq('p1', 1)).toBe(2);
  });

  it('clears all state on dispose', () => {
    const ledger = new CommandLedger();
    const env = makeEnvelope({ matchId: 2, actionSeq: 7 });
    ledger.advanceHighWaterSeq('p1', 2, 7);
    ledger.record('p1', env, makeAck(env));

    ledger.clear();
    expect(ledger.lookup('p1', env, 1)).toBeNull();
    expect(ledger.getNextActionSeq('p1', 2)).toBe(1);
  });

  it('does not duplicate FIFO queue entries when overwriting an existing requestId', () => {
    const ledger = new CommandLedger(2);
    const e1 = makeEnvelope({ actionSeq: 1 });
    const e2 = makeEnvelope({ actionSeq: 2 });

    ledger.record('p1', e1, makeAck(e1, { stateRevision: 1 }));
    ledger.record('p1', e1, makeAck(e1, { stateRevision: 2 }));
    ledger.record('p1', e2, makeAck(e2, { stateRevision: 3 }));

    // Overwriting e1 must not evict e1 prematurely when e2 is inserted
    expect(ledger.lookup('p1', e1, 10)?.stateRevision).toBe(2);
    expect(ledger.lookup('p1', e2, 10)?.stateRevision).toBe(3);
  });

  it('avoids composite-key collisions when playerId contains colons', () => {
    const ledger = new CommandLedger();
    const e1 = makeEnvelope({ matchId: 1, actionSeq: 1 });
    const e2 = makeEnvelope({ matchId: 1, actionSeq: 1 });

    ledger.advanceHighWaterSeq('user:0', 1, 1);
    ledger.record('user:0', e1, makeAck(e1));
    ledger.advanceHighWaterSeq('user', 1, 1);
    ledger.record('user', e2, makeAck(e2));

    ledger.clearPlayer('user');
    expect(ledger.lookup('user', e2, 10)).toBeNull();
    expect(ledger.lookup('user:0', e1, 10)?.duplicate).toBe(true);

    ledger.clearMatch(0);
    expect(ledger.lookup('user:0', e1, 10)?.duplicate).toBe(true);
    ledger.clearMatch(1);
    expect(ledger.lookup('user:0', e1, 10)).toBeNull();
  });

  it('preserves high-water mark and dedup replay across socket rebind in RoomController', async () => {
    let nowMs = 1000;
    const ctrl = new RoomController({
      roomCode: 'LEDGER',
      now: () => nowMs,
      randomInt: () => 0,
      randomId: () => randomUUID(),
      onEmitState: () => {},
      onKickSocket: () => {},
    });
    await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'Alice' });
    await ctrl.bindSocket('p1', 'sock-1');

    const env = makeEnvelope({ matchId: 0, actionSeq: 3 });
    const first = await ctrl.enqueueAction('sock-1', env);
    expect(first.accepted).toBe(true);

    // Rebind p1 to a new socket
    await ctrl.bindSocket('p1', 'sock-2');
    expect(ctrl.getNextActionSeq('p1')).toBe(4);

    // Duplicate replay succeeds on rebound socket
    const dup = await ctrl.enqueueAction('sock-2', env);
    expect(dup).toEqual({ ...first, duplicate: true });

    // Lower uncached sequence rejected as STALE_SEQUENCE
    const stale = await ctrl.enqueueAction('sock-2', makeEnvelope({ matchId: 0, actionSeq: 2 }));
    expect(stale.accepted).toBe(false);
    expect(stale.reason).toBe('STALE_SEQUENCE');

    ctrl.dispose();
  });
});
