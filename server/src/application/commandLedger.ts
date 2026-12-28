import { LIMITS, type ActionAck, type ActionEnvelope } from '@kabbo/shared';

interface DedupEntry {
  payloadHash: string;
  ack: ActionAck;
}

interface SeatMatchBucket {
  playerId: string;
  matchId: number;
  highWaterSeq: number;
  cache: Map<string, DedupEntry>;
  order: string[];
}

function computePayloadHash(envelope: ActionEnvelope): string {
  return JSON.stringify({
    action: envelope.action,
    actionSeq: envelope.actionSeq,
    turnId: envelope.turnId ?? null,
  });
}

function seatMatchKey(playerId: string, matchId: number): string {
  return JSON.stringify([playerId, matchId]);
}

/**
 * Bounded per-seat, per-match command deduplication and sequence high-water ledger.
 * Ownership and gameplay legality stay outside this cache in RoomController / domain engine.
 */
export class CommandLedger {
  private readonly buckets = new Map<string, SeatMatchBucket>();

  constructor(private readonly maxEntriesPerSeat: number = LIMITS.dedupCacheSize) {}

  private getOrCreateBucket(playerId: string, matchId: number): SeatMatchBucket {
    const key = seatMatchKey(playerId, matchId);
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = {
        playerId,
        matchId,
        highWaterSeq: 0,
        cache: new Map(),
        order: [],
      };
      this.buckets.set(key, bucket);
    }
    return bucket;
  }

  getNextActionSeq(playerId: string, matchId: number): number {
    return (this.buckets.get(seatMatchKey(playerId, matchId))?.highWaterSeq ?? 0) + 1;
  }

  lookup(
    playerId: string,
    envelope: ActionEnvelope,
    currentStateRevision: number,
  ): ActionAck | null {
    const bucket = this.buckets.get(seatMatchKey(playerId, envelope.matchId));
    const cached = bucket?.cache.get(envelope.requestId);
    if (!cached) return null;
    if (cached.payloadHash !== computePayloadHash(envelope)) {
      return {
        requestId: envelope.requestId,
        matchId: envelope.matchId,
        accepted: false,
        reason: 'PAYLOAD_MISMATCH',
        stateRevision: currentStateRevision,
      };
    }
    return { ...cached.ack, duplicate: true };
  }

  isStaleSequence(playerId: string, matchId: number, actionSeq: number): boolean {
    const prevSeq = this.buckets.get(seatMatchKey(playerId, matchId))?.highWaterSeq ?? 0;
    return actionSeq <= prevSeq;
  }

  advanceHighWaterSeq(playerId: string, matchId: number, actionSeq: number): void {
    this.getOrCreateBucket(playerId, matchId).highWaterSeq = actionSeq;
  }

  record(playerId: string, envelope: ActionEnvelope, ack: ActionAck): void {
    const bucket = this.getOrCreateBucket(playerId, envelope.matchId);
    const alreadyCached = bucket.cache.has(envelope.requestId);

    bucket.cache.set(envelope.requestId, {
      payloadHash: computePayloadHash(envelope),
      ack,
    });
    if (alreadyCached) return;

    bucket.order.push(envelope.requestId);
    if (bucket.order.length > this.maxEntriesPerSeat) {
      const evicted = bucket.order.shift()!;
      bucket.cache.delete(evicted);
    }
  }

  clearPlayer(playerId: string): void {
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.playerId === playerId) this.buckets.delete(k);
    }
  }

  clearMatch(matchId: number): void {
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.matchId === matchId) this.buckets.delete(k);
    }
  }

  clear(): void {
    this.buckets.clear();
  }
}
