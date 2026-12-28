import { expect, it } from 'vitest';
import { RoomController } from '../../server/src/application/roomController.js';
import type { ProjectedGameState } from '@kabbo/shared';

it.each(['KING_SWAP', 'KING_SKIP'] as const)('broadcasts only confirmed swaps to all seats (%s)', async type => {
  const updates: ProjectedGameState[] = [];
  const room = new RoomController({
    roomCode: 'ABC123', now: () => 1000, randomInt: n => n - 1, randomId: () => 'id',
    onEmitState: (_, view) => updates.push(view), onKickSocket: () => {},
  });
  const ids = ['alice', 'bob', 'cara'];
  try {
    for (const playerId of ids) {
      await room.enqueueJoin(playerId, playerId);
      await room.bindSocket(playerId, playerId);
      await room.enqueueInternal({ type: 'SET_READY', playerId, ready: true });
    }
    const playerId = 'alice';
    await room.enqueueInternal({ type: 'START_MATCH', playerId });
    for (const id of ids) await room.enqueueInternal({ type: 'PEEK_DONE', playerId: id });
    await room.enqueueInternal({ type: 'DRAW', playerId });
    await room.enqueueInternal({ type: 'USE_POWER', playerId });
    await room.enqueueInternal({ type: 'POWER_INSPECT', playerId, targetPlayerId: 'bob',
      slotIndex: 2, inspectionId: 'private' });
    const view = room.getSnapshot(playerId);
    expect(view.myPendingPower?.stage).toBe('KING_DECISION');
    expect(updates.some(s => s.moveCue)).toBe(false);
    updates.length = 0;
    const ack = await room.enqueueAction(playerId, {
      matchId: view.matchId, turnId: view.turnId, requestId: 'swap', actionSeq: 1,
      action: type === 'KING_SWAP' ? { type, ownSlotIndex: 1 } : { type },
    });
    expect(ack.accepted).toBe(true);
    expect(updates.map(s => s.viewerId).sort()).toEqual(ids);
    for (const state of updates) {
      if (type === 'KING_SWAP') {
        expect(state.activeInspections).toHaveLength(0);
        expect(state.moveCue).toEqual({ kind: 'kingSwap', actor: playerId, slot: 1, other: 'bob', otherSlot: 2 });
      } else expect(state.moveCue).toBeUndefined();
      expect(room.getSnapshot(state.viewerId).moveCue).toBeUndefined();
    }
  } finally {
    room.dispose();
  }
});
