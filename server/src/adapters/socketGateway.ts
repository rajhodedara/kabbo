import type { Server as HttpServer } from 'node:http';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import { LIMITS, type ActionAck } from '@kabbo/shared';
import type { RoomManager } from '../application/roomManager.js';
import {
  actionEnvelopeSchema,
  SlidingWindowLimiter,
  socketAuthSchema,
} from './validation.js';

export function attachSocketGateway(
  httpServer: HttpServer,
  roomManager: RoomManager,
  options: { allowedOrigins?: string[]; now?: () => number } = {},
) {
  const io = new SocketIOServer(httpServer, {
    maxHttpBufferSize: LIMITS.maxPayloadBytes,
    ...(options.allowedOrigins ? { cors: { origin: options.allowedOrigins } } : {}),
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (origin && options.allowedOrigins && !options.allowedOrigins.includes(origin)) {
        callback('FORBIDDEN_ORIGIN', false);
        return;
      }
      callback(null, true);
    },
    // connectionStateRecovery intentionally disabled: reauthenticate and project afresh
  });

  const actionLimiter = new SlidingWindowLimiter(LIMITS.actionsPerSecondPerSeat, 1000);
  const now = options.now ?? (() => Date.now());
  const socketsByPlayer = new Map<string, Socket>();

  io.use((socket, next) => {
    const parsed = socketAuthSchema.safeParse(socket.handshake.auth);
    if (!parsed.success) {
      return next(new Error('UNAUTHORIZED'));
    }
    const verified = roomManager.authenticate(parsed.data.roomCode, parsed.data.sessionToken);
    if (!verified || verified.playerId !== parsed.data.playerId) {
      return next(new Error('UNAUTHORIZED'));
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

    try {
      socketsByPlayer.set(playerId, socket);
      const snapshot = await controller.bindSocket(playerId, socket.id);
      if (!socket.connected) return;
      socket.emit('bind', {
        playerId,
        nextActionSeq: controller.getNextActionSeq(playerId),
        state: snapshot,
      });
    } catch {
      if (socketsByPlayer.get(playerId)?.id === socket.id) {
        socketsByPlayer.delete(playerId);
      }
      socket.disconnect(true);
      return;
    }

    socket.on('action', async (rawPayload: unknown, ack?: (res: ActionAck) => void) => {
      const reply = typeof ack === 'function' ? ack : () => {};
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
      if (duplicateAck) {
        reply(duplicateAck);
        return;
      }

      if (!actionLimiter.allow(playerId, now())) {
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
        const result = await controller.enqueueAction(socket.id, parsed.data);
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

    socket.on('disconnect', () => {
      if (socketsByPlayer.get(playerId)?.id === socket.id) {
        socketsByPlayer.delete(playerId);
      }
      void controller.unbindSocket(socket.id);
    });
  });

  return {
    io,
    emitState: (_roomCode: string, playerId: string, state: unknown, events: unknown[]) => {
      const sock = socketsByPlayer.get(playerId);
      if (sock) {
        sock.emit('state', { state, events });
      }
    },
    kickSocket: (socketId: string, reason: string) => {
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
      const sock = socketsByPlayer.get(playerId);
      if (sock) {
        socketsByPlayer.delete(playerId);
        sock.emit('kicked', { reason });
        sock.disconnect(true);
      }
    },
  };
}
