import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

export function createHealthMonitor() {
  const loop = monitorEventLoopDelay({ resolution: 20 });
  loop.enable();
  const started = performance.now();
  const cpu = process.cpuUsage();
  // Fixed buckets keep the memory cost independent of trial length.
  const queueWaitHistogram = Array<number>(502).fill(0);
  return {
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
      };
    },
    close: () => loop.disable(),
  };
}
