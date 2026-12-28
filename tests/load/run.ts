import { monitorEventLoopDelay } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { percentiles, SAMPLE_INTERVAL_MS, summarizeActiveWindow } from './metrics.js';
import { Workload } from './workload.js';

interface Sample {
  loadMode: boolean;
  uptimeMs: number;
  memory: NodeJS.MemoryUsage;
  maxRssBytes: number;
  cpu: NodeJS.CpuUsage;
  loopP99Ms: number;
  invariantFailures: number;
  rooms: number;
  sessions: number;
  timers: number;
  queuedActions: number;
  queuedTasks: number;
  connections: number;
  transports: number;
  actionLimiterSeats: number;
  syncLimiterSeats: number;
  queueWaitHistogram: number[];
}

interface Observation {
  elapsedMs: number;
  server: Omit<Sample, 'queueWaitHistogram'>;
  generator: { memory: NodeJS.MemoryUsage; cpu: NodeJS.CpuUsage; loopP99Ms: number };
  bytes: ReturnType<Workload['bytes']>;
}

const resources = ['rooms', 'sessions', 'timers', 'queuedActions', 'queuedTasks', 'connections', 'transports',
  'actionLimiterSeats', 'syncLimiterSeats'] as const;

async function run() {
  const target = process.env.KABBO_LOAD_URL;
  const token = process.env.KABBO_OPERATOR_TOKEN;
  if (!target || !token) throw new Error('Set KABBO_LOAD_URL and KABBO_OPERATOR_TOKEN for the isolated test instance');
  const url = new URL(target);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if ((!local && url.protocol !== 'https:') || url.username || url.password ||
    url.pathname !== '/' || url.search || url.hash || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Use the isolated instance origin. Remote targets require HTTPS');
  }
  const { values } = parseArgs({ options: {
    rooms: { type: 'string' }, players: { type: 'string' }, minutes: { type: 'string' },
    rttMs: { type: 'string' }, jitterMs: { type: 'string' }, churn: { type: 'boolean' },
    rssLimitMiB: { type: 'string' },
  } });
  function number(key: 'rooms' | 'players' | 'minutes' | 'rttMs' | 'jitterMs', min: number, max: number) {
    const raw = values[key];
    const value = raw === undefined ? (min === 0 ? 0 : NaN) : Number(raw);
    if (!Number.isFinite(value) || value < min || value > max ||
      (key !== 'minutes' && !Number.isInteger(value))) throw new Error('Invalid --' + key);
    return value;
  }
  const rooms = number('rooms', 1, 50);
  const players = number('players', 2, 6);
  if (rooms * players > 100) throw new Error('Limit this release trial to 100 simultaneous guests');
  const minutes = number('minutes', 0.1, 720);
  const rttMs = number('rttMs', 0, 1000);
  const jitterMs = number('jitterMs', 0, 500);
  const { churn = false } = values;
  const rssLimitMiB = values.rssLimitMiB === undefined ? undefined : Number(values.rssLimitMiB);
  if (rssLimitMiB !== undefined && (!Number.isFinite(rssLimitMiB) || rssLimitMiB <= 0)) {
    throw new Error('Invalid --rssLimitMiB');
  }

  async function sample(): Promise<Sample> {
    const response = await fetch(new URL('/ops/metrics', url), {
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + token },
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Operator metrics status ' + response.status);
    const data = await response.json() as Sample;
    if (data.loadMode !== true || !Array.isArray(data.queueWaitHistogram) ||
      !Number.isFinite(data.maxRssBytes)) {
      throw new Error('Target did not confirm isolated load mode');
    }
    return data;
  }

  const baseline = await sample();
  if (resources.some(key => baseline[key] !== 0) || baseline.invariantFailures !== 0) {
    throw new Error('Trial requires an empty, healthy instance at baseline');
  }
  const generatorLoop = monitorEventLoopDelay({ resolution: 20 });
  generatorLoop.enable();
  const started = performance.now();
  const until = started + minutes * 60_000;
  const workload = new Workload(url, rttMs, jitterMs);
  const errors: string[] = [];
  const samples: Observation[] = [];
  let last = baseline;
  let active = true;
  let peakRssBytes = Math.max(baseline.memory.rss, baseline.maxRssBytes);
  let lastUpdate = started;
  const sampling = new AbortController();
  async function collect() {
    const { queueWaitHistogram: _histogram, ...server } = await sample();
    peakRssBytes = Math.max(peakRssBytes, server.memory.rss, server.maxRssBytes);
    samples.push({
      elapsedMs: Math.round(performance.now() - started), server,
      generator: { memory: process.memoryUsage(), cpu: process.cpuUsage(), loopP99Ms: generatorLoop.percentile(99) / 1e6 },
      bytes: workload.bytes(),
    });
    if (performance.now() - lastUpdate >= 60_000) {
      lastUpdate = performance.now();
      console.error(JSON.stringify({
        seconds: Math.round((lastUpdate - started) / 1000), rooms: server.rooms,
        connections: server.connections, sent: workload.metrics.sent,
      }));
    }
  }
  const sampler = (async () => {
    while (active) {
      try { await collect(); }
      catch { errors.push('Operator sample failed'); }
      await sleep(SAMPLE_INTERVAL_MS, undefined, { signal: sampling.signal }).catch(() => {});
    }
  })();

  await Promise.all(Array.from({ length: rooms }, async (_, room) => {
    await sleep(room * 35);
    try {
      do {
        // Finish multiple full matches before rotating a room. Disconnected
        // rooms expire through the ordinary reconnect deadline.
        await workload.runRoom(players, until, churn ? 2 + room % 3 : Infinity);
      } while (churn && performance.now() < until);
    } catch (error) {
      errors.push('Room lane ' + (room + 1) + ' failed: ' + (error as Error).message);
    }
  }));

  try {
    // Collect the cleanup floor using unchanged production reconnect timers.
    const cleanupDeadline = performance.now() + 110_000;
    do {
      last = await sample();
      if (resources.every(key => last[key] === baseline[key])) break;
      await sleep(1000);
    } while (performance.now() < cleanupDeadline);
    await collect();
  } catch {
    errors.push('Cleanup sample failed');
  } finally {
    active = false;
    sampling.abort();
    await sampler;
    generatorLoop.disable();
  }

  const queueMs = percentiles(last.queueWaitHistogram.map((n, ms) =>
    [ms, Math.max(0, n - (baseline.queueWaitHistogram[ms] ?? 0))] as const));
  const returnedToBaseline = resources.every(key => last[key] === baseline[key]);
  peakRssBytes = Math.max(peakRssBytes, last.maxRssBytes);
  const actionReport = workload.metrics.report(workload.progress, minutes >= 2 ? 1 : 0);
  const requiredWorkload = ['START_MATCH', 'CALL_KABBO', 'USE_POWER', 'BURST_ATTEMPT',
    'TRANSFER_CARD', 'OPT_IN_REMATCH'] as const;
  const missingWorkload = minutes >= 2 ? requiredWorkload.filter(action => !workload.coverage[action]) : [];
  const hostRssFraction = rssLimitMiB === undefined ? null : peakRssBytes / (rssLimitMiB * 1024 ** 2);
  const activeWindow = summarizeActiveWindow(samples, minutes * 60_000);
  if (!activeWindow.continuous) errors.push('Active measurement interrupted by a sample gap');
  if (churn && minutes >= 2 && workload.progress.length <= rooms) errors.push('No completed room churn');
  const passed = errors.length === 0 && actionReport.passed && returnedToBaseline &&
    last.invariantFailures === baseline.invariantFailures && missingWorkload.length === 0 &&
    (hostRssFraction === null || hostRssFraction < 0.8) &&
    queueMs.p99 != null && queueMs.p99 < 50 &&
    (rttMs !== 150 || (actionReport.ackMs.p95 != null && actionReport.ackMs.p95 < 300));
  console.log(JSON.stringify({
    config: { rooms, players, minutes, rttMs, jitterMs, churn, rssLimitMiB },
    node: process.version, ...actionReport, passed, queueMs, errors, missingWorkload,
    coverage: workload.coverage, activeWindow,
    perRoom: workload.progress, bytes: workload.bytes(), returnedToBaseline,
    invariantFailures: last.invariantFailures, peakRssBytes, hostRssFraction, samples,
  }, null, 2));
  if (!passed) process.exitCode = 1;
}
run().catch(error => {
  console.error(error instanceof Error ? error.message : 'Load trial failed');
  process.exitCode = 1;
});
