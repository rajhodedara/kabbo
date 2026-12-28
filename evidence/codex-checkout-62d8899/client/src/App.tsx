import React, { useEffect, useRef, useState } from 'react';
import type { ActionAck, ClientAction, ProjectedGameState } from '@kabbo/shared';
import {
  clearRoomSession,
  KabboClientConnection,
  loadActiveRoomSession,
  saveRoomSession,
  type RoomSession,
} from './net/session';
import { formatCardLabel, reconcileState } from './state/view';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { ResultsScreen } from './components/ResultsScreen';

const TURN_SCOPED_VERBS = new Set<ClientAction['type']>([
  'DRAW',
  'DISCARD_DRAWN',
  'EXCHANGE_DRAWN',
  'USE_POWER',
  'POWER_INSPECT',
  'KING_SWAP',
  'KING_SKIP',
  'END_TURN',
  'CALL_KABBO',
]);

function formatAckFeedback(ack: ActionAck): string | null {
  if (ack.reason === 'MISMATCH') {
    return ack.penaltyDealt
      ? 'Burst mismatch (+1 penalty)'
      : 'Burst mismatch (no penalty card available)';
  }
  if (ack.reason === 'LATE') {
    return ack.penaltyDealt
      ? 'Too late — already claimed (+1 penalty)'
      : 'Too late — already claimed';
  }
  if (!ack.accepted) {
    return `Action rejected: ${ack.reason}`;
  }
  return null;
}

