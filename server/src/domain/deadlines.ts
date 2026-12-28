import type { InternalGameState } from './model.js';

/**
 * Pure domain policy selecting the earliest actionable deadline for both
 * settlement (`kabboEngine.ts`) and wake scheduling (`roomController.ts`).
 */
export function getEarliestDeadline(state: InternalGameState): number | null {
  let earliest: number | null = null;
  const consider = (ts: number | null | undefined) => {
    if (ts === null || ts === undefined) return;
    if (earliest === null || ts < earliest) earliest = ts;
  };

  if (state.phase === 'INITIAL_PEEK') {
    consider(state.peekDeadlineMs);
  }
  if (state.pendingTransfer) {
    consider(state.pendingTransfer.deadlineMs);
  } else if (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') {
    consider(state.turnDeadlineMs);
    consider(state.postActionDeadlineMs);
  }
  if (state.phase === 'FINAL_BURST_WAIT') {
    consider(state.finalBurstDeadlineMs);
  }
  for (const insp of state.activeInspections) {
    consider(insp.expiresAtMs);
  }
  for (const p of state.players) {
    if (!p.abandoned) consider(p.graceDeadlineMs);
  }
  return earliest;
}
