import assert from 'node:assert/strict';
import { createSocketIOSpikeServer } from '../socketio-proto/src/server.js';
import { createColyseusSpikeServer } from '../colyseus-proto/src/server.js';
import {
  connectColyseusClient,
  connectSocketIOClient,
  createRoomViaHttp,
  UnifiedClient,
} from './clientAdapter.js';
import { createInitialGameState, applyGameCommand } from '../engine/src/kabboEngine.js';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Helper to discover a seeded deal where p2/p3/p4 have a known rank matching a discard
function findSeedWithBurstMatch(): { seed: number; discardCardRank: number; matchingPlayerIdx: number; matchingSlot: number } {
  for (let seed = 100; seed < 5000; seed++) {
    let s = createInitialGameState('probe', [
      { id: 'p1', name: 'A' },
      { id: 'p2', name: 'B' },
      { id: 'p3', name: 'C' },
      { id: 'p4', name: 'D' },
    ], seed);
    s = applyGameCommand(s, { type: 'START_MATCH', actorId: 'p1' }, 1000).state;
    s = applyGameCommand(s, { type: 'PEEK_TIMEOUT' }, 20000).state;
    s = applyGameCommand(s, { type: 'DRAW', actorId: 'p1' }, 20001).state;
    const drawn = s.pendingDraw!.card;
    for (let pi = 1; pi < 4; pi++) {
      for (let si = 0; si < 4; si++) {
        if (s.players[pi].slots[si].card?.rank === drawn.rank) {
          return { seed, discardCardRank: drawn.rank, matchingPlayerIdx: pi, matchingSlot: si };
        }
      }
    }
  }
  throw new Error('Could not find seed');
}

