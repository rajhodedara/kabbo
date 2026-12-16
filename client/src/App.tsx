import React, { useEffect, useRef, useState } from 'react';
import type { ClientAction, ProjectedGameState } from '@kabbo/shared';
import {
  KabboClientConnection,
  saveRoomSession,
  type RoomSession,
} from './net/session';
import { formatCardLabel, reconcileState } from './state/view';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { ResultsScreen } from './components/ResultsScreen';

export const App: React.FC = () => {
  const [state, setState] = useState<ProjectedGameState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const connRef = useRef<KabboClientConnection | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => {
      clearInterval(id);
      connRef.current?.disconnect();
    };
  }, []);

  const connectWithSession = (session: RoomSession) => {
    saveRoomSession(session);
    const conn = new KabboClientConnection();
    connRef.current = conn;
    conn.connect(session, {
      onState: (incoming) => {
        setState((prev) => reconcileState(prev, incoming));
      },
      onKicked: (reason) => {
        setError(`Disconnected: ${reason}`);
        setState(null);
      },
    });
  };

  const handleCreateRoom = async (nickname: string) => {
    setError(null);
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

  const sendAction = (action: ClientAction) => {
    if (!state || !connRef.current) return;
    void connRef.current.sendAction(state.matchId, action);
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
      />
    );
  }

  if (state.phase === 'ENDED' && state.results) {
    return <ResultsScreen results={state.results} />;
  }

  const isMyTurn = state.currentTurnPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);
  const canDraw =
    isMyTurn &&
    (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
    !state.myPendingDraw &&
    !state.myPendingPower &&
    state.postActionDeadlineMs === null &&
    (state.preDrawLockUntilMs === null || nowMs >= state.preDrawLockUntilMs);
  const canCallKabbo =
    isMyTurn &&
    state.phase === 'PLAYING' &&
    state.kabboCallerId === null &&
    !state.myPendingDraw &&
    !state.myPendingPower &&
    (state.postActionDeadlineMs !== null ||
      state.preDrawLockUntilMs === null ||
      nowMs >= state.preDrawLockUntilMs);
  const canEndTurn =
    isMyTurn &&
    (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') &&
    state.postActionDeadlineMs !== null &&
    !state.myPendingDraw &&
    !state.myPendingPower;
  const isPowerCard =
    state.myPendingDraw !== null &&
    (state.myPendingDraw.rank === 11 ||
      state.myPendingDraw.rank === 12 ||
      state.myPendingDraw.rank === 13);

  const handleSlotSelect = (playerId: string, slotIndex: number) => {
    if (state.pendingTransfer) {
      if (state.pendingTransfer.giverId === state.viewerId && playerId === state.viewerId) {
        sendAction({
          type: 'TRANSFER_CARD',
          transferId: state.pendingTransfer.transferId,
          slotIndex,
        });
      }
      return;
    }
    if (state.myPendingPower) {
      if (state.myPendingPower.stage === 'SELECT_TARGET') {
        sendAction({
          type: 'POWER_INSPECT',
          targetPlayerId: playerId,
          slotIndex,
        });
      } else if (
        state.myPendingPower.stage === 'KING_DECISION' &&
        playerId === state.viewerId
      ) {
        sendAction({ type: 'KING_SWAP', ownSlotIndex: slotIndex });
      }
      return;
    }
    if (state.phase === 'INITIAL_PEEK' && playerId === state.viewerId && !me?.peekDone) {
      sendAction({ type: 'INSPECT_INITIAL', slotIndex });
      return;
    }
    if (isMyTurn && state.myPendingDraw && playerId === state.viewerId) {
      sendAction({ type: 'EXCHANGE_DRAWN', slotIndex });
      return;
    }
    if (
      state.opportunity &&
      (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
    ) {
      sendAction({
        type: 'BURST_ATTEMPT',
        discardId: state.opportunity.discardId,
        targetPlayerId: playerId,
        slotIndex,
      });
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
            {state.pendingTransfer.giverId === state.viewerId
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

        {state.myPendingDraw && (
          <>
            <span data-testid="pending-draw">
              Drawn: {formatCardLabel(state.myPendingDraw)}
            </span>
            <button
              type="button"
              onClick={() => sendAction({ type: 'DISCARD_DRAWN' })}
            >
              Discard drawn
            </button>
            {isPowerCard && (
              <button
                type="button"
                onClick={() => sendAction({ type: 'USE_POWER' })}
              >
                Use power
              </button>
            )}
          </>
        )}

        {state.myPendingPower && (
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
      </div>

      {state.activeInspections.length > 0 && (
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
          {state.activeInspections.map((insp) => (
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
        onSelectSlot={handleSlotSelect}
      />
    </div>
  );
};
