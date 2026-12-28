import { describe, it, expect, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';
import { getEarliestDeadline } from '../../server/src/domain/deadlines.js';
import { getEarliestDeadline as getAppEarliestDeadline } from '../../server/src/application/deadlines.js';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { RoomController } from '../../server/src/application/roomController.js';
import type { InternalGameState, InternalPlayer } from '../../server/src/domain/model.js';

function makePlayingState(playerCount = 2): InternalGameState {
  let state = createInitialLobbyState('DLTEST', DEFAULT_GAME_CONFIG);
  for (let i = 1; i <= playerCount; i++) {
    state = apply(
      state,
      { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `Player${i}` },
      1000,
      () => 0,
    ).state;
    state = apply(
      state,
      { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true },
      1000,
      () => 0,
    ).state;
    state = apply(
      state,
      { type: 'SET_READY', playerId: `p${i}`, ready: true },
      1000,
      () => 0,
    ).state;
  }
  state = apply(state, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  return state;
}

describe('S2 unified domain deadline policy', () => {
  it('application/deadlines re-exports the exact same domain policy function', () => {
    expect(getAppEarliestDeadline).toBe(getEarliestDeadline);
  });

  it('ignores out-of-phase stale deadlines in LOBBY and ENDED (no zero-delay busy loop)', () => {
    const lobby: InternalGameState = {
      ...createInitialLobbyState('DLTEST', DEFAULT_GAME_CONFIG),
      peekDeadlineMs: 500,
      turnDeadlineMs: 600,
      postActionDeadlineMs: 700,
      finalBurstDeadlineMs: 800,
    };
    expect(getEarliestDeadline(lobby)).toBeNull();

    const ended: InternalGameState = {
      ...lobby,
      phase: 'ENDED',
      peekDeadlineMs: 100,
      turnDeadlineMs: 200,
      postActionDeadlineMs: 300,
      finalBurstDeadlineMs: 400,
    };
    expect(getEarliestDeadline(ended)).toBeNull();

    // Active inspection or live player grace deadline still wakes if present
    const endedWithGrace: InternalGameState = {
      ...ended,
      players: [
        {
          id: 'p1',
          nickname: 'A',
          joinedOrder: 0,
          connected: false,
          ready: false,
          abandoned: false,
          isHost: true,
          graceDeadlineMs: 9000,
          slots: [],
          initialPeeksUsed: 0,
          inspectedInitialSlots: [],
          peekDone: false,
        } satisfies InternalPlayer,
      ],
    };
    expect(getEarliestDeadline(endedWithGrace)).toBe(9000);
  });

  it('does not trigger a zero-delay busy loop in RoomController when out-of-phase deadlines exist', async () => {
    vi.useFakeTimers();
    try {
      let nowMs = 5000;
      const ctrl = new RoomController({
        roomCode: 'DLTEST',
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

      // Only 1 wake timer scheduled (for INITIAL_PEEK deadline)
      expect(ctrl.operationalCounts().timers).toBe(1);

      // Delayed wake: clock jumps well past INITIAL_PEEK deadline
      nowMs = 1000 + DEFAULT_GAME_CONFIG.peekDurationMs + 5000;
      await vi.advanceTimersByTimeAsync(DEFAULT_GAME_CONFIG.peekDurationMs);
      expect(ctrl.getPhase()).toBe('PLAYING');
      // After advancing past peek, next wake is strictly in the future (turn deadline), no busy loop
      expect(ctrl.operationalCounts().timers).toBe(1);
      ctrl.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles inspection expiry and phase deadline at exact equality', () => {
    let state = makePlayingState(2);
    // Inspect at t=1000 -> expires at 1000 + 3000 = 4000
    state = apply(
      state,
      { type: 'INSPECT_INITIAL', playerId: 'p1', slotIndex: 0, inspectionId: 'insp-1' },
      1000,
      () => 0,
    ).state;
    expect(getEarliestDeadline(state)).toBe(4000);

    // At 3999 inspection is still alive
    const beforeExpiry = apply(state, { type: 'ADVANCE_DEADLINES' }, 3999, () => 0);
    expect(beforeExpiry.state.activeInspections).toHaveLength(1);
    expect(beforeExpiry.state.phase).toBe('INITIAL_PEEK');

    // At exact equality 4000 inspection expires; phase remains INITIAL_PEEK
    const atInspExpiry = apply(beforeExpiry.state, { type: 'ADVANCE_DEADLINES' }, 4000, () => 0);
    expect(atInspExpiry.state.activeInspections).toHaveLength(0);
    expect(atInspExpiry.state.phase).toBe('INITIAL_PEEK');
    expect(getEarliestDeadline(atInspExpiry.state)).toBe(16000);

    // At 15999 still INITIAL_PEEK; at exact equality 16000 transitions to PLAYING
    const beforePhase = apply(atInspExpiry.state, { type: 'ADVANCE_DEADLINES' }, 15999, () => 0);
    expect(beforePhase.state.phase).toBe('INITIAL_PEEK');

    const atPhase = apply(beforePhase.state, { type: 'ADVANCE_DEADLINES' }, 16000, () => 0);
    expect(atPhase.state.phase).toBe('PLAYING');
    expect(atPhase.events.filter((e) => e.type === 'PHASE_CHANGED')).toHaveLength(1);
  });

  it('handles simultaneous grace expiry before winner selection with exactly one scoring transition', () => {
    let state = makePlayingState(3);
    // Complete peek -> PLAYING
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p1' }, 1000, () => 0).state;
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p2' }, 1000, () => 0).state;
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p3' }, 1000, () => 0).state;
    expect(state.phase).toBe('PLAYING');

    // Disconnect p2 and p3 at the exact same instant t=2000
    state = apply(state, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 2000, () => 0).state;
    state = apply(state, { type: 'SET_CONNECTED', playerId: 'p3', connected: false }, 2000, () => 0).state;
    const graceAt = 2000 + DEFAULT_GAME_CONFIG.reconnectGraceDurationMs;
    expect(getEarliestDeadline(state)).toBeLessThanOrEqual(graceAt);

    const revBefore = state.stateRevision;
    const settled = apply(state, { type: 'ADVANCE_DEADLINES' }, graceAt, () => 0);
    expect(settled.state.phase).toBe('ENDED');
    expect(settled.state.results).not.toBeNull();
    expect(settled.state.players.find((p) => p.id === 'p2')!.abandoned).toBe(true);
    expect(settled.state.players.find((p) => p.id === 'p3')!.abandoned).toBe(true);
    expect(settled.state.players.find((p) => p.id === 'p1')!.abandoned).toBe(false);
    expect(settled.state.results!.winners).toEqual(['p1']);
    expect(settled.events.filter((e) => e.type === 'PHASE_CHANGED' && e.phase === 'ENDED')).toHaveLength(1);
    expect(settled.state.stateRevision).toBeGreaterThan(revBefore);

    // Further ADVANCE_DEADLINES after ENDED performs zero extra scoring transitions
    const revEnded = settled.state.stateRevision;
    const again = apply(settled.state, { type: 'ADVANCE_DEADLINES' }, graceAt + 60_000, () => 0);
    expect(again.state).toBe(settled.state);
    expect(again.state.stateRevision).toBe(revEnded);
    expect(again.events).toHaveLength(0);
  });

  it('pauses turn and post-action deadlines during pendingTransfer and resumes on settlement', () => {
    let state = makePlayingState(2);
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p1' }, 1000, () => 0).state;
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p2' }, 1000, () => 0).state;
    expect(state.phase).toBe('PLAYING');

    const withTransfer: InternalGameState = {
      ...state,
      turnDeadlineMs: 5000,
      postActionDeadlineMs: 4000,
      pendingTransfer: {
        transferId: 'tr-1',
        giverId: 'p1',
        receiverId: 'p2',
        targetSlotIndex: 0,
        deadlineMs: 12000,
        pausedAtMs: 2000,
      },
    };

    // During transfer, turn/post deadlines are suppressed in favor of transfer deadline
    expect(getEarliestDeadline(withTransfer)).toBe(12000);

    // Advancing to 6000 (past paused turn/post deadlines) must NOT advance turn
    const midTransfer = apply(withTransfer, { type: 'ADVANCE_DEADLINES' }, 6000, () => 0);
    expect(midTransfer.state.pendingTransfer?.transferId).toBe('tr-1');
    expect(midTransfer.state.turnId).toBe(state.turnId);

    // Advancing to 12000 settles the transfer and resumes the turn with saved budgets
    const afterTransfer = apply(midTransfer.state, { type: 'ADVANCE_DEADLINES' }, 12000, () => 0);
    expect(afterTransfer.state.pendingTransfer).toBeNull();
    expect(afterTransfer.state.turnDeadlineMs).toBe(15000); // 12000 + 3000
    expect(afterTransfer.state.postActionDeadlineMs).toBe(14000); // 12000 + 2000
    expect(getEarliestDeadline(afterTransfer.state)).toBe(14000);
  });

  it('waits for pendingTransfer during FINAL_BURST_WAIT before producing exactly one scoring transition', () => {
    let state = makePlayingState(2);
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p1' }, 1000, () => 0).state;
    state = apply(state, { type: 'PEEK_DONE', playerId: 'p2' }, 1000, () => 0).state;

    const finalBurstTransfer: InternalGameState = {
      ...state,
      phase: 'FINAL_BURST_WAIT',
      currentTurnPlayerId: null,
      turnDeadlineMs: null,
      postActionDeadlineMs: null,
      finalBurstDeadlineMs: 5000,
      pendingTransfer: {
        transferId: 'tr-final',
        giverId: 'p1',
        receiverId: 'p2',
        targetSlotIndex: 0,
        deadlineMs: 8000,
        pausedAtMs: 2000,
      },
    };

    expect(getEarliestDeadline(finalBurstTransfer)).toBe(5000);

    // At 5000, final burst window closes, but match stays FINAL_BURST_WAIT until transfer settles at 8000
    const afterBurstWindow = apply(finalBurstTransfer, { type: 'ADVANCE_DEADLINES' }, 5000, () => 0);
    expect(afterBurstWindow.state.phase).toBe('FINAL_BURST_WAIT');
    expect(afterBurstWindow.state.finalBurstDeadlineMs).toBeNull();
    expect(afterBurstWindow.state.results).toBeNull();
    expect(afterBurstWindow.state.pendingTransfer?.transferId).toBe('tr-final');
    expect(getEarliestDeadline(afterBurstWindow.state)).toBe(8000);

    // At 8000, transfer settles and match transitions to ENDED exactly once
    const afterTransfer = apply(afterBurstWindow.state, { type: 'ADVANCE_DEADLINES' }, 8000, () => 0);
    expect(afterTransfer.state.phase).toBe('ENDED');
    expect(afterTransfer.state.pendingTransfer).toBeNull();
    expect(afterTransfer.state.results).not.toBeNull();
    expect(afterTransfer.events.filter((e) => e.type === 'PHASE_CHANGED' && e.phase === 'ENDED')).toHaveLength(1);

    // Idempotent after ENDED
    const afterAgain = apply(afterTransfer.state, { type: 'ADVANCE_DEADLINES' }, 20000, () => 0);
    expect(afterAgain.state).toBe(afterTransfer.state);
  });
});