export const App: React.FC = () => {
  const [state, setState] = useState<ProjectedGameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isTabHidden, setIsTabHidden] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  );
  const [clockSynced, setClockSynced] = useState<boolean>(false);
  const [perfNowMs, setPerfNowMs] = useState<number>(() => performance.now());
  const connRef = useRef<KabboClientConnection | null>(null);
  const activeSessionRef = useRef<RoomSession | null>(null);
  const serverClockRef = useRef<{ offsetUpperMs: number; offsetLowerMs: number } | null>(null);

  const measureClockSync = async (conn: KabboClientConnection) => {
    const t0 = performance.now();
    const res = await conn.syncClock();
    const t1 = performance.now();
    if (!res || connRef.current !== conn) return;
    serverClockRef.current = {
      offsetUpperMs: res.serverNowMs - t0,
      offsetLowerMs: res.serverNowMs - t1,
    };
    setPerfNowMs(t1);
    setClockSynced(true);
  };

  const connectWithSession = (session: RoomSession) => {
    saveRoomSession(session);
    activeSessionRef.current = session;
    setClockSynced(false);
    const conn = new KabboClientConnection();
    connRef.current = conn;
    conn.connect(session, {
      onConnectionChange: (connected) => {
        setIsConnected(connected);
        if (connected) {
          void measureClockSync(conn);
        } else {
          setClockSynced(false);
        }
      },
      onState: (incoming) => {
        setState((prev) => reconcileState(prev, incoming));
      },
      onKicked: (reason) => {
        clearRoomSession(session.roomCode);
        activeSessionRef.current = null;
        setClockSynced(false);
        setError(`Disconnected: ${reason}`);
        setState(null);
        setFeedback(null);
      },
      onConnectError: (reason) => {
        if (reason === 'UNAUTHORIZED') {
          clearRoomSession(session.roomCode);
          activeSessionRef.current = null;
          setClockSynced(false);
          conn.disconnect();
          setError('Session expired or invalid');
          setState(null);
        }
      },
    });
  };

  useEffect(() => {
    const existing = loadActiveRoomSession();
    if (existing) {
      connectWithSession(existing);
    }

    const onVisibilityChange = () => {
      const hidden = document.visibilityState === 'hidden';
      setIsTabHidden(hidden);
      setClockSynced(false);
      if (!hidden && connRef.current?.isConnected()) {
        const conn = connRef.current;
        const t0 = performance.now();
        void conn.resync().then((fresh) => {
          const t1 = performance.now();
          if (!fresh || connRef.current !== conn) return;
          serverClockRef.current = {
            offsetUpperMs: fresh.serverNowMs - t0,
            offsetLowerMs: fresh.serverNowMs - t1,
          };
          setState((prev) => reconcileState(prev, fresh));
          setPerfNowMs(t1);
          setClockSynced(true);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    const id = setInterval(() => {
      setPerfNowMs((prev) => {
        const cur = performance.now();
        return cur - prev >= 250 ? cur : prev;
      });
    }, 250);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      clearInterval(id);
      connRef.current?.disconnect();
    };
  }, []);

  const estimatedServerUpperMs = serverClockRef.current
    ? perfNowMs + serverClockRef.current.offsetUpperMs
    : Date.now();
  const estimatedServerLowerMs = serverClockRef.current
    ? perfNowMs + serverClockRef.current.offsetLowerMs
    : 0;

  useEffect(() => {
    if (!state || !isConnected || isTabHidden || !clockSynced || !serverClockRef.current) {
      return;
    }
    const active = state.activeInspections.filter(
      (insp) => perfNowMs + serverClockRef.current!.offsetUpperMs < insp.expiresAtMs,
    );
    if (active.length === 0) return;
    const earliestExpiry = Math.min(...active.map((i) => i.expiresAtMs));
    const delayMs = Math.max(
      0,
      earliestExpiry - (performance.now() + serverClockRef.current.offsetUpperMs),
    );
    const timer = setTimeout(() => {
      setPerfNowMs(performance.now());
    }, delayMs + 1);
    return () => clearTimeout(timer);
  }, [state, isConnected, isTabHidden, clockSynced, perfNowMs]);

  const handleCreateRoom = async (nickname: string) => {
    setError(null);
    setFeedback(null);
    const res = await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname }),
    });
    if (!res.ok) {
      setError('Failed to create room');
      return;
    }
    const session = (await res.json()) as RoomSession;
    connectWithSession(session);
  };

  const handleJoinRoom = async (roomCode: string, nickname: string) => {
    setError(null);
    setFeedback(null);
    const res = await fetch(`/api/rooms/${roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname }),
    });
    if (!res.ok) {
      setError('Failed to join room');
      return;
    }
    const session = (await res.json()) as RoomSession;
    connectWithSession(session);
  };

  const sendAction = (
    action: ClientAction,
    overrideScope?: { matchId: number; turnId: number },
  ) => {
    if (!state || !connRef.current || !isConnected) return;
    const matchId = overrideScope?.matchId ?? state.matchId;
    const turnId = TURN_SCOPED_VERBS.has(action.type)
      ? (overrideScope?.turnId ?? state.turnId)
      : undefined;
    const conn = connRef.current;
    void conn.sendAction(matchId, action, turnId).then((ack) => {
      if (!ack || connRef.current !== conn) return;
      const msg = formatAckFeedback(ack);
      if (msg) {
        setFeedback(msg);
      } else if (ack.accepted) {
        setFeedback(null);
      }
    });
  };

  const handleLeaveRoom = async () => {
    const conn = connRef.current;
    if (!state || !conn?.isConnected()) return;
    const code = state.roomCode;
    const ack = await conn.sendAction(state.matchId, { type: 'LEAVE_ROOM' });
    if (connRef.current !== conn || !activeSessionRef.current) return;
    if (!ack?.accepted) {
      setFeedback(ack ? formatAckFeedback(ack) : 'Leave was not confirmed. Please try again.');
      return;
    }
    conn.disconnect();
    clearRoomSession(code);
    activeSessionRef.current = null;
    setState(null);
    setFeedback(null);
  };

  if (!state) {
    return (
      <HomeScreen
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        error={error}
      />
    );
  }

  if (state.phase === 'LOBBY') {
    return (
      <LobbyScreen
        state={state}
        onToggleReady={(ready) => sendAction({ type: 'SET_READY', ready })}
        onStartMatch={() => sendAction({ type: 'START_MATCH' })}
        onLeaveRoom={() => void handleLeaveRoom()}
      />
    );
  }

  if (state.phase === 'ENDED' && state.results) {
    return (
      <ResultsScreen
        results={state.results}
        state={state}
        onOptInRematch={() => sendAction({ type: 'OPT_IN_REMATCH' })}
        onToggleReady={(ready) => sendAction({ type: 'SET_READY', ready })}
        onStartRematch={() => sendAction({ type: 'START_MATCH' })}
        onReturnToLobby={() => sendAction({ type: 'RETURN_TO_LOBBY' })}
        onLeaveRoom={() => void handleLeaveRoom()}
        feedback={feedback}
      />
    );
  }

  const isMyTurn = state.currentTurnPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);
  const meHasCards = Boolean(me && !me.abandoned && me.slots.some((s) => s.occupied));
  const transferPending = state.pendingTransfer !== null;
  const isTransferGiver = state.pendingTransfer?.giverId === state.viewerId;

  const canDraw =
    !transferPending &&
    isMyTurn &&
    (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
    !state.myPendingDraw &&
    !state.myPendingPower &&
    state.postActionDeadlineMs === null &&
    (state.preDrawLockUntilMs === null || estimatedServerLowerMs >= state.preDrawLockUntilMs);

  const canCallKabbo =
    !transferPending &&
    isMyTurn &&
    state.phase === 'PLAYING' &&
    state.kabboCallerId === null &&
    !state.myPendingDraw &&
    !state.myPendingPower &&
    (state.postActionDeadlineMs !== null ||
      state.preDrawLockUntilMs === null ||
      estimatedServerLowerMs >= state.preDrawLockUntilMs);

  const canEndTurn =
    !transferPending &&
    isMyTurn &&
    (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
    state.postActionDeadlineMs !== null &&
    !state.myPendingDraw &&
    !state.myPendingPower;

  const isUsablePowerCard =
    state.myPendingDraw !== null &&
    (state.myPendingDraw.rank === 12 ||
      state.myPendingDraw.rank === 13 ||
      (state.myPendingDraw.rank === 11 && meHasCards));

  const visibleInspections =
    !isConnected || isTabHidden || !clockSynced
      ? []
      : state.activeInspections.filter((insp) => estimatedServerUpperMs < insp.expiresAtMs);

  const visiblePendingDraw =
    !isConnected || isTabHidden || !clockSynced ? null : state.myPendingDraw;

  const gestureMode = (() => {
    if (state.pendingTransfer?.giverId === state.viewerId) {
      return `M${state.matchId}:TRANSFER:${state.pendingTransfer.transferId}`;
    }
    if (transferPending && state.opportunity?.status !== 'CLAIMED_OPEN') {
      return `M${state.matchId}:NONE`;
    }
    if (state.myPendingPower) {
      return `M${state.matchId}:POWER:${state.turnId}:${state.myPendingPower.stage}`;
    }
    if (state.phase === 'INITIAL_PEEK' && !me?.peekDone) {
      return `M${state.matchId}:PEEK`;
    }
    if (isMyTurn && state.myPendingDraw) {
      return `M${state.matchId}:EXCHANGE:${state.turnId}`;
    }
    if (
      meHasCards &&
      state.opportunity &&
      (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
    ) {
      return `M${state.matchId}:BURST:${state.opportunity.discardId}`;
    }
    return `M${state.matchId}:NONE`;
  })();
  const gestureScopeKey = `${isConnected}:${connRef.current?.getBindingGeneration()}:${gestureMode}`;

  const claimedVacancy =
    meHasCards &&
    state.pendingTransfer &&
    state.opportunity?.status === 'CLAIMED_OPEN' &&
    !isTransferGiver
      ? {
          playerId: state.pendingTransfer.receiverId,
          slotIndex: state.pendingTransfer.targetSlotIndex,
        }
      : null;

  const handleSlotSelect = (playerId: string, slotIndex: number) => {
    const scope = { matchId: state.matchId, turnId: state.turnId };
    if (state.pendingTransfer) {
      if (state.pendingTransfer.giverId === state.viewerId && playerId === state.viewerId) {
        sendAction(
          {
            type: 'TRANSFER_CARD',
            transferId: state.pendingTransfer.transferId,
            slotIndex,
          },
          scope,
        );
        return;
      }
      if (
        meHasCards &&
        state.opportunity &&
        state.opportunity.status === 'CLAIMED_OPEN'
      ) {
        sendAction(
          {
            type: 'BURST_ATTEMPT',
            discardId: state.opportunity.discardId,
            targetPlayerId: playerId,
            slotIndex,
          },
          scope,
        );
      }
      return;
    }
    if (state.myPendingPower) {
      if (state.myPendingPower.stage === 'SELECT_TARGET') {
        const isJack = state.myPendingPower.powerType === 'JACK';
        const targetPlayer = state.players.find((p) => p.id === playerId);
        if (!targetPlayer || targetPlayer.abandoned) return;
        if (isJack && playerId !== state.viewerId) return;
        if (!isJack && playerId === state.viewerId) return;
        sendAction(
          {
            type: 'POWER_INSPECT',
            targetPlayerId: playerId,
            slotIndex,
          },
          scope,
        );
      } else if (
        state.myPendingPower.stage === 'KING_DECISION' &&
        playerId === state.viewerId
      ) {
        sendAction({ type: 'KING_SWAP', ownSlotIndex: slotIndex }, scope);
      }
      return;
    }
    if (state.phase === 'INITIAL_PEEK' && playerId === state.viewerId && !me?.peekDone) {
      sendAction({ type: 'INSPECT_INITIAL', slotIndex }, scope);
      return;
    }
    if (isMyTurn && state.myPendingDraw && playerId === state.viewerId) {
      sendAction({ type: 'EXCHANGE_DRAWN', slotIndex }, scope);
      return;
    }
    if (
      meHasCards &&
      state.opportunity &&
      (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
    ) {
      sendAction(
        {
          type: 'BURST_ATTEMPT',
          discardId: state.opportunity.discardId,
          targetPlayerId: playerId,
          slotIndex,
        },
        scope,
      );
    }
  };

  return (
    <div className="kabbo-fixture-shell">
      <div className="kabbo-fixture-toolbar" data-testid="hud">
        <span data-testid="phase-label">Phase: {state.phase}</span>
        <span data-testid="draw-count">Deck: {state.drawCount}</span>
        <span data-testid="top-discard">
          Top: {state.topDiscard ? formatCardLabel(state.topDiscard) : 'None'}
        </span>
        {state.currentTurnPlayerId && (
          <span data-testid="turn-player">
            Turn:{' '}
            {state.players.find((p) => p.id === state.currentTurnPlayerId)?.nickname}
          </span>
        )}
        {state.kabboCallerId && <span data-testid="kabbo-badge">KABBO!</span>}
        {state.opportunity && (
          <span data-testid="opportunity-status">
            {state.opportunity.status === 'UNCLAIMED'
              ? 'Burst: Open'
              : state.opportunity.status === 'CLAIMED_OPEN'
                ? 'Burst: Claimed (late penalty risk)'
                : 'Burst: Expired'}
          </span>
        )}
        {state.pendingTransfer && (
          <span data-testid="transfer-status">
            {isTransferGiver
              ? 'Transfer required: pick an own card'
              : 'Transfer pending'}
          </span>
        )}

        {state.phase === 'INITIAL_PEEK' && !me?.peekDone && (
          <button type="button" onClick={() => sendAction({ type: 'PEEK_DONE' })}>
            Peek done
          </button>
        )}

        {canDraw && (
          <button type="button" onClick={() => sendAction({ type: 'DRAW' })}>
            Draw
          </button>
        )}

        {visiblePendingDraw && !transferPending && (
          <>
            <span data-testid="pending-draw">
              Drawn: {formatCardLabel(visiblePendingDraw)}
            </span>
            <button
              type="button"
              onClick={() => sendAction({ type: 'DISCARD_DRAWN' })}
            >
              Discard drawn
            </button>
            {isUsablePowerCard && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'USE_POWER' })}
              >
                Use power
              </button>
            )}
          </>
        )}

        {state.myPendingPower && !transferPending && (
          <>
            <span data-testid="power-status">
              {state.myPendingPower.stage === 'SELECT_TARGET'
                ? `${state.myPendingPower.powerType}: select ${state.myPendingPower.powerType === 'JACK' ? 'own' : 'opponent'} slot`
                : 'KING: tap own slot to swap or skip'}
            </span>
            {state.myPendingPower.stage === 'KING_DECISION' && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'KING_SKIP' })}
              >
                Skip swap
              </button>
            )}
          </>
        )}

        {canEndTurn && (
          <button type="button" onClick={() => sendAction({ type: 'END_TURN' })}>
            End turn
          </button>
        )}

        {canCallKabbo && (
          <button type="button" onClick={() => sendAction({ type: 'CALL_KABBO' })}>
            Call Kabbo
          </button>
        )}

        <button type="button" onClick={() => void handleLeaveRoom()}>
          Leave room
        </button>

        {feedback && (
          <span data-testid="ack-feedback" role="status">
            {feedback}
          </span>
        )}
      </div>

      {visibleInspections.length > 0 && (
        <div
          data-testid="inspection-banner"
          style={{
            padding: '6px 12px',
            background: 'var(--surface)',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
          }}
        >
          {visibleInspections.map((insp) => (
            <div key={insp.inspectionId} style={{ display: 'flex', gap: '6px' }}>
              <span data-testid="inspection-face">
                Slot {insp.slotIndex}: {formatCardLabel(insp.card)}
              </span>
              <button
                type="button"
                onClick={() =>
                  sendAction({
                    type: 'DISMISS_INSPECTION',
                    inspectionId: insp.inspectionId,
                  })
                }
              >
                Dismiss inspection
              </button>
            </div>
          ))}
        </div>
      )}

      <GameTable
        seats={state.players.map((p) => ({
          playerId: p.id,
          nickname: p.nickname,
          connected: p.connected,
          abandoned: p.abandoned,
          slots: p.slots,
        }))}
        localPlayerId={state.viewerId}
        {...(state.currentTurnPlayerId
          ? { activePlayerId: state.currentTurnPlayerId }
          : {})}
        gestureScopeKey={gestureScopeKey}
        claimedVacancy={claimedVacancy}
        onSelectSlot={handleSlotSelect}
      />
    </div>
  );
};
