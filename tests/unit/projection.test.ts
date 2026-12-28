import { describe, it, expect } from 'vitest';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { buildCanonicalDeck } from '../../server/src/domain/cards.js';
import { createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import type { InternalGameState } from '../../server/src/domain/model.js';
import { DEFAULT_GAME_CONFIG, type ProjectedGameState } from '@kabbo/shared';

describe('projectStateForPlayer', () => {
  it('hides all slot faces, exposes activeInspections only to owner before expiry, and strips expired grants', () => {
    const deck = buildCanonicalDeck();
    const state: InternalGameState = {
      ...createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG),
      matchId: 1,
      stateRevision: 2,
      phase: 'INITIAL_PEEK',
      players: [
        {
          id: 'p1',
          nickname: 'Alice',
          joinedOrder: 0,
          connected: true,
          ready: true,
          abandoned: false,
          isHost: true,
          graceDeadlineMs: null,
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
          graceDeadlineMs: null,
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
      peekDeadlineMs: 15000,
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
    expect(observerView.myInitialPeekSlots).toEqual([]);

    const ownerBeforeExpiry = projectStateForPlayer(state, 'p1', 2999);
    expect(ownerBeforeExpiry.activeInspections).toHaveLength(1);
    expect(ownerBeforeExpiry.activeInspections[0]!.card).toEqual({
      suit: deck[0]!.suit,
      rank: deck[0]!.rank,
    });

    const ownerAtExpiry = projectStateForPlayer(state, 'p1', 3000);
    expect(ownerAtExpiry.activeInspections).toEqual([]);
    expect(ownerAtExpiry.myInitialPeekSlots).toEqual([0]);
    expect(projectStateForPlayer({ ...state, phase: 'PLAYING' }, 'p1', 16000))
      .not.toHaveProperty('myInitialPeekSlots');
  });

  it('reconcileState never rolls back to an older stateRevision or matchId', async () => {
    const { reconcileState } = await import('../../client/src/state/view.js');
    const base: ProjectedGameState = {
      roomCode: 'ABCDEF',
      matchId: 1,
      turnId: 0,
      stateRevision: 5,
      phase: 'PLAYING',
      serverNowMs: 1000,
      viewerId: 'p1',
      players: [],
      drawCount: 44,
      topDiscard: null,
      myPendingDraw: null,
      myPendingPower: null,
      currentTurnPlayerId: 'p1',
      peekDeadlineMs: null,
      turnDeadlineMs: null,
      preDrawLockUntilMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: null,
      kabboCallerId: null,
      rematchOptIns: [],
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
