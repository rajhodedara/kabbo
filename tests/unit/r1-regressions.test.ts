import { describe, it, expect } from 'vitest';
import { randomUUID } from 'node:crypto';
import { apply, createInitialLobbyState } from '../../server/src/domain/kabboEngine.js';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import { scoreHand } from '../../server/src/domain/scoring.js';
import { RoomController } from '../../server/src/application/roomController.js';
import { DEFAULT_GAME_CONFIG } from '@kabbo/shared';
import type { InternalGameState } from '../../server/src/domain/model.js';

function setupPlaying(count = 2, at = 0) {
  let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'JOIN_LOBBY', playerId: `p${i}`, nickname: `P${i}` }, at, () => 0).state;
    s = apply(s, { type: 'SET_CONNECTED', playerId: `p${i}`, connected: true }, at, () => 0).state;
    s = apply(s, { type: 'SET_READY', playerId: `p${i}`, ready: true }, at, () => 0).state;
  }
  s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, at, () => 0).state;
  for (let i = 1; i <= count; i++) {
    s = apply(s, { type: 'PEEK_DONE', playerId: `p${i}` }, at, () => 0).state;
  }
  return s;
}

function forceDrawRank(state: InternalGameState, rank: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13, suit?: 'spades' | 'hearts' | 'diamonds' | 'clubs'): InternalGameState {
  const idx = state.drawPile.findIndex((c) => c.rank === rank && (suit ? c.suit === suit : true));
  if (idx !== -1) {
    const target = state.drawPile[idx]!;
    const last = state.drawPile[state.drawPile.length - 1]!;
    const nextDraw = [...state.drawPile];
    nextDraw[idx] = last;
    nextDraw[nextDraw.length - 1] = target;
    return { ...state, drawPile: nextDraw };
  }
  const last = state.drawPile[state.drawPile.length - 1]!;
  for (let pi = 0; pi < state.players.length; pi++) {
    const p = state.players[pi]!;
    for (let si = 0; si < p.slots.length; si++) {
      const sl = p.slots[si]!;
      if (sl.card && sl.card.rank === rank && (suit ? sl.card.suit === suit : true)) {
        const target = sl.card;
        return {
          ...state,
          drawPile: [...state.drawPile.slice(0, -1), target],
          players: state.players.map((pl, idx2) =>
            idx2 === pi
              ? {
                  ...pl,
                  slots: pl.slots.map((s, si2) => (si2 === si ? { ...s, card: last } : s)),
                }
              : pl,
          ),
        };
      }
    }
  }
  throw new Error(`Rank ${rank} not found`);
}

function forceMatchingSlot(state: InternalGameState, targetPlayerId: string, slotIndex: number, rank: number): InternalGameState {
  const matchIdx = state.drawPile.findIndex((c) => c.rank === rank);
  if (matchIdx === -1) throw new Error(`Rank ${rank} not in drawPile`);
  const matchCard = state.drawPile[matchIdx]!;
  const targetPlayer = state.players.find((p) => p.id === targetPlayerId)!;
  const oldCard = targetPlayer.slots.find((s) => s.slotIndex === slotIndex)!.card!;
  return {
    ...state,
    drawPile: state.drawPile.map((c, i) => (i === matchIdx ? oldCard : c)),
    players: state.players.map((p) =>
      p.id === targetPlayerId
        ? {
            ...p,
            slots: p.slots.map((sl) => (sl.slotIndex === slotIndex ? { ...sl, card: matchCard } : sl)),
          }
        : p,
    ),
  };
}

