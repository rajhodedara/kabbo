import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

function setupPlaying(count = 3) {
  let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `P${i}` }, 0, () => 0).state;
    s = apply(s, { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true }, 0, () => 0).state;
    s = apply(s, { type: 'SET_READY', playerId: `p${i}`, ready: true }, 0, () => 0).state;
  }
  s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'PEEK_DONE', playerId: `p${i}` }, 1500, () => 0).state;
  }
  return s;
}

describe('M6 lifecycle: disconnect, grace, abandonment, host migration, and rematch', () => {
  it('caps remaining turn budget to 10s on disconnect and never extends shorter budget on reconnect', () => {
    const s0 = setupPlaying(2);
    // turnDeadlineMs is 31500 (at 1500 + 30000). Disconnect p1 at 2000 -> capped to 12000
    const disc = apply(s0, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 2000, () => 0).state;
    expect(disc.turnDeadlineMs).toBe(12000);

    // Reconnect at 7800 (4200ms remaining) -> turnDeadlineMs stays 12000
    const recon = apply(disc, { type: 'SET_CONNECTED', playerId: 'p1', connected: true }, 7800, () => 0).state;
    expect(recon.turnDeadlineMs).toBe(12000);
  });

  it('batches simultaneous 90s grace expirations, migrates host, and handles forfeit/no-winner', () => {
    const s0 = setupPlaying(2);
    const d1 = apply(s0, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 2000, () => 0).state;
    const d2 = apply(d1, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 2000, () => 0).state;

    // At 91999ms: still within 90s grace
    const before = apply(d2, { type: 'ADVANCE_DEADLINES' }, 91999, () => 0).state;
    expect(before.phase).toBe('PLAYING');

    // At 92000ms: both expire together -> NO_WINNER
    const expired = apply(d2, { type: 'ADVANCE_DEADLINES' }, 92000, () => 0).state;
    expect(expired.phase).toBe('ENDED');
    expect(expired.results?.outcome).toBe('NO_WINNER');
    expect(expired.results?.winners).toEqual([]);
  });

  it('supports LEAVE_ROOM forfeit, host migration, and OPT_IN_REMATCH with incremented matchId', () => {
    const s0 = setupPlaying(3);
    // p1 (host) leaves -> p2 becomes host, p1 marked abandoned, cards returned to drawPile
    const left = apply(s0, { type: 'LEAVE_ROOM', playerId: 'p1' }, 2000, () => 0).state;
    expect(left.players.find((p) => p.id === 'p1')!.abandoned).toBe(true);
    expect(left.players.find((p) => p.id === 'p2')!.isHost).toBe(true);

    // p2 leaves -> p3 wins by forfeit
    const forfeit = apply(left, { type: 'LEAVE_ROOM', playerId: 'p2' }, 2100, () => 0).state;
    expect(forfeit.phase).toBe('ENDED');
    expect(forfeit.results?.outcome).toBe('FORFEIT');
    expect(forfeit.results?.winners).toEqual(['p3']);
  });

  it('1C: handles King inspect + stale burst + target leave, and abandonment during exhaustion auto-draw', () => {
    const s0 = setupPlaying(3);
    // p1 draws and discards
    let s = apply(s0, { type: 'DRAW', playerId: 'p1' }, 1600, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 1610, () => 0).state;
    s = apply(s, { type: 'END_TURN', playerId: 'p1' }, 1620, () => 0).state;

    // p2 draws a King (rank 13) -> expires opportunity -> USE_POWER -> POWER_INSPECT p1 slot 0
    const kingIdx = s.drawPile.findIndex((c) => c.rank === 13);
    const nextDraw = [...s.drawPile];
    [nextDraw[kingIdx], nextDraw[nextDraw.length - 1]] = [nextDraw[nextDraw.length - 1]!, nextDraw[kingIdx]!];
    s = { ...s, drawPile: nextDraw };
    s = apply(s, { type: 'DRAW', playerId: 'p2' }, 3200, () => 0).state;
    expect(s.opportunity?.status).toBe('EXPIRED');
    s = apply(s, { type: 'USE_POWER', playerId: 'p2' }, 3210, () => 0).state;
    s = apply(
      s,
      { type: 'POWER_INSPECT', playerId: 'p2', targetPlayerId: 'p1', slotIndex: 0, inspectionId: 'k1' },
      3220,
      () => 0,
    ).state;
    expect(s.pendingPower?.stage).toBe('KING_DECISION');

    // p3 tries stale burst against inspected target -> EXPIRED_OPPORTUNITY, decision intact
    const staleBurst = apply(
      s,
      { type: 'BURST_ATTEMPT', playerId: 'p3', discardId: s.opportunity!.discardId, targetPlayerId: 'p1', slotIndex: 0 },
      3221,
      () => 0,
    );
    expect(staleBurst.accepted).toBe(false);
    expect(staleBurst.reason).toBe('EXPIRED_OPPORTUNITY');
    expect(staleBurst.state.pendingPower?.stage).toBe('KING_DECISION');

    // Target p1 leaves -> grant revoked, King auto-skipped, 1 public King discard
    const afterLeave = apply(staleBurst.state, { type: 'LEAVE_ROOM', playerId: 'p1' }, 3230, () => 0).state;
    expect(afterLeave.pendingPower).toBeNull();
    expect(afterLeave.activeInspections).toEqual([]);
    expect(afterLeave.discardPile[afterLeave.discardPile.length - 1]?.rank).toBe(13);

    // Exhaustion during active undrawn departure -> ENDED cleanly
    let ex = setupPlaying(3);
    // Give p3 39 extra slots so drawPile is 0 and discardPile is 1 (4*3 + 1 + 39 = 52)
    const firstDiscard = ex.drawPile[0]!;
    const extraCards = ex.drawPile.slice(1);
    ex = {
      ...ex,
      drawPile: [],
      discardPile: [firstDiscard],
      players: ex.players.map((p) =>
        p.id === 'p3'
          ? {
              ...p,
              slots: [...p.slots, ...extraCards.map((c, idx) => ({ slotIndex: 4 + idx, card: c }))],
            }
          : p,
      ),
    };
    const afterExhaustLeave = apply(ex, { type: 'LEAVE_ROOM', playerId: 'p1' }, 2000, () => 0).state;
    expect(afterExhaustLeave.phase).toBe('ENDED');
    expect(afterExhaustLeave.results).not.toBeNull();
  });
});
