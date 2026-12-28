import type { ActiveInspection } from '@kabbo/shared';

export type ClockSyncStatus = 'unsynced' | 'syncing' | 'synced' | 'recovering' | 'exhausted';

export interface ClockBounds {
  offsetUpperMs: number;
  offsetLowerMs: number;
}

export interface ClockSyncSnapshot {
  status: ClockSyncStatus;
  bounds: ClockBounds | null;
  syncedAtPerfMs: number | null;
  attempt: number;
  maxRetries: number;
  hidden: boolean;
  connected: boolean;
}

export interface ClockRecoveryOptions {
  syncClock: () => Promise<{ serverNowMs: number } | null>;
  resyncProjection: () => Promise<{ serverNowMs: number } | null>;
  nowMs?: () => number;
  setTimeoutFn?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimeoutFn?: (id: ReturnType<typeof setTimeout>) => void;
  backoffMs?: readonly number[];
  measurementTimeoutMs?: number;
  initialHidden?: boolean;
}

export const DEFAULT_CLOCK_BACKOFF_MS: readonly number[] = [500, 1000, 2000];
export const DEFAULT_MEASUREMENT_TIMEOUT_MS = 5_500;

export function estimateServerUpperMs(bounds: ClockBounds | null, perfNowMs: number): number | null {
  return bounds ? perfNowMs + bounds.offsetUpperMs : null;
}

export function estimateServerLowerMs(bounds: ClockBounds | null, perfNowMs: number): number | null {
  return bounds ? perfNowMs + bounds.offsetLowerMs : null;
}

export function filterVisibleInspections(
  inspections: ActiveInspection[],
  bounds: ClockBounds | null,
  perfNowMs: number,
  canShowPrivate: boolean,
): ActiveInspection[] {
  if (!canShowPrivate || !bounds) return [];
  const upperMs = perfNowMs + bounds.offsetUpperMs;
  return inspections.filter((insp) => upperMs < insp.expiresAtMs);
}

export class ClockRecoveryController {
  private readonly syncClockFn: () => Promise<{ serverNowMs: number } | null>;
  private readonly resyncProjectionFn: () => Promise<{ serverNowMs: number } | null>;
  private readonly nowMs: () => number;
  private readonly setTimeoutFn: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  private readonly clearTimeoutFn: (id: ReturnType<typeof setTimeout>) => void;
  private readonly backoffMs: readonly number[];
  private readonly measurementTimeoutMs: number;

  private epoch = 0;
  private bindingKey: unknown = null;
  private connected = false;
  private hidden: boolean;
  private needsProjection = false;
  private inFlight = false;
  private disposed = false;
  private backoffTimer: ReturnType<typeof setTimeout> | null = null;
  private measurementTimer: ReturnType<typeof setTimeout> | null = null;
  private listeners = new Set<(snap: ClockSyncSnapshot) => void>();

  private snapshot: ClockSyncSnapshot;

  constructor(options: ClockRecoveryOptions) {
    this.syncClockFn = options.syncClock;
    this.resyncProjectionFn = options.resyncProjection;
    this.nowMs = options.nowMs ?? (() => performance.now());
    this.setTimeoutFn = options.setTimeoutFn ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimeoutFn = options.clearTimeoutFn ?? ((id) => clearTimeout(id));
    this.backoffMs = options.backoffMs ?? DEFAULT_CLOCK_BACKOFF_MS;
    this.measurementTimeoutMs = options.measurementTimeoutMs ?? DEFAULT_MEASUREMENT_TIMEOUT_MS;
    this.hidden = options.initialHidden ?? false;

    this.snapshot = {
      status: 'unsynced',
      bounds: null,
      syncedAtPerfMs: null,
      attempt: 0,
      maxRetries: this.backoffMs.length,
      hidden: this.hidden,
      connected: false,
    };
  }

  getSnapshot(): ClockSyncSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snap: ClockSyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(patch: Partial<ClockSyncSnapshot>): void {
    if (this.disposed) return;
    this.snapshot = { ...this.snapshot, ...patch };
    for (const listener of this.listeners) {
      listener(this.snapshot);
    }
  }

  private clearTimers(): void {
    if (this.backoffTimer !== null) {
      this.clearTimeoutFn(this.backoffTimer);
      this.backoffTimer = null;
    }
    if (this.measurementTimer !== null) {
      this.clearTimeoutFn(this.measurementTimer);
      this.measurementTimer = null;
    }
  }

  private invalidate(): number {
    this.clearTimers();
    this.inFlight = false;
    return ++this.epoch;
  }

  onConnected(bindingKey: unknown): void {
    if (this.disposed) return;
    this.invalidate();
    this.bindingKey = bindingKey;
    this.connected = true;
    this.needsProjection = false;

    if (this.hidden) {
      this.needsProjection = true;
      this.emit({
        status: 'unsynced',
        bounds: null,
        syncedAtPerfMs: null,
        attempt: 0,
        connected: true,
        hidden: true,
      });
      return;
    }

    this.startCycle(false);
  }

