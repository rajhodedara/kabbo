import assert from 'node:assert/strict';
import { createSocketIOSpikeServer } from '../socketio-proto/src/server.js';
import { createColyseusSpikeServer } from '../colyseus-proto/src/server.js';
import {
  connectColyseusClient,
  connectSocketIOClient,
  createRoomViaHttp,
  UnifiedClient,
} from './clientAdapter.js';
import { applyGameCommand, createInitialGameState } from '../engine/src/kabboEngine.js';

function findSeedWhereP1DrawsRank(targetRank: number): number {
  for (let seed = 1; seed < 5000; seed++) {
    let s = createInitialGameState('sec', [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ], seed);
    s = applyGameCommand(s, { type: 'START_MATCH', actorId: 'p1' }, 1000).state;
    s = applyGameCommand(s, { type: 'PEEK_TIMEOUT' }, 20000).state;
    s = applyGameCommand(s, { type: 'DRAW', actorId: 'p1' }, 20001).state;
    if (s.pendingDraw!.card.rank === targetRank) return seed;
  }
  throw new Error(`No seed found for rank ${targetRank}`);
}

function assertPayloadNeverContainsCard(
  payloads: unknown[],
  secretCardId: number,
  label: string
) {
  const serialized = JSON.stringify(payloads);
  // Check for `"id":<secretCardId>` in any decoded payload
  const needle = `"id":${secretCardId}`;
  assert.equal(
    serialized.includes(needle),
    false,
    `SECURITY LEAK (${label}): secret card id ${secretCardId} appeared in client wire payloads!`
  );
}

