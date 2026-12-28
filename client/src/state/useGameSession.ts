import { useCallback, useEffect, useRef, useState } from 'react';
import { invitedRoom } from '../net/invite';
import type { ClientAction, ProjectedGameState } from '@kabbo/shared';
import { SessionOwnershipController, type SessionSnapshot } from './sessionOwner';
import {
  ClockRecoveryController,
  estimateServerLowerMs,
  estimateServerUpperMs,
  type ClockSyncSnapshot,
} from './clockSync';
import { evaluateActionPolicy } from './tableView';

export interface UseGameSessionOptions {
  onAcceptedAction?: (action: ClientAction) => void;
}

export interface GameSessionHandle {
  state: ProjectedGameState | null;
  isConnected: boolean;
  error: string | null;
  feedback: string | null;
  busy: boolean;
  busyLabel: string | null;
  bindingGeneration: number;
  canRetryRestore: boolean;
  isTabHidden: boolean;
  clockSnap: ClockSyncSnapshot;
  clockCertain: boolean;
  perfNowMs: number;
  estimatedServerUpperMs: number | null;
  estimatedServerLowerMs: number | null;
  createRoom: (nickname: string, botCount?: number) => Promise<void>;
  joinRoom: (roomCode: string, nickname: string) => Promise<void>;
  cancelPending: () => void;
  retryRestore: () => boolean;
  sendAction: (action: ClientAction, overrideScope?: { matchId: number; turnId: number }) => void;
  leaveRoom: () => Promise<void>;
  retryClockSync: () => void;
}

const INITIAL_SESSION_SNAPSHOT: SessionSnapshot = {
  phase: 'idle',
  busy: false,
  busyLabel: null,
  state: null,
  isConnected: false,
  error: null,
  feedback: null,
  bindingGeneration: 0,
  canRetryRestore: false,
};

function getInitialHidden(): boolean {
  return typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false;
}

function makeInitialClockSnapshot(hidden: boolean): ClockSyncSnapshot {
  return {
    status: 'unsynced',
    bounds: null,
    syncedAtPerfMs: null,
    attempt: 0,
    maxRetries: 3,
    hidden,
    connected: false,
  };
}

