import type { InternalGameState } from '../domain/model.js';

export function getEarliestDeadline(state: InternalGameState): number | null {
  let earliest: number | null = null;
  const consider = (ts: number | null) => {
    if (ts === null) return;
    if (earliest === null || ts < earliest) earliest = ts;
  };

  consider(state.peekDeadlineMs);
  consider(state.turnDeadlineMs);
  for (const insp of state.activeInspections) {
    consider(insp.expiresAtMs);
  }
  return earliest;
}
