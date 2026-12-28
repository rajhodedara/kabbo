import type { ActionAck, ReasonCode } from '@kabbo/shared';

export class Histogram {
  private readonly bins = new Map<number, number>();

  add(ms: number): void {
    const bucket = Math.ceil(ms);
    this.bins.set(bucket, (this.bins.get(bucket) ?? 0) + 1);
  }

  summary() {
    return percentiles([...this.bins].sort(([a], [b]) => a - b));
  }
}

export function percentiles(bins: ReadonlyArray<readonly [number, number]>) {
  const count = bins.reduce((sum, [, n]) => sum + n, 0);
  function at(p: number) {
    if (count === 0) return null;
    let cumulative = 0;
    for (const [value, n] of bins) {
      cumulative += n;
      if (cumulative >= Math.ceil(count * p)) return value;
    }
    return null;
  }
  return { count, p50: at(0.5), p95: at(0.95), p99: at(0.99) };
}

export const SAMPLE_INTERVAL_MS = 10_000;

export function summarizeActiveWindow(
  samples: ReadonlyArray<{ elapsedMs: number; server: { connections: number } }>,
  durationMs: number,
) {
  let previous = 0;
  let maxGapMs = 0;
  let minConnections: number | null = null;
  let peakConnections = 0;
  let sampleCount = 0;
  for (const { elapsedMs, server } of samples) {
    if (elapsedMs >= durationMs) break;
    maxGapMs = Math.max(maxGapMs, elapsedMs - previous);
    previous = elapsedMs;
    sampleCount++;
    if (elapsedMs >= SAMPLE_INTERVAL_MS) {
      minConnections = Math.min(minConnections ?? server.connections, server.connections);
      peakConnections = Math.max(peakConnections, server.connections);
    }
  }
  maxGapMs = Math.max(maxGapMs, durationMs - previous);
  return {
    sampleCount, maxGapMs, minConnections, peakConnections,
    continuous: maxGapMs <= 3 * SAMPLE_INTERVAL_MS,
  };
}

export class TrialMetrics {
  sent = 0;
  accepted = 0;
  acceptedPenalties = 0;
  expectedRejections = 0;
  unexpectedRejections = 0;
  unexpectedAcks = 0;
  transportFailures = 0;
  timeouts = 0;
  missingVisible = 0;
  readonly ack = new Histogram();
  readonly visible = new Histogram();

  recordAck(
    ack: ActionAck,
    expected: { requestId: string; matchId: number; rejection?: ReasonCode; burst?: boolean },
    elapsedMs: number,
  ): boolean {
    this.ack.add(elapsedMs);
    if (!ack || ack.requestId !== expected.requestId || ack.matchId !== expected.matchId ||
      ack.duplicate || !Number.isSafeInteger(ack.stateRevision) || ack.stateRevision < 0 ||
      typeof ack.accepted !== 'boolean') {
      this.unexpectedAcks++;
      return false;
    }
    if (!ack.accepted) {
      if (expected.rejection && ack.reason === expected.rejection) {
        this.expectedRejections++;
        return true;
      }
      this.unexpectedRejections++;
      return false;
    }
    if (expected.rejection) {
      this.unexpectedAcks++;
      return false;
    }
    if (ack.reason === 'OK' && ack.penaltyDealt === undefined) this.accepted++;
    else if (expected.burst && (ack.reason === 'MISMATCH' || ack.reason === 'LATE') &&
      typeof ack.penaltyDealt === 'boolean') this.acceptedPenalties++;
    else {
      this.unexpectedAcks++;
      return false;
    }
    return true;
  }

  report(rooms: RoomProgress[], minRematches: number) {
    const stalledRooms = rooms.filter(room => room.turns === 0 || room.rematches < minRematches);
    const accounted = this.accepted + this.acceptedPenalties + this.expectedRejections +
      this.unexpectedRejections + this.unexpectedAcks + this.transportFailures + this.timeouts;
    const passed = this.sent > 0 && this.sent === accounted && stalledRooms.length === 0 &&
      this.unexpectedRejections + this.unexpectedAcks + this.transportFailures +
      this.timeouts + this.missingVisible === 0;
    return {
      sent: this.sent,
      accepted: this.accepted,
      acceptedPenalties: this.acceptedPenalties,
      expectedRejections: this.expectedRejections,
      unexpectedRejections: this.unexpectedRejections,
      unexpectedAcks: this.unexpectedAcks,
      transportFailures: this.transportFailures,
      timeouts: this.timeouts,
      missingVisible: this.missingVisible,
      stalledRooms: stalledRooms.length,
      ackMs: this.ack.summary(),
      visibleMs: this.visible.summary(),
      passed,
    };
  }
}

export interface RoomProgress {
  turns: number;
  completedMatches: number;
  rematches: number;
  replacements: number;
}
