import { z } from 'zod';
import { LIMITS } from '@kabbo/shared';

// Disallow ASCII/Unicode control characters and bidirectional override characters
const FORBIDDEN_NICKNAME_CHARS = /[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/;

export const nicknameSchema = z
  .string()
  .transform((s) => s.trim())
  .refine(
    (s) => s.length >= LIMITS.nicknameMinLength && s.length <= LIMITS.nicknameMaxLength,
    { message: 'NICKNAME_LENGTH' },
  )
  .refine((s) => !FORBIDDEN_NICKNAME_CHARS.test(s), {
    message: 'NICKNAME_FORBIDDEN_CHARS',
  });

export const createRoomBodySchema = z
  .object({
    nickname: nicknameSchema,
  })
  .strict();

export const joinRoomBodySchema = z
  .object({
    nickname: nicknameSchema,
  })
  .strict();

export const clientActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('SET_READY'), ready: z.boolean() }).strict(),
  z.object({ type: z.literal('START_MATCH') }).strict(),
  z.object({ type: z.literal('INSPECT_INITIAL'), slotIndex: z.number().int().min(0).max(3) }).strict(),
  z.object({ type: z.literal('DISMISS_INSPECTION'), inspectionId: z.string().min(1).max(64) }).strict(),
  z.object({ type: z.literal('PEEK_DONE') }).strict(),
  z.object({ type: z.literal('DRAW') }).strict(),
  z.object({ type: z.literal('DISCARD_DRAWN') }).strict(),
  z.object({ type: z.literal('EXCHANGE_DRAWN'), slotIndex: z.number().int().min(0) }).strict(),
  z.object({ type: z.literal('END_TURN') }).strict(),
  z.object({ type: z.literal('CALL_KABBO') }).strict(),
  z
    .object({
      type: z.literal('BURST_ATTEMPT'),
      discardId: z.string().min(1).max(64),
      targetPlayerId: z.string().min(1).max(64),
      slotIndex: z.number().int().min(0),
    })
    .strict(),
  z
    .object({
      type: z.literal('TRANSFER_CARD'),
      transferId: z.string().min(1).max(64),
      slotIndex: z.number().int().min(0),
    })
    .strict(),
  z.object({ type: z.literal('USE_POWER') }).strict(),
  z
    .object({
      type: z.literal('POWER_INSPECT'),
      targetPlayerId: z.string().min(1).max(64),
      slotIndex: z.number().int().min(0),
    })
    .strict(),
  z.object({ type: z.literal('KING_SWAP'), ownSlotIndex: z.number().int().min(0) }).strict(),
  z.object({ type: z.literal('KING_SKIP') }).strict(),
  z.object({ type: z.literal('LEAVE_ROOM') }).strict(),
  z.object({ type: z.literal('OPT_IN_REMATCH') }).strict(),
  z.object({ type: z.literal('RETURN_TO_LOBBY') }).strict(),
]);

export const actionEnvelopeSchema = z
  .object({
    requestId: z.string().uuid(),
    matchId: z.number().int().min(0),
    actionSeq: z.number().int().min(1),
    turnId: z.number().int().min(0).optional(),
    action: clientActionSchema,
  })
  .strict();

export const socketAuthSchema = z
  .object({
    roomCode: z.string().regex(/^[A-Za-z0-9]{6}$/),
    playerId: z.string().uuid(),
    sessionToken: z.string().min(1).max(128),
  })
  .strict();

export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(
    private readonly maxHits: number,
    private readonly windowMs: number,
  ) {}

  allow(key: string, nowMs: number): boolean {
    const list = this.hits.get(key) ?? [];
    const cutoff = nowMs - this.windowMs;
    const recent = list.filter((t) => t > cutoff);
    if (recent.length >= this.maxHits) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.hits.set(key, recent);
    return true;
  }

  delete(key: string): void {
    this.hits.delete(key);
  }
}
