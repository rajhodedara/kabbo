import { describe, it, expect } from 'vitest';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';

describe('mandatory transfers', () => {
  it('pauses turn and post-action budgets during transfer and resumes them on resolution', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 0, () => 0).state;
    // turnDeadlineMs = 30000
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 0, () => 0).state;
    // postActionDeadlineMs = 3000, turnDeadlineMs = 30000

    const opp = s.opportunity!;
    // Swap p2 slot 0 with a matching-rank card from drawPile
    const matchIdx = s.drawPile.findIndex((c) => c.rank === opp.card.rank);
    const matchCard = s.drawPile[matchIdx]!;
    const p2Old = s.players.find((p) => p.id === 'p2')!.slots[0]!.card!;
    s = {
      ...s,
      drawPile: s.drawPile.map((c, i) => (i === matchIdx ? p2Old : c)),
      players: s.players.map((p) =>
        p.id === 'p2'
          ? {
              ...p,
              slots: p.slots.map((sl) =>
                sl.slotIndex === 0 ? { ...sl, card: matchCard } : sl,
              ),
            }
          : p,
      ),
    };

    // Pause at t=1000
    const burst = apply(
      s,
      { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      1000,
      () => 0,
    );
    expect(burst.accepted).toBe(true);
    expect(burst.state.pendingTransfer).not.toBeNull();
    expect(burst.state.pendingTransfer!.giverId).toBe('p1');
    expect(burst.state.pendingTransfer!.receiverId).toBe('p2');
    expect(burst.state.pendingTransfer!.targetSlotIndex).toBe(0);

    // Resolve at t=9000 -> paused for 8000ms -> postActionDeadlineMs=11000, turnDeadlineMs=38000
    const resumed = apply(
      burst.state,
      { type: 'TRANSFER_CARD', playerId: 'p1', transferId: burst.state.pendingTransfer!.transferId, slotIndex: 0 },
      9000,
      () => 0,
    ).state;

    expect(resumed.postActionDeadlineMs).toBe(11000);
    expect(resumed.turnDeadlineMs).toBe(38000);
    expect(resumed.pendingTransfer).toBeNull();
    expect(resumed.players.find((p) => p.id === 'p1')!.slots[0]!.card).toBeNull();
    expect(resumed.players.find((p) => p.id === 'p2')!.slots[0]!.card).not.toBeNull();
  });

  it('auto-transfers when giver has 1 card and auto-picks on 10s timeout', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 0, () => 0).state;
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 0, () => 0).state;

    const opp = s.opportunity!;
    const matchIdx = s.drawPile.findIndex((c) => c.rank === opp.card.rank);
    const matchCard = s.drawPile[matchIdx]!;
    const p2Old = s.players[1]!.slots[0]!.card!;
    s = {
      ...s,
      drawPile: s.drawPile.map((c, i) => (i === matchIdx ? p2Old : c)),
      players: s.players.map((p, pi) =>
        pi === 1
          ? {
              ...p,
              slots: p.slots.map((sl) => (sl.slotIndex === 0 ? { ...sl, card: matchCard } : sl)),
            }
          : p,
      ),
    };

    // 10s timeout auto-picks using injected randomInt (index 1 -> slot 1)
    const burst = apply(
      s,
      { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      1000,
      () => 0,
    ).state;
    expect(burst.pendingTransfer).not.toBeNull();
    const timedOut = apply(burst, { type: 'ADVANCE_DEADLINES' }, 11000, () => 1).state;
    expect(timedOut.pendingTransfer).toBeNull();
    expect(timedOut.players[0]!.slots[1]!.card).toBeNull();
    expect(timedOut.players[1]!.slots[0]!.card).not.toBeNull();
  });

  it('auto-transfers immediately when giver has 1 card and settles final burst expiry after pending transfer', () => {
    let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
    for (const id of ['p1', 'p2']) {
      s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
      s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
    }
    s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 0, () => 0).state;
    s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
    s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 0, () => 0).state;

    const opp = s.opportunity!;
    const matchIdx = s.drawPile.findIndex((c) => c.rank === opp.card.rank);
    const matchCard = s.drawPile[matchIdx]!;
    const p2Old = s.players[1]!.slots[0]!.card!;
    // Give p1 only 1 occupied slot (move slots 1..3 to discardPile)
    const moved = s.players[0]!.slots.slice(1).map((sl) => sl.card!);
    s = {
      ...s,
      drawPile: s.drawPile.map((c, i) => (i === matchIdx ? p2Old : c)),
      discardPile: [...s.discardPile, ...moved],
      players: s.players.map((p, pi) => {
        if (pi === 0) {
          return {
            ...p,
            slots: p.slots.map((sl) => (sl.slotIndex === 0 ? sl : { ...sl, card: null })),
          };
        }
        return {
          ...p,
          slots: p.slots.map((sl) => (sl.slotIndex === 0 ? { ...sl, card: matchCard } : sl)),
        };
      }),
    };

    const autoRes = apply(
      s,
      { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
      1000,
      () => 0,
    ).state;
    expect(autoRes.pendingTransfer).toBeNull();
    expect(autoRes.players[0]!.slots[0]!.card).toBeNull();
    expect(autoRes.players[1]!.slots[0]!.card).not.toBeNull();
  });
});
