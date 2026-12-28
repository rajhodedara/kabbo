import { spawn, ChildProcess } from 'node:child_process';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import {
  connectColyseusClient,
  connectSocketIOClient,
  createRoomViaHttp,
  UnifiedClient,
} from './clientAdapter.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface HealthSample {
  rssBytes: number;
  heapUsedBytes: number;
  cpuUserMs: number;
  cpuSystemMs: number;
  uptimeMs: number;
  roomsCount: number;
  eventLoopLagP50Ms: number;
  eventLoopLagP95Ms: number;
  eventLoopLagP99Ms: number;
}

interface TrialResult {
  backend: string;
  configName: string;
  trial: number;
  rooms: number;
  playersPerRoom: number;
  durationSec: number;
  jitterMs: number;
  actionsSent: number;
  actionsFailed: number;
  rttP50Ms: number;
  rttP95Ms: number;
  rttP99Ms: number;
  serverRssStartMb: number;
  serverRssEndMb: number;
  serverRssPeakMb: number;
  serverCpuPct: number;
  serverLoopLagP99Ms: number;
  loadGenLoopLagP99Ms: number;
  approxRxBytesPerSec: number;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return Number(sorted[idx].toFixed(2));
}

async function spawnServer(backend: 'socketio' | 'colyseus', port: number): Promise<{ proc: ChildProcess; url: string }> {
  const entry =
    backend === 'socketio' ? 'socketio-proto/src/server.ts' : 'colyseus-proto/src/server.ts';
  const proc = spawn(process.execPath, ['--import', 'tsx', entry], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) return { proc, url };
    } catch {
      // wait
    }
    await sleep(200);
  }
  proc.kill();
  throw new Error(`Timed out waiting for ${backend} server on port ${port}`);
}

async function fetchHealth(url: string): Promise<HealthSample> {
  const res = await fetch(`${url}/health`);
  return (await res.json()) as HealthSample;
}