async function runSuiteForBackend(
  name: string,
  startServer: (cfg: Record<string, unknown>) => Promise<{ url: string; close: () => Promise<void> }>,
  connect: (url: string, roomId: string, playerId: string, token: string) => Promise<UnifiedClient>
) {
  console.log(`\n=== Running Correctness Suite: ${name} ===`);
  const matchSeed = findSeedWithBurstMatch();
  const fastConfig = {
    preDrawLockMs: 300,
    initialPeekMs: 5000,
    turnTimeoutMs: 1200,
    disconnectedTurnTimeoutMs: 500,
    transferTimeoutMs: 600,
    finalBurstMs: 400,
    reconnectGraceMs: 2000,
  };

  const srv = await startServer(fastConfig);
  try {
    // 1. Create room & connect 4 players
    const players = [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
      { id: 'p3', name: 'Charlie' },
      { id: 'p4', name: 'Dana' },
    ];
    const created = await createRoomViaHttp(srv.url, players, matchSeed.seed, fastConfig);
    const clients = await Promise.all(
      created.players.map((p) => connect(srv.url, created.roomId, p.id, p.token))
    );
    const [c1, c2, c3, c4] = clients;

    // Unauthorized & malformed checks
    const badStart = await c2.sendAction({ type: 'START_MATCH' });
    assert.equal(badStart.accepted, false, 'Non-host cannot start match');
    const malformed = await c1.sendAction(null as unknown as Record<string, unknown>);
    assert.equal(malformed.accepted, false, 'Malformed action rejected');

    // Start match
    const startRes = await c1.sendAction({ type: 'START_MATCH' });
    assert.equal(startRes.accepted, true);
    await Promise.all(clients.map((c) => c.waitForState((s) => s.phase === 'INITIAL_PEEK')));

    // Initial peeks: 2 allowed, 3rd rejected
    assert.equal((await c1.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 0 })).accepted, true);
    assert.equal((await c1.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 1 })).accepted, true);
    assert.equal((await c1.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 2 })).accepted, false, '3rd peek rejected');
    assert.equal(c1.inspectResults.length, 2);

    // Mark all ready -> PLAYING
    for (const c of clients) {
      await c.sendAction({ type: 'MARK_READY' });
    }
    await Promise.all(clients.map((c) => c.waitForState((s) => s.phase === 'PLAYING')));

    // Out-of-turn draw rejected
    assert.equal((await c2.sendAction({ type: 'DRAW' })).accepted, false, 'Out-of-turn draw rejected');

    // p1 draws and discards
    assert.equal((await c1.sendAction({ type: 'DRAW' })).accepted, true);
    assert.equal((await c1.sendAction({ type: 'DISCARD_DRAWN' })).accepted, true);
    await c1.waitForState((s) => s.burstAvailable && s.activeDiscardId !== null);
    const discardId = c1.latestState!.activeDiscardId!;

    // Pre-draw lock: c1 ends turn, then p2 cannot draw immediately (< 300ms)
    assert.equal((await c1.sendAction({ type: 'END_TURN' })).accepted, true);
    const earlyDraw = await c2.sendAction({ type: 'DRAW' });
    assert.equal(earlyDraw.accepted, false, 'Pre-draw lock should block immediate draw');

    // Concurrent burst attempts: matching player + non-matching player + duplicate requestId
    const matchingClient = clients[matchSeed.matchingPlayerIdx];
    const otherClient = clients[matchSeed.matchingPlayerIdx === 1 ? 2 : 1];

    // Send duplicate requestId twice from matchingClient AND simultaneous burst from otherClient
    const dupReqId = 'burst_dup_1';
    const [b1, b1Dup, b2] = await Promise.all([
      matchingClient.sendAction(
        {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: matchingClient.playerId,
          slotIndex: matchSeed.matchingSlot,
        },
        dupReqId
      ),
      matchingClient.sendAction(
        {
          type: 'BURST_ATTEMPT',
          discardId,
          targetPlayerId: matchingClient.playerId,
          slotIndex: matchSeed.matchingSlot,
        },
        dupReqId
      ),
      otherClient.sendAction({
        type: 'BURST_ATTEMPT',
        discardId,
        targetPlayerId: matchingClient.playerId,
        slotIndex: matchSeed.matchingSlot,
      }),
    ]);

    assert.equal(b1.accepted, true);
    assert.equal(b1Dup.duplicate, true, 'Duplicate requestId must be deduplicated');
    assert.equal(b2.accepted, true, 'Late burst is accepted as action and incurs penalty');

    await matchingClient.waitForState((s) => !s.burstAvailable);
    const otherPlayerState = matchingClient.latestState!.players.find((p) => p.id === otherClient.playerId)!;
    assert.equal(otherPlayerState.slots.length, 5, 'Late/duplicate burst should give exactly 1 penalty card');

    // Wait for pre-draw lock to expire, then p2 draws -> previous burst window expires
    await sleep(350);
    assert.equal((await c2.sendAction({ type: 'DRAW' })).accepted, true);

    // Stale burst against old discardId -> rejected without penalty
    const slotsBeforeStale = c4.latestState!.players.find((p) => p.id === 'p4')!.slots.length;
    await c4.sendAction({
      type: 'BURST_ATTEMPT',
      discardId,
      targetPlayerId: 'p4',
      slotIndex: 0,
    });
    await sleep(80);
    const slotsAfterStale = c4.latestState!.players.find((p) => p.id === 'p4')!.slots.length;
    assert.equal(slotsAfterStale, slotsBeforeStale, 'Stale burst after next draw must not penalize');

    // Guest reconnection & single-seat ownership
    const p3Token = created.players[2].token;
    const c3Replacement = await connect(srv.url, created.roomId, 'p3', p3Token);
    await sleep(100);
    assert.ok(c3.kickedReason !== null, 'Old connection must be kicked when same seat reconnects');
    const oldSendAfterKick = await c3.sendAction({ type: 'DRAW' }).catch(() => ({ accepted: false }));
    assert.equal(oldSendAfterKick.accepted, false, 'Kicked connection cannot act');

    // Verify unauthorized token fails to connect
    let authRejected = false;
    try {
      await connect(srv.url, created.roomId, 'p3', 'wrong_token_123');
    } catch {
      authRejected = true;
    }
    assert.equal(authRejected, true, 'Invalid session token must be rejected');

    await Promise.all([...clients, c3Replacement].map((c) => c.disconnect().catch(() => undefined)));
    console.log(`PASS: ${name} passed all correctness checks!`);
  } finally {
    await srv.close();
  }
}

