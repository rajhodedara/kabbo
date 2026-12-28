import { describe, it, expect, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createServer as createNetServer } from 'node:net';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { ActionAck, ProjectedGameState } from '@kabbo/shared';

const CLI_ENTRY = resolve(process.cwd(), 'server/src/cli.ts');
const CLIENT_DIST = resolve(process.cwd(), 'client/dist/index.html');
const HAS_PROD_BUILD = existsSync(CLI_ENTRY) && existsSync(CLIENT_DIST);

async function getFreePort(): Promise<number> {
  return new Promise((res, rej) => {
    const s = createNetServer();
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close((err) => (err ? rej(err) : res(port)));
    });
  });
}

function connectSocket(
  baseUrl: string,
  auth: { roomCode: string; playerId: string; sessionToken: string },
) {
  return ioClient(baseUrl, {
    auth,
    transports: ['websocket'],
    reconnection: false,
  });
}

function waitBind(socket: Socket) {
  return new Promise<{ playerId: string; state: ProjectedGameState }>((res, rej) => {
    const onBind = (payload: { playerId: string; state: ProjectedGameState }) => {
      socket.off('connect_error', onErr);
      res(payload);
    };
    const onErr = (err: Error) => {
      socket.off('bind', onBind);
      rej(err);
    };
    socket.once('bind', onBind);
    socket.once('connect_error', onErr);
  });
}

function emitAction(socket: Socket, envelope: unknown) {
  return new Promise<ActionAck>((res) => {
    socket.emit('action', envelope, res);
  });
}

interface SpawnedCli {
  child: ChildProcess;
  port: number;
  base: string;
  logs: string[];
  exitPromise: Promise<number | null>;
}

async function spawnCli(drainGraceMs: number): Promise<SpawnedCli> {
  const port = await getFreePort();
  const base = `http://127.0.0.1:${port}`;
  const logs: string[] = [];

  const child = spawn(process.execPath, ['--import', 'tsx', CLI_ENTRY], {
    env: {
      ...process.env,
      NODE_ENV: 'production',
      PORT: String(port),
      KABBO_BIND: '127.0.0.1',
      KABBO_ALLOWED_ORIGINS: base,
      DRAIN_GRACE_MS: String(drainGraceMs),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const exitPromise = new Promise<number | null>((res) => {
    child.once('exit', (code) => res(code));
  });

  let readyResolve: (() => void) | null = null;
  let readyReject: ((err: Error) => void) | null = null;
  const readyPromise = new Promise<void>((res, rej) => {
    readyResolve = res;
    readyReject = rej;
  });

  const onLine = (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    logs.push(text);
    if (text.includes('"event":"listening"')) {
      readyResolve?.();
    } else if (text.includes('"event":"startup_failed"')) {
      readyReject?.(new Error(`CLI startup failed: ${text}`));
    }
  };
  child.stdout?.on('data', onLine);
  child.stderr?.on('data', onLine);
  child.once('exit', (code) => {
    readyReject?.(new Error(`CLI exited early with code ${code}: ${logs.join('')}`));
  });

  const timeout = setTimeout(() => {
    readyReject?.(new Error(`CLI startup timed out: ${logs.join('')}`));
  }, 8000);
  try {
    await readyPromise;
  } catch (err) {
    // The caller only owns the process after startup succeeds.
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    throw err;
  } finally {
    clearTimeout(timeout);
  }

  return { child, port, base, logs, exitPromise };
}

async function createPlayableRoom(base: string) {
  const host = await (
    await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ nickname: 'Alice' }),
    })
  ).json();
  const guest = await (
    await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ nickname: 'Bob' }),
    })
  ).json();
  const sHost = ioClient(base, {
    auth: host,
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Origin: base },
  });
  const sGuest = ioClient(base, {
    auth: guest,
    transports: ['websocket'],
    reconnection: false,
    extraHeaders: { Origin: base },
  });
  await Promise.all([waitBind(sHost), waitBind(sGuest)]);
  await emitAction(sHost, {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 1,
    action: { type: 'SET_READY', ready: true },
  });
  await emitAction(sGuest, {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 1,
    action: { type: 'SET_READY', ready: true },
  });
  const startAck = await emitAction(sHost, {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 2,
    action: { type: 'START_MATCH' },
  });
  expect(startAck.accepted).toBe(true);
  expect(startAck.matchId).toBe(1);
  return { host, guest, sHost, sGuest };
}

async function waitForDrain(base: string) {
  await expect.poll(async () => {
    const response = await fetch(base + '/ready');
    await response.text();
    return response.status;
  }, { timeout: 2000, interval: 25 }).toBe(503);
}