export function useGameSession(options: UseGameSessionOptions = {}): GameSessionHandle {
  const [sessionSnap, setSessionSnap] = useState<SessionSnapshot>(INITIAL_SESSION_SNAPSHOT);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(getInitialHidden);
  const [clockSnap, setClockSnap] = useState<ClockSyncSnapshot>(() =>
    makeInitialClockSnapshot(getInitialHidden()),
  );
  const [perfNowMs, setPerfNowMs] = useState<number>(() => performance.now());

  const ownerRef = useRef<SessionOwnershipController | null>(null);
  const clockRef = useRef<ClockRecoveryController | null>(null);
  const onAcceptedActionRef = useRef(options.onAcceptedAction);
  onAcceptedActionRef.current = options.onAcceptedAction;

  useEffect(() => {
    const initialHidden = getInitialHidden();
    const owner = new SessionOwnershipController({
      onConnectedChange: (connected, conn) => {
        if (ownerRef.current !== owner || clockRef.current !== clock) return;
        if (connected && conn) {
          clock.onConnected(conn);
        } else {
          clock.onDisconnected();
        }
      },
      onAcceptedAction: (action) => {
        onAcceptedActionRef.current?.(action);
      },
    });
    const clock = new ClockRecoveryController({
      initialHidden,
      syncClock: async () => {
        const res = await owner.syncClock();
        return res ? { serverNowMs: res.serverNowMs } : null;
      },
      resyncProjection: async () => {
        const res = await owner.resync();
        return res ? { serverNowMs: res.state.serverNowMs } : null;
      },
    });

    ownerRef.current = owner;
    clockRef.current = clock;

    const unsubscribeSession = owner.subscribe(setSessionSnap);
    const unsubscribeClock = clock.subscribe((next) => {
      setClockSnap(next);
      if (next.syncedAtPerfMs !== null) {
        setPerfNowMs(next.syncedAtPerfMs);
      }
    });

    owner.restoreExisting();

    const onVisibilityChange = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsTabHidden(hidden);
      clock.onVisibilityChange(hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribeClock();
      unsubscribeSession();
      clock.dispose();
      owner.dispose();
      if (clockRef.current === clock) {
        clockRef.current = null;
      }
      if (ownerRef.current === owner) {
        ownerRef.current = null;
      }
    };
  }, []);

  const {
    state,
    isConnected,
    error,
    feedback,
    busy,
    busyLabel,
    bindingGeneration,
    canRetryRestore,
  } = sessionSnap;
  const clockCertain =
    isConnected && !isTabHidden && clockSnap.status === 'synced' && clockSnap.bounds !== null;
  useEffect(() => {
    if (state?.roomCode && invitedRoom(location.hash) === state.roomCode) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  }, [state?.roomCode]);
  const ticking = clockCertain && !!state && state.phase !== 'LOBBY' && state.phase !== 'ENDED';
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setPerfNowMs(performance.now());
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [ticking]);

  useEffect(() => {
    if (!state || !clockCertain || !clockSnap.bounds) {
      return;
    }
    const upperNow = perfNowMs + clockSnap.bounds.offsetUpperMs;
    const active = state.activeInspections.filter((insp) => upperNow < insp.expiresAtMs);
    if (active.length === 0) return;
    const earliestExpiry = Math.min(...active.map((i) => i.expiresAtMs));
    const delayMs = Math.max(
      0,
      earliestExpiry - (performance.now() + clockSnap.bounds.offsetUpperMs),
    );
    const timer = setTimeout(() => {
      setPerfNowMs(performance.now());
    }, delayMs + 1);
    return () => clearTimeout(timer);
  }, [state, clockCertain, clockSnap.bounds, perfNowMs]);

  const createRoom = useCallback(async (nickname: string, botCount = 0) => {
    await ownerRef.current?.createRoom(nickname, botCount);
  }, []);

  const joinRoom = useCallback(async (roomCode: string, nickname: string) => {
    await ownerRef.current?.joinRoom(roomCode, nickname);
  }, []);

  const cancelPending = useCallback(() => {
    ownerRef.current?.cancelPending();
  }, []);

  const retryRestore = useCallback(() => {
    return ownerRef.current?.retryRestore() ?? false;
  }, []);

  const sendAction = useCallback(
    (action: ClientAction, overrideScope?: { matchId: number; turnId: number }) => {
      const owner = ownerRef.current;
      const clock = clockRef.current;
      if (!owner || !clock) return;
      const snap = owner.getSnapshot();
      if (!snap.state) return;
      const liveClockSnap = clock.getSnapshot();
      const hidden = getInitialHidden();
      const nowPerf = performance.now();
      const liveCertain =
        snap.isConnected &&
        !hidden &&
        liveClockSnap.status === 'synced' &&
        liveClockSnap.bounds !== null;
      const policy = evaluateActionPolicy(
        snap.state,
        {
          clockCertain: liveCertain,
          bounds: liveClockSnap.bounds,
          perfNowMs: nowPerf,
          estimatedServerUpperMs: estimateServerUpperMs(liveClockSnap.bounds, nowPerf),
          estimatedServerLowerMs: estimateServerLowerMs(liveClockSnap.bounds, nowPerf),
          isConnected: snap.isConnected,
          bindingGeneration: snap.bindingGeneration,
          isTabHidden: hidden,
        },
        action,
      );
      if (!policy.allowed) return;
      owner.sendAction(action, overrideScope);
    },
    [],
  );

  const leaveRoom = useCallback(async () => {
    await ownerRef.current?.leaveRoom();
  }, []);

  const retryClockSync = useCallback(() => {
    clockRef.current?.retry();
  }, []);

  return {
    state,
    isConnected,
    error,
    feedback,
    busy,
    busyLabel,
    bindingGeneration,
    canRetryRestore,
    isTabHidden,
    clockSnap,
    clockCertain,
    perfNowMs,
    estimatedServerUpperMs: estimateServerUpperMs(clockSnap.bounds, perfNowMs),
    estimatedServerLowerMs: estimateServerLowerMs(clockSnap.bounds, perfNowMs),
    createRoom,
    joinRoom,
    cancelPending,
    retryRestore,
    sendAction,
    leaveRoom,
    retryClockSync,
  };
}
