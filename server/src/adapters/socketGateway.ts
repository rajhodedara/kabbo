import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import {
  LIMITS,
  type ActionAck,
  type ProjectedGameState,
  type PublicEvent,
} from '@kabbo/shared';
import type { RoomManager } from '../application/roomManager.js';
import {
  actionEnvelopeSchema,
  isOriginAllowed,
  SlidingWindowLimiter,
  socketAuthSchema,
} from './validation.js';

export function attachSocketGateway(
  httpServer: HttpServer,
  roomManager: RoomManager,
  options: {
    allowedOrigins?: string[];
    now?: () => number;
    draining?: () => boolean;
    recordQueueWait?: (ms: number) => void;
    recordOutcome?: (result: ActionAck) => void;
  } = {},
) {
  const io = new SocketIOServer(httpServer, {
    serveClient: false,
    maxHttpBufferSize: LIMITS.maxPayloadBytes,
    cors: {
      origin: (_origin, callback) => {
        callback(null, true);
      },
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (!isOriginAllowed(origin, req.headers.host, options.allowedOrigins)) {
        callback('FORBIDDEN_ORIGIN', false);
        return;
      }
      callback(null, true);
    },
    // connectionStateRecovery intentionally disabled: reauthenticate and project afresh
  });

  // Enforce origin policy on all WebSocket upgrades, including existing-session polling upgrades
  httpServer.prependListener('upgrade', (req, socket) => {
    const origin = req.headers.origin;
    if (!isOriginAllowed(origin, req.headers.host, options.allowedOrigins)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  });

  const actionLimiter = new SlidingWindowLimiter(LIMITS.actionsPerSecondPerSeat, 1000);
  const syncLimiter = new SlidingWindowLimiter(LIMITS.actionsPerSecondPerSeat, 1000);
  const now = options.now ?? (() => Date.now());
  const socketsByPlayer = new Map<string, Socket>();
  const socketsById = new Map<string, Socket>();

  io.use((socket, next) => {
    const parsed = socketAuthSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) {
      return next(new Error('UNAUTHORIZED'));
    }
    const verified = roomManager.authenticate(parsed.data.roomCode, parsed.data.sessionToken);
    if (!verified || verified.playerId !== parsed.data.playerId) {
      return next(new Error('UNAUTHORIZED'));
    }
    if (options.draining?.() && !roomManager.isRoomActive(verified.entry.roomCode)) {
      return next(new Error('SHUTTING_DOWN'));
    }
    socket.data.roomCode = verified.entry.roomCode;
    socket.data.playerId = verified.playerId;
    socket.data.controller = verified.entry.controller;
    next();
  });

  io.on('connection', async (socket) => {
    const playerId = socket.data.playerId as string;
    const controller = socket.data.controller as NonNullable<
      ReturnType<RoomManager['authenticate']>
    >['entry']['controller'];

    socket.on('disconnect', () => {
      socketsById.delete(socket.id);
      if (socketsByPlayer.get(playerId)?.id === socket.id) {
        socketsByPlayer.delete(playerId);
      }
      void controller.unbindSocket(socket.id).catch(() => {});
    });

    try {
      socketsById.set(socket.id, socket);
      const snapshot = await controller.bindSocket(playerId, socket.id);
      if (!socket.connected) {
        socketsById.delete(socket.id);
        return;
      }
      if (socketsByPlayer.get(playerId)?.id !== socket.id) {
        socket.disconnect(true);
        return;
      }
      socket.emit('bind', {
        playerId,
        nextActionSeq: controller.getNextActionSeq(playerId),
        state: snapshot,
      });
    } catch {
      socketsById.delete(socket.id);
      if (socketsByPlayer.get(playerId)?.id === socket.id) {
        socketsByPlayer.delete(playerId);
      }
      socket.disconnect(true);
      return;
    }

    socket.on('action', async (rawPayload: unknown, ack?: (res: ActionAck) => void) => {
      const reply = (result: ActionAck) => {
        options.recordOutcome?.(result);
        if (typeof ack === 'function') ack(result);
      };
      const parsed = actionEnvelopeSchema.safeParse(rawPayload);
      if (!parsed.success) {
        reply({
          requestId: '00000000-0000-0000-0000-000000000000',
          matchId: 0,
          accepted: false,
          reason: 'INVALID_PAYLOAD',
          stateRevision: 0,
        });
        return;
      }

      const duplicateAck = controller.peekDuplicate(socket.id, parsed.data);
      if (!duplicateAck && !actionLimiter.allow(playerId, now())) {
        reply({
          requestId: parsed.data.requestId,
          matchId: parsed.data.matchId,
          accepted: false,
          reason: 'RATE_LIMITED',
          stateRevision: 0,
        });
        return;
      }

      try {
        const result = await controller.enqueueAction(socket.id, parsed.data, options.recordQueueWait);
        reply(result);
      } catch {
        reply({
          requestId: parsed.data.requestId,
          matchId: parsed.data.matchId,
          accepted: false,
          reason: 'INTERNAL_ERROR',
          stateRevision: 0,
        });
      }
    });

    const canSync = () => socketsByPlayer.get(playerId)?.id === socket.id &&
      syncLimiter.allow(playerId, now());
    socket.on('clock_sync', (ack?: (res: { serverNowMs: number } | null) => void) => {
      if (typeof ack === 'function') {
        ack(canSync() ? { serverNowMs: now() } : null);
      }
    });

    socket.on('resync', (ack?: (res: { state: ProjectedGameState } | null) => void) => {
      if (typeof ack !== 'function') return;
      if (!canSync()) {
        ack(null);
        return;
      }
      try {
        ack({ state: controller.getSnapshot(playerId) });
      } catch {
        ack(null);
      }
    });

  });

  return {
    io,
    operationalCounts: () => ({
      connections: io.sockets.sockets.size,
      transports: io.engine.clientsCount,
      actionLimiterSeats: actionLimiter.size(),
      syncLimiterSeats: syncLimiter.size(),
    }),
    emitState: (
      _roomCode: string,
      playerId: string,
      state: ProjectedGameState,
      events: PublicEvent[],
    ) => {
      const sock = socketsByPlayer.get(playerId);
      if (sock) {
        sock.emit('state', { state, events });
      }
    },
    bindCommitted: (_roomCode: string, playerId: string, socketId: string) => {
      const sock = socketsById.get(socketId);
      if (sock && sock.connected) {
        socketsByPlayer.set(playerId, sock);
      }
    },
    kickSocket: (socketId: string, reason: string) => {
      socketsById.delete(socketId);
      const sock = io.sockets.sockets.get(socketId);
      if (sock) {
        const pid = sock.data.playerId as string | undefined;
        if (pid && socketsByPlayer.get(pid)?.id === socketId) {
          socketsByPlayer.delete(pid);
        }
        sock.emit('kicked', { reason });
        sock.disconnect(true);
      }
    },
    revokePlayer: (playerId: string, reason: string) => {
      actionLimiter.delete(playerId);
      syncLimiter.delete(playerId);
      const sock = socketsByPlayer.get(playerId);
      if (sock) {
        socketsByPlayer.delete(playerId);
        sock.emit('kicked', { reason });
        sock.disconnect(true);
      }
    },
  };
}
