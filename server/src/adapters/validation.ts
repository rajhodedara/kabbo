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
  z.object({ type: z.literal('START_MATCH'), botCount: z.number().int().min(1).max(5).optional() }).strict(),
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
  z.object({ type: z.literal('OPT_IN_REMATCH'), ready: z.boolean().optional() }).strict(),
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
    if (this.hits.size > 512) {
      this.prune(nowMs);
    }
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

  prune(nowMs: number): number {
    const cutoff = nowMs - this.windowMs;
    let removed = 0;
    for (const [k, list] of this.hits.entries()) {
      const recent = list.filter((t) => t > cutoff);
      if (recent.length === 0) {
        this.hits.delete(k);
        removed++;
      } else if (recent.length !== list.length) {
        this.hits.set(k, recent);
      }
    }
    return removed;
  }

  size(): number {
    return this.hits.size;
  }

  delete(key: string): void {
    this.hits.delete(key);
  }
}

const DEFAULT_DEV_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

/**
 * Validate request Origin against configured allowlist, or safe same-origin + local dev defaults.
 * Missing Origin is permitted for non-browser / same-origin clients; literal "null" is rejected
 * unless explicitly listed in allowedOrigins.
 */
export function isOriginAllowed(
  origin: string | undefined,
  host: string | undefined,
  allowedOrigins?: readonly string[],
): boolean {
  if (origin === undefined) return true;
  if (allowedOrigins) {
    return allowedOrigins.includes(origin);
  }
  if (origin === 'null') return false;
  if (DEFAULT_DEV_ORIGINS.has(origin)) return true;
  if (host) {
    if (origin === `http://${host}` || origin === `https://${host}`) {
      return true;
    }
  }
  return false;
}
