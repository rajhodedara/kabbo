import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

function setupPlaying(playerCount = 4) {
  let state = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (let i = 1; i <= playerCount; i++) {
    state = apply(state, { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `P${i}` }, 0, () => 0).state;
    state = apply(state, { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true }, 0, () => 0).state;
    state = apply(state, { type: 'SET_READY', playerId: `p${i}`, ready: true }, 0, () => 0).state;
  }
  state = apply(state, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  for (let i = 1; i <= playerCount; i++) {
    state = apply(state, { type: 'PEEK_DONE', playerId: `p${i}` }, 2000, () => 0).state;
  }
  return state;
}

describe('turns, locks, Kabbo call, final round, and exhaustion', () => {
  it('rejects out-of-turn and double DRAW, and shows myPendingDraw only to drawer', () => {
    const s0 = setupPlaying(2);
    expect(s0.phase).toBe('PLAYING');
    expect(s0.currentTurnPlayerId).toBe('p1');

    const outOfTurn = apply(s0, { type: 'DRAW', playerId: 'p2' }, 2100, () => 0);
    expect(outOfTurn.accepted).toBe(false);
    expect(outOfTurn.reason).toBe('NOT_YOUR_TURN');

    const draw1 = apply(s0, { type: 'DRAW', playerId: 'p1' }, 2100, () => 0);
    expect(draw1.accepted).toBe(true);

    const p1View = projectStateForPlayer(draw1.state, 'p1', 2100);
    const p2View = projectStateForPlayer(draw1.state, 'p2', 2100);
    expect(p1View.myPendingDraw).not.toBeNull();
    expect(p2View.myPendingDraw).toBeNull();

    const doubleDraw = apply(draw1.state, { type: 'DRAW', playerId: 'p1' }, 2200, () => 0);
    expect(doubleDraw.accepted).toBe(false);
    expect(doubleDraw.reason).toBe('ALREADY_DRAWN');
  });

  it('enforces 1.5s pre-draw lock across END_TURN at lock-1ms vs lock', () => {
    const s0 = setupPlaying(4);
    const d1 = apply(s0, { type: 'DRAW', playerId: 'p1' }, 3000, () => 0).state;
    const disc = apply(d1, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 4000, () => 0).state;
    expect(disc.preDrawLockUntilMs).toBe(5500);
    expect(disc.postActionDeadlineMs).toBe(7000);

    const handed = apply(disc, { type: 'END_TURN', playerId: 'p1' }, 4100, () => 0).state;
    expect(handed.currentTurnPlayerId).toBe('p2');
    expect(handed.preDrawLockUntilMs).toBe(5500);

    const lockedDraw = apply(handed, { type: 'DRAW', playerId: 'p2' }, 5499, () => 0);
    expect(lockedDraw.accepted).toBe(false);
    expect(lockedDraw.reason).toBe('PRE_DRAW_LOCKED');

    const lockedKabbo = apply(handed, { type: 'CALL_KABBO', playerId: 'p2' }, 5499, () => 0);
    expect(lockedKabbo.accepted).toBe(false);
    expect(lockedKabbo.reason).toBe('PRE_DRAW_LOCKED');

    const unlockedDraw = apply(handed, { type: 'DRAW', playerId: 'p2' }, 5500, () => 0);
    expect(unlockedDraw.accepted).toBe(true);

    const unlockedKabbo = apply(handed, { type: 'CALL_KABBO', playerId: 'p2' }, 5500, () => 0);
    expect(unlockedKabbo.accepted).toBe(true);
  });

  it('wraps clockwise 3->4->1->2, handles CALL_KABBO, FINAL_BURST_WAIT, and ENDED results', () => {
    let s = setupPlaying(4);
    // p1 calls Kabbo after exchange
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 3000, () => 0).state;
    s = apply(s, { type: 'EXCHANGE_DRAWN', playerId: 'p1', slotIndex: 2 }, 3500, () => 0).state;
    s = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 4000, () => 0).state;
    expect(s.phase).toBe('FINAL_ROUND');
    expect(s.kabboCallerId).toBe('p1');
    // Results must be null before ENDED
    expect(projectStateForPlayer(s, 'p1', 4000).results).toBeNull();

    // End p1 -> p2 -> p3 -> p4
    s = apply(s, { type: 'END_TURN', playerId: 'p1' }, 4100, () => 0).state;
    expect(s.currentTurnPlayerId).toBe('p2');
    s = apply(s, { type: 'DRAW', playerId: 'p2' }, 6000, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p2' }, 6500, () => 0).state;
    s = apply(s, { type: 'END_TURN', playerId: 'p2' }, 6600, () => 0).state;
    expect(s.currentTurnPlayerId).toBe('p3');

    s = apply(s, { type: 'DRAW', playerId: 'p3' }, 9000, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p3' }, 9500, () => 0).state;
    s = apply(s, { type: 'END_TURN', playerId: 'p3' }, 9600, () => 0).state;
    expect(s.currentTurnPlayerId).toBe('p4');

    // p4 discards and ends last turn -> enters FINAL_BURST_WAIT for 3000ms
    s = apply(s, { type: 'DRAW', playerId: 'p4' }, 12000, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p4' }, 12500, () => 0).state;
    s = apply(s, { type: 'END_TURN', playerId: 'p4' }, 12600, () => 0).state;
    expect(s.phase).toBe('FINAL_BURST_WAIT');
    expect(s.finalBurstDeadlineMs).toBe(15600);

    // At 15600 -> ENDED with results
    s = apply(s, { type: 'ADVANCE_DEADLINES' }, 15600, () => 0).state;
    expect(s.phase).toBe('ENDED');
    const view = projectStateForPlayer(s, 'p1', 15600);
    expect(view.results).not.toBeNull();
    expect(view.results!.players).toHaveLength(4);
  });

  it('auto-draws and discards on turn timeout without calling Kabbo', () => {
    const s0 = setupPlaying(2);
    const turnDeadline = s0.turnDeadlineMs!;
    const timedOut = apply(s0, { type: 'ADVANCE_DEADLINES' }, turnDeadline, () => 0).state;
    expect(timedOut.currentTurnPlayerId).toBe('p2');
    expect(timedOut.kabboCallerId).toBeNull();
    expect(timedOut.discardPile).toHaveLength(1);
  });

  it('recycles discards when drawPile is empty and ends match on total exhaustion', () => {
    const s0 = setupPlaying(2);
    // Move all but 1 card from drawPile to discardPile
    const recycledState = {
      ...s0,
      drawPile: [],
      discardPile: s0.drawPile,
    };
    const topBefore = recycledState.discardPile[recycledState.discardPile.length - 1]!;
    const drawn = apply(recycledState, { type: 'DRAW', playerId: 'p1' }, 3000, () => 0);
    expect(drawn.accepted).toBe(true);
    expect(drawn.state.discardPile).toEqual([topBefore]);
    expect(drawn.state.drawPile).toHaveLength(s0.drawPile.length - 2);

    // Total exhaustion: 0 drawPile, 1 discardPile (physical top only)
    const exhaustedState = {
      ...s0,
      drawPile: [],
      discardPile: [s0.drawPile[0]!],
      // Put remaining cards in p1's hand just to keep conservation valid in this unit fixture
      players: s0.players.map((p, idx) =>
        idx === 0
          ? {
              ...p,
              slots: [
                ...p.slots,
                ...s0.drawPile.slice(1).map((c, i) => ({ slotIndex: 4 + i, card: c })),
              ],
            }
          : p,
      ),
    };
    const exhaustedDraw = apply(exhaustedState, { type: 'DRAW', playerId: 'p1' }, 3000, () => 0);
    expect(exhaustedDraw.accepted).toBe(true);
    expect(exhaustedDraw.state.phase).toBe('ENDED');
  });

  it('assigns 30s turn budget to connected players and 10s to disconnected players', () => {
    let s = setupPlaying(2);
    expect(s.turnDeadlineMs).toBe(2000 + DEFAULT_GAME_CONFIG.turnDurationMs);

    s = apply(s, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 2500, () => 0).state;
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 3000, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 3500, () => 0).state;
    s = apply(s, { type: 'END_TURN', playerId: 'p1' }, 3600, () => 0).state;
    expect(s.currentTurnPlayerId).toBe('p2');
    expect(s.turnDeadlineMs).toBe(3600 + DEFAULT_GAME_CONFIG.disconnectedTurnDurationMs);
  });
});
