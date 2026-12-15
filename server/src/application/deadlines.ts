import type { InternalGameState } from '../domain/model.js';

export function getEarliestDeadline(state: InternalGameState): number | null {
  let earliest: number | null = null;
  const consider = (ts: number | null | undefined) => {
    if (ts === null || ts === undefined) return;
    if (earliest === null || ts < earliest) earliest = ts;
  };

  consider(state.peekDeadlineMs);
  consider(state.turnDeadlineMs);
  consider(state.postActionDeadlineMs);
  consider(state.finalBurstDeadlineMs);
  for (const insp of state.activeInspections) {
    consider(insp.expiresAtMs);
  }
  return earliest;
}
