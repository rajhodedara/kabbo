import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { RoomManager } from '../../server/src/application/roomManager.js';
import { startKabboServer } from '../../server/src/index.js';

function makeRoomManager() {
  return new RoomManager({
    onEmitState: () => {},
    onKickSocket: () => {},
  });
}

async function startActiveMatch(rm: RoomManager) {
  const host = await rm.createRoom('Alice');
  const guestRes = await rm.joinRoom(host.roomCode, 'Bob');
  if (!guestRes.ok) throw new Error('join failed');
  const guest = guestRes.session;
  const ctrl = rm.authenticate(host.roomCode, host.token)!.entry.controller;
  await ctrl.bindSocket(host.playerId, 's1');
  await ctrl.bindSocket(guest.playerId, 's2');
  await ctrl.enqueueAction('s1', {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 1,
    action: { type: 'SET_READY', ready: true },
  });
  await ctrl.enqueueAction('s2', {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 1,
    action: { type: 'SET_READY', ready: true },
  });
  await ctrl.enqueueAction('s1', {
    requestId: randomUUID(),
    matchId: 0,
    actionSeq: 2,
    action: { type: 'START_MATCH' },
  });
  return { host, guest, ctrl };
}

describe('R4 bounded production drain', () => {
  const servers: Array<Awaited<ReturnType<typeof startKabboServer>>> = [];

  afterEach(async () => {
    while (servers.length > 0) {
      await servers.pop()!.close();
    }
  });

  it('distinguishes active matches from idle lobbies and drains immediately when none are active', async () => {
    const rm = makeRoomManager();
    const lobby = await rm.createRoom('Idle');
    expect(rm.activeRoomCount()).toBe(0);
    expect(rm.idleRoomCount()).toBe(1);
    expect(rm.isDraining()).toBe(false);

    const start = performance.now();
    const res = await rm.drainAndStop(5000);
    const elapsed = performance.now() - start;

    expect(res).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(elapsed).toBeLessThan(200);
    expect(rm.isDraining()).toBe(true);
    expect(rm.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
    expect(rm.authenticate(lobby.roomCode, lobby.token)).toBeNull();
  });

  it('waits for an active match to finish naturally and cleans up timers', async () => {
    const rm = makeRoomManager();
    await rm.createRoom('IdleLobby');
    const { ctrl } = await startActiveMatch(rm);

    expect(rm.activeRoomCount()).toBe(1);
    expect(rm.idleRoomCount()).toBe(1);

    const start = performance.now();
    const drainPromise = rm.drainAndStop(2000);
    expect(rm.isDraining()).toBe(true);

    // Rejects new rooms during drain
    await expect(rm.createRoom('Late')).rejects.toThrow('SERVER_STOPPING');

    // End the active match after a short delay by abandoning p2
    setTimeout(() => {
      void ctrl.enqueueAction('s2', {
        requestId: randomUUID(),
        matchId: 1,
        actionSeq: 1,
        action: { type: 'LEAVE_ROOM' },
      });
    }, 30);

    const res = await drainPromise;
    const elapsed = performance.now() - start;

    expect(res).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(elapsed).toBeLessThan(1000);
    expect(rm.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('force-expires active matches at grace budget cap and cleans up all timers', async () => {
    const rm = makeRoomManager();
    await startActiveMatch(rm);
    expect(rm.activeRoomCount()).toBe(1);

    const start = performance.now();
    const res = await rm.drainAndStop(80);
    const elapsed = performance.now() - start;

    expect(res).toEqual({ drainedNaturally: false, remainingActiveRooms: 1 });
    expect(elapsed).toBeGreaterThanOrEqual(70);
    expect(elapsed).toBeLessThan(500);
    expect(rm.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('makes concurrent drainAndStop and drainAndClose calls safe and idempotent', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 60 });
    servers.push(server);
    expect(server.isReady()).toBe(true);
    expect(server.isDraining()).toBe(false);

    await startActiveMatch(server.roomManager);

    const p1 = server.drainAndClose(60);
    const p2 = server.drainAndClose(60);
    expect(server.isReady()).toBe(false);
    expect(server.isDraining()).toBe(true);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual({ drainedNaturally: false, remainingActiveRooms: 1 });
    expect(r2).toEqual(r1);
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('preserves immediate close() teardown and allows forcing an in-flight drain', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 10_000 });
    servers.push(server);
    await startActiveMatch(server.roomManager);

    const start = performance.now();
    const drainPromise = server.drainAndClose(10_000);
    expect(server.isReady()).toBe(false);

    // Immediate emergency close() overrides the 10s drain window
    await server.close();
    await drainPromise;
    const elapsed = performance.now() - start;

    expect(elapsed).toBeLessThan(500);
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });
});
