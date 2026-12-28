import http from 'node:http';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { Server, Socket } from 'socket.io';
import { RoomController } from '../../engine/src/roomController.js';
import { GameConfig, PrivateEvent, PublicEvent } from '../../engine/src/types.js';

export interface SocketIORoomEntry {
  controller: RoomController;
  socketsByPlayer: Map<string, Socket>;
}

export function createSocketIOSpikeServer(defaultConfig: Partial<GameConfig> = {}) {
  const rooms = new Map<string, SocketIORoomEntry>();
  const loopDelay = monitorEventLoopDelay({ resolution: 10 });
  loopDelay.enable();
  const startCpu = process.cpuUsage();
  const startTime = Date.now();

  const httpServer = http.createServer(async (req, res) => {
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
          roomsCount: rooms.size,
          eventLoopLagP50Ms: Number((loopDelay.percentile(50) / 1e6).toFixed(3)),
          eventLoopLagP95Ms: Number((loopDelay.percentile(95) / 1e6).toFixed(3)),
          eventLoopLagP99Ms: Number((loopDelay.percentile(99) / 1e6).toFixed(3)),
        })
      );
      return;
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
      const socketsByPlayer = new Map<string, Socket>();

      const controller = new RoomController(
        roomId,
        players,
        {
          onStateUpdated: () => {
            for (const [pid, sock] of socketsByPlayer.entries()) {
              sock.emit('state', controller.getProjectedState(pid));
            }
          },
          onPrivateEvent: (ev: PrivateEvent) => {
            const sock = socketsByPlayer.get(ev.targetPlayerId);
            if (sock) sock.emit('inspect_result', ev.payload);
          },
          onPublicEvent: (ev: PublicEvent) => {
            io.to(roomId).emit('public_event', ev);
          },
          onKickConnection: (_pid, oldConnId, reason) => {
            const oldSock = io.sockets.sockets.get(oldConnId);
            if (oldSock) {
              oldSock.emit('kicked', { reason });
              oldSock.disconnect(true);
            }
          },
        },
        parsed.seed ?? 12345,
        { ...defaultConfig, ...parsed.config }
      );

      rooms.set(roomId, { controller, socketsByPlayer });
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          roomId,
          players: players.map((p) => ({
            id: p.id,
            name: p.name,
            token: controller.getTokenForPlayer(p.id),
          })),
        })
      );
      return;
    }

    res.writeHead(404);
    res.end('Not Found');
  });

  const io = new Server(httpServer, {
    cors: { origin: '*' },
    transports: ['websocket'],
  });

  io.use((socket, next) => {
    const { roomId, playerId, token } = socket.handshake.auth as {
      roomId?: string;
      playerId?: string;
      token?: string;
    };
    if (!roomId || !playerId || !token) {
      return next(new Error('MISSING_AUTH'));
    }
    const entry = rooms.get(roomId);
    if (!entry || !entry.controller.validateSession(playerId, token)) {
      return next(new Error('UNAUTHORIZED'));
    }
    socket.data.roomId = roomId;
    socket.data.playerId = playerId;
    socket.data.token = token;
    next();
  });

  io.on('connection', async (socket) => {
    const roomId = socket.data.roomId as string;
    const playerId = socket.data.playerId as string;
    const token = socket.data.token as string;
    const entry = rooms.get(roomId);
    if (!entry) {
      socket.disconnect(true);
      return;
    }

    const res = await entry.controller.connectPlayer(playerId, token, socket.id);
    if (!res.ok) {
      socket.disconnect(true);
      return;
    }

    entry.socketsByPlayer.set(playerId, socket);
    await socket.join(roomId);
    socket.emit('state', entry.controller.getProjectedState(playerId));

    socket.on('action', async (msg: { requestId?: string; action: unknown }, ack?: (r: unknown) => void) => {
      if (!msg || typeof msg !== 'object' || !msg.action || typeof msg.action !== 'object') {
        ack?.({ accepted: false, reason: 'MALFORMED_ACTION' });
        return;
      }
      const actionObj = { ...(msg.action as Record<string, unknown>), actorId: playerId } as Parameters<
        RoomController['dispatchClientAction']
      >[3];
      const result = await entry.controller.dispatchClientAction(
        playerId,
        socket.id,
        msg.requestId,
        actionObj
      );
      ack?.(result);
    });

    socket.on('disconnect', async () => {
      if (entry.socketsByPlayer.get(playerId)?.id === socket.id) {
        entry.socketsByPlayer.delete(playerId);
      }
      await entry.controller.disconnectPlayer(playerId, socket.id);
    });
  });

  return {
    httpServer,
    io,
    rooms,
    async listen(port = 0): Promise<number> {
      await new Promise<void>((resolve) => httpServer.listen(port, '127.0.0.1', resolve));
      const addr = httpServer.address();
      return typeof addr === 'object' && addr ? addr.port : port;
    },
    async close(): Promise<void> {
      loopDelay.disable();
      for (const entry of rooms.values()) entry.controller.dispose();
      rooms.clear();
      await io.close();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('socketio-proto\\src\\server.ts')) {
  const port = Number(process.env.PORT ?? 4001);
  const srv = createSocketIOSpikeServer();
  srv.listen(port).then((p) => {
    console.log(`Socket.IO spike server listening on http://127.0.0.1:${p}`);
  });
}
