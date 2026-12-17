import { describe, it, expect } from 'vitest';
import { getEarliestDeadline } from '../../server/src/application/deadlines.js';
import type { InternalGameState } from '../../server/src/domain/model.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('deadlines', () => {
  it('returns the earliest live deadline across peek, turn, and active inspections', () => {
    const state: InternalGameState = {
      roomCode: 'ABCDEF',
      matchId: 1,
      turnId: 0,
      stateRevision: 1,
      phase: 'INITIAL_PEEK',
      config: DEFAULT_GAME_CONFIG,
      players: [],
      drawPile: [],
      discardPile: [],
      pendingDraw: null,
      pendingPower: null,
      currentTurnPlayerId: null,
      peekDeadlineMs: 15000,
      turnDeadlineMs: 30000,
      activeInspections: [
        {
          inspectionId: 'i1',
          viewerId: 'p1',
          card: { suit: 'spades', rank: 1 },
          source: 'INITIAL',
          targetPlayerId: 'p1',
          slotIndex: 0,
          expiresAtMs: 4200,
        },
      ],
    };

    expect(getEarliestDeadline(state)).toBe(4200);
    expect(getEarliestDeadline({ ...state, activeInspections: [] })).toBe(15000);
    expect(
      getEarliestDeadline({
        ...state,
        activeInspections: [],
        peekDeadlineMs: null,
        turnDeadlineMs: null,
      }),
    ).toBeNull();
  });
});
