import http from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Server, Room, Client } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { StateView } from '@colyseus/schema';
import { RoomController } from '../../engine/src/roomController.js';
import { GameConfig, GameState, PrivateEvent, PublicEvent } from '../../engine/src/types.js';
import { KabboRoomState, PlayerSchema, SlotSchema } from './schema.js';

interface PreRegisteredRoom {
  roomId: string;
  players: { id: string; name: string }[];
  seed: number;
  config: Partial<GameConfig>;
  controller?: RoomController;
}

const roomRegistry = new Map<string, PreRegisteredRoom>();

export class KabboColyseusRoom extends Room<{ state: KabboRoomState }> {
  state = new KabboRoomState();
  private controller!: RoomController;
  private clientsByPlayer = new Map<string, Client>();

  onCreate(options: { kabboRoomId: string }) {
    const reg = roomRegistry.get(options.kabboRoomId);
    if (!reg) {
      throw new Error(`Unknown kabboRoomId: ${options.kabboRoomId}`);
    }
    this.autoDispose = false;
    this.maxClients = reg.players.length + 2; // allow replacement handshake before kick

    this.controller = new RoomController(
      reg.roomId,
      reg.players,
      {
        onStateUpdated: (gameState) => {
          this.syncSchemaFromGameState(gameState);
        },
        onPrivateEvent: (ev: PrivateEvent) => {
          const client = this.clientsByPlayer.get(ev.targetPlayerId);
          if (client) {
            client.send('inspect_result', ev.payload);
          }
        },
        onPublicEvent: (ev: PublicEvent) => {
          this.broadcast('public_event', ev);
        },
        onKickConnection: (_pid, oldConnId, reason) => {
          const oldClient = this.clients.find((c) => c.sessionId === oldConnId);
          if (oldClient) {
            oldClient.send('kicked', { reason });
            oldClient.leave(4001);
          }
        },
      },
      reg.seed,
      reg.config
    );
    reg.controller = this.controller;
    this.syncSchemaFromGameState(this.controller.getState());

    this.onMessage('action', async (client, msg: { ackId?: number; requestId?: string; action: unknown }) => {
      const playerId = (client.userData as { playerId?: string } | undefined)?.playerId;
      if (!playerId || !msg || typeof msg !== 'object' || !msg.action || typeof msg.action !== 'object') {
        client.send('action_ack', { ackId: msg?.ackId, requestId: msg?.requestId, accepted: false, reason: 'MALFORMED_ACTION' });
        return;
      }
      const actionObj = { ...(msg.action as Record<string, unknown>), actorId: playerId } as Parameters<
        RoomController['dispatchClientAction']
      >[3];
      const result = await this.controller.dispatchClientAction(
        playerId,
        client.sessionId,
        msg.requestId,
        actionObj
      );
      client.send('action_ack', { ackId: msg.ackId, requestId: msg.requestId, ...result });
    });
  }

  onAuth(_client: Client, options: { roomId?: string; playerId?: string; token?: string }) {
    if (!options?.playerId || !options?.token || !this.controller) {
      throw new Error('MISSING_AUTH');
    }
    if (!this.controller.validateSession(options.playerId, options.token)) {
      throw new Error('UNAUTHORIZED');
    }
    return { playerId: options.playerId, token: options.token };
  }

  async onJoin(client: Client, options: { playerId: string; token: string }) {
    const playerId = options.playerId;
    client.userData = { playerId };
    client.view = new StateView();

    const res = await this.controller.connectPlayer(playerId, options.token, client.sessionId);
    if (!res.ok) {
      client.leave(4003);
      return;
    }

    this.clientsByPlayer.set(playerId, client);
    const pSchema = this.state.players.get(playerId);
    if (pSchema) {
      client.view.add(pSchema);
    }
  }

  async onLeave(client: Client) {
    const playerId = (client.userData as { playerId?: string } | undefined)?.playerId;
    if (!playerId) return;
    if (this.clientsByPlayer.get(playerId)?.sessionId === client.sessionId) {
      this.clientsByPlayer.delete(playerId);
    }
    await this.controller.disconnectPlayer(playerId, client.sessionId);
  }

