import { describe, expect, it, vi } from 'vitest';
import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';
import type {
  RoomSession,
  SessionConnection,
  SessionConnectionHandlers,
} from '../../client/src/net/session.js';
import { SessionOwnershipController } from '../../client/src/state/sessionOwner.js';
import { reconcileState } from '../../client/src/state/view.js';

function makeState(overrides: Partial<ProjectedGameState> = {}): ProjectedGameState {
  return {
    roomCode: 'ROOMAA',
    matchId: 1,
    turnId: 1,
    stateRevision: 1,
    phase: 'PLAYING',
    serverNowMs: 1000,
    viewerId: 'p1',
    players: [],
    drawCount: 44,
    topDiscard: null,
    myPendingDraw: null,
    myPendingPower: null,
    currentTurnPlayerId: 'p1',
    peekDeadlineMs: null,
    turnDeadlineMs: null,
    preDrawLockUntilMs: null,
    postActionDeadlineMs: null,
    finalBurstDeadlineMs: null,
    kabboCallerId: null,
    rematchOptIns: [],
    opportunity: null,
    pendingTransfer: null,
    activeInspections: [],
    results: null,
    ...overrides,
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

class FakeConnection implements SessionConnection {
  connected = false;
  bindingGeneration = 0;
  disconnected = false;
  session: RoomSession | null = null;
  handlers: SessionConnectionHandlers | null = null;
  sentActions: Array<{ matchId: number; action: ClientAction; turnId?: number }> = [];
  actionHandler: (
    matchId: number,
    action: ClientAction,
    turnId?: number,
  ) => Promise<ActionAck | null> = async () => null;
  resyncHandler: () => Promise<ProjectedGameState | null> = async () => null;
  syncClockHandler: () => Promise<{ serverNowMs: number } | null> = async () => null;

  isConnected(): boolean {
    return this.connected;
  }

  getBindingGeneration(): number {
    return this.bindingGeneration;
  }

  connect(session: RoomSession, handlers: SessionConnectionHandlers): void {
    this.session = session;
    this.handlers = handlers;
  }

  emitBind(state: ProjectedGameState): void {
    this.connected = true;
    this.bindingGeneration++;
    this.handlers?.onConnectionChange?.(true);
    this.handlers?.onState(state, { authoritative: true });
  }

  emitState(state: ProjectedGameState): void {
    this.handlers?.onState(state, { authoritative: false });
  }

  emitDisconnect(): void {
    this.connected = false;
    this.bindingGeneration++;
    this.handlers?.onConnectionChange?.(false);
  }

  emitKicked(reason: string): void {
    this.connected = false;
    this.handlers?.onConnectionChange?.(false);
    this.handlers?.onKicked(reason);
  }

  emitConnectError(reason: string): void {
    this.connected = false;
    this.handlers?.onConnectionChange?.(false);
    this.handlers?.onConnectError?.(reason);
  }

  sendAction(matchId: number, action: ClientAction, turnId?: number): Promise<ActionAck | null> {
    this.sentActions.push(
      turnId !== undefined ? { matchId, action, turnId } : { matchId, action },
    );
    return this.actionHandler(matchId, action, turnId);
  }

  syncClock(): Promise<{ serverNowMs: number } | null> {
    return this.syncClockHandler();
  }

  resync(): Promise<ProjectedGameState | null> {
    return this.resyncHandler();
  }

  disconnect(): void {
    this.disconnected = true;
    this.connected = false;
  }
}

function makeHarness(options?: { bindTimeoutMs?: number; initialSession?: RoomSession | null }) {
  const connections: FakeConnection[] = [];
  const saved: RoomSession[] = [];
  const cleared: string[] = [];
  let activeSession: RoomSession | null = options?.initialSession ?? null;
  const fetchQueue: Array<{
    url: string;
    signal: AbortSignal | undefined;
    deferred: Deferred<Response>;
  }> = [];

  const fetchFn: typeof fetch = (input, init) => {
    const d = deferred<Response>();
    fetchQueue.push({
      url: String(input),
      signal: init?.signal ?? undefined,
      deferred: d,
    });
    return d.promise;
  };

  const owner = new SessionOwnershipController({
    storage: {
      save: (session) => {
        saved.push(session);
        activeSession = session;
      },
      loadActive: () => activeSession,
      clear: (code) => {
        cleared.push(code);
        if (activeSession?.roomCode === code) {
          activeSession = null;
        }
      },
    },
    createConnection: () => {
      const conn = new FakeConnection();
      connections.push(conn);
      return conn;
    },
    fetchFn,
    bindTimeoutMs: options?.bindTimeoutMs ?? 5000,
  });

  return { owner, connections, saved, cleared, fetchQueue };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('reconcileState scope and revision rules', () => {
  it('accepts fresh authoritative bind for room B even when room A had higher matchId and revision', () => {
    const roomA = makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 10, stateRevision: 99 });
    const roomB = makeState({ roomCode: 'ROOMBB', viewerId: 'p2', matchId: 0, stateRevision: 1 });

    const next = reconcileState(roomA, roomB, { authoritative: true });
    expect(next.roomCode).toBe('ROOMBB');
    expect(next.viewerId).toBe('p2');
    expect(next.matchId).toBe(0);
    expect(next.stateRevision).toBe(1);
  });

  it('ignores foreign incremental snapshots with different roomCode or viewerId', () => {
    const current = makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 1, stateRevision: 5 });
    const foreignRoom = makeState({ roomCode: 'ROOMBB', viewerId: 'p1', matchId: 2, stateRevision: 1 });
    const foreignViewer = makeState({ roomCode: 'ROOMAA', viewerId: 'p2', matchId: 2, stateRevision: 1 });

    expect(reconcileState(current, foreignRoom)).toBe(current);
    expect(reconcileState(current, foreignViewer)).toBe(current);
  });

  it('allows a newer match to reset its stateRevision lower', () => {
    const match1 = makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 1, stateRevision: 40 });
    const match2 = makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 2, stateRevision: 0 });

    const next = reconcileState(match1, match2);
    expect(next.matchId).toBe(2);
    expect(next.stateRevision).toBe(0);
  });

  it('preserves same-revision refresh for time-dependent projections', () => {
    const t1 = makeState({
      roomCode: 'ROOMAA',
      viewerId: 'p1',
      matchId: 1,
      stateRevision: 7,
      serverNowMs: 1000,
    });
    const t2 = makeState({
      roomCode: 'ROOMAA',
      viewerId: 'p1',
      matchId: 1,
      stateRevision: 7,
      serverNowMs: 2500,
    });

    const next = reconcileState(t1, t2);
    expect(next).toBe(t2);
    expect(next.serverNowMs).toBe(2500);
  });
});