async function testTimerPauseAndTransfer() {
  console.log('\n=== Running Mandatory Transfer Timer Pause & Timeout Test ===');
  // Find a seed where p1 discards a card matching p3's slot 0, so p2 bursts p3 and triggers transfer pause
  let targetSeed = 1;
  for (let seed = 1; seed < 5000; seed++) {
    let s = createInitialGameState('t', [
      { id: 'p1', name: 'A' },
      { id: 'p2', name: 'B' },
      { id: 'p3', name: 'C' },
    ], seed);
    s = applyGameCommand(s, { type: 'START_MATCH', actorId: 'p1' }, 1000).state;
    s = applyGameCommand(s, { type: 'PEEK_TIMEOUT' }, 20000).state;
    s = applyGameCommand(s, { type: 'DRAW', actorId: 'p1' }, 20001).state;
    if (s.pendingDraw!.card.rank === s.players[2].slots[0].card!.rank) {
      targetSeed = seed;
      break;
    }
  }

  const cfg = {
    preDrawLockMs: 100,
    initialPeekMs: 5000,
    turnTimeoutMs: 700,
    transferTimeoutMs: 1000,
  };
  const srv = createSocketIOSpikeServer(cfg);
  const port = await srv.listen(0);
  const url = `http://127.0.0.1:${port}`;

  try {
    const created = await createRoomViaHttp(
      url,
      [
        { id: 'p1', name: 'A' },
        { id: 'p2', name: 'B' },
        { id: 'p3', name: 'C' },
      ],
      targetSeed,
      cfg
    );
    const [c1, c2, c3] = await Promise.all(
      created.players.map((p) => connectSocketIOClient(url, created.roomId, p.id, p.token))
    );
    await c1.sendAction({ type: 'START_MATCH' });
    await Promise.all([c1, c2, c3].map((c) => c.sendAction({ type: 'MARK_READY' })));
    await c1.waitForState((s) => s.phase === 'PLAYING');

    await c1.sendAction({ type: 'DRAW' });
    await c1.sendAction({ type: 'DISCARD_DRAWN' });
    await c1.sendAction({ type: 'END_TURN' });
    // Now it's p2's turn with 700ms turn timer
    const discardId = c2.latestState!.activeDiscardId!;
    // p2 bursts p3's slot 0 -> triggers mandatory transfer (1000ms) and pauses p2's 700ms turn timer!
    await c2.sendAction({
      type: 'BURST_ATTEMPT',
      discardId,
      targetPlayerId: 'p3',
      slotIndex: 0,
    });
    await c2.waitForState((s) => s.pendingTransfer !== null);

    // Wait 800ms (> 700ms turnTimeoutMs, < 1000ms transferTimeoutMs) -> turn must STILL be p2!
    await sleep(800);
    assert.equal(c2.latestState!.currentTurnPlayerId, 'p2', 'Turn timer must be paused during mandatory transfer');

    // Complete transfer -> turn timer resumes and p2 is still active
    await c2.sendAction({ type: 'TRANSFER_CARD', slotIndex: 0 });
    await c2.waitForState((s) => s.pendingTransfer === null);
    assert.equal(c2.latestState!.currentTurnPlayerId, 'p2');

    // Wait for resumed turn timer to expire -> advances to p3
    await c2.waitForState((s) => s.currentTurnPlayerId === 'p3', 2000);
    console.log('PASS: Timer pause/resume during mandatory transfer verified!');

    await Promise.all([c1, c2, c3].map((c) => c.disconnect()));
  } finally {
    await srv.close();
  }
}

async function main() {
  await runSuiteForBackend(
    'Socket.IO',
    async (cfg) => {
      const srv = createSocketIOSpikeServer(cfg);
      const port = await srv.listen(0);
      return { url: `http://127.0.0.1:${port}`, close: () => srv.close() };
    },
    connectSocketIOClient
  );

  await runSuiteForBackend(
    'Colyseus',
    async (cfg) => {
      const srv = createColyseusSpikeServer(cfg);
      const port = await srv.listen(0);
      return { url: `http://127.0.0.1:${port}`, close: () => srv.close() };
    },
    connectColyseusClient
  );

  await testTimerPauseAndTransfer();
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
