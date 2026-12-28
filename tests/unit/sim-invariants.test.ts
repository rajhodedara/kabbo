import { describe, it, expect } from 'vitest';
import {
  emptyCoverage,
  emptyIndependentRematchCounts,
  mergeCoverage,
  mergeIndependentRematchCounts,
  reduceRematchCountsFromSteps,
  runSimulation,
  type IndependentRematchCounts,
  type SimStepRecord,
} from '../helpers/simGenerator.js';

function independentReduceFromRawSteps(steps: readonly SimStepRecord[]): IndependentRematchCounts {
  let optInRequests = 0;
  let distinctOptIns = 0;
  let startAttempts = 0;
  const rejections: Record<string, number> = {};
  let genuineRematches = 0;
  let humanOnlyRematches = 0;
  let mixedRematches = 0;
  let matchCompletions = 0;

  let trackedMatchId: number | null = null;
  let seenOptIns = new Set<string>();

  for (const s of steps) {
    if (trackedMatchId !== s.matchIdBefore) {
      trackedMatchId = s.matchIdBefore;
      seenOptIns = new Set<string>();
    }
    if (s.phaseBefore === 'ENDED' && s.command.type === 'OPT_IN_REMATCH') {
      optInRequests++;
      if (s.accepted && !seenOptIns.has(s.command.playerId)) {
        seenOptIns.add(s.command.playerId);
        distinctOptIns++;
      }
    }
    if (s.phaseBefore === 'ENDED' && s.command.type === 'RETURN_TO_LOBBY' && s.accepted) {
      seenOptIns.delete(s.command.playerId);
    }
    if (s.phaseBefore === 'ENDED' && s.command.type === 'START_MATCH') {
      startAttempts++;
      if (
        s.accepted &&
        s.matchIdAfter === s.matchIdBefore + 1 &&
        s.phaseAfter === 'INITIAL_PEEK'
      ) {
        genuineRematches++;
        if (s.activeBotCount > 0) mixedRematches++;
        else humanOnlyRematches++;
      } else if (!s.accepted) {
        rejections[s.reason] = (rejections[s.reason] ?? 0) + 1;
      }
    }
    if (s.phaseBefore !== 'ENDED' && s.phaseAfter === 'ENDED' && s.matchIdAfter >= 2) {
      matchCompletions++;
    }
  }

  return {
    optInRequests,
    distinctOptIns,
    startAttempts,
    rejections,
    genuineRematches,
    humanOnlyRematches,
    mixedRematches,
    matchCompletions,
  };
}