  onDispose() {
    this.controller?.dispose();
  }

  private syncSchemaFromGameState(gs: GameState) {
    const revealAll = gs.phase === 'ENDED';
    this.state.roomId = gs.roomId;
    this.state.phase = gs.phase;
    this.state.hostPlayerId = gs.hostPlayerId;
    this.state.drawPileCount = gs.drawPile.length;

    const top = gs.discardPile.length > 0 ? gs.discardPile[gs.discardPile.length - 1] : null;
    this.state.hasTopDiscard = Boolean(top);
    if (top) {
      this.state.topDiscardId = top.discardId;
      this.state.topDiscardCard.id = top.card.id;
      this.state.topDiscardCard.suit = top.card.suit;
      this.state.topDiscardCard.rank = top.card.rank;
    }

    const cur = gs.players[gs.currentTurnIndex];
    this.state.currentTurnPlayerId = cur ? cur.id : '';
    this.state.turnActionCompleted = gs.turnActionCompleted;
    this.state.turnDeadlineMs = gs.turnDeadlineMs ?? 0;
    this.state.peekDeadlineMs = gs.peekDeadlineMs ?? 0;
    this.state.preDrawLockUntilMs = gs.preDrawLockUntilMs ?? 0;
    this.state.burstAvailable = Boolean(gs.burstWindow && !gs.burstWindow.claimed);
    this.state.activeDiscardId = gs.burstWindow ? gs.burstWindow.discardId : 0;

    this.state.pendingPowerPlayerId = gs.pendingPower?.playerId ?? '';
    this.state.pendingPowerType = gs.pendingPower?.powerType ?? '';
    this.state.pendingPowerHasInspected = Boolean(gs.pendingPower?.inspectedTarget);

    this.state.pendingTransferFrom = gs.pendingTransfer?.fromPlayerId ?? '';
    this.state.pendingTransferTo = gs.pendingTransfer?.toPlayerId ?? '';
    this.state.pendingTransferTargetSlot = gs.pendingTransfer?.targetSlotIndex ?? -1;
    this.state.pendingTransferExpiresAtMs = gs.pendingTransfer?.expiresAtMs ?? 0;
    this.state.kabboCallerId = gs.kabboCallerId ?? '';

    this.state.winnerIds.clear();
    for (const w of gs.winnerIds) this.state.winnerIds.push(w);
    this.state.scores.clear();
    if (gs.scores) {
      for (const [k, v] of Object.entries(gs.scores)) {
        this.state.scores.set(k, v);
      }
    }

    for (const p of gs.players) {
      let ps = this.state.players.get(p.id);
      if (!ps) {
        ps = new PlayerSchema();
        ps.id = p.id;
        ps.name = p.name;
        ps.seatIndex = p.seatIndex;
        this.state.players.set(p.id, ps);
        const cl = this.clientsByPlayer.get(p.id);
        if (cl?.view) cl.view.add(ps);
      }
      ps.ready = p.ready;
      ps.connected = p.connected;
      ps.abandoned = p.abandoned;
      ps.initialPeeksRemaining = p.initialPeeksRemaining;

      const hasDraw = Boolean(gs.pendingDraw && gs.pendingDraw.playerId === p.id);
      ps.hasPendingDraw = hasDraw;
      if (hasDraw && gs.pendingDraw) {
        ps.pendingDrawCard.id = gs.pendingDraw.card.id;
        ps.pendingDrawCard.suit = gs.pendingDraw.card.suit;
        ps.pendingDrawCard.rank = gs.pendingDraw.card.rank;
      } else {
        ps.pendingDrawCard.id = -1;
        ps.pendingDrawCard.suit = '';
        ps.pendingDrawCard.rank = 0;
      }

      while (ps.slots.length < p.slots.length) {
        ps.slots.push(new SlotSchema());
      }
      for (let i = 0; i < p.slots.length; i++) {
        const src = p.slots[i];
        const dst = ps.slots[i];
        dst.slotIndex = src.slotIndex;
        dst.occupied = src.card !== null;
        if (revealAll && src.card) {
          dst.hasRevealedCard = true;
          dst.revealedCard.id = src.card.id;
          dst.revealedCard.suit = src.card.suit;
          dst.revealedCard.rank = src.card.rank;
        } else {
          dst.hasRevealedCard = false;
          dst.revealedCard.id = -1;
          dst.revealedCard.suit = '';
          dst.revealedCard.rank = 0;
        }
      }
    }
  }
}

