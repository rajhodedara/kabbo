import { describe, it, expect, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { io as ioClient, type Socket } from 'socket.io-client';
import type { ActionAck, ProjectedGameState } from '@kabbo/shared';
import { startKabboServer } from '../../server/src/index.js';

function connectSocket(baseUrl: string, auth: { roomCode: string; playerId: string; sessionToken: string }) {
  return ioClient(baseUrl, {
    auth,
    transports: ['websocket'],
    reconnection: false,
  });
}

function waitBind(socket: Socket) {
  return new Promise<{ playerId: string; state: ProjectedGameState }>((resolve, reject) => {
    const onBind = (payload: { playerId: string; state: ProjectedGameState }) => {
      socket.off('connect_error', onErr);
      resolve(payload);
    };
    const onErr = (err: Error) => {
      socket.off('bind', onBind);
      reject(err);
    };
    socket.once('bind', onBind);
    socket.once('connect_error', onErr);
  });
}

function emitAction(socket: Socket, envelope: unknown) {
  return new Promise<ActionAck>((resolve) => {
    socket.emit('action', envelope, resolve);
  });
}

describe('R5 drain admission wiring', () => {
  const servers: Array<Awaited<ReturnType<typeof startKabboServer>>> = [];
  const sockets: Socket[] = [];

  afterEach(async () => {
    while (sockets.length > 0) sockets.pop()!.disconnect();
    while (servers.length > 0) await servers.pop()!.close();
  });

  it('keeps /health live, flips /ready to 503, and rejects create/join with 503 SHUTTING_DOWN during drain', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    // Before drain
    expect((await fetch(`${base}/health`)).status).toBe(200);
    const readyBefore = await fetch(`${base}/ready`);
    expect(readyBefore.status).toBe(200);
    expect(await readyBefore.json()).toEqual({ ok: true, ready: true });

    const room = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();

    // Begin drain with an active room? Even with no active room, beginDrain flips readiness
    server.roomManager.beginDrain();

    // Liveness stays 200; readiness becomes 503
    const healthAfter = await fetch(`${base}/health`);
    expect(healthAfter.status).toBe(200);
    expect(await healthAfter.json()).toEqual({ ok: true });

    const readyAfter = await fetch(`${base}/ready`);
    expect(readyAfter.status).toBe(503);
    expect(await readyAfter.json()).toEqual({ ok: false, ready: false, error: 'SHUTTING_DOWN' });

    // Create and join denied with 503 SHUTTING_DOWN
    const createRes = await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Bob' }),
    });
    expect(createRes.status).toBe(503);
    expect(await createRes.json()).toEqual({ error: 'SHUTTING_DOWN' });

    const joinRes = await fetch(`${base}/api/rooms/${room.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Bob' }),
    });
    expect(joinRes.status).toBe(503);
    expect(await joinRes.json()).toEqual({ error: 'SHUTTING_DOWN' });

    // Pre-existing lobby reservation socket connect rejected during drain
    const lateLobbySock = connectSocket(base, room);
    sockets.push(lateLobbySock);
    await expect(waitBind(lateLobbySock)).rejects.toThrow('SHUTTING_DOWN');
  });

  it('rejects START_MATCH from LOBBY and rematch actions during drain', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    // Lobby room
    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const guest = await (
      await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();

    const sHost = connectSocket(base, host);
    const sGuest = connectSocket(base, guest);
    sockets.push(sHost, sGuest);
    await Promise.all([waitBind(sHost), waitBind(sGuest)]);

    await emitAction(sHost, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emitAction(sGuest, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });

    // Start drain before START_MATCH
    server.roomManager.beginDrain();

    const startAck = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    expect(startAck.accepted).toBe(false);
    expect(startAck.reason).toBe('INVALID_PHASE');

    // Rematch room: start match BEFORE drain, finish it, then verify rematch is rejected
    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    expect(ctrl.getPhase()).toBe('LOBBY');

    // Create a second server for clean ENDED rematch test
    const s2 = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(s2);
    const base2 = `http://127.0.0.1:${s2.port}`;
    const h2 = await (
      await fetch(`${base2}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const g2 = await (
      await fetch(`${base2}/api/rooms/${h2.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();
    const sh2 = connectSocket(base2, h2);
    const sg2 = connectSocket(base2, g2);
    sockets.push(sh2, sg2);
    await Promise.all([waitBind(sh2), waitBind(sg2)]);

    await emitAction(sh2, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emitAction(sg2, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    const okStart = await emitAction(sh2, { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    expect(okStart.accepted).toBe(true);

    // Begin drain while active; end match; try rematch
    s2.roomManager.beginDrain();
    const sh2EndedPromise = new Promise<ProjectedGameState>((resolve) => {
      const onState = (payload: { state: ProjectedGameState }) => {
        if (payload.state.phase === 'ENDED') {
          sh2.off('state', onState);
          resolve(payload.state);
        }
      };
      sh2.on('state', onState);
    });
    // LEAVE_ROOM revokes & disconnects sg2 immediately, so await the authoritative ENDED state on sh2
    sg2.emit('action', { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'LEAVE_ROOM' } });
    const endedState = await sh2EndedPromise;
    expect(endedState.phase).toBe('ENDED');
    expect(endedState.results).not.toBeNull();

    const optIn = await emitAction(sh2, { requestId: randomUUID(), matchId: 1, actionSeq: 1, action: { type: 'OPT_IN_REMATCH' } });
    expect(optIn.accepted).toBe(false);
    expect(optIn.reason).toBe('INVALID_PHASE');

    const rematchStart = await emitAction(sh2, { requestId: randomUUID(), matchId: 1, actionSeq: 2, action: { type: 'START_MATCH' } });
    expect(rematchStart.accepted).toBe(false);
    expect(rematchStart.reason).toBe('INVALID_PHASE');
  });

  it('allows an in-flight START_MATCH enqueued before drain to complete safely', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const guest = await (
      await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();
    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    await ctrl.bindSocket(host.playerId, 's1');
    await ctrl.bindSocket(guest.playerId, 's2');
    await ctrl.enqueueAction('s1', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await ctrl.enqueueAction('s2', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });

    // Enqueue START_MATCH synchronously, then immediately begin drain while it is in-flight
    const startPromise = ctrl.enqueueAction('s1', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    server.roomManager.beginDrain();

    const startAck = await startPromise;
    expect(startAck.accepted).toBe(true);
    expect(startAck.matchId).toBe(1);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');
  });

  it('allows authenticated reconnect of a live match during drain and finishes with final scoring', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const guest = await (
      await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();

    const sHost = connectSocket(base, host);
    const sGuest = connectSocket(base, guest);
    sockets.push(sHost, sGuest);
    await Promise.all([waitBind(sHost), waitBind(sGuest)]);

    await emitAction(sHost, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emitAction(sGuest, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    const startAck = await emitAction(sHost, { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH' } });
    expect(startAck.accepted).toBe(true);

    // Disconnect guest and start draining
    sGuest.disconnect();
    const drainPromise = server.drainAndClose(5000);
    expect(server.isReady()).toBe(false);

    // Authenticated reconnect for the active match succeeds during drain
    const sGuestReconn = connectSocket(base, guest);
    sockets.push(sGuestReconn);
    const rebound = await waitBind(sGuestReconn);
    expect(rebound.playerId).toBe(guest.playerId);
    expect(rebound.state.matchId).toBe(1);
    expect(rebound.state.phase).toBe('INITIAL_PEEK');

    // Capture host's final state broadcast before drainAndClose tears down sockets on ENDED
    const hostEndedPromise = new Promise<ProjectedGameState>((resolve) => {
      const onState = (payload: { state: ProjectedGameState }) => {
        if (payload.state.phase === 'ENDED') {
          sHost.off('state', onState);
          resolve(payload.state);
        }
      };
      sHost.on('state', onState);
    });

    // Finish match by guest leaving -> host wins and final scoring is recorded.
    // LEAVE_ROOM revokes & disconnects the leaving socket immediately, so observe host ENDED state.
    sGuestReconn.emit('action', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 1,
      action: { type: 'LEAVE_ROOM' },
    });

    const hostEnd = await hostEndedPromise;
    expect(hostEnd.phase).toBe('ENDED');
    expect(hostEnd.results?.winners).toEqual([host.playerId]);

    const drainRes = await drainPromise;
    expect(drainRes).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('keeps an already-admitted START_MATCH with bot alive when drainAndClose is called synchronously', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 120 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    await ctrl.bindSocket(host.playerId, 'host-sock');
    await ctrl.enqueueAction('host-sock', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });

    // Enqueue valid START_MATCH with 1 bot, then call drainAndClose synchronously BEFORE awaiting
    const startPromise = ctrl.enqueueAction('host-sock', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH', botCount: 1 },
    });
    let drainSettled = false;
    const drainPromise = server.drainAndClose(120).then((res) => {
      drainSettled = true;
      return res;
    });

    const startAck = await startPromise;
    expect(startAck.accepted).toBe(true);
    expect(startAck.matchId).toBe(1);
    expect(drainSettled).toBe(false);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');

    // Late post-drain START_MATCH must be rejected
    const lateStart = await ctrl.enqueueAction('host-sock', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 3,
      action: { type: 'START_MATCH' },
    });
    expect(lateStart.accepted).toBe(false);
    expect(lateStart.reason).toBe('INVALID_PHASE');

    const drainRes = await drainPromise;
    expect(drainRes).toEqual({ drainedNaturally: false, remainingActiveRooms: 1 });
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('keeps an already-admitted human-seat START_MATCH alive until natural completion when drainAndClose is called synchronously', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const guest = await (
      await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();

    const sHost = connectSocket(base, host);
    const sGuest = connectSocket(base, guest);
    sockets.push(sHost, sGuest);
    await Promise.all([waitBind(sHost), waitBind(sGuest)]);

    await emitAction(sHost, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emitAction(sGuest, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });

    const hostEndedPromise = new Promise<ProjectedGameState>((resolve) => {
      const onState = (payload: { state: ProjectedGameState }) => {
        if (payload.state.phase === 'ENDED') {
          sHost.off('state', onState);
          resolve(payload.state);
        }
      };
      sHost.on('state', onState);
    });

    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    const startPromise = ctrl.enqueueAction(sHost.id!, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    let drainSettled = false;
    const drainPromise = server.drainAndClose(5000).then((res) => {
      drainSettled = true;
      return res;
    });

    const startAck = await startPromise;
    expect(startAck.accepted).toBe(true);
    expect(startAck.matchId).toBe(1);
    expect(drainSettled).toBe(false);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');

    // Finish match naturally by guest leaving -> host receives final scoring
    sGuest.emit('action', {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 1,
      action: { type: 'LEAVE_ROOM' },
    });

    const hostEnd = await hostEndedPromise;
    expect(hostEnd.phase).toBe('ENDED');
    expect(hostEnd.results?.winners).toEqual([host.playerId]);

    const drainRes = await drainPromise;
    expect(drainRes).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('keeps an already-admitted eligible rematch alive when drainAndClose is called synchronously', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const guest = await (
      await fetch(`${base}/api/rooms/${host.roomCode}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Bob' }),
      })
    ).json();

    const sHost = connectSocket(base, host);
    const sGuest = connectSocket(base, guest);
    sockets.push(sHost, sGuest);
    await Promise.all([waitBind(sHost), waitBind(sGuest)]);

    await emitAction(sHost, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    await emitAction(sGuest, { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    const start1 = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH' },
    });
    expect(start1.accepted).toBe(true);
    expect(start1.matchId).toBe(1);

    // End match 1 deterministically using engine internal command (all seats stay connected)
    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    const endedMatch1 = new Promise<ProjectedGameState>((resolve) => {
      const onState = (payload: { state: ProjectedGameState }) => {
        if (payload.state.matchId === 1 && payload.state.phase === 'ENDED') {
          sHost.off('state', onState);
          resolve(payload.state);
        }
      };
      sHost.on('state', onState);
    });
    await ctrl.enqueueInternal({ type: 'CALL_KABBO', playerId: host.playerId });
    await ctrl.enqueueInternal({ type: 'DRAW', playerId: guest.playerId });
    // Even simpler: use a fast rematch path — verify via roomController directly
    // Wait: if CALL_KABBO isn't legal from INITIAL_PEEK, let's drive to ENDED cleanly by advancing peek + final round
    // First check current phase after internal commands:
    const snap = ctrl.getSnapshot(host.playerId);
    if (snap.phase !== 'ENDED') {
      await ctrl.enqueueInternal({ type: 'PEEK_DONE', playerId: host.playerId });
      await ctrl.enqueueInternal({ type: 'PEEK_DONE', playerId: guest.playerId });
      await ctrl.enqueueInternal({ type: 'CALL_KABBO', playerId: host.playerId });
      await ctrl.enqueueInternal({ type: 'DRAW', playerId: guest.playerId });
      await ctrl.enqueueInternal({ type: 'DISCARD_DRAWN', playerId: guest.playerId });
      await ctrl.enqueueInternal({ type: 'END_TURN', playerId: guest.playerId });
    }
    const end1 = await endedMatch1;
    expect(end1.phase).toBe('ENDED');

    // Opt in and ready both eligible connected seats for rematch
    const readyHost = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    const readyGuest = await emitAction(sGuest, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 1,
      action: { type: 'SET_READY', ready: true },
    });
    const optHost = await emitAction(sHost, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 2,
      action: { type: 'OPT_IN_REMATCH' },
    });
    const optGuest = await emitAction(sGuest, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 2,
      action: { type: 'OPT_IN_REMATCH' },
    });
    expect(readyHost.accepted).toBe(true);
    expect(readyGuest.accepted).toBe(true);
    expect(optHost.accepted).toBe(true);
    expect(optGuest.accepted).toBe(true);

    const endedMatch2 = new Promise<ProjectedGameState>((resolve) => {
      const onState = (payload: { state: ProjectedGameState }) => {
        if (payload.state.matchId === 2 && payload.state.phase === 'ENDED') {
          sHost.off('state', onState);
          resolve(payload.state);
        }
      };
      sHost.on('state', onState);
    });

    // Enqueue valid rematch START_MATCH, then call drainAndClose synchronously BEFORE awaiting
    const rematchStartPromise = ctrl.enqueueAction(sHost.id!, {
      requestId: randomUUID(),
      matchId: 1,
      actionSeq: 3,
      action: { type: 'START_MATCH' },
    });
    let drainSettled = false;
    const drainPromise = server.drainAndClose(5000).then((res) => {
      drainSettled = true;
      return res;
    });

    const rematchAck = await rematchStartPromise;
    expect(rematchAck.accepted).toBe(true);
    expect(rematchAck.matchId).toBe(2);
    expect(drainSettled).toBe(false);
    expect(ctrl.getPhase()).toBe('INITIAL_PEEK');

    // Post-drain rematch opt-in must be rejected
    const lateOptIn = await ctrl.enqueueAction(sHost.id!, {
      requestId: randomUUID(),
      matchId: 2,
      actionSeq: 1,
      action: { type: 'OPT_IN_REMATCH' },
    });
    expect(lateOptIn.accepted).toBe(false);
    expect(lateOptIn.reason).toBe('INVALID_PHASE');

    // Finish match 2 naturally by guest leaving -> host receives final scoring
    sGuest.emit('action', {
      requestId: randomUUID(),
      matchId: 2,
      actionSeq: 1,
      action: { type: 'LEAVE_ROOM' },
    });

    const end2 = await endedMatch2;
    expect(end2.phase).toBe('ENDED');
    expect(end2.results?.winners).toEqual([host.playerId]);

    const drainRes = await drainPromise;
    expect(drainRes).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('settles drain naturally when an already-admitted START_MATCH fails validation', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 5000 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    const host = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'Alice' }),
      })
    ).json();
    const ctrl = server.roomManager.authenticate(host.roomCode, host.sessionToken)!.entry.controller;
    await ctrl.bindSocket(host.playerId, 'host-sock');

    // Enqueue START_MATCH without readying / with 0 opponents -> will fail
    const startPromise = ctrl.enqueueAction('host-sock', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 1,
      action: { type: 'START_MATCH' },
    });
    const startMs = performance.now();
    const drainPromise = server.drainAndClose(5000);

    const startAck = await startPromise;
    expect(startAck.accepted).toBe(false);

    const drainRes = await drainPromise;
    const elapsed = performance.now() - startMs;
    expect(drainRes).toEqual({ drainedNaturally: true, remainingActiveRooms: 0 });
    expect(elapsed).toBeLessThan(1000);
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });

  it('tracks concurrent rooms accurately (idle + pending pre-drain start + active) and respects repeated/emergency close', async () => {
    const server = await startKabboServer(0, { drainGraceMs: 120 });
    servers.push(server);
    const base = `http://127.0.0.1:${server.port}`;

    // Room 1: idle lobby
    await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Idle' }),
    });

    // Room 2: already active match with bot
    const r2 = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'ActiveHost' }),
      })
    ).json();
    const c2 = server.roomManager.authenticate(r2.roomCode, r2.sessionToken)!.entry.controller;
    await c2.bindSocket(r2.playerId, 's-active');
    await c2.enqueueAction('s-active', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });
    const s2Ack = await c2.enqueueAction('s-active', { requestId: randomUUID(), matchId: 0, actionSeq: 2, action: { type: 'START_MATCH', botCount: 1 } });
    expect(s2Ack.accepted).toBe(true);

    // Room 3: pending pre-drain START_MATCH with bot
    const r3 = await (
      await fetch(`${base}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'PendingHost' }),
      })
    ).json();
    const c3 = server.roomManager.authenticate(r3.roomCode, r3.sessionToken)!.entry.controller;
    await c3.bindSocket(r3.playerId, 's-pending');
    await c3.enqueueAction('s-pending', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });

    const pendingStart = c3.enqueueAction('s-pending', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH', botCount: 1 },
    });
    // Repeated drainAndClose calls must return the same promise/result
    const p1 = server.drainAndClose(120);
    const p2 = server.drainAndClose(120);
    expect(p1).toBe(p2);

    const s3Ack = await pendingStart;
    expect(s3Ack.accepted).toBe(true);
    expect(s3Ack.matchId).toBe(1);

    const [d1, d2] = await Promise.all([p1, p2]);
    // Both room 2 and room 3 were active; room 1 was idle
    expect(d1).toEqual({ drainedNaturally: false, remainingActiveRooms: 2 });
    expect(d2).toEqual(d1);
    expect(server.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });

    // Separate server: emergency close() immediately interrupts a pending pre-drain start
    const sEmerg = await startKabboServer(0, { drainGraceMs: 10_000 });
    servers.push(sEmerg);
    const baseE = `http://127.0.0.1:${sEmerg.port}`;
    const hE = await (
      await fetch(`${baseE}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nickname: 'EmergHost' }),
      })
    ).json();
    const cE = sEmerg.roomManager.authenticate(hE.roomCode, hE.sessionToken)!.entry.controller;
    await cE.bindSocket(hE.playerId, 's-emerg');
    await cE.enqueueAction('s-emerg', { requestId: randomUUID(), matchId: 0, actionSeq: 1, action: { type: 'SET_READY', ready: true } });

    const emergStart = cE.enqueueAction('s-emerg', {
      requestId: randomUUID(),
      matchId: 0,
      actionSeq: 2,
      action: { type: 'START_MATCH', botCount: 1 },
    });
    const t0 = performance.now();
    const emergDrain = sEmerg.drainAndClose(10_000);
    await sEmerg.close();
    await Promise.all([emergStart, emergDrain]);
    expect(performance.now() - t0).toBeLessThan(1000);
    expect(sEmerg.roomManager.operationalCounts()).toEqual({
      rooms: 0,
      timers: 0,
      queuedActions: 0,
      queuedTasks: 0,
      sessions: 0,
    });
  });
});