describe('R1 deterministic simulation invariants', () => {
  it('preserves all invariants across 120 seeded runs with independently verified rematch coverage', () => {
    const numRuns = 120;
    let totalCoverage = emptyCoverage();
    let independent = emptyIndependentRematchCounts();
    let hasTwoCompletedMatchesInOneRoom = false;

    for (let seed = 1; seed <= numRuns; seed++) {
      const result = runSimulation(seed, 120);
      if (result.failure) {
        throw new Error(
          `Seed ${result.failure.seed} failed invariant ${result.failure.invariant} at step ${result.failure.stepIndex} (${result.failure.command.type}, phase=${result.failure.phase}, match=${result.failure.matchId}): ${result.failure.message}`,
        );
      }
      totalCoverage = mergeCoverage(totalCoverage, result.coverage);

      const raw = independentReduceFromRawSteps(result.steps);
      expect(result.coverage.rematches).toBe(raw.genuineRematches);
      expect(result.coverage.rematchOptInRequests).toBe(raw.optInRequests);
      expect(result.coverage.rematchDistinctOptIns).toBe(raw.distinctOptIns);
      expect(result.coverage.rematchStartAttempts).toBe(raw.startAttempts);
      expect(result.coverage.rematchRejections).toEqual(raw.rejections);
      expect(result.coverage.humanOnlyRematches).toBe(raw.humanOnlyRematches);
      expect(result.coverage.mixedRematches).toBe(raw.mixedRematches);
      expect(result.coverage.rematchMatchCompletions).toBe(raw.matchCompletions);

      if (raw.matchCompletions >= 1) {
        hasTwoCompletedMatchesInOneRoom = true;
      }
      independent = mergeIndependentRematchCounts(independent, raw);
    }

    // Non-vacuous coverage assertions
    expect(totalCoverage.starts).toBeGreaterThanOrEqual(numRuns);
    expect(totalCoverage.draws).toBeGreaterThan(200);
    expect(totalCoverage.discards).toBeGreaterThan(20);
    expect(totalCoverage.exchanges).toBeGreaterThan(20);
    expect(totalCoverage.powers).toBeGreaterThan(20);
    expect(totalCoverage.bursts).toBeGreaterThan(20);
    expect(totalCoverage.transfers).toBeGreaterThan(0);
    expect(totalCoverage.disconnects).toBeGreaterThan(0);
    expect(totalCoverage.kabboCalls).toBeGreaterThan(10);
    expect(totalCoverage.ended).toBeGreaterThan(10);
    expect(totalCoverage.botsUsed).toBeGreaterThan(5);
    expect(totalCoverage.rejections).toBeGreaterThan(20);
    expect(totalCoverage.staleRejections).toBeGreaterThan(20);

    // Genuine rematch coverage proven independently from raw step records
    expect(independent.genuineRematches).toBeGreaterThan(5);
    expect(totalCoverage.rematches).toBe(independent.genuineRematches);
    expect(independent.humanOnlyRematches).toBeGreaterThan(0);
    expect(independent.mixedRematches).toBeGreaterThan(0);
    expect(independent.matchCompletions).toBeGreaterThan(0);
    expect(hasTwoCompletedMatchesInOneRoom).toBe(true);
  });

  it('counts opt-in-only, duplicate opt-in, and rejected/non-advancing starts as zero rematches', () => {
    const fakeSteps: SimStepRecord[] = [
      {
        index: 0,
        at: 1000,
        command: { type: 'OPT_IN_REMATCH', playerId: 'p1' },
        accepted: true,
        reason: 'OK',
        matchIdBefore: 1,
        matchIdAfter: 1,
        revBefore: 10,
        revAfter: 11,
        phaseBefore: 'ENDED',
        phaseAfter: 'ENDED',
        activeBotCount: 0,
      },
      {
        index: 1,
        at: 1100,
        command: { type: 'OPT_IN_REMATCH', playerId: 'p1' },
        accepted: true,
        reason: 'OK',
        matchIdBefore: 1,
        matchIdAfter: 1,
        revBefore: 11,
        revAfter: 11,
        phaseBefore: 'ENDED',
        phaseAfter: 'ENDED',
        activeBotCount: 0,
      },
      {
        index: 2,
        at: 1200,
        command: { type: 'START_MATCH', playerId: 'p1' },
        accepted: false,
        reason: 'MIN_PLAYERS_REQUIRED',
        matchIdBefore: 1,
        matchIdAfter: 1,
        revBefore: 11,
        revAfter: 11,
        phaseBefore: 'ENDED',
        phaseAfter: 'ENDED',
        activeBotCount: 0,
      },
      {
        index: 3,
        at: 1300,
        command: { type: 'START_MATCH', playerId: 'p1', botCount: 1 },
        accepted: false,
        reason: 'INVALID_PHASE',
        matchIdBefore: 1,
        matchIdAfter: 1,
        revBefore: 11,
        revAfter: 11,
        phaseBefore: 'ENDED',
        phaseAfter: 'ENDED',
        activeBotCount: 0,
      },
      {
        // Hypothetical accepted START_MATCH that failed to advance matchId
        index: 4,
        at: 1400,
        command: { type: 'START_MATCH', playerId: 'p1' },
        accepted: true,
        reason: 'OK',
        matchIdBefore: 1,
        matchIdAfter: 1,
        revBefore: 11,
        revAfter: 12,
        phaseBefore: 'ENDED',
        phaseAfter: 'INITIAL_PEEK',
        activeBotCount: 0,
      },
    ];

    const reduced = reduceRematchCountsFromSteps(fakeSteps);
    expect(reduced.optInRequests).toBe(2);
    expect(reduced.distinctOptIns).toBe(1);
    expect(reduced.startAttempts).toBe(3);
    expect(reduced.genuineRematches).toBe(0);
    expect(reduced.humanOnlyRematches).toBe(0);
    expect(reduced.mixedRematches).toBe(0);
    expect(reduced.matchCompletions).toBe(0);
    expect(reduced.rejections).toEqual({
      MIN_PLAYERS_REQUIRED: 1,
      INVALID_PHASE: 1,
    });
  });

  it('is strictly deterministic for the same seed', () => {
    const a = runSimulation(42, 80);
    const b = runSimulation(42, 80);
    expect(a.failure).toBeNull();
    expect(b.failure).toBeNull();
    expect(a.coverage).toEqual(b.coverage);
    expect(a.steps).toEqual(b.steps);
    expect(a.finalPhase).toBe(b.finalPhase);
    expect(a.finalMatchId).toBe(b.finalMatchId);
  });
});
