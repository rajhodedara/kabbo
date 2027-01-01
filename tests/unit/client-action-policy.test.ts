import { describe, expect, it } from 'vitest';
import type { ClientAction, ProjectedGameState } from '@kabbo/shared';
import {
  deriveTableView,
  evaluateActionPolicy,
  isSlotTargetableForState,
  resolveSlotAction,
  type TableViewClock,
} from '../../client/src/state/tableView.js';

function makeState(overrides: Partial<ProjectedGameState> = {}): ProjectedGameState {
  return {
    roomCode: 'ROOMAA',
    matchId: 1,
    turnId: 2,
    stateRevision: 10,
    phase: 'PLAYING',
    serverNowMs: 10_000,
    viewerId: 'p1',
    players: [
      {
        id: 'p1',
        nickname: 'Alice',
        isBot: false,
        connected: true,
        abandoned: false,
        ready: true,
        isHost: true,
        peekDone: false,
        slots: [
          { slotIndex: 0, occupied: true },
          { slotIndex: 1, occupied: true },
          { slotIndex: 2, occupied: true },
          { slotIndex: 3, occupied: true },
        ],
      },
      {
        id: 'p2',
        nickname: 'Bob',
        isBot: false,
        connected: true,
        abandoned: false,
        ready: true,
        isHost: false,
        peekDone: true,
        slots: [
          { slotIndex: 0, occupied: true },
          { slotIndex: 1, occupied: true },
          { slotIndex: 2, occupied: true },
          { slotIndex: 3, occupied: true },
        ],
      },
    ],
    drawCount: 40,
    topDiscard: { suit: 'hearts', rank: 7 },
    myPendingDraw: null,
    myPendingPower: null,
    currentTurnPlayerId: 'p1',
    peekDeadlineMs: null,
    turnDeadlineMs: 40_000,
    preDrawLockUntilMs: null,
    postActionDeadlineMs: null,
    finalBurstDeadlineMs: null,
    kabboCallerId: null,
    rematchOptIns: [],
    opportunity: null,
    pendingTransfer: null,
    activeInspections: [],
    results: null,
    ...overrides,
  };
}

it('blocks spent peeks after expiry and still allows finishing early', () => {
  const clock = makeClock();
  const state = makeState({ phase: 'INITIAL_PEEK', myInitialPeekSlots: [1] });
  expect(resolveSlotAction(state, 'p1', 1, clock)).toBeNull();
  expect(resolveSlotAction(state, 'p1', 2, clock)?.action.type).toBe('INSPECT_INITIAL');
  state.myInitialPeekSlots = [1, 2];
  expect(resolveSlotAction(state, 'p1', 0, clock)).toBeNull();
  expect(evaluateActionPolicy(state, clock, { type: 'PEEK_DONE' }).allowed).toBe(true);
});

function makeClock(overrides: Partial<TableViewClock> = {}): TableViewClock {
  return {
    clockCertain: true,
    bounds: { offsetUpperMs: 0, offsetLowerMs: 0 },
    perfNowMs: 10_000,
    estimatedServerUpperMs: 10_000,
    estimatedServerLowerMs: 10_000,
    isConnected: true,
    bindingGeneration: 1,
    isTabHidden: false,
    ...overrides,
  };
}

