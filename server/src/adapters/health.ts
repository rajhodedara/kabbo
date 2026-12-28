import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { ActionAck, ReasonCode } from '@kabbo/shared';

export function createHealthMonitor() {
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const started = performance.now();
  const cpu = process.cpuUsage();
  // Fixed buckets keep the memory cost independent of trial length.
  const queueWaitHistogram = Array<number>(502).fill(0);
  const rejectedByReason: Partial<Record<ReasonCode, number>> = {};
  let accepted = 0;
  let duplicates = 0;
  let penalties = 0;
  return {
    recordOutcome(result: Pick<ActionAck, 'accepted' | 'reason' | 'duplicate' | 'penaltyDealt'>) {
      if (result.duplicate) {
        duplicates++;
      } else if (!result.accepted) {
        rejectedByReason[result.reason] = (rejectedByReason[result.reason] ?? 0) + 1;
      } else {
        accepted++;
        if (result.penaltyDealt) penalties++;
      }
    },
    recordQueueWait(ms: number) {
      const bucket = Math.min(Math.ceil(ms), 501);
      queueWaitHistogram[bucket]!++;
    },
    sample() {
      return {
        uptimeMs: performance.now() - started,
        cpu: process.cpuUsage(cpu),
        memory: process.memoryUsage(),
        maxRssBytes: process.resourceUsage().maxRSS * 1024,
        loopP99Ms: loop.percentile(99) / 1e6,
        queueWaitHistogram: [...queueWaitHistogram],
        actions: { accepted, duplicates, penalties, rejectedByReason: { ...rejectedByReason } },
      };
    },
    close: () => loop.disable(),
  };
}
