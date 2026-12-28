import { describe, it, expect } from 'vitest';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { buildCanonicalDeck } from '../../server/src/domain/cards.js';
import type { InternalGameState } from '../../server/src/domain/model.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('projectStateForPlayer', () => {
  it('hides all slot faces, exposes activeInspections only to owner before expiry, and strips expired grants', () => {
    const deck = buildCanonicalDeck();
    const state: InternalGameState = {
      roomCode: 'ABCDEF',
      matchId: 1,
      stateRevision: 2,
      phase: 'INITIAL_PEEK',
      config: DEFAULT_GAME_CONFIG,
      players: [
        {
          id: 'p1',
          nickname: 'Alice',
          joinedOrder: 0,
          connected: true,
          ready: true,
          abandoned: false,
          isHost: true,
          slots: [
            { slotIndex: 0, card: deck[0]! },
            { slotIndex: 1, card: deck[1]! },
            { slotIndex: 2, card: deck[2]! },
            { slotIndex: 3, card: deck[3]! },
          ],
          initialPeeksUsed: 1,
          inspectedInitialSlots: [0],
          peekDone: false,
        },
        {
          id: 'p2',
          nickname: 'Bob',
          joinedOrder: 1,
          connected: true,
          ready: true,
          abandoned: false,
          isHost: false,
          slots: [
            { slotIndex: 0, card: deck[4]! },
            { slotIndex: 1, card: deck[5]! },
            { slotIndex: 2, card: deck[6]! },
            { slotIndex: 3, card: deck[7]! },
          ],
          initialPeeksUsed: 0,
          inspectedInitialSlots: [],
          peekDone: false,
        },
      ],
      drawPile: deck.slice(8),
      discardPile: [],
      pendingDraw: null,
      pendingPower: null,
      currentTurnPlayerId: null,
      peekDeadlineMs: 15000,
      turnDeadlineMs: null,
      activeInspections: [
        {
          inspectionId: 'insp-1',
          viewerId: 'p1',
          card: { suit: deck[0]!.suit, rank: deck[0]!.rank },
          source: 'INITIAL',
          targetPlayerId: 'p1',
          slotIndex: 0,
          expiresAtMs: 3000,
        },
      ],
    };

    const observerView = projectStateForPlayer(state, 'p2', 2999);
    expect(observerView.players[0]!.slots[0]).toStrictEqual({ slotIndex: 0, occupied: true });
    expect(observerView.activeInspections).toEqual([]);

    const ownerBeforeExpiry = projectStateForPlayer(state, 'p1', 2999);
    expect(ownerBeforeExpiry.activeInspections).toHaveLength(1);
    expect(ownerBeforeExpiry.activeInspections[0]!.card).toEqual({
      suit: deck[0]!.suit,
      rank: deck[0]!.rank,
    });

    const ownerAtExpiry = projectStateForPlayer(state, 'p1', 3000);
    expect(ownerAtExpiry.activeInspections).toEqual([]);
  });

  it('reconcileState never rolls back to an older stateRevision or matchId', async () => {
    const { reconcileState } = await import('../../client/src/state/view.js');
    const base = {
      roomCode: 'ABCDEF',
      matchId: 1,
      stateRevision: 5,
      phase: 'PLAYING' as const,
      serverNowMs: 1000,
      viewerId: 'p1',
      players: [],
      drawCount: 44,
      topDiscard: null,
      myPendingDraw: null,
      currentTurnPlayerId: 'p1',
      peekDeadlineMs: null,
      turnDeadlineMs: null,
      preDrawLockUntilMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: null,
      kabboCallerId: null,
      opportunity: null,
      pendingTransfer: null,
      activeInspections: [],
      results: null,
    };
    const olderRev = { ...base, stateRevision: 4 };
    const olderMatch = { ...base, matchId: 0, stateRevision: 99 };
    expect(reconcileState(base, olderRev).stateRevision).toBe(5);
    expect(reconcileState(base, olderMatch).matchId).toBe(1);
  });
});