describe('M4 unified action policy', () => {
  it('prioritizes connection and clock recovery over active table prompts', () => {
    const king = makeState({
      myPendingPower: { powerType: 'KING', stage: 'KING_DECISION', targetPlayerId: 'p2', targetSlotIndex: 0 },
    });
    const draw = makeState({ myPendingDraw: { suit: 'spades', rank: 12 } });
    const transfer = makeState({
      pendingTransfer: { transferId: 't1', giverId: 'p2', receiverId: 'p1', targetSlotIndex: 0, deadlineMs: 25_000 },
    });
    for (const [state, lead] of [[king, 'King swap'], [draw, 'Queen power available'], [transfer, 'Transfer pending']] as const) {
      expect(deriveTableView(state, makeClock({ isConnected: false }), null).tableInstruction.lead).toBe('Reconnecting…');
      expect(deriveTableView(state, makeClock({ clockCertain: false }), null).tableInstruction.lead).toBe('Waiting for sync');
      expect(deriveTableView(state, makeClock(), null).tableInstruction.lead).toBe(lead);
    }
  });

  it('blocks clock-sensitive actions across uncertain, hidden, recovering, and exhausted states while restoring them after recovery', () => {
    const peekState = makeState({ phase: 'INITIAL_PEEK', peekDeadlineMs: 25_000 });
    const drawState = makeState({ myPendingDraw: { suit: 'spades', rank: 12 } });
    const powerTargetState = makeState({
      myPendingPower: { powerType: 'QUEEN', stage: 'SELECT_TARGET' },
    });
    const kingState = makeState({
      myPendingPower: { powerType: 'KING', stage: 'KING_DECISION', targetPlayerId: 'p2', targetSlotIndex: 0 },
    });
    const transferState = makeState({
      pendingTransfer: {
        transferId: 't1',
        giverId: 'p1',
        receiverId: 'p2',
        targetSlotIndex: 0,
        deadlineMs: 25_000,
      },
    });

    const uncertainClock = makeClock({
      clockCertain: false,
      bounds: null,
      estimatedServerUpperMs: null,
      estimatedServerLowerMs: null,
    });
    const hiddenClock = makeClock({
      clockCertain: false,
      isTabHidden: true,
      bounds: null,
      estimatedServerUpperMs: null,
      estimatedServerLowerMs: null,
    });

    for (const clock of [uncertainClock, hiddenClock]) {
      // Initial peek
      expect(resolveSlotAction(peekState, 'p1', 0, clock)).toBeNull();
      expect(isSlotTargetableForState(peekState, 'p1', 0, null, clock)).toBe(false);
      expect(evaluateActionPolicy(peekState, clock, { type: 'PEEK_DONE' }).allowed).toBe(false);
      expect(evaluateActionPolicy(peekState, clock, { type: 'INSPECT_INITIAL', slotIndex: 0 }).allowed).toBe(false);

      // Draw exchange / discard / power
      expect(resolveSlotAction(drawState, 'p1', 0, clock)).toBeNull();
      expect(isSlotTargetableForState(drawState, 'p1', 0, null, clock)).toBe(false);
      expect(evaluateActionPolicy(drawState, clock, { type: 'DISCARD_DRAWN' }).allowed).toBe(false);
      expect(evaluateActionPolicy(drawState, clock, { type: 'EXCHANGE_DRAWN', slotIndex: 0 }).allowed).toBe(false);
      expect(evaluateActionPolicy(drawState, clock, { type: 'USE_POWER' }).allowed).toBe(false);

      // Power inspect
      expect(resolveSlotAction(powerTargetState, 'p2', 0, clock)).toBeNull();
      expect(isSlotTargetableForState(powerTargetState, 'p2', 0, null, clock)).toBe(false);
      expect(
        evaluateActionPolicy(powerTargetState, clock, {
          type: 'POWER_INSPECT',
          targetPlayerId: 'p2',
          slotIndex: 0,
        }).allowed,
      ).toBe(false);

      // King decision
      expect(resolveSlotAction(kingState, 'p1', 0, clock)).toBeNull();
      expect(isSlotTargetableForState(kingState, 'p1', 0, null, clock)).toBe(false);
      expect(evaluateActionPolicy(kingState, clock, { type: 'KING_SKIP' }).allowed).toBe(false);

      // Transfer
      expect(resolveSlotAction(transferState, 'p1', 0, clock)).toBeNull();
      expect(isSlotTargetableForState(transferState, 'p1', 0, null, clock)).toBe(false);
      expect(
        evaluateActionPolicy(transferState, clock, {
          type: 'TRANSFER_CARD',
          transferId: 't1',
          slotIndex: 0,
        }).allowed,
      ).toBe(false);

      // Draw / End turn / Call Kabbo
      expect(evaluateActionPolicy(makeState(), clock, { type: 'DRAW' }).allowed).toBe(false);
      expect(evaluateActionPolicy(makeState({ postActionDeadlineMs: 25_000 }), clock, { type: 'END_TURN' }).allowed).toBe(false);
      expect(evaluateActionPolicy(makeState(), clock, { type: 'CALL_KABBO' }).allowed).toBe(false);
    }

    // Recovery restores the exact same legal actions with visible info.
    const recoveredClock = makeClock();
    expect(resolveSlotAction(peekState, 'p1', 0, recoveredClock)?.action).toEqual({
      type: 'INSPECT_INITIAL',
      slotIndex: 0,
    });
    expect(isSlotTargetableForState(peekState, 'p1', 0, null, recoveredClock)).toBe(true);
    expect(evaluateActionPolicy(drawState, recoveredClock, { type: 'DISCARD_DRAWN' }).allowed).toBe(true);
    expect(deriveTableView(drawState, recoveredClock, null).visiblePendingDraw).toEqual({
      suit: 'spades',
      rank: 12,
    });
  });

  it('keeps independently legal immediate bursts and public room lifecycle actions usable during clock uncertainty', () => {
    const burstState = makeState({
      currentTurnPlayerId: 'p2',
      opportunity: {
        discardId: 'd-1',
        status: 'UNCLAIMED',
        card: { suit: 'hearts', rank: 7 },
      },
    });
    const uncertainClock = makeClock({
      clockCertain: false,
      bounds: null,
      estimatedServerUpperMs: null,
      estimatedServerLowerMs: null,
    });

    // Immediate burst remains allowed and targetable.
    expect(resolveSlotAction(burstState, 'p1', 0, uncertainClock)?.action).toEqual({
      type: 'BURST_ATTEMPT',
      discardId: 'd-1',
      targetPlayerId: 'p1',
      slotIndex: 0,
    });
    expect(isSlotTargetableForState(burstState, 'p1', 0, null, uncertainClock)).toBe(true);

    // Public lifecycle actions remain allowed while connected and visible? Even while clock is uncertain.
    const publicActions: ClientAction[] = [
      { type: 'SET_READY', ready: true },
      { type: 'START_MATCH' },
      { type: 'OPT_IN_REMATCH' },
      { type: 'RETURN_TO_LOBBY' },
    ];
    for (const action of publicActions) {
      expect(evaluateActionPolicy(burstState, uncertainClock, action).allowed).toBe(true);
    }

    // Disconnected blocks everything.
    const disconnected = makeClock({ isConnected: false, clockCertain: false });
    expect(resolveSlotAction(burstState, 'p1', 0, disconnected)).toBeNull();
    expect(evaluateActionPolicy(burstState, disconnected, { type: 'SET_READY', ready: true }).allowed).toBe(false);
  });

  it('changes gestureScopeKey when clock certainty or visibility is lost so an in-flight gesture is invalidated', () => {
    const peekState = makeState({ phase: 'INITIAL_PEEK', peekDeadlineMs: 25_000 });
    const certainView = deriveTableView(peekState, makeClock({ clockCertain: true }), null);
    const uncertainView = deriveTableView(
      peekState,
      makeClock({ clockCertain: false, bounds: null, estimatedServerUpperMs: null, estimatedServerLowerMs: null }),
      null,
    );
    const hiddenView = deriveTableView(
      peekState,
      makeClock({ clockCertain: false, isTabHidden: true, bounds: null, estimatedServerUpperMs: null, estimatedServerLowerMs: null }),
      null,
    );

    expect(certainView.gestureScopeKey).not.toBe(uncertainView.gestureScopeKey);
    expect(certainView.gestureScopeKey).not.toBe(hiddenView.gestureScopeKey);
  });
});