  onDisconnected(): void {
    if (this.disposed) return;
    this.invalidate();
    this.bindingKey = null;
    this.connected = false;
    this.emit({
      status: 'unsynced',
      bounds: null,
      syncedAtPerfMs: null,
      attempt: 0,
      connected: false,
    });
  }

  onVisibilityChange(hidden: boolean): void {
    if (this.disposed) return;
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    this.invalidate();

    if (hidden) {
      // Invalidate pre-hide results immediately even if the socket never changed.
      this.needsProjection = true;
      this.emit({
        status: 'unsynced',
        bounds: null,
        syncedAtPerfMs: null,
        attempt: 0,
        hidden: true,
      });
      return;
    }

    this.emit({
      status: 'unsynced',
      bounds: null,
      syncedAtPerfMs: null,
      attempt: 0,
      hidden: false,
    });

    if (this.connected) {
      // Visibility return must obtain a fresh projection before rendering private data.
      this.needsProjection = true;
      this.startCycle(true);
    }
  }

  retry(): void {
    if (this.disposed || !this.connected || this.hidden) return;
    if (this.inFlight) return;
    this.invalidate();
    this.startCycle(this.needsProjection);
  }

  private startCycle(useProjection: boolean): void {
    this.runAttempt(0, useProjection);
  }

  private runAttempt(retryIndex: number, useProjection: boolean): void {
    if (this.disposed || !this.connected || this.hidden) return;
    // Enforce at most one measurement in flight per binding.
    if (this.inFlight) return;

    const myEpoch = this.epoch;
    const myBinding = this.bindingKey;
    this.inFlight = true;

    this.emit({
      status: retryIndex === 0 ? 'syncing' : 'recovering',
      bounds: null,
      syncedAtPerfMs: null,
      attempt: retryIndex,
    });

    const t0 = this.nowMs();
    let settled = false;

    const handleFailure = () => {
      if (settled || this.disposed || this.epoch !== myEpoch || this.bindingKey !== myBinding) {
        return;
      }
      settled = true;
      if (this.measurementTimer !== null) {
        this.clearTimeoutFn(this.measurementTimer);
        this.measurementTimer = null;
      }
      this.inFlight = false;

      if (retryIndex < this.backoffMs.length) {
        const delayMs = this.backoffMs[retryIndex]!;
        this.emit({
          status: 'recovering',
          bounds: null,
          syncedAtPerfMs: null,
          attempt: retryIndex + 1,
        });
        this.backoffTimer = this.setTimeoutFn(() => {
          this.backoffTimer = null;
          if (this.disposed || this.epoch !== myEpoch || this.bindingKey !== myBinding) {
            return;
          }
          this.runAttempt(retryIndex + 1, useProjection);
        }, delayMs);
      } else {
        this.emit({
          status: 'exhausted',
          bounds: null,
          syncedAtPerfMs: null,
          attempt: retryIndex,
        });
      }
    };

    const handleSuccess = (res: unknown) => {
      if (settled || this.disposed || this.epoch !== myEpoch || this.bindingKey !== myBinding) {
        return;
      }

      const serverNowMs =
        typeof res === 'object' && res !== null
          ? (res as { serverNowMs?: unknown }).serverNowMs
          : undefined;
      const t1 = this.nowMs();

      // Validate response and monotonic timing BEFORE marking this request settled.
      if (
        typeof serverNowMs !== 'number' ||
        !Number.isFinite(serverNowMs) ||
        !Number.isFinite(t1) ||
        t1 < t0
      ) {
        handleFailure();
        return;
      }

      settled = true;
      if (this.measurementTimer !== null) {
        this.clearTimeoutFn(this.measurementTimer);
        this.measurementTimer = null;
      }
      this.inFlight = false;

      if (useProjection) {
        this.needsProjection = false;
      }
      this.emit({
        status: 'synced',
        bounds: {
          offsetUpperMs: serverNowMs - t0,
          offsetLowerMs: serverNowMs - t1,
        },
        syncedAtPerfMs: t1,
        attempt: retryIndex,
      });
    };

    this.measurementTimer = this.setTimeoutFn(() => {
      this.measurementTimer = null;
      handleFailure();
    }, this.measurementTimeoutMs);

    const request = useProjection ? this.resyncProjectionFn() : this.syncClockFn();
    void request.then(
      (res) => {
        if (!res) {
          handleFailure();
          return;
        }
        handleSuccess(res);
      },
      () => {
        handleFailure();
      },
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.invalidate();
    this.bindingKey = null;
    this.connected = false;
    this.listeners.clear();
  }
}