async function runSingleTrial(opts: {
  backend: 'socketio' | 'colyseus';
  configName: string;
  trial: number;
  roomsCount: number;
  playersPerRoom: number;
  durationSec: number;
  baseLatencyMs: number;
  jitterMs: number;
  port: number;
}): Promise<TrialResult> {
  const { backend, configName, trial, roomsCount, playersPerRoom, durationSec, baseLatencyMs, jitterMs, port } = opts;
  const { proc, url } = await spawnServer(backend, port);
  const genLoop = monitorEventLoopDelay({ resolution: 10 });
  genLoop.enable();

  const connect = backend === 'socketio' ? connectSocketIOClient : connectColyseusClient;
  const rtts: number[] = [];
  let actionsSent = 0;
  let actionsFailed = 0;
  let approxRxBytes = 0;
  const allClients: UnifiedClient[] = [];

  try {
    const roomCfg = {
      preDrawLockMs: 100,
      initialPeekMs: 30000,
      turnTimeoutMs: 30000,
      transferTimeoutMs: 5000,
    };

    const roomClients: UnifiedClient[][] = [];
    for (let r = 0; r < roomsCount; r++) {
      const players = Array.from({ length: playersPerRoom }, (_, idx) => ({
        id: `p${idx + 1}`,
        name: `P${idx + 1}`,
      }));
      const created = await createRoomViaHttp(url, players, 1000 + r, roomCfg);
      const cls = await Promise.all(
        created.players.map((p) => connect(url, created.roomId, p.id, p.token))
      );
      roomClients.push(cls);
      allClients.push(...cls);
    }

    // Start all matches & mark ready
    await Promise.all(
      roomClients.map(async (cls) => {
        await cls[0].sendAction({ type: 'START_MATCH' });
        await Promise.all(cls.map((c) => c.sendAction({ type: 'MARK_READY' })));
        await cls[0].waitForState((s) => s.phase === 'PLAYING', 5000);
      })
    );

    // Clear initial payload buffers before measurement window
    for (const c of allClients) {
      c.rawPayloads.length = 0;
    }

    const startHealth = await fetchHealth(url);
    let peakRss = startHealth.rssBytes;
    const stopAt = Date.now() + durationSec * 1000;

    const healthSampler = setInterval(async () => {
      try {
        const h = await fetchHealth(url);
        if (h.rssBytes > peakRss) peakRss = h.rssBytes;
      } catch {
        // ignore
      }
    }, 2000);

    // Drive realistic Kabbo turn + burst workload across all rooms concurrently
    await Promise.all(
      roomClients.map(async (cls, roomIdx) => {
        let step = 0;
        while (Date.now() < stopAt) {
          const st = cls[0].latestState;
          if (!st) {
            await sleep(50);
            continue;
          }
          if (st.phase === 'ENDED') {
            await cls[0].sendAction({ type: 'REMATCH' }).catch(() => undefined);
            await Promise.all(cls.map((c) => c.sendAction({ type: 'MARK_READY' }).catch(() => undefined)));
            await cls[0].waitForState((s) => s.phase === 'PLAYING', 5000).catch(() => undefined);
            continue;
          }

          if (st.pendingTransfer) {
            const owner = cls.find((c) => c.playerId === st.pendingTransfer!.fromPlayerId);
            const occupiedSlot = st.players
              .find((p) => p.id === st.pendingTransfer!.fromPlayerId)
              ?.slots.find((s) => s.occupied);
            if (owner && occupiedSlot) {
              const t0 = performance.now();
              actionsSent++;
              try {
                await owner.sendAction({ type: 'TRANSFER_CARD', slotIndex: occupiedSlot.slotIndex });
                rtts.push(performance.now() - t0);
              } catch {
                actionsFailed++;
              }
            }
            await sleep(50);
            continue;
          }

          const active = cls.find((c) => c.playerId === st.currentTurnPlayerId);
          if (!active) {
            await sleep(50);
            continue;
          }

          if (baseLatencyMs > 0) {
            const jitter = (Math.random() * 2 - 1) * jitterMs;
            await sleep(Math.max(0, baseLatencyMs + jitter));
          }

          const timedSend = async (client: UnifiedClient, action: Record<string, unknown>) => {
            const t0 = performance.now();
            actionsSent++;
            try {
              const res = await client.sendAction(action);
              rtts.push(performance.now() - t0);
              if (!res.accepted && res.reason !== 'PRE_DRAW_LOCK_ACTIVE') {
                // Only count unexpected failures
              }
              return res;
            } catch {
              actionsFailed++;
              return { accepted: false };
            }
          };

          if (!st.turnActionCompleted && !st.myPendingDraw) {
            await sleep(110); // respect 100ms preDrawLockMs
            await timedSend(active, { type: 'DRAW' });
            await timedSend(active, { type: 'DISCARD_DRAWN' });
            await timedSend(active, { type: 'END_TURN' });

            // Periodically simulate a concurrent burst from another player
            if (step % 4 === 0 && cls.length >= 2) {
              const burster = cls[(roomIdx + step) % cls.length];
              const latest = burster.latestState;
              if (latest?.activeDiscardId) {
                const targetSlot = latest.players.find((p) => p.id === burster.playerId)?.slots.find((s) => s.occupied);
                if (targetSlot) {
                  await timedSend(burster, {
                    type: 'BURST_ATTEMPT',
                    discardId: latest.activeDiscardId,
                    targetPlayerId: burster.playerId,
                    slotIndex: targetSlot.slotIndex,
                  });
                }
              }
            }
            step++;
          } else {
            await sleep(50);
          }

          // Sample & drain rawPayloads periodically to keep client memory bounded during 10-min runs
          for (const c of cls) {
            if (c.rawPayloads.length > 0) {
              approxRxBytes += Buffer.byteLength(JSON.stringify(c.rawPayloads), 'utf8');
              c.rawPayloads.length = 0;
            }
          }
          await sleep(150);
        }
      })
    );

    clearInterval(healthSampler);
    const endHealth = await fetchHealth(url);
    if (endHealth.rssBytes > peakRss) peakRss = endHealth.rssBytes;

    const elapsedMs = Math.max(1, endHealth.uptimeMs - startHealth.uptimeMs);
    const cpuDeltaMs =
      endHealth.cpuUserMs - startHealth.cpuUserMs + (endHealth.cpuSystemMs - startHealth.cpuSystemMs);
    const serverCpuPct = Number(((cpuDeltaMs / elapsedMs) * 100).toFixed(2));

    rtts.sort((a, b) => a - b);
    return {
      backend,
      configName,
      trial,
      rooms: roomsCount,
      playersPerRoom,
      durationSec,
      jitterMs,
      actionsSent,
      actionsFailed,
      rttP50Ms: percentile(rtts, 50),
      rttP95Ms: percentile(rtts, 95),
      rttP99Ms: percentile(rtts, 99),
      serverRssStartMb: Number((startHealth.rssBytes / 1024 / 1024).toFixed(1)),
      serverRssEndMb: Number((endHealth.rssBytes / 1024 / 1024).toFixed(1)),
      serverRssPeakMb: Number((peakRss / 1024 / 1024).toFixed(1)),
      serverCpuPct,
      serverLoopLagP99Ms: endHealth.eventLoopLagP99Ms,
      loadGenLoopLagP99Ms: Number((genLoop.percentile(99) / 1e6).toFixed(3)),
      approxRxBytesPerSec: Math.round(approxRxBytes / durationSec),
    };
  } finally {
    genLoop.disable();
    await Promise.all(allClients.map((c) => c.disconnect().catch(() => undefined)));
    proc.kill();
    await sleep(300);
  }
}