describe('R1 domain correctness regressions', () => {
  describe('H1: final burst wait settlement with mandatory transfer', () => {
    it('holds match in FINAL_BURST_WAIT at finalBurstDeadlineMs while transfer is pending and scores once after transfer resolves', () => {
      let s = setupPlaying(2, 0);
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 0, () => 0).state;
      s = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 100, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p1' }, 200, () => 0).state;
      // Now p2's final turn
      s = apply(s, { type: 'DRAW', playerId: 'p2' }, 2000, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p2' }, 2100, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p2' }, 2200, () => 0).state;
      expect(s.phase).toBe('FINAL_BURST_WAIT');
      expect(s.finalBurstDeadlineMs).toBe(5200);

      const opp = s.opportunity!;
      s = forceMatchingSlot(s, 'p2', 0, opp.card.rank);

      // p1 (with 4 cards) bursts p2 slot 0 at t=2500 -> pendingTransfer deadline 12500
      const burst = apply(
        s,
        { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
        2500,
        () => 0,
      );
      expect(burst.accepted).toBe(true);
      expect(burst.state.pendingTransfer).not.toBeNull();
      const trId = burst.state.pendingTransfer!.transferId;

      // At finalBurstDeadlineMs = 5200, opportunity closes immediately, but results must remain null until transfer resolves
      const atFinalExpiry = apply(burst.state, { type: 'ADVANCE_DEADLINES' }, 5200, () => 0).state;
      expect(atFinalExpiry.opportunity?.status).toBe('EXPIRED');
      expect(atFinalExpiry.phase).toBe('FINAL_BURST_WAIT');
      expect(atFinalExpiry.results).toBeNull();
      expect(projectStateForPlayer(atFinalExpiry, 'p1', 5200).results).toBeNull();

      // Burst attempt at 5200 must be rejected
      const lateAfterExpiry = apply(
        atFinalExpiry,
        { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: opp.discardId, targetPlayerId: 'p1', slotIndex: 0 },
        5200,
        () => 0,
      );
      expect(lateAfterExpiry.accepted).toBe(false);

      // Now p1 transfers slot 1 to p2 at t=6000 -> match must now enter ENDED and score post-transfer hands once
      const giftedCard = atFinalExpiry.players[0]!.slots[1]!.card!;
      const expectedP1Score = scoreHand(atFinalExpiry.players[0]!.slots.map((sl) => (sl.slotIndex === 1 ? { ...sl, card: null } : sl)));
      const expectedP2Score = scoreHand(atFinalExpiry.players[1]!.slots.map((sl) => (sl.slotIndex === 0 ? { ...sl, card: giftedCard } : sl)));

      const settled = apply(
        atFinalExpiry,
        { type: 'TRANSFER_CARD', playerId: 'p1', transferId: trId, slotIndex: 1 },
        6000,
        () => 0,
      );
      expect(settled.accepted).toBe(true);
      expect(settled.state.phase).toBe('ENDED');
      expect(settled.state.results).not.toBeNull();
      const rP1 = settled.state.results!.players.find((p) => p.playerId === 'p1')!;
      const rP2 = settled.state.results!.players.find((p) => p.playerId === 'p2')!;
      expect(rP1.score).toBe(expectedP1Score);
      expect(rP2.score).toBe(expectedP2Score);
    });
  });

  describe('H2: mutually exclusive turn substates and transfer conflict guards', () => {
    it('rejects DRAW and CALL_KABBO while pendingPower is unresolved (SELECT_TARGET and KING_DECISION)', () => {
      let s = setupPlaying(2, 0);
      s = forceDrawRank(s, 13, 'spades');
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
      s = apply(s, { type: 'USE_POWER', playerId: 'p1' }, 200, () => 0).state;
      expect(s.pendingPower?.stage).toBe('SELECT_TARGET');

      const drawDuringPower = apply(s, { type: 'DRAW', playerId: 'p1' }, 2000, () => 0);
      expect(drawDuringPower.accepted).toBe(false);
      expect(drawDuringPower.state.pendingPower).not.toBeNull();

      const kabboDuringPower = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 2000, () => 0);
      expect(kabboDuringPower.accepted).toBe(false);
      expect(kabboDuringPower.state.phase).toBe('PLAYING');
      expect(kabboDuringPower.state.kabboCallerId).toBeNull();

      const inspected = apply(
        s,
        { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'k1' },
        2100,
        () => 0,
      ).state;
      expect(inspected.pendingPower?.stage).toBe('KING_DECISION');

      const drawDuringKing = apply(inspected, { type: 'DRAW', playerId: 'p1' }, 2200, () => 0);
      expect(drawDuringKing.accepted).toBe(false);

      const kabboDuringKing = apply(inspected, { type: 'CALL_KABBO', playerId: 'p1' }, 2200, () => 0);
      expect(kabboDuringKing.accepted).toBe(false);
      expect(kabboDuringKing.state.phase).toBe('PLAYING');
    });

    it('rejects CALL_KABBO while pendingTransfer is unresolved', () => {
      let s = setupPlaying(2, 0);
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 100, () => 0).state;
      const opp = s.opportunity!;
      s = forceMatchingSlot(s, 'p2', 0, opp.card.rank);
      s = apply(
        s,
        { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
        200,
        () => 0,
      ).state;
      expect(s.pendingTransfer).not.toBeNull();

      const kabbo = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 300, () => 0);
      expect(kabbo.accepted).toBe(false);
      expect(kabbo.reason).toBe('TRANSFER_PENDING');
      expect(kabbo.state.phase).toBe('PLAYING');
    });
  });

  describe('H7: abandonment obligations, paused transfers, host migration, peek, and frozen results', () => {
    it('discards pendingDraw and pendingPower publicly on active turn departure', () => {
      let s = setupPlaying(3, 0);
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
      const drawnCard = s.pendingDraw!.card;
      const leftDraw = apply(s, { type: 'LEAVE_ROOM', playerId: 'p1' }, 200, () => 0).state;
      expect(leftDraw.pendingDraw).toBeNull();
      expect(leftDraw.discardPile[leftDraw.discardPile.length - 1]!.id).toBe(drawnCard.id);

      let s2 = setupPlaying(3, 0);
      s2 = forceDrawRank(s2, 11);
      s2 = apply(s2, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
      s2 = apply(s2, { type: 'USE_POWER', playerId: 'p1' }, 150, () => 0).state;
      const powerCard = s2.pendingPower!.card;
      const leftPower = apply(s2, { type: 'LEAVE_ROOM', playerId: 'p1' }, 200, () => 0).state;
      expect(leftPower.pendingPower).toBeNull();
      expect(leftPower.discardPile[leftPower.discardPile.length - 1]!.id).toBe(powerCard.id);
    });

    it('auto-draws and discards on undrawn active departure and enters FINAL_BURST_WAIT on last final turn', () => {
      let s = setupPlaying(3, 0);
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 200, () => 0).state;
      s = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 300, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p1' }, 400, () => 0).state;
      // p2 ends turn -> p3 is last final turn
      s = apply(s, { type: 'DRAW', playerId: 'p2' }, 2000, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p2' }, 2100, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p2' }, 2200, () => 0).state;
      expect(s.currentTurnPlayerId).toBe('p3');

      const discardBefore = s.discardPile.length;
      const left = apply(s, { type: 'LEAVE_ROOM', playerId: 'p3' }, 4000, () => 0).state;
      expect(left.discardPile.length).toBe(discardBefore + 1);
      expect(left.phase).toBe('FINAL_BURST_WAIT');
    });

    it('auto-skips invalidated King decision and clears target inspection when King target departs', () => {
      let s = setupPlaying(3, 0);
      s = forceDrawRank(s, 13, 'spades');
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 100, () => 0).state;
      s = apply(s, { type: 'USE_POWER', playerId: 'p1' }, 200, () => 0).state;
      s = apply(
        s,
        { type: 'POWER_INSPECT', playerId: 'p1', targetPlayerId: 'p2', slotIndex: 0, inspectionId: 'k1' },
        300,
        () => 0,
      ).state;
      expect(s.pendingPower?.stage).toBe('KING_DECISION');

      const afterTargetLeave = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 400, () => 0).state;
      expect(afterTargetLeave.pendingPower).toBeNull();
      expect(afterTargetLeave.activeInspections).toEqual([]);
      expect(afterTargetLeave.discardPile[afterTargetLeave.discardPile.length - 1]!.rank).toBe(13);
    });

    it('does not leak old turn transfer pause into successor turn deadline after active player departs', () => {
      let s = setupPlaying(4, 0);
      s = apply(s, { type: 'DRAW', playerId: 'p1' }, 0, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p1' }, 100, () => 0).state;
      const opp = s.opportunity!;
      s = forceMatchingSlot(s, 'p3', 0, opp.card.rank);
      // p2 bursts p3 at t=1000 during p1's post-action window
      s = apply(
        s,
        { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: opp.discardId, targetPlayerId: 'p3', slotIndex: 0 },
        1000,
        () => 0,
      ).state;
      const trId = s.pendingTransfer!.transferId;

      // p1 leaves at t=2000 -> advances to p2's turn at t=2000 (turnDeadlineMs = 32000)
      const afterLeave = apply(s, { type: 'LEAVE_ROOM', playerId: 'p1' }, 2000, () => 0).state;
      expect(afterLeave.currentTurnPlayerId).toBe('p2');

      // p2 resolves transfer at t=5000 -> paused for p2's turn is 3000ms (2000..5000), NOT 4000ms (1000..5000)
      const afterTr = apply(
        afterLeave,
        { type: 'TRANSFER_CARD', playerId: 'p2', transferId: trId, slotIndex: 0 },
        5000,
        () => 0,
      ).state;
      expect(afterTr.turnDeadlineMs).toBe(35000);
    });

    it('elects host when a disconnected survivor reconnects after host departure', () => {
      let s = setupPlaying(3, 0);
      s = apply(s, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 100, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: 'p3', connected: false }, 100, () => 0).state;
      s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p1' }, 200, () => 0).state;
      expect(s.players.some((p) => p.isHost)).toBe(false);

      const recon = apply(s, { type: 'SET_CONNECTED', playerId: 'p3', connected: true }, 300, () => 0).state;
      expect(recon.players.find((p) => p.id === 'p3')!.isHost).toBe(true);
    });

    it('completes INITIAL_PEEK on last unfinished seat departure and gives disconnected first seat 10s', () => {
      let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
      for (const id of ['p1', 'p2', 'p3']) {
        s = apply(s, { type: 'JOIN_LOBBY', playerId: id, nickname: id }, 0, () => 0).state;
        s = apply(s, { type: 'SET_CONNECTED', playerId: id, connected: true }, 0, () => 0).state;
        s = apply(s, { type: 'SET_READY', playerId: id, ready: true }, 0, () => 0).state;
      }
      s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 1000, () => 0).state;
      s = apply(s, { type: 'PEEK_DONE', playerId: 'p1' }, 1100, () => 0).state;
      s = apply(s, { type: 'PEEK_DONE', playerId: 'p2' }, 1100, () => 0).state;
      s = apply(s, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 1200, () => 0).state;

      const afterLeave = apply(s, { type: 'LEAVE_ROOM', playerId: 'p3' }, 1300, () => 0).state;
      expect(afterLeave.phase).toBe('PLAYING');
      expect(afterLeave.currentTurnPlayerId).toBe('p1');
      expect(afterLeave.turnDeadlineMs).toBe(11300);
    });

    it('freezes completed results and computes real score for sole forfeit winner', () => {
      const s = setupPlaying(2, 0);
      const p2Expected = scoreHand(s.players[1]!.slots);
      const forfeit = apply(s, { type: 'LEAVE_ROOM', playerId: 'p1' }, 1000, () => 0).state;
      expect(forfeit.phase).toBe('ENDED');
      expect(forfeit.results?.outcome).toBe('FORFEIT');
      expect(forfeit.results?.players[0]!.score).toBe(p2Expected);

      // Even if p2 later leaves, completed results must stay frozen
      const afterP2Leave = apply(forfeit, { type: 'LEAVE_ROOM', playerId: 'p2' }, 2000, () => 0).state;
      expect(afterP2Leave.results).toEqual(forfeit.results);
    });
  });

  describe('M1: chronological deadline ordering and rejected-command publication', () => {
    it('settles distinct grace deadlines chronologically rather than batching them', () => {
      let s = setupPlaying(2, 0);
      s = apply(s, { type: 'SET_CONNECTED', playerId: 'p1', connected: false }, 1000, () => 0).state; // grace 91000
      s = apply(s, { type: 'SET_CONNECTED', playerId: 'p2', connected: false }, 5000, () => 0).state; // grace 95000

      // Advance at t=100000: p1's grace (91000) expired BEFORE p2's grace (95000), so p2 won by FORFEIT at 91000!
      const settled = apply(s, { type: 'ADVANCE_DEADLINES' }, 100000, () => 0).state;
      expect(settled.phase).toBe('ENDED');
      expect(settled.results?.outcome).toBe('FORFEIT');
      expect(settled.results?.winners).toEqual(['p2']);
    });

    it('publishes deadline-driven state changes even when the triggering command is rejected', async () => {
      let nowMs = 1000;
      const emitted: number[] = [];
      let idCounter = 0;
      const ctrl = new RoomController({
        roomCode: 'ABCDEF',
        now: () => nowMs,
        randomInt: () => 0,
        randomId: () => `id-${++idCounter}`,
        onEmitState: (_pid, st) => emitted.push(st.stateRevision),
        onKickSocket: () => {},
      });
      await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p1', nickname: 'A' });
      await ctrl.enqueueInternal({ type: 'JOIN_LOBBY', playerId: 'p2', nickname: 'B' });
      await ctrl.bindSocket('p1', 's1');
      await ctrl.bindSocket('p2', 's2');
      await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
      await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
      await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
      await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 1, actionSeq: 3, action: { type: 'INSPECT_INITIAL', slotIndex: 0 } });
      const revBeforeExpiry = ctrl.getSnapshot('p1').stateRevision;
      emitted.length = 0;

      // Advance clock past 3000ms inspection expiry without running the timer wake; send an illegal action
      nowMs = 4500;
      const ack = await ctrl.enqueueAction('s2', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: 2,
        action: { type: 'DRAW' }, // illegal in INITIAL_PEEK
      });
      expect(ack.accepted).toBe(false);
      expect(emitted.length).toBeGreaterThan(0);
      expect(emitted[emitted.length - 1]).toBeGreaterThan(revBeforeExpiry);
      ctrl.dispose();
    });
  });

  describe('1A/1B/1C: full action settlement before scoring or exposing hands', () => {
    function independentCardValue(card: { suit: string; rank: number }): number {
      if (card.rank === 1) return -1;
      if (card.rank === 13 && card.suit === 'hearts') return 0;
      if (card.rank >= 10) return 10;
      return card.rank;
    }

    function independentTotal(slots: ReadonlyArray<{ card: { suit: string; rank: number } | null }>): number {
      return slots.reduce((sum, sl) => sum + (sl.card ? independentCardValue(sl.card) : 0), 0);
    }

    function setup1ABurstFixture(count: number) {
      let s = setupPlaying(count, 0);
      s = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 0, () => 0).state;
      // Swap first draw-pile card matching p2's slot 0 rank with draw-pile top
      const targetRank = s.players[1]!.slots[0]!.card!.rank;
      const matchIdx = s.drawPile.findIndex((c) => c.rank === targetRank);
      expect(matchIdx).toBeGreaterThanOrEqual(0);
      const nextDraw = [...s.drawPile];
      const topIdx = nextDraw.length - 1;
      [nextDraw[matchIdx], nextDraw[topIdx]] = [nextDraw[topIdx]!, nextDraw[matchIdx]!];
      s = { ...s, drawPile: nextDraw };

      s = apply(s, { type: 'DRAW', playerId: 'p2' }, 100, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p2' }, 200, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p2' }, 300, () => 0).state;
      const opp = s.opportunity!;
      const burst = apply(
        s,
        { type: 'BURST_ATTEMPT', playerId: 'p1', discardId: opp.discardId, targetPlayerId: 'p2', slotIndex: 0 },
        400,
        () => 0,
      );
      expect(burst.accepted).toBe(true);
      expect(burst.state.pendingTransfer).not.toBeNull();
      return burst.state;
    }

    it('1A: last final actor C leaving at 2000 during A->B gift completes C timeout discard, holds FINAL_BURST_WAIT, and scores only after gift + window settle', () => {
      let s = setup1ABurstFixture(3);
      expect(s.currentTurnPlayerId).toBe('p3');
      expect(s.pendingDraw).toBeNull();

      // C leaves at 2000 (after lock 1700), while p1->p2 gift (due 10400) is pending
      const afterCLeave = apply(s, { type: 'LEAVE_ROOM', playerId: 'p3' }, 2000, () => 0);
      expect(afterCLeave.accepted).toBe(true);
      s = afterCLeave.state;

      // C forfeited, lost access, but match MUST NOT be ENDED or reveal hands while gift & final window remain
      expect(s.players.find((p) => p.id === 'p3')?.abandoned).toBe(true);
      expect(s.phase).toBe('FINAL_BURST_WAIT');
      expect(s.results).toBeNull();
      expect(projectStateForPlayer(s, 'p1', 2000).results).toBeNull();
      expect(projectStateForPlayer(s, 'p2', 2000).results).toBeNull();
      expect(s.pendingTransfer).not.toBeNull();
      expect(s.finalBurstDeadlineMs).toBe(5000);

      // C's leave must not be able to act afterwards
      const cRetry = apply(s, { type: 'DRAW', playerId: 'p3' }, 2100, () => 0);
      expect(cRetry.accepted).toBe(false);

      // p1 chooses slot 0 for gift at 2500 -> gift moves, still in FINAL_BURST_WAIT until 5000
      const giftCard = s.players[0]!.slots[0]!.card!;
      const afterGift = apply(
        s,
        { type: 'TRANSFER_CARD', playerId: 'p1', transferId: s.pendingTransfer!.transferId, slotIndex: 0 },
        2500,
        () => 0,
      );
      expect(afterGift.accepted).toBe(true);
      s = afterGift.state;
      expect(s.pendingTransfer).toBeNull();
      expect(s.players[0]!.slots[0]!.card).toBeNull();
      expect(s.players[1]!.slots[0]!.card).toEqual(giftCard);
      expect(s.phase).toBe('FINAL_BURST_WAIT');
      expect(s.results).toBeNull();

      // Advance to 5000 -> ENDED with independently computed scores
      s = apply(s, { type: 'ADVANCE_DEADLINES' }, 5000, () => 0).state;
      expect(s.phase).toBe('ENDED');
      const expectedP1 = independentTotal(s.players[0]!.slots);
      const expectedP2 = independentTotal(s.players[1]!.slots);
      expect(s.results?.players.find((p) => p.playerId === 'p1')?.score).toBe(expectedP1);
      expect(s.results?.players.find((p) => p.playerId === 'p2')?.score).toBe(expectedP2);
    });

    it('preserves the first gift when a departing turn creates a new burst opportunity', () => {
      const before = setup1ABurstFixture(3);
      const after = apply(before, { type: 'LEAVE_ROOM', playerId: 'p3' }, 2000, () => 0).state;
      const opportunity = after.opportunity!;
      const target = after.players[0]!.slots[0]!;
      expect(target.card).not.toBeNull();
      // Guarantee a matching rank by permuting existing cards.
      const match = after.drawPile.findIndex((card) => card.rank === opportunity.card.rank);
      expect(match).toBeGreaterThanOrEqual(0);
      const candidate = after.drawPile[match]!;
      const fixture = {
        ...after,
        drawPile: after.drawPile.map((card, i) => i === match ? target.card! : card),
        players: after.players.map((player, i) => i === 0 ? {
          ...player,
          slots: player.slots.map((slot) => slot.slotIndex === 0 ? { ...slot, card: candidate } : slot),
        } : player),
      };
      const result = apply(fixture, {
        type: 'BURST_ATTEMPT',
        playerId: 'p2',
        discardId: opportunity.discardId,
        targetPlayerId: 'p1',
        slotIndex: 0,
      }, 2100, () => 0);
      expect(result.reason).toBe('TRANSFER_PENDING');
      expect(result.state).toEqual(fixture);
    });

    it('scores only survivors when the departing active player cannot draw', () => {
      const before = setupPlaying(2, 0);
      const fixture = {
        ...before,
        drawPile: [],
        players: before.players.map((player, i) => i === 1 ? {
          ...player,
          slots: [...player.slots, ...before.drawPile.map((card, index) => ({ slotIndex: index + 4, card }))],
        } : player),
      };
      const result = apply(fixture, { type: 'LEAVE_ROOM', playerId: 'p1' }, 100, () => 0);
      expect(result.state.phase).toBe('ENDED');
      expect(result.state.results?.outcome).toBe('FORFEIT');
      expect(result.state.results?.winners).toEqual(['p2']);
      expect(result.state.results?.players.map((player) => player.playerId)).toEqual(['p2']);
    });

    it('1A: C leaving at 500 during pre-draw lock without burst still completes timeout draw/discard and full FINAL_BURST_WAIT', () => {
      let s = setupPlaying(3, 0);
      s = apply(s, { type: 'CALL_KABBO', playerId: 'p1' }, 0, () => 0).state;
      s = apply(s, { type: 'DRAW', playerId: 'p2' }, 100, () => 0).state;
      s = apply(s, { type: 'DISCARD_DRAWN', playerId: 'p2' }, 200, () => 0).state;
      s = apply(s, { type: 'END_TURN', playerId: 'p2' }, 300, () => 0).state;
      expect(s.preDrawLockUntilMs).toBe(1700);

      // Ordinary DRAW and pre-draw CALL remain blocked before lock expiry
      expect(apply(s, { type: 'DRAW', playerId: 'p3' }, 1699, () => 0).accepted).toBe(false);
      expect(apply(s, { type: 'CALL_KABBO', playerId: 'p3' }, 1699, () => 0).accepted).toBe(false);

      // C leaves at 500 during lock
      s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p3' }, 500, () => 0).state;
      expect(s.phase).toBe('FINAL_BURST_WAIT');
      expect(s.finalBurstDeadlineMs).toBe(3500);
      expect(s.results).toBeNull();
    });

    it('1B: endpoint departure after final-window expiry settles gift before excluding leaver', () => {
      // A leaves at 3500 -> B alone wins by FORFEIT with B actual score
      {
        let s = setup1ABurstFixture(2);
        expect(apply(s, { type: 'BURST_ATTEMPT', playerId: 'p2', discardId: s.opportunity!.discardId, targetPlayerId: 'p2', slotIndex: 0 }, 3299, () => 0).reason).toBe('LATE');
        s = apply(s, { type: 'ADVANCE_DEADLINES' }, 3300, () => 0).state;
        expect(s.results).toBeNull();
        expect(s.opportunity?.status).toBe('EXPIRED');

        s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p1' }, 3500, () => 0).state;
        expect(s.phase).toBe('ENDED');
        expect(s.results?.outcome).toBe('FORFEIT');
        expect(s.results?.winners).toEqual(['p2']);
        expect(s.results?.players.map((p) => p.playerId)).toEqual(['p2']);
        expect(s.results?.players[0]?.score).toBe(independentTotal(s.players[1]!.slots));
      }

      // B leaves at 3500 -> A alone wins by FORFEIT, B excluded from results
      {
        let s = setup1ABurstFixture(2);
        s = apply(s, { type: 'ADVANCE_DEADLINES' }, 3300, () => 0).state;
        s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 3500, () => 0).state;
        expect(s.phase).toBe('ENDED');
        expect(s.results?.outcome).toBe('FORFEIT');
        expect(s.results?.winners).toEqual(['p1']);
        expect(s.results?.players.map((p) => p.playerId)).toEqual(['p1']);
        expect(s.results?.players[0]?.score).toBe(independentTotal(s.players[0]!.slots));
      }
    });

    it('1B: transfer timeout and grace expiry at exact same timestamp settle gift before batching departures', () => {
      // Both A and B have grace expiring at exact transfer deadline (10400) -> NO_WINNER
      let s = setup1ABurstFixture(2);
      s = apply(s, { type: 'ADVANCE_DEADLINES' }, 3300, () => 0).state;
      // Set both players' graceDeadlineMs to 10400 (matching transfer deadline)
      s = {
        ...s,
        players: s.players.map((p) => ({ ...p, connected: false, graceDeadlineMs: 10400 })),
      };
      s = apply(s, { type: 'ADVANCE_DEADLINES' }, 10400, () => 0).state;
      expect(s.phase).toBe('ENDED');
      expect(s.pendingTransfer).toBeNull();
      expect(s.results?.outcome).toBe('NO_WINNER');
      expect(s.results?.winners).toEqual([]);
    });

    it('1C: ENDED forfeit clears pendingDraw, myPendingDraw, activeInspections, peekDeadlineMs, and opportunity', () => {
      // B leaves while A has pendingDraw
      {
        let s = setupPlaying(2, 0);
        s = apply(s, { type: 'DRAW', playerId: 'p1' }, 10, () => 0).state;
        s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 20, () => 0).state;
        expect(s.phase).toBe('ENDED');
        expect(s.pendingDraw).toBeNull();
        expect(s.opportunity).toBeNull();
        const view = projectStateForPlayer(s, 'p1', 20);
        expect(view.myPendingDraw).toBeNull();
        expect(view.activeInspections).toEqual([]);
      }

      // B leaves during INITIAL_PEEK while A has live inspection
      {
        let s = createInitialLobbyState('ABCDEF', DEFAULT_GAME_CONFIG);
        for (const p of ['p1', 'p2']) {
          s = apply(s, { type: 'JOIN_LOBBY', playerId: p, nickname: p }, 0, () => 0).state;
          s = apply(s, { type: 'SET_CONNECTED', playerId: p, connected: true }, 0, () => 0).state;
          s = apply(s, { type: 'SET_READY', playerId: p, ready: true }, 0, () => 0).state;
        }
        s = apply(s, { type: 'START_MATCH', playerId: 'p1' }, 0, () => 0).state;
        s = apply(s, { type: 'INSPECT_INITIAL', playerId: 'p1', slotIndex: 0, inspectionId: 'i1' }, 5, () => 0).state;
        s = apply(s, { type: 'LEAVE_ROOM', playerId: 'p2' }, 10, () => 0).state;
        expect(s.phase).toBe('ENDED');
        expect(s.activeInspections).toEqual([]);
        expect(s.peekDeadlineMs).toBeNull();
        expect(projectStateForPlayer(s, 'p1', 10).activeInspections).toEqual([]);
      }
    });
  });
});