export function createColyseusSpikeServer(defaultConfig: Partial<GameConfig> = {}) {
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  const startCpu = process.cpuUsage();
  const startTime = Date.now();
  const createdControllers: RoomController[] = [];

  const httpServer = http.createServer();

  const handleCustomRoutes = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> => {
    if (req.method === 'GET' && req.url === '/health') {
      const mem = process.memoryUsage();
      const cpu = process.cpuUsage(startCpu);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          rssBytes: mem.rss,
          heapUsedBytes: mem.heapUsed,
          cpuUserMs: Number((cpu.user / 1000).toFixed(1)),
          cpuSystemMs: Number((cpu.system / 1000).toFixed(1)),
          uptimeMs: Date.now() - startTime,
          roomsCount: roomRegistry.size,
          eventLoopLagP50Ms: Number((loopDelay.percentile(50) / 1e6).toFixed(3)),
          eventLoopLagP95Ms: Number((loopDelay.percentile(95) / 1e6).toFixed(3)),
          eventLoopLagP99Ms: Number((loopDelay.percentile(99) / 1e6).toFixed(3)),
        })
      );
      return true;
    }

    if (req.method === 'POST' && req.url === '/rooms') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const parsed = JSON.parse(body || '{}') as {
        roomId?: string;
        players?: { id: string; name: string }[];
        seed?: number;
        config?: Partial<GameConfig>;
      };
      const roomId = parsed.roomId ?? `room_${Math.random().toString(36).slice(2, 8)}`;
      const players = parsed.players ?? [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ];
      roomRegistry.set(roomId, {
        roomId,
        players,
        seed: parsed.seed ?? 12345,
        config: { ...defaultConfig, ...parsed.config },
      });

      const { matchMaker } = await import('@colyseus/core');
      await matchMaker.createRoom('kabbo', { kabboRoomId: roomId });
      const reg = roomRegistry.get(roomId)!;
      const ctrl = reg.controller!;
      createdControllers.push(ctrl);

      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          roomId,
          players: players.map((p) => ({
            id: p.id,
            name: p.name,
            token: ctrl.getTokenForPlayer(p.id),
          })),
        })
      );
      return true;
    }

    return false;
  };

  const gameServer = new Server({
    transport: new WebSocketTransport({ server: httpServer }),
  });
  gameServer.define('kabbo', KabboColyseusRoom).filterBy(['kabboRoomId']);

  return {
    httpServer,
    gameServer,
    async listen(port = 0): Promise<number> {
      await gameServer.listen(port, '127.0.0.1');
      const colyseusListeners = httpServer.rawListeners('request').slice();
      httpServer.removeAllListeners('request');
      httpServer.on('request', async (req, res) => {
        if (await handleCustomRoutes(req, res)) return;
        for (const fn of colyseusListeners) {
          (fn as (req: http.IncomingMessage, res: http.ServerResponse) => void).call(httpServer, req, res);
        }
      });
      const addr = httpServer.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    async close(): Promise<void> {
      loopDelay.disable();
      for (const c of createdControllers) c.dispose();
      roomRegistry.clear();
      await gameServer.gracefullyShutdown(false);
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('colyseus-proto\\src\\server.ts')) {
  const port = Number(process.env.PORT ?? 4002);
  const srv = createColyseusSpikeServer();
  srv.listen(port).then((p) => {
    console.log(`Colyseus spike server listening on http://127.0.0.1:${p}`);
  });
}
