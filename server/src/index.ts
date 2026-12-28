import { createServer } from 'node:http';
import type { ProjectedGameState, PublicEvent } from '@kabbo/shared';
import { DEFAULT_DRAIN_GRACE_MS, RoomManager, type DrainResult } from './application/roomManager.js';
import { createHttpHandler } from './adapters/httpRoutes.js';
import { attachSocketGateway } from './adapters/socketGateway.js';
import { createHealthMonitor } from './adapters/health.js';
import { logOperation } from './adapters/logger.js';
import { createStaticHandler } from './adapters/staticFiles.js';

export interface KabboServerOptions {
  allowedOrigins?: string[];
  now?: () => number;
  idleTtlMs?: number;
  endedTtlMs?: number;
  bootstrapPerMinutePerIp?: number;
  host?: string;
  staticDirectory?: string;
  operatorToken?: string;
  trustedProxyIp?: string;
  loadMode?: boolean;
  drainGraceMs?: number;
}

export async function startKabboServer(port = 0, options: KabboServerOptions = {}) {
  if (options.loadMode && !options.operatorToken) throw new Error('Load mode requires an operator token');
  const staticFiles = options.staticDirectory && await createStaticHandler(options.staticDirectory);
  const monitor = options.operatorToken ? createHealthMonitor() : undefined;
  let draining = false;
  let invariantFailures = 0;
  const epoch = Date.now() - performance.now();
  const now = options.now ?? (() => Math.floor(epoch + performance.now()));
  let emitStateFn: (
    roomCode: string,
    playerId: string,
    state: ProjectedGameState,
    events: PublicEvent[],
  ) => void = () => {};
  let kickSocketFn: (socketId: string, reason: string) => void = () => {};
  let bindCommittedFn: (roomCode: string, playerId: string, socketId: string) => void = () => {};
  let revokePlayerFn: (playerId: string, reason: string) => void = () => {};

  const allowedOrigins =
    options.allowedOrigins ??
    (process.env.KABBO_ALLOWED_ORIGINS
      ? process.env.KABBO_ALLOWED_ORIGINS.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined);

  const roomManager = new RoomManager({
    now,
    ...(options.idleTtlMs !== undefined ? { idleTtlMs: options.idleTtlMs } : {}),
    ...(options.endedTtlMs !== undefined ? { endedTtlMs: options.endedTtlMs } : {}),
    onEmitState: (roomCode, playerId, state, events) =>
      emitStateFn(roomCode, playerId, state, events),
    onKickSocket: (socketId, reason) => kickSocketFn(socketId, reason),
    onBindCommitted: (roomCode, playerId, socketId) =>
      bindCommittedFn(roomCode, playerId, socketId),
    onRevokeSeat: (_roomCode, playerId, reason) => revokePlayerFn(playerId, reason),
    onRoomCorrupted: () => {
      invariantFailures++;
      logOperation('room_corrupted');
    },
  });

  const httpServer = createServer(
    createHttpHandler(roomManager, {
      ...(allowedOrigins ? { allowedOrigins } : {}),
      now,
      draining: () => draining || roomManager.isDraining(),
      ...(staticFiles ? { staticFiles } : {}),
      ...(options.trustedProxyIp ? { trustedProxyIp: options.trustedProxyIp } : {}),
      ...(options.operatorToken ? { operatorToken: options.operatorToken } : {}),
      operatorSnapshot: () => ({
        ...monitor?.sample(),
        ...roomManager.operationalCounts(),
        ...gateway.operationalCounts(),
        invariantFailures,
        loadMode: options.loadMode === true,
      }),
      onError: () => logOperation('request_failed'),
      ...(options.bootstrapPerMinutePerIp !== undefined
        ? { bootstrapPerMinutePerIp: options.bootstrapPerMinutePerIp }
        : {}),
    }),
  );
  const gateway = attachSocketGateway(httpServer, roomManager, {
    ...(allowedOrigins ? { allowedOrigins } : {}),
    now,
    draining: () => draining || roomManager.isDraining(),
    ...(monitor ? { recordQueueWait: monitor.recordQueueWait, recordOutcome: monitor.recordOutcome } : {}),
  });
  emitStateFn = gateway.emitState;
  kickSocketFn = gateway.kickSocket;
  bindCommittedFn = gateway.bindCommitted;
  revokePlayerFn = gateway.revokePlayer;

  return new Promise<{
    port: number;
    close: () => Promise<void>;
    drainAndClose: (graceMs?: number) => Promise<DrainResult>;
    isDraining: () => boolean;
    isReady: () => boolean;
    roomManager: RoomManager;
  }>((resolve, reject) => {
    const onListenError = (error: Error) => {
      monitor?.close();
      void gateway.io.close();
      reject(error);
    };
    httpServer.once('error', onListenError);
    httpServer.listen(port, options.host ?? '127.0.0.1', () => {
      httpServer.off('error', onListenError);
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : port;
      let closing: Promise<void> | undefined;
      let drainingClose: Promise<DrainResult> | undefined;
      const closeTransport = () => {
        if (closing) return closing;
        draining = true;
        roomManager.stop();
        monitor?.close();
        const deadline = setTimeout(() => httpServer.closeAllConnections(), 5000);
        deadline.unref();
        closing = gateway.io.close().then(() => {}, () => {
          throw new Error('SERVER_CLOSE_FAILED');
        }).finally(() => clearTimeout(deadline));
        return closing;
      };
      resolve({
        port: actualPort,
        roomManager,
        isDraining: () => draining || roomManager.isDraining(),
        isReady: () => !draining && !roomManager.isDraining(),
        close: closeTransport,
        drainAndClose: (graceMs?: number) => {
          if (drainingClose) return drainingClose;
          draining = true;
          const budget = graceMs ?? options.drainGraceMs ?? DEFAULT_DRAIN_GRACE_MS;
          drainingClose = roomManager.drainAndStop(budget).then(async (result) => {
            await closeTransport();
            return result;
          });
          return drainingClose;
        },
      });
    });
  });
}
