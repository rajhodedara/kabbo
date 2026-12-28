import { describe, expect, it } from 'vitest';
import { TrialMetrics, percentiles, summarizeActiveWindow } from '../load/metrics.js';

const progressing = { turns: 5, completedMatches: 2, rematches: 1, replacements: 1 };
const ack = {
  requestId: 'request', matchId: 1, stateRevision: 2, accepted: true, reason: 'OK',
} as const;

describe('load trial accounting', () => {
  it('fails a three-send trial with an unexpected rejection and missing acknowledgment', () => {
    const metrics = new TrialMetrics();
    metrics.sent = 3;
    metrics.recordAck(ack, ack, 153);
    metrics.recordAck({ ...ack, accepted: false, reason: 'NOT_READY' }, ack, 160);
    metrics.timeouts++;
    expect(metrics.report([progressing], 1)).toMatchObject({
      sent: 3, accepted: 1, unexpectedRejections: 1, timeouts: 1, passed: false,
    });
  });

  it('separates gameplay penalties, deliberate rejection, transport failure and duplicate acks', () => {
    const metrics = new TrialMetrics();
    metrics.sent = 4;
    metrics.recordAck({ ...ack, reason: 'MISMATCH', penaltyDealt: true }, { ...ack, burst: true }, 151);
    metrics.recordAck({ ...ack, accepted: false, reason: 'STALE_MATCH' }, { ...ack, rejection: 'STALE_MATCH' }, 150);
    metrics.recordAck({ ...ack, duplicate: true }, ack, 155);
    metrics.transportFailures++;
    expect(metrics.report([progressing], 1)).toMatchObject({
      acceptedPenalties: 1, expectedRejections: 1, unexpectedAcks: 1, transportFailures: 1, passed: false,
    });
  });

  it('counts both delay legs and fails a stalled room despite good aggregate latency', () => {
    const metrics = new TrialMetrics();
    const outbound = 70;
    const inbound = 80;
    metrics.sent++;
    metrics.recordAck(ack, ack, outbound + 2 + inbound);
    metrics.visible.add(outbound + 1 + inbound);
    const report = metrics.report([progressing, { ...progressing, turns: 0 }], 1);
    expect(report).toMatchObject({
      ackMs: { p50: 152, p95: 152, p99: 152 },
      visibleMs: { p50: 151, p95: 151, p99: 151 },
      stalledRooms: 1, passed: false,
    });
    expect(metrics.report([progressing], 1).passed).toBe(true);
    expect(percentiles([[1, 95], [49, 4], [51, 1]])).toEqual({ count: 100, p50: 1, p95: 1, p99: 49 });
  });

  it('rejects an interrupted measurement window even when its cleanup sample is healthy', () => {
    const sample = (elapsedMs: number, connections = 100) => ({ elapsedMs, server: { connections } });
    expect(summarizeActiveWindow([sample(2, 0), sample(10_010), sample(20_025), sample(30_040)], 40_000))
      .toEqual({ sampleCount: 4, maxGapMs: 10_015, minConnections: 100, peakConnections: 100, continuous: true });
    expect(summarizeActiveWindow([sample(2, 0), sample(10_010), sample(400_000, 0)], 60_000))
      .toMatchObject({ maxGapMs: 49_990, continuous: false });
  });
});
