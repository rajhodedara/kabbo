import { createServer } from 'node:http';
import { RoomManager } from './application/roomManager.js';
import { createHttpHandler } from './adapters/httpRoutes.js';
import { attachSocketGateway } from './adapters/socketGateway.js';

export interface KabboServerOptions {
  allowedOrigins?: string[];
  now?: () => number;
  idleTtlMs?: number;
  endedTtlMs?: number;
  bootstrapPerMinutePerIp?: number;
}

export function startKabboServer(port = 0, options: KabboServerOptions = {}) {
  let emitStateFn: (
    roomCode: string,
    playerId: string,
    state: unknown,
    events: unknown[],
  ) => void = () => {};
  let kickSocketFn: (socketId: string, reason: string) => void = () => {};
  let revokePlayerFn: (playerId: string, reason: string) => void = () => {};

  const allowedOrigins =
    options.allowedOrigins ??
    (process.env.KABBO_ALLOWED_ORIGINS
      ? process.env.KABBO_ALLOWED_ORIGINS.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined);

  const roomManager = new RoomManager({
    ...(options.now ? { now: options.now } : {}),
    ...(options.idleTtlMs !== undefined ? { idleTtlMs: options.idleTtlMs } : {}),
    ...(options.endedTtlMs !== undefined ? { endedTtlMs: options.endedTtlMs } : {}),
    onEmitState: (roomCode, playerId, state, events) =>
      emitStateFn(roomCode, playerId, state, events),
    onKickSocket: (socketId, reason) => kickSocketFn(socketId, reason),
    onRevokeSeat: (_roomCode, playerId, reason) => revokePlayerFn(playerId, reason),
  });

  const httpServer = createServer(
    createHttpHandler(roomManager, {
      ...(allowedOrigins ? { allowedOrigins } : {}),
      ...(options.now ? { now: options.now } : {}),
      ...(options.bootstrapPerMinutePerIp !== undefined
        ? { bootstrapPerMinutePerIp: options.bootstrapPerMinutePerIp }
        : {}),
    }),
  );
  const gateway = attachSocketGateway(httpServer, roomManager, {
    ...(allowedOrigins ? { allowedOrigins } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  emitStateFn = gateway.emitState;
  kickSocketFn = gateway.kickSocket;
  revokePlayerFn = gateway.revokePlayer;

  return new Promise<{
    port: number;
    close: () => Promise<void>;
    roomManager: RoomManager;
  }>((resolve) => {
    httpServer.listen(port, '127.0.0.1', () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      resolve({
        port: actualPort,
        roomManager,
        close: async () => {
          roomManager.disposeAll();
          await gateway.io.close();
          await new Promise<void>((res) => httpServer.close(() => res()));
        },
      });
    });
  });
}