async function main() {
  const modeArg = process.argv.find((a) => a.startsWith('--mode='))?.split('=')[1] ?? 'short';
  const backendArg = process.argv.find((a) => a.startsWith('--backend='))?.split('=')[1] ?? 'both';
  const backends: ('socketio' | 'colyseus')[] =
    backendArg === 'socketio' ? ['socketio'] : backendArg === 'colyseus' ? ['colyseus'] : ['socketio', 'colyseus'];

  const results: TrialResult[] = [];
  let port = 4500;

  if (modeArg === 'short') {
    for (const backend of backends) {
      // 3 trials of 25 rooms x 4 players = 100 CCU
      for (let t = 1; t <= 3; t++) {
        console.log(`Running ${backend} 25x4 baseline trial ${t}/3...`);
        results.push(
          await runSingleTrial({
            backend,
            configName: '25x4_baseline',
            trial: t,
            roomsCount: 25,
            playersPerRoom: 4,
            durationSec: 15,
            baseLatencyMs: 0,
            jitterMs: 0,
            port: port++,
          })
        );
      }
      // 3 trials of 50 rooms x 2 players = 100 CCU
      for (let t = 1; t <= 3; t++) {
        console.log(`Running ${backend} 50x2 baseline trial ${t}/3...`);
        results.push(
          await runSingleTrial({
            backend,
            configName: '50x2_baseline',
            trial: t,
            roomsCount: 50,
            playersPerRoom: 2,
            durationSec: 15,
            baseLatencyMs: 0,
            jitterMs: 0,
            port: port++,
          })
        );
      }
      // 1 trial with artificial latency/jitter (80ms +- 40ms)
      console.log(`Running ${backend} 25x4 jitter (80+-40ms) trial...`);
      results.push(
        await runSingleTrial({
          backend,
          configName: '25x4_jitter',
          trial: 1,
          roomsCount: 25,
          playersPerRoom: 4,
          durationSec: 15,
          baseLatencyMs: 80,
          jitterMs: 40,
          port: port++,
        })
      );
    }
  } else if (modeArg === 'sustained') {
    for (const backend of backends) {
      console.log(`Running ${backend} 10-minute sustained 100-CCU (25x4) test...`);
      results.push(
        await runSingleTrial({
          backend,
          configName: '25x4_sustained_10min',
          trial: 1,
          roomsCount: 25,
          playersPerRoom: 4,
          durationSec: 600,
          baseLatencyMs: 0,
          jitterMs: 0,
          port: port++,
        })
      );
    }
  }

  console.log('\n=== BENCHMARK RESULTS JSON ===');
  console.log(JSON.stringify(results, null, 2));
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