describe('SessionOwnershipController', () => {
  it('invalidates an earlier delayed create/restore when a newer join wins', async () => {
    const { owner, connections, saved, fetchQueue } = makeHarness();

    const createPromise = owner.createRoom('Alice', 3);
    expect(owner.getSnapshot().busy).toBe(true);
    expect(fetchQueue).toHaveLength(1);
    const createReq = fetchQueue[0]!;

    const joinPromise = owner.joinRoom('ROOMBB', 'Alice');
    expect(createReq.signal?.aborted).toBe(true);
    expect(fetchQueue).toHaveLength(2);
    const joinReq = fetchQueue[1]!;

    // Join succeeds first and binds.
    const sessionB: RoomSession = { roomCode: 'ROOMBB', playerId: 'p2', sessionToken: 'tokB' };
    joinReq.deferred.resolve(jsonResponse(sessionB));
    await joinPromise;

    expect(connections).toHaveLength(1);
    const connB = connections[0]!;
    connB.emitBind(makeState({ roomCode: 'ROOMBB', viewerId: 'p2', matchId: 0, phase: 'LOBBY' }));
    expect(owner.getSnapshot().phase).toBe('bound');
    expect(owner.getSnapshot().busy).toBe(false);
    expect(owner.getSnapshot().state?.roomCode).toBe('ROOMBB');

    // Delayed create resolves late: must NOT persist token, replace connection, or start solo game.
    const sessionA: RoomSession = { roomCode: 'ROOMAA', playerId: 'p1', sessionToken: 'tokA' };
    createReq.deferred.resolve(jsonResponse(sessionA));
    await createPromise;

    expect(saved).toEqual([sessionB]);
    expect(connections).toHaveLength(1);
    expect(connB.disconnected).toBe(false);
    expect(connB.sentActions).toEqual([]);
    expect(owner.getSnapshot().state?.roomCode).toBe('ROOMBB');
  });

  it('prevents a late HTTP failure from clearing or overwriting a newer session error', async () => {
    const { owner, fetchQueue } = makeHarness();

    const first = owner.createRoom('Alice');
    const second = owner.joinRoom('ROOMBB', 'Alice');

    fetchQueue[1]!.deferred.resolve(jsonResponse({ error: 'nope' }, 404));
    await second;
    expect(owner.getSnapshot().error).toBe('Failed to join room');

    fetchQueue[0]!.deferred.reject(new Error('network down'));
    await first;
    expect(owner.getSnapshot().error).toBe('Failed to join room');
  });

  it('ignores stale kick and stale disconnect from a replaced connection', async () => {
    const { owner, connections, cleared } = makeHarness({
      initialSession: { roomCode: 'ROOMAA', playerId: 'p1', sessionToken: 'tokA' },
    });

    owner.restoreExisting();
    const connA = connections[0]!;
    connA.emitBind(makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 9, stateRevision: 50 }));

    // User immediately joins room B.
    const joinPromise = owner.joinRoom('ROOMBB', 'Bob');
    expect(connA.disconnected).toBe(true);

    // Late kick and disconnect arrive from connA.
    connA.emitKicked('SEAT_REVOKED');
    connA.emitDisconnect();

    expect(cleared).toEqual([]);
    expect(owner.getSnapshot().error).toBeNull();
    expect(owner.getSnapshot().busy).toBe(true);

    // Room B completes and binds with lower matchId/revision.
    const sessionB: RoomSession = { roomCode: 'ROOMBB', playerId: 'p2', sessionToken: 'tokB' };
    void joinPromise;
    owner.connectWithSession(sessionB);
    const connB = connections[1]!;
    connB.emitBind(makeState({ roomCode: 'ROOMBB', viewerId: 'p2', matchId: 0, stateRevision: 1 }));

    expect(owner.getSnapshot().isConnected).toBe(true);
    expect(owner.getSnapshot().state?.roomCode).toBe('ROOMBB');
    expect(owner.getSnapshot().state?.matchId).toBe(0);
    expect(owner.getSnapshot().state?.stateRevision).toBe(1);

    // Stale kick/disconnect on connA still cannot affect connB.
    connA.emitKicked('SEAT_REVOKED');
    connA.emitDisconnect();
    expect(cleared).toEqual([]);
    expect(owner.getSnapshot().isConnected).toBe(true);
    expect(owner.getSnapshot().state?.roomCode).toBe('ROOMBB');
  });

  it('keeps home busy through bind and recovers cleanly on timeout and cancel', async () => {
    vi.useFakeTimers();
    try {
      const { owner, connections, cleared } = makeHarness({ bindTimeoutMs: 1000 });
      const session: RoomSession = { roomCode: 'ROOMTT', playerId: 'p1', sessionToken: 'tokT' };

      owner.connectWithSession(session);
      expect(owner.getSnapshot().busy).toBe(true);
      expect(owner.getSnapshot().phase).toBe('binding');

      await vi.advanceTimersByTimeAsync(1000);
      expect(connections[0]!.disconnected).toBe(true);
      expect(cleared).toEqual(['ROOMTT']);
      expect(owner.getSnapshot().busy).toBe(false);
      expect(owner.getSnapshot().phase).toBe('idle');
      expect(owner.getSnapshot().error).toBe('Connection timed out. Please try again.');

      // Cancel recovery path.
      owner.connectWithSession({ roomCode: 'ROOMCC', playerId: 'p1', sessionToken: 'tokC' });
      expect(owner.getSnapshot().busy).toBe(true);
      owner.cancelPending();
      expect(connections[1]!.disconnected).toBe(true);
      expect(owner.getSnapshot().busy).toBe(false);
      expect(owner.getSnapshot().phase).toBe('idle');
      expect(owner.getSnapshot().error).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cleans up pending HTTP, timers, and connection on dispose (unmount)', async () => {
    const { owner, connections, fetchQueue } = makeHarness();

    const createPromise = owner.createRoom('Alice');
    const req = fetchQueue[0]!;
    owner.dispose();
    expect(req.signal?.aborted).toBe(true);

    req.deferred.resolve(
      jsonResponse({ roomCode: 'ROOMAA', playerId: 'p1', sessionToken: 'tokA' }),
    );
    await createPromise;
    expect(connections).toHaveLength(0);
  });

  it('handles normal refresh and solo entry with dropped START_MATCH ack reconciliation', async () => {
    const { owner, connections, fetchQueue } = makeHarness();

    const createPromise = owner.createRoom('SoloPlayer', 3);
    fetchQueue[0]!.deferred.resolve(
      jsonResponse({ roomCode: 'SOLO01', playerId: 'p1', sessionToken: 'tokS' }),
    );
    await createPromise;

    const conn = connections[0]!;
    // Simulate dropped START_MATCH ack where authoritative state actually moved to match 1 / INITIAL_PEEK.
    conn.actionHandler = async () => null;
    conn.resyncHandler = async () =>
      makeState({
        roomCode: 'SOLO01',
        viewerId: 'p1',
        matchId: 1,
        stateRevision: 2,
        phase: 'INITIAL_PEEK',
      });

    conn.emitBind(
      makeState({
        roomCode: 'SOLO01',
        viewerId: 'p1',
        matchId: 0,
        stateRevision: 0,
        phase: 'LOBBY',
      }),
    );

    // Wait for microtasks (sendAction -> resync -> emit).
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(conn.sentActions).toHaveLength(1);
    expect(conn.sentActions[0]!.action).toEqual({ type: 'START_MATCH', botCount: 3 });
    expect(owner.getSnapshot().phase).toBe('bound');
    expect(owner.getSnapshot().busy).toBe(false);
    expect(owner.getSnapshot().feedback).toBeNull();
    expect(owner.getSnapshot().state?.matchId).toBe(1);
    expect(owner.getSnapshot().state?.phase).toBe('INITIAL_PEEK');

    // Normal refresh advances state cleanly.
    conn.emitState(
      makeState({
        roomCode: 'SOLO01',
        viewerId: 'p1',
        matchId: 1,
        stateRevision: 3,
        phase: 'PLAYING',
      }),
    );
    expect(owner.getSnapshot().state?.phase).toBe('PLAYING');
    expect(owner.getSnapshot().state?.stateRevision).toBe(3);
  });

  it('switches scope cleanly on viewer change via authoritative bind', () => {
    const { owner, connections } = makeHarness();

    owner.connectWithSession({ roomCode: 'ROOMAA', playerId: 'p1', sessionToken: 'tok1' });
    const conn1 = connections[0]!;
    conn1.emitBind(makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 3, stateRevision: 20 }));

    owner.connectWithSession({ roomCode: 'ROOMAA', playerId: 'p2', sessionToken: 'tok2' });
    const conn2 = connections[1]!;
    conn2.emitBind(makeState({ roomCode: 'ROOMAA', viewerId: 'p2', matchId: 3, stateRevision: 20 }));

    // Incremental snapshot for old viewer p1 is ignored.
    conn2.emitState(makeState({ roomCode: 'ROOMAA', viewerId: 'p1', matchId: 4, stateRevision: 1 }));
    expect(owner.getSnapshot().state?.viewerId).toBe('p2');
    expect(owner.getSnapshot().state?.matchId).toBe(3);
  });

  it('M3: preserves a saved live session on restore bind timeout, tears down old conn, and recovers on retry or reload without duplicate POST', async () => {
    vi.useFakeTimers();
    try {
      const savedSession: RoomSession = {
        roomCode: 'LIVE99',
        playerId: 'p1',
        sessionToken: 'tokLive',
      };
      const fetchCalls: string[] = [];
      const { owner, connections, cleared } = makeHarness({
        bindTimeoutMs: 10_000,
        initialSession: savedSession,
      });

      expect(owner.restoreExisting()).toBe(true);
      expect(connections).toHaveLength(1);
      const firstConn = connections[0]!;
      expect(owner.getSnapshot().busy).toBe(true);
      expect(owner.getSnapshot().phase).toBe('binding');

      // Delay bind past the 10s timeout.
      await vi.advanceTimersByTimeAsync(10_000);
      expect(firstConn.disconnected).toBe(true);
      // Credential MUST be preserved for retry during server grace period.
      expect(cleared).toEqual([]);
      expect(owner.getSnapshot().busy).toBe(false);
      expect(owner.getSnapshot().phase).toBe('idle');
      expect(owner.getSnapshot().error).toBe('Connection timed out. Please try again.');
      expect(owner.getSnapshot().canRetryRestore).toBe(true);

      // Late bind/kick on the timed-out connection must not clear the saved credential or mutate state.
      firstConn.emitKicked('SEAT_REVOKED');
      expect(cleared).toEqual([]);

      // Simulate reload before retry: a fresh controller loads the preserved credential with no HTTP POST.
      const reloadedConnections: FakeConnection[] = [];
      let persistedAfterTimeout: RoomSession | null = savedSession;
      const reloaded = new SessionOwnershipController({
        storage: {
          save: (s) => {
            persistedAfterTimeout = s;
          },
          loadActive: () => persistedAfterTimeout,
          clear: (code) => {
            cleared.push(code);
            if (persistedAfterTimeout?.roomCode === code) persistedAfterTimeout = null;
          },
        },
        createConnection: () => {
          const c = new FakeConnection();
          reloadedConnections.push(c);
          return c;
        },
        fetchFn: (input) => {
          fetchCalls.push(String(input));
          throw new Error('Unexpected HTTP POST during restore');
        },
        bindTimeoutMs: 10_000,
      });
      expect(reloaded.restoreExisting()).toBe(true);
      expect(fetchCalls).toEqual([]);
      expect(reloadedConnections).toHaveLength(1);

      // Recover at 15s on the same room/player/match.
      await vi.advanceTimersByTimeAsync(5_000);
      reloadedConnections[0]!.emitBind(
        makeState({
          roomCode: 'LIVE99',
          viewerId: 'p1',
          matchId: 2,
          stateRevision: 14,
          phase: 'PLAYING',
        }),
      );
      expect(reloaded.getSnapshot().phase).toBe('bound');
      expect(reloaded.getSnapshot().busy).toBe(false);
      expect(reloaded.getSnapshot().canRetryRestore).toBe(false);
      expect(reloaded.getSnapshot().state?.roomCode).toBe('LIVE99');
      expect(reloaded.getSnapshot().state?.viewerId).toBe('p1');
      expect(reloaded.getSnapshot().state?.matchId).toBe(2);
      expect(cleared).toEqual([]);

      // Also verify direct retryRestore() on original owner works cleanly.
      expect(owner.retryRestore()).toBe(true);
      expect(connections).toHaveLength(2);
      connections[1]!.emitBind(
        makeState({
          roomCode: 'LIVE99',
          viewerId: 'p1',
          matchId: 2,
          stateRevision: 15,
          phase: 'PLAYING',
        }),
      );
      expect(owner.getSnapshot().phase).toBe('bound');
      expect(owner.getSnapshot().canRetryRestore).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('M3: clears credential on UNAUTHORIZED, confirmed kick, confirmed leave, and first-time cancel, without clearing a newer session', async () => {
    const { owner, connections, cleared, fetchQueue } = makeHarness();

    // First-time createRoom + user cancel clears credential so reload will not loop.
    const pCreate = owner.createRoom('Alice');
    fetchQueue[0]!.deferred.resolve(
      jsonResponse({ roomCode: 'NEW001', playerId: 'p1', sessionToken: 'tokNew' }),
    );
    await pCreate;
    expect(connections).toHaveLength(1);
    owner.cancelPending();
    expect(cleared).toEqual(['NEW001']);
    expect(owner.getSnapshot().canRetryRestore).toBe(false);

    // UNAUTHORIZED clears only that session.
    owner.connectWithSession(
      { roomCode: 'AUTH01', playerId: 'p1', sessionToken: 'badTok' },
      { origin: 'restore' },
    );
    connections[1]!.emitConnectError('UNAUTHORIZED');
    expect(cleared).toEqual(['NEW001', 'AUTH01']);
    expect(owner.getSnapshot().canRetryRestore).toBe(false);

    // Definitive kick clears only that session.
    owner.connectWithSession(
      { roomCode: 'KICK01', playerId: 'p1', sessionToken: 'tokKick' },
      { origin: 'restore' },
    );
    connections[2]!.emitKicked('SEAT_REVOKED');
    expect(cleared).toEqual(['NEW001', 'AUTH01', 'KICK01']);

    // Confirmed leave clears only that session.
    owner.connectWithSession(
      { roomCode: 'LV0001', playerId: 'p1', sessionToken: 'tokLeave' },
      { origin: 'restore' },
    );
    const leaveConn = connections[3]!;
    leaveConn.emitBind(makeState({ roomCode: 'LV0001', viewerId: 'p1', matchId: 1, phase: 'PLAYING' }));
    leaveConn.actionHandler = async () => ({
      requestId: 'r1',
      matchId: 1,
      accepted: true,
      reason: 'OK',
      stateRevision: 1,
    });
    await owner.leaveRoom();
    expect(cleared).toEqual(['NEW001', 'AUTH01', 'KICK01', 'LV0001']);

    // Late callbacks from earlier connections cannot clear a newer session.
    owner.connectWithSession(
      { roomCode: 'CUR001', playerId: 'p1', sessionToken: 'tokCur' },
      { origin: 'restore' },
    );
    const curConn = connections[4]!;
    curConn.emitBind(makeState({ roomCode: 'CUR001', viewerId: 'p1', matchId: 1, phase: 'PLAYING' }));
    connections[1]!.emitConnectError('UNAUTHORIZED');
    connections[2]!.emitKicked('SEAT_REVOKED');
    expect(cleared).toEqual(['NEW001', 'AUTH01', 'KICK01', 'LV0001']);
    expect(owner.getSnapshot().state?.roomCode).toBe('CUR001');
  });

  it('M5: resync rejects malformed projection with non-finite serverNowMs without applying state', async () => {
    const { owner, connections } = makeHarness();
    owner.connectWithSession({ roomCode: 'ROOMAA', playerId: 'p1', sessionToken: 'tok1' });
    const conn = connections[0]!;
    const valid = makeState({
      roomCode: 'ROOMAA',
      viewerId: 'p1',
      matchId: 1,
      stateRevision: 2,
      serverNowMs: 5_000,
    });
    conn.emitBind(valid);

    conn.resyncHandler = async () =>
      makeState({
        roomCode: 'ROOMAA',
        viewerId: 'p1',
        matchId: 1,
        stateRevision: 9,
        serverNowMs: Number.NaN,
      });

    const result = await owner.resync();
    expect(result).toBeNull();
    expect(owner.getSnapshot().state?.stateRevision).toBe(2);
    expect(owner.getSnapshot().state?.serverNowMs).toBe(5_000);
  });
});
