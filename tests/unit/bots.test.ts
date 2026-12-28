import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomController } from '../../server/src/application/roomController.js';
import { describeTableMove } from '../../server/src/application/tableMoves.js';
import { moveLabel } from '../../client/src/components/TableActivity.js';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { clientActionSchema } from '../../server/src/adapters/validation.js';

describe('computer seats', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('announces resolved powers and both swap positions without leaking a private peek', () => {
    const room = new RoomController({
      roomCode: 'ABC123', now: () => 50, randomInt: () => 0, randomId: () => 'id',
      onEmitState: () => {}, onKickSocket: () => {},
    });
    const view = room.getSnapshot('bot');
    const inspect = { type: 'POWER_INSPECT', playerId: 'bot', targetPlayerId: 'human',
      slotIndex: 2, inspectionId: 'private' } as const;
    for (const powerType of ['JACK', 'QUEEN', 'KING'] as const) {
      view.myPendingPower = { stage: 'SELECT_TARGET', powerType };
      const move = describeTableMove(inspect, view, 'OK');
      if (powerType === 'KING') expect(move).toBeNull();
      else expect(move).toEqual({ kind: powerType.toLowerCase(), actor: 'bot' });
    }
    view.myPendingPower = { stage: 'KING_DECISION', powerType: 'KING',
      targetPlayerId: 'human', targetSlotIndex: 2 };
    const swapped = describeTableMove({ type: 'KING_SWAP', playerId: 'bot', ownSlotIndex: 0 }, view, 'OK');
    expect(swapped).toEqual({ kind: 'kingSwap', actor: 'bot', slot: 0, other: 'human', otherSlot: 2 });
    expect(moveLabel(swapped!, room.getSnapshot('human'))).toContain('card 1 with your card 3');
    expect(describeTableMove({ type: 'KING_SKIP', playerId: 'bot' }, view, 'OK')?.kind).toBe('kingSkip');
    room.dispose();
  });

  it('enforces capacity, readiness and host authority at mixed tables', () => {
    let state = createInitialLobbyState('ABC123');
    for (const playerId of ['Roxy', 'Grace']) {
      state = apply(state, { type: 'JOIN_LOBBY', playerId, nickname: playerId }, 0, () => 0).state;
      state = apply(state, { type: 'SET_CONNECTED', playerId, connected: true }, 0, () => 0).state;
    }
    const start = (playerId: string, botCount: number) =>
      apply(state, { type: 'START_MATCH', playerId, botCount }, 1, () => 0);
    expect(start('Grace', 2).reason).toBe('NOT_HOST');
    expect(start('Roxy', 2).reason).toBe('PLAYERS_NOT_READY');
    for (const playerId of ['Roxy', 'Grace']) {
      state = apply(state, { type: 'SET_READY', playerId, ready: true }, 0, () => 0).state;
    }
    expect(start('Roxy', 5).accepted).toBe(false);
    const full = start('Roxy', 4).state;
    expect(full.players).toHaveLength(6);
    expect(new Set(full.players.map(p => p.nickname)).size).toBe(6);
    expect(full.drawPile).toHaveLength(28);
    for (const botCount of [0, -1, 2.5, 6, '3']) {
      expect(clientActionSchema.safeParse({ type: 'START_MATCH', botCount }).success).toBe(false);
    }
  });

  it.each([1, 3, 5])('bots finish a game without a human Kabbo call (%i opponents)', async botCount => {
    vi.useFakeTimers();
    let seed = 37;
    let cues = 0;
    const controller = new RoomController({
      roomCode: 'ABC123', now: Date.now,
      randomInt: n => (seed = (seed * 16807) % 2147483647) % n,
      randomId: () => String(++seed),
      onEmitState: (_, state) => {
        if (state.moveCue) {
          cues++;
          expect(controller.getSnapshot('human')).not.toHaveProperty('moveCue');
        }
        expect(state.activeInspections).toHaveLength(0);
        if (state.currentTurnPlayerId !== 'human') expect(state.myPendingDraw).toBeNull();
      },
      onKickSocket: () => {},
    });
    const view = () => controller.getSnapshot('human');
    try {
      await controller.enqueueJoin('human', 'Grace');
      await controller.bindSocket('human', 'socket');
      await controller.enqueueInternal({ type: 'START_MATCH', playerId: 'human', botCount });
      expect(view().players.filter(p => p.isBot)).toHaveLength(botCount);
      await controller.enqueueInternal({ type: 'PEEK_DONE', playerId: 'human' });
      await vi.advanceTimersByTimeAsync(3000);
      expect(view().phase).toBe('PLAYING');
      expect(view().players.every(p => p.peekDone)).toBe(true);
      // Let the human time out. Bots must call, finish the last round and opt in.
      await vi.advanceTimersByTimeAsync(600000);
      expect(view().phase).toBe('ENDED');
      expect(cues).toBeGreaterThan(0);
      expect(await controller.bindSocket('human', 'rejoined')).not.toHaveProperty('moveCue');
      expect(view().kabboCallerId).toMatch(/^bot-/);
      expect(view().rematchOptIns).toHaveLength(botCount);
      expect(view().players.filter(p => p.ready)).toHaveLength(botCount);
    } finally {
      controller.dispose();
      expect(vi.getTimerCount()).toBe(0);
    }
  });
});
