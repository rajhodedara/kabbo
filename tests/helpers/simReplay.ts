/**
 * Deterministic synthetic simulation & replay CLI (no network, no production state).
 *
 * Usage:
 *   npx.cmd tsx tests/helpers/simReplay.ts --cases 600 --steps 120
 *   npx.cmd tsx tests/helpers/simReplay.ts --seed 42 --steps 120
 *   npx.cmd tsx tests/helpers/simReplay.ts --seed 42 --steps 120 --json
 *
 * Optional flags:
 *   --start-seed <n>  First seed for --cases batch (default: 1)
 *   --steps <n>       Max commands per seed (default: 120)
 *   --json            Print compact JSON summary
 */
import { isDeepStrictEqual } from 'node:util';
import {
  emptyCoverage,
  emptyIndependentRematchCounts,
  mergeCoverage,
  mergeIndependentRematchCounts,
  reduceRematchCountsFromSteps,
  runSimulation,
  type SimFailure,
} from './simGenerator.js';

interface ReplayArgs {
  seed: number | null;
  startSeed: number;
  cases: number;
  steps: number;
  json: boolean;
}

function parseIntFlag(args: string[], flag: string, fallback: number): number {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return fallback;
  const val = Number.parseInt(args[idx + 1]!, 10);
  if (!Number.isFinite(val) || val < 1) {
    throw new Error(`Invalid value for ${flag}: ${args[idx + 1]}`);
  }
  return val;
}

function parseArgs(argv: string[]): ReplayArgs {
  const seedIdx = argv.indexOf('--seed');
  const seed = seedIdx !== -1 && seedIdx + 1 < argv.length ? parseIntFlag(argv, '--seed', 1) : null;
  const startSeed = parseIntFlag(argv, '--start-seed', 1);
  const cases = seed !== null ? 1 : parseIntFlag(argv, '--cases', 500);
  const steps = parseIntFlag(argv, '--steps', 120);
  const json = argv.includes('--json');
  return { seed, startSeed, cases, steps, json };
}

function formatFailure(f: SimFailure): string {
  return `FAIL seed=${f.seed} step=${f.stepIndex} invariant=${f.invariant} matchId=${f.matchId} phase=${f.phase} cmd=${f.command.type}: ${f.message}`;
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = Date.now();
  let totalSteps = 0;
  let totalCoverage = emptyCoverage();
  let independentRematch = emptyIndependentRematchCounts();
  let failure: SimFailure | null = null;
  let failureTimestamp: number | null = null;
  let finalPhase = 'LOBBY';
  let finalMatchId = 0;
  let executedCases = 0;
  let coverageMismatch: string | null = null;

  const firstSeed = args.seed !== null ? args.seed : args.startSeed;
  const lastSeed = firstSeed + args.cases - 1;

  for (let s = firstSeed; s <= lastSeed; s++) {
    executedCases++;
    const res = runSimulation(s, args.steps);
    totalSteps += res.steps.length;
    totalCoverage = mergeCoverage(totalCoverage, res.coverage);
    const raw = reduceRematchCountsFromSteps(res.steps);
    independentRematch = mergeIndependentRematchCounts(independentRematch, raw);
    finalPhase = res.finalPhase;
    finalMatchId = res.finalMatchId;
    if (res.failure) {
      failure = res.failure;
      failureTimestamp = res.steps[res.failure.stepIndex]?.at ?? null;
      break;
    }
    if (
      res.coverage.rematches !== raw.genuineRematches ||
      res.coverage.rematchOptInRequests !== raw.optInRequests ||
      res.coverage.rematchDistinctOptIns !== raw.distinctOptIns ||
      res.coverage.rematchStartAttempts !== raw.startAttempts ||
      !isDeepStrictEqual(res.coverage.rematchRejections, raw.rejections) ||
      res.coverage.humanOnlyRematches !== raw.humanOnlyRematches ||
      res.coverage.mixedRematches !== raw.mixedRematches ||
      res.coverage.rematchMatchCompletions !== raw.matchCompletions
    ) {
      coverageMismatch = `Seed ${s} rematch coverage mismatch: generator=${JSON.stringify({
        rematches: res.coverage.rematches,
        optInRequests: res.coverage.rematchOptInRequests,
        distinctOptIns: res.coverage.rematchDistinctOptIns,
        startAttempts: res.coverage.rematchStartAttempts,
        rejections: res.coverage.rematchRejections,
        humanOnlyRematches: res.coverage.humanOnlyRematches,
        mixedRematches: res.coverage.mixedRematches,
        matchCompletions: res.coverage.rematchMatchCompletions,
      })} independent=${JSON.stringify(raw)}`;
      break;
    }
  }

  const durationMs = Date.now() - startedAt;
  const ok = failure === null && coverageMismatch === null;

  if (args.json) {
    console.log(
      JSON.stringify(
        {
          ok,
          mode: args.seed !== null ? 'seed' : 'batch',
          firstSeed,
          executedCases,
          stepsPerCase: args.steps,
          totalSteps,
          durationMs,
          ...(args.seed !== null ? { finalPhase, finalMatchId } : {}),
          coverage: totalCoverage,
          independentRematch,
          ...(coverageMismatch ? { coverageMismatch } : {}),
          ...(failure ? { failure, failureTimestamp } : {}),
        },
        null,
        2,
      ),
    );
  } else if (coverageMismatch) {
    console.error(`FAIL ${coverageMismatch}`);
  } else if (failure) {
    console.error(formatFailure(failure));
    if (failureTimestamp !== null) {
      console.error(`at=${failureTimestamp}ms command=${JSON.stringify(failure.command)}`);
    }
    console.error(`executedCases=${executedCases} totalSteps=${totalSteps} durationMs=${durationMs}`);
  } else if (args.seed !== null) {
    console.log(
      `PASS seed=${args.seed} steps=${totalSteps} finalMatchId=${finalMatchId} finalPhase=${finalPhase} durationMs=${durationMs}`,
    );
    console.log(`coverage=${JSON.stringify(totalCoverage)}`);
    console.log(`independentRematch=${JSON.stringify(independentRematch)}`);
  } else {
    console.log(
      `PASS cases=${executedCases} seeds=${firstSeed}..${lastSeed} stepsPerCase=${args.steps} totalSteps=${totalSteps} durationMs=${durationMs}`,
    );
    console.log(`coverage=${JSON.stringify(totalCoverage)}`);
    console.log(`independentRematch=${JSON.stringify(independentRematch)}`);
  }

  if (!ok) {
    process.exitCode = 1;
  }
}

main();
