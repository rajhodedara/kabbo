import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActiveInspection } from '@kabbo/shared';
import {
  ClockRecoveryController,
  filterVisibleInspections,
} from '../../client/src/state/clockSync.js';

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeInspection(expiresAtMs: number): ActiveInspection {
  return {
    inspectionId: 'insp-1',
    targetPlayerId: 'p2',
    slotIndex: 0,
    source: 'QUEEN',
    card: { suit: 'spades', rank: 1 },
    expiresAtMs,
  };
}

describe('ClockRecoveryController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('recovers after first timeout on 0.5s backoff and keeps at most one measurement in flight', async () => {
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: async () => null,
      nowMs: () => Date.now(),
      measurementTimeoutMs: 200,
    });

    clock.onConnected('conn-1');
    expect(syncQueue).toHaveLength(1);
    expect(clock.getSnapshot().status).toBe('syncing');

    // Manual retry while in-flight must not launch a second concurrent measurement.
    clock.retry();
    expect(syncQueue).toHaveLength(1);

    // Timeout first measurement.
    await vi.advanceTimersByTimeAsync(200);
    expect(clock.getSnapshot().status).toBe('recovering');
    expect(clock.getSnapshot().bounds).toBeNull();
    expect(clock.getSnapshot().attempt).toBe(1);

    // Advance 500ms backoff -> second attempt fires.
    await vi.advanceTimersByTimeAsync(500);
    expect(syncQueue).toHaveLength(2);

    // Late resolution of timed-out first measurement must be ignored.
    syncQueue[0]!.resolve({ serverNowMs: 99_999 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');
    expect(clock.getSnapshot().bounds).toBeNull();

    // Second attempt succeeds with monotonic bounds.
    await vi.advanceTimersByTimeAsync(40);
    syncQueue[1]!.resolve({ serverNowMs: Date.now() + 100 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    expect(clock.getSnapshot().bounds).not.toBeNull();
    clock.dispose();
  });

  it('retries after null responses using 0.5s, 1s, 2s backoff, exhausts, and allows manual retry', async () => {
    let calls = 0;
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        calls++;
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: async () => null,
      nowMs: () => Date.now(),
    });

    clock.onConnected('conn-1');
    expect(calls).toBe(1);

    // Attempt 0 fails -> schedule retry 1 after 500ms
    syncQueue[0]!.resolve(null);
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');
    expect(clock.getSnapshot().bounds).toBeNull();
    await vi.advanceTimersByTimeAsync(499);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(2);

    // Attempt 1 fails -> schedule retry 2 after 1000ms
    syncQueue[1]!.resolve(null);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(3);

    // Attempt 2 fails -> schedule retry 3 after 2000ms
    syncQueue[2]!.resolve(null);
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1999);
    expect(calls).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toBe(4);

    // Attempt 3 fails -> exhausted (no automatic retry)
    syncQueue[3]!.resolve(null);
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('exhausted');
    expect(clock.getSnapshot().bounds).toBeNull();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls).toBe(4);

    // Manual retry succeeds
    clock.retry();
    expect(calls).toBe(5);
    syncQueue[4]!.resolve({ serverNowMs: Date.now() });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    clock.dispose();
  });

  it('invalidates pre-hide results on rapid hide/show and requires fresh projection before revealing private data', async () => {
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const resyncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        resyncQueue.push(d);
        return d.promise;
      },
      nowMs: () => Date.now(),
    });

    clock.onConnected('conn-1');
    syncQueue[0]!.resolve({ serverNowMs: Date.now() });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');

    // Hide immediately clears bounds and marks hidden.
    clock.onVisibilityChange(true);
    expect(clock.getSnapshot().status).toBe('unsynced');
    expect(clock.getSnapshot().bounds).toBeNull();

    // Rapid show -> hide -> show uses resyncProjection and ignores earlier resync reply.
    clock.onVisibilityChange(false);
    expect(resyncQueue).toHaveLength(1);
    expect(clock.getSnapshot().bounds).toBeNull();

    clock.onVisibilityChange(true);
    clock.onVisibilityChange(false);
    expect(resyncQueue).toHaveLength(2);

    // Old pre-hide/pre-flip response must NOT restore bounds or extend inspection.
    resyncQueue[0]!.resolve({ serverNowMs: Date.now() - 5000 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('syncing');
    expect(clock.getSnapshot().bounds).toBeNull();

    // Latest fresh projection restores synced state with fresh bounds.
    resyncQueue[1]!.resolve({ serverNowMs: Date.now() });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    expect(clock.getSnapshot().bounds).not.toBeNull();
    clock.dispose();
  });

  it('cancels backoff timers on disconnect and ignores stale responses after rebind', async () => {
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: async () => null,
      nowMs: () => Date.now(),
    });

    clock.onConnected('conn-1');
    syncQueue[0]!.resolve(null);
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');

    // Disconnect cancels the pending 500ms backoff timer.
    clock.onDisconnected();
    expect(clock.getSnapshot().status).toBe('unsynced');
    expect(clock.getSnapshot().bounds).toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(syncQueue).toHaveLength(1);

    // Rebind starts a fresh measurement; late reply from old binding is ignored.
    clock.onConnected('conn-2');
    expect(syncQueue).toHaveLength(2);
    syncQueue[0]!.resolve({ serverNowMs: 123_456 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('syncing');
    expect(clock.getSnapshot().bounds).toBeNull();

    syncQueue[1]!.resolve({ serverNowMs: Date.now() });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    expect(clock.getSnapshot().bounds).toEqual({ offsetUpperMs: 0, offsetLowerMs: 0 });
    clock.dispose();
  });

  it('hides private content while uncertain and never flashes expired inspections', () => {
    const insp = [makeInspection(10_500)];

    // While uncertain / no bounds -> always hidden.
    expect(filterVisibleInspections(insp, null, 10_000, false)).toEqual([]);
    expect(filterVisibleInspections(insp, null, 10_000, true)).toEqual([]);
    expect(
      filterVisibleInspections(insp, { offsetUpperMs: 0, offsetLowerMs: 0 }, 10_000, false),
    ).toEqual([]);

    // Active before expiry.
    expect(
      filterVisibleInspections(insp, { offsetUpperMs: 0, offsetLowerMs: 0 }, 10_499, true),
    ).toHaveLength(1);

    // Expired at boundary -> never shown.
    expect(
      filterVisibleInspections(insp, { offsetUpperMs: 0, offsetLowerMs: 0 }, 10_500, true),
    ).toEqual([]);

    // Conservative upper bound hides inspection early when clock uncertainty crosses expiry.
    expect(
      filterVisibleInspections(insp, { offsetUpperMs: 100, offsetLowerMs: -100 }, 10_400, true),
    ).toEqual([]);
  });

  it('releases timers and listeners on dispose', async () => {
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: async () => null,
      nowMs: () => Date.now(),
    });
    const listener = vi.fn();
    clock.subscribe(listener);

    clock.onConnected('conn-1');
    const callsBeforeDispose = listener.mock.calls.length;
    clock.dispose();

    syncQueue[0]!.resolve({ serverNowMs: Date.now() });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(listener.mock.calls.length).toBe(callsBeforeDispose);
    expect(syncQueue).toHaveLength(1);
  });

  it('M5: retries and recovers after invalid clock replies (missing, NaN, Infinity, wrong type, backwards local sample, rejection)', async () => {
    const invalidPayloads: Array<{ label: string; respond: (d: Deferred<{ serverNowMs: number } | null>) => void }> = [
      { label: 'missing timestamp', respond: (d) => d.resolve({} as { serverNowMs: number }) },
      { label: 'NaN', respond: (d) => d.resolve({ serverNowMs: Number.NaN }) },
      { label: 'Infinity', respond: (d) => d.resolve({ serverNowMs: Number.POSITIVE_INFINITY }) },
      { label: '-Infinity', respond: (d) => d.resolve({ serverNowMs: Number.NEGATIVE_INFINITY }) },
      { label: 'wrong type', respond: (d) => d.resolve({ serverNowMs: '12345' as unknown as number }) },
      { label: 'null', respond: (d) => d.resolve(null) },
      { label: 'rejection', respond: (d) => d.reject(new Error('clock boom')) },
    ];

    for (const tc of invalidPayloads) {
      const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
      const clock = new ClockRecoveryController({
        syncClock: () => {
          const d = deferred<{ serverNowMs: number } | null>();
          syncQueue.push(d);
          return d.promise;
        },
        resyncProjection: async () => null,
        nowMs: () => Date.now(),
        backoffMs: [100, 200],
      });

      clock.onConnected('conn-1');
      tc.respond(syncQueue[0]!);
      await Promise.resolve();
      await Promise.resolve();

      expect(clock.getSnapshot().status, `${tc.label}: should enter recovering`).toBe('recovering');
      expect(clock.getSnapshot().bounds, `${tc.label}: must not set bounds`).toBeNull();

      // Advance backoff -> valid subsequent measurement recovers.
      await vi.advanceTimersByTimeAsync(100);
      expect(syncQueue, `${tc.label}: should schedule retry`).toHaveLength(2);
      syncQueue[1]!.resolve({ serverNowMs: Date.now() + 50 });
      await Promise.resolve();
      expect(clock.getSnapshot().status, `${tc.label}: should recover`).toBe('synced');
      expect(clock.getSnapshot().bounds, `${tc.label}: should populate bounds`).not.toBeNull();
      clock.dispose();
    }

    // Backwards local monotonic sample (t1 < t0) must also fail and recover on next attempt.
    let nowSample = 2000;
    const syncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        syncQueue.push(d);
        return d.promise;
      },
      resyncProjection: async () => null,
      nowMs: () => nowSample,
      backoffMs: [100, 200],
    });
    clock.onConnected('conn-1');
    nowSample = 1900; // backwards!
    syncQueue[0]!.resolve({ serverNowMs: 5000 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');
    expect(clock.getSnapshot().bounds).toBeNull();

    await vi.advanceTimersByTimeAsync(100);
    expect(syncQueue).toHaveLength(2);
    nowSample = 2000;
    syncQueue[1]!.resolve({ serverNowMs: 5000 });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    clock.dispose();
  });

  it('M5: invalid projection replies during visibility resync exhaust bounded retry budget and allow manual retry', async () => {
    const resyncQueue: Array<Deferred<{ serverNowMs: number } | null>> = [];
    const clock = new ClockRecoveryController({
      syncClock: async () => ({ serverNowMs: Date.now() }),
      resyncProjection: () => {
        const d = deferred<{ serverNowMs: number } | null>();
        resyncQueue.push(d);
        return d.promise;
      },
      nowMs: () => Date.now(),
      backoffMs: [100, 200],
    });

    clock.onConnected('conn-1');
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');

    // Hide then show triggers projection resync.
    clock.onVisibilityChange(true);
    clock.onVisibilityChange(false);
    expect(resyncQueue).toHaveLength(1);
    expect(clock.getSnapshot().status).toBe('syncing');

    // Exhaust retries with repeated invalid responses (NaN, wrong type, missing).
    resyncQueue[0]!.resolve({ serverNowMs: Number.NaN });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');

    await vi.advanceTimersByTimeAsync(100);
    expect(resyncQueue).toHaveLength(2);
    resyncQueue[1]!.resolve({ serverNowMs: 'bad' as unknown as number });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('recovering');

    await vi.advanceTimersByTimeAsync(200);
    expect(resyncQueue).toHaveLength(3);
    resyncQueue[2]!.resolve({} as { serverNowMs: number });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('exhausted');
    expect(clock.getSnapshot().bounds).toBeNull();

    // No further automatic retries.
    await vi.advanceTimersByTimeAsync(5_000);
    expect(resyncQueue).toHaveLength(3);

    // Manual retry runs projection resync and recovers on valid reply.
    clock.retry();
    expect(resyncQueue).toHaveLength(4);
    resyncQueue[3]!.resolve({ serverNowMs: Date.now() });
    await Promise.resolve();
    expect(clock.getSnapshot().status).toBe('synced');
    expect(clock.getSnapshot().bounds).not.toBeNull();
    clock.dispose();
  });
});