async function runSecuritySuite(
  name: string,
  startServer: (cfg: Record<string, unknown>) => Promise<{ url: string; close: () => Promise<void> }>,
  connect: (url: string, roomId: string, playerId: string, token: string) => Promise<UnifiedClient>
) {
  console.log(`\n=== Running Security & Leak Audit: ${name} ===`);
  // Seed where p1's first draw is a King (rank 13) so we can test private draw + King inspect + reconnect
  const kingSeed = findSeedWhereP1DrawsRank(13);
  const cfg = { preDrawLockMs: 50, initialPeekMs: 10000, turnTimeoutMs: 10000 };
  const srv = await startServer(cfg);

  try {
    const created = await createRoomViaHttp(
      srv.url,
      [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      kingSeed,
      cfg
    );

    // Compute ground-truth cards for this seed
    let truth = createInitialGameState(created.roomId, [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ], kingSeed, cfg);
    truth = applyGameCommand(truth, { type: 'START_MATCH', actorId: 'p1' }, 1000).state;
    const p1Slot0Id = truth.players[0].slots[0].card!.id;
    const p2Slot0Id = truth.players[1].slots[0].card!.id;
    const p2Slot1Id = truth.players[1].slots[1].card!.id;
    const deckTopCardId = truth.drawPile[truth.drawPile.length - 1].id;
    const deckSecondCardId = truth.drawPile[truth.drawPile.length - 2].id;

    const c1 = await connect(srv.url, created.roomId, 'p1', created.players[0].token);
    const c2 = await connect(srv.url, created.roomId, 'p2', created.players[1].token);

    await c1.sendAction({ type: 'START_MATCH' });
    await Promise.all([c1.waitForState((s) => s.phase === 'INITIAL_PEEK'), c2.waitForState((s) => s.phase === 'INITIAL_PEEK')]);

    // 1. Initial inspection: p1 inspects slot 0; p2 must NOT see p1Slot0Id in any payload
    assert.equal((await c1.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 0 })).accepted, true);
    assert.equal(c1.inspectResults.length, 1);
    assert.equal(c1.inspectResults[0].card.id, p1Slot0Id);
    assert.equal(c2.inspectResults.length, 0);
    assertPayloadNeverContainsCard(c2.rawPayloads, p1Slot0Id, `${name} p2 during p1 initial peek`);
    assertPayloadNeverContainsCard(c1.rawPayloads, deckTopCardId, `${name} p1 deck order`);
    assertPayloadNeverContainsCard(c2.rawPayloads, deckSecondCardId, `${name} p2 deck order`);

    // 2. Reconnect DURING initial peek: p1 reconnects -> initialPeeksRemaining must stay 1, no leak
    await c1.disconnect();
    const c1Reconn = await connect(srv.url, created.roomId, 'p1', created.players[0].token);
    await c1Reconn.waitForState((s) => s.phase === 'INITIAL_PEEK');
    // p1 can do 1 more peek (slot 1), then 3rd peek must fail
    assert.equal((await c1Reconn.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 1 })).accepted, true);
    assert.equal((await c1Reconn.sendAction({ type: 'INSPECT_INITIAL', slotIndex: 2 })).accepted, false, 'Reconnect must not reset initial peeks');
    assertPayloadNeverContainsCard(c1Reconn.rawPayloads, p2Slot0Id, `${name} p1 reconnect during peek`);

    await c1Reconn.sendAction({ type: 'MARK_READY' });
    await c2.sendAction({ type: 'MARK_READY' });
    await Promise.all([c1Reconn.waitForState((s) => s.phase === 'PLAYING'), c2.waitForState((s) => s.phase === 'PLAYING')]);

    // 3. Unauthorized inspection request during play
    const unauthInspect = await c2.sendAction({
      type: 'POWER_INSPECT',
      targetPlayerId: 'p1',
      slotIndex: 0,
    });
    assert.equal(unauthInspect.accepted, false, 'Unauthorized inspection must be rejected');

    // 4. Private drawn-card visibility: p1 draws King (deckTopCardId)
    assert.equal((await c1Reconn.sendAction({ type: 'DRAW' })).accepted, true);
    await c1Reconn.waitForState((s) => s.myPendingDraw !== null);
    assert.equal(c1Reconn.latestState!.myPendingDraw!.id, deckTopCardId);
    assert.equal(c2.latestState!.myPendingDraw, null, 'Opponent must not see myPendingDraw');
    assertPayloadNeverContainsCard(c2.rawPayloads, deckTopCardId, `${name} p2 during p1 private draw`);

    // 5. Reconnect DURING private draw: p1 reconnects and still sees their pending draw, p2 still does not
    await c1Reconn.disconnect();
    const c1Reconn2 = await connect(srv.url, created.roomId, 'p1', created.players[0].token);
    await c1Reconn2.waitForState((s) => s.myPendingDraw !== null);
    assert.equal(c1Reconn2.latestState!.myPendingDraw!.id, deckTopCardId);
    assertPayloadNeverContainsCard(c2.rawPayloads, deckTopCardId, `${name} p2 after p1 reconnect during draw`);

    // 6. King power: p1 uses King, tries invalid self-inspect (rejected), then valid opponent inspect (p2 slot 0)
    assert.equal((await c1Reconn2.sendAction({ type: 'USE_POWER' })).accepted, true);
    const badKingSelf = await c1Reconn2.sendAction({
      type: 'POWER_INSPECT',
      targetPlayerId: 'p1',
      slotIndex: 0,
    });
    assert.equal(badKingSelf.accepted, false, 'King cannot inspect own card');

    assert.equal(
      (await c1Reconn2.sendAction({ type: 'POWER_INSPECT', targetPlayerId: 'p2', slotIndex: 0 })).accepted,
      true
    );
    assert.equal(c1Reconn2.inspectResults[0].card.id, p2Slot0Id);
    assertPayloadNeverContainsCard(c1Reconn2.rawPayloads, p2Slot1Id, `${name} p1 must not see uninspected p2 slot 1`);

    // Complete King without swap -> reconnect AFTER private inspection -> inspected card must NOT be in state
    assert.equal((await c1Reconn2.sendAction({ type: 'KING_SWAP', ownSlotIndex: null })).accepted, true);
    await c1Reconn2.disconnect();
    const c1After = await connect(srv.url, created.roomId, 'p1', created.players[0].token);
    await c1After.waitForState((s) => s.phase === 'PLAYING');
    assertPayloadNeverContainsCard(c1After.rawPayloads, p2Slot0Id, `${name} p1 reconnect after King inspect`);

    await Promise.all([c1After.disconnect(), c2.disconnect()]);
    console.log(`PASS: ${name} passed all hidden-information security & wire audits!`);
  } finally {
    await srv.close();
  }
}

async function main() {
  await runSecuritySuite(
    'Socket.IO',
    async (cfg) => {
      const srv = createSocketIOSpikeServer(cfg);
      const port = await srv.listen(0);
      return { url: `http://127.0.0.1:${port}`, close: () => srv.close() };
    },
    connectSocketIOClient
  );

  await runSecuritySuite(
    'Colyseus',
    async (cfg) => {
      const srv = createColyseusSpikeServer(cfg);
      const port = await srv.listen(0);
      return { url: `http://127.0.0.1:${port}`, close: () => srv.close() };
    },
    connectColyseusClient
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