// Two sequential cold starts (8s each) plus the network checks. Signal tests
// still enforce their own strict elapsed-time assertions after startup.
describe.skipIf(!HAS_PROD_BUILD)('M2 production CLI lifecycle', { timeout: 22000 }, () => {
  const procs: SpawnedCli[] = [];
  const sockets: Socket[] = [];

  afterEach(async () => {
    while (sockets.length > 0) sockets.pop()!.disconnect();
    while (procs.length > 0) {
      const p = procs.pop()!;
      if (p.child.exitCode === null && p.child.signalCode === null) {
        p.child.kill('SIGKILL');
        await p.exitPromise;
      }
    }
  });

  it('starts compiled CLI with explicit loopback origin, serves /health & /ready, invalidates sessions on restart, and serves a fresh room', async () => {
    const first = await spawnCli(3000);
    procs.push(first);

    const h1 = await fetch(`${first.base}/health`);
    expect(h1.status).toBe(200);
    expect(await h1.json()).toEqual({ ok: true });

    const r1 = await fetch(`${first.base}/ready`);
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ ok: true, ready: true });

    const room1 = await createPlayableRoom(first.base);
    sockets.push(room1.sHost, room1.sGuest);
    room1.sHost.disconnect();
    room1.sGuest.disconnect();

    // Terminate disposable child and restart fresh process
    first.child.kill('SIGKILL');
    await first.exitPromise;

    const second = await spawnCli(3000);
    procs.push(second);

    expect((await fetch(`${second.base}/health`)).status).toBe(200);
    expect((await fetch(`${second.base}/ready`)).status).toBe(200);

    // Stale room code & credentials from first process must be rejected after restart
    const staleJoin = await fetch(`${second.base}/api/rooms/${room1.host.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: second.base },
      body: JSON.stringify({ nickname: 'Late' }),
    });
    expect(staleJoin.status).toBe(404);

    const staleSocket = connectSocket(second.base, room1.host);
    sockets.push(staleSocket);
    await expect(waitBind(staleSocket)).rejects.toThrow('UNAUTHORIZED');

    // Fresh room on restarted process is playable
    const room2 = await createPlayableRoom(second.base);
    sockets.push(room2.sHost, room2.sGuest);
    expect(room2.host.roomCode).toBeTruthy();
  });

  // Real POSIX SIGTERM tests run on Linux/CI; skipped on Windows where Node does not deliver SIGTERM to child processes.
  describe.skipIf(process.platform === 'win32')('POSIX SIGTERM graceful drain', () => {
    it('drains active match naturally on SIGTERM, keeps /health 200, flips /ready to 503, allows reconnect, and exits 0', async () => {
      const proc = await spawnCli(5000);
      procs.push(proc);

      const { host, guest, sHost, sGuest } = await createPlayableRoom(proc.base);
      sockets.push(sHost, sGuest);
      sGuest.disconnect();

      const t0 = performance.now();
      proc.child.kill('SIGTERM');

      await waitForDrain(proc.base);

      const health = await fetch(`${proc.base}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ ok: true });

      const ready = await fetch(`${proc.base}/ready`);
      expect(ready.status).toBe(503);
      expect(await ready.json()).toEqual({ ok: false, ready: false, error: 'SHUTTING_DOWN' });

      const createDuringDrain = await fetch(`${proc.base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: proc.base },
        body: JSON.stringify({ nickname: 'Late' }),
      });
      expect(createDuringDrain.status).toBe(503);

      // Authenticated reconnect to active match still works during drain
      const sGuestReconn = ioClient(proc.base, {
        auth: guest,
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { Origin: proc.base },
      });
      sockets.push(sGuestReconn);
      const rebound = await waitBind(sGuestReconn);
      expect(rebound.playerId).toBe(guest.playerId);
      expect(rebound.state.matchId).toBe(1);

      const hostEnded = new Promise<ProjectedGameState>((res) => {
        sHost.on('state', (payload: { state: ProjectedGameState }) => {
          if (payload.state.phase === 'ENDED') res(payload.state);
        });
      });
      sGuestReconn.emit('action', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: 1,
        action: { type: 'LEAVE_ROOM' },
      });
      const endState = await hostEnded;
      expect(endState.results?.winners).toEqual([host.playerId]);

      const code = await proc.exitPromise;
      const elapsed = performance.now() - t0;
      expect(code).toBe(0);
      expect(elapsed).toBeLessThan(4000);
      expect(proc.logs.join('')).toContain('"event":"stopped"');
    });

    it('forces immediate close on repeated SIGTERM well before drain grace budget', async () => {
      const proc = await spawnCli(15_000);
      procs.push(proc);

      const room = await createPlayableRoom(proc.base);
      sockets.push(room.sHost, room.sGuest);

      const t0 = performance.now();
      proc.child.kill('SIGTERM');
      await waitForDrain(proc.base);
      proc.child.kill('SIGTERM');

      const code = await proc.exitPromise;
      const elapsed = performance.now() - t0;
      expect(code).toBe(0);
      expect(elapsed).toBeLessThan(3000);
      expect(proc.logs.join('')).toContain('"event":"stopped"');
    });

    it('force-expires active match after DRAIN_GRACE_MS timeout and exits 0', async () => {
      const proc = await spawnCli(250);
      procs.push(proc);

      const room = await createPlayableRoom(proc.base);
      sockets.push(room.sHost, room.sGuest);

      const t0 = performance.now();
      proc.child.kill('SIGTERM');

      const code = await proc.exitPromise;
      const elapsed = performance.now() - t0;
      expect(code).toBe(0);
      expect(elapsed).toBeGreaterThanOrEqual(200);
      expect(elapsed).toBeLessThan(3000);
      expect(proc.logs.join('')).toContain('"event":"stopped"');
    });
  });
});
