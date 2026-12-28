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
import { HowToPlayModal } from './components/HowToPlayModal';
import { PlayingCard } from './components/PlayingCard';
import { useReducedMotion } from './state/preferences';
import { TableIdentity } from './components/TableIdentity';
import { useTableEffects } from './motion/waapi';
import { useTableAudio } from './motion/audio';
import { Volume2, VolumeX, Timer, Spade, CircleHelp, LogOut } from 'lucide-react';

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
  const [reducedMotion, setReducedMotion] = useReducedMotion();
  const [howToOpen, setHowToOpen] = useState<boolean>(false);
  const connRef = useRef<KabboClientConnection | null>(null);
  const leavingRef = useRef<KabboClientConnection | null>(null);
  const activeSessionRef = useRef<RoomSession | null>(null);
  const serverClockRef = useRef<{ offsetUpperMs: number; offsetLowerMs: number } | null>(null);
  const { audio, muted, toggleSound } = useTableAudio();
  const animateKingSwap = useTableEffects(state, isConnected && !isTabHidden, reducedMotion, audio);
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

  const connectWithSession = (session: RoomSession, soloCount = 0) => {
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
        if (soloCount && incoming.phase === 'LOBBY') {
          if (!conn.isConnected()) return;
          const botCount = soloCount;
          soloCount = 0;
          void conn.sendAction(incoming.matchId, { type: 'START_MATCH', botCount }).then(ack => {
            if (connRef.current === conn && !ack?.accepted) {
              setState(prev => reconcileState(prev, incoming));
              setFeedback('Could not deal. Choose your opponents and try again.');
            }
          });
          return;
        }
        setState((prev) => reconcileState(prev, incoming));
      },
      onKicked: (reason) => {
        clearRoomSession(session.roomCode);
        activeSessionRef.current = null;
        setClockSynced(false);
        setError(leavingRef.current === conn && reason === 'SEAT_REVOKED' ? null : `Disconnected: ${reason}`);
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

  const handleCreateRoom = async (nickname: string, botCount = 0) => {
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
    connectWithSession(session, botCount);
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
        if (action.type === 'KING_SWAP') animateKingSwap(action.ownSlotIndex);
        if (action.type === 'PEEK_DONE' || action.type === 'END_TURN') audio.chip();
        setFeedback(null);
      }
    });
  };

  const handleLeaveRoom = async () => {
    const conn = connRef.current;
    if (!state || !conn?.isConnected()) return;
    const code = state.roomCode;
    leavingRef.current = conn;
    const ack = await conn.sendAction(state.matchId, { type: 'LEAVE_ROOM' });
    if (leavingRef.current === conn) leavingRef.current = null;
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
        reducedMotion={reducedMotion}
        onToggleReducedMotion={setReducedMotion}
      />
    );
  }

  if (state.phase === 'LOBBY') {
    return (
      <LobbyScreen
        muted={muted}
        onToggleSound={toggleSound}
        state={state}
        onToggleReady={(ready) => sendAction({ type: 'SET_READY', ready })}
        onStartMatch={botCount => sendAction({ type: 'START_MATCH', botCount })}
        feedback={feedback}
        onLeaveRoom={() => void handleLeaveRoom()}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={setReducedMotion}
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
        reducedMotion={reducedMotion}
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

  const isSlotTargetable = (playerId: string, slotIndex: number): boolean => {
    const targetPlayer = state.players.find((p) => p.id === playerId);
    if (!targetPlayer || targetPlayer.abandoned) return false;
    const slot = targetPlayer.slots.find((s) => s.slotIndex === slotIndex);
    const occupied = Boolean(slot?.occupied);

    if (state.pendingTransfer) {
      if (state.pendingTransfer.giverId === state.viewerId) {
        return playerId === state.viewerId && occupied;
      }
      if (meHasCards && state.opportunity?.status === 'CLAIMED_OPEN') {
        return (
          occupied ||
          (claimedVacancy?.playerId === playerId && claimedVacancy?.slotIndex === slotIndex)
        );
      }
      return false;
    }
    if (state.myPendingPower) {
      if (state.myPendingPower.stage === 'SELECT_TARGET') {
        const isJack = state.myPendingPower.powerType === 'JACK';
        return occupied && (isJack ? playerId === state.viewerId : playerId !== state.viewerId);
      }
      if (state.myPendingPower.stage === 'KING_DECISION') {
        return occupied && playerId === state.viewerId;
      }
      return false;
    }
    if (state.phase === 'INITIAL_PEEK' && !me?.peekDone) {
      return occupied && playerId === state.viewerId;
    }
    if (isMyTurn && state.myPendingDraw) {
      return occupied && playerId === state.viewerId;
    }
    if (
      meHasCards &&
      state.opportunity &&
      (state.opportunity.status === 'UNCLAIMED' || state.opportunity.status === 'CLAIMED_OPEN')
    ) {
      return occupied;
    }
    return false;
  };

  const preDrawLocked =
    state.preDrawLockUntilMs !== null && estimatedServerLowerMs < state.preDrawLockUntilMs;
  const deadline = (() => {
    const calc = (deadlineMs: number, label: string) => {
      const seconds = Math.max(0, Math.ceil((deadlineMs - estimatedServerUpperMs) / 1000));
      return { label, seconds };
    };
    if (state.pendingTransfer) return calc(state.pendingTransfer.deadlineMs, 'Transfer');
    if (state.phase === 'INITIAL_PEEK' && state.peekDeadlineMs !== null) {
      return calc(state.peekDeadlineMs, 'Peek');
    }
    if (state.phase === 'FINAL_BURST_WAIT' && state.finalBurstDeadlineMs !== null) {
      return calc(state.finalBurstDeadlineMs, 'Final burst');
    }
    if (preDrawLocked && state.preDrawLockUntilMs !== null) {
      return calc(state.preDrawLockUntilMs, 'Lock');
    }
    if (state.postActionDeadlineMs !== null) {
      return calc(state.postActionDeadlineMs, 'Decide');
    }
    return null;
  })();

  const activePlayer = state.players.find((p) => p.id === state.currentTurnPlayerId);
  const activeName = activePlayer?.nickname ?? null;
  const peekPending = state.phase === 'INITIAL_PEEK' && !me?.peekDone;
  const transferReceiver = state.players.find(
    (p) => p.id === state.pendingTransfer?.receiverId,
  );

  const tableInstruction = (() => {
    if (state.phase === 'FINAL_BURST_WAIT') {
      return {
        lead: 'Last chance to burst.',
        support: 'Watch the top discard until the final card is claimed.',
      };
    }
    if (peekPending) {
      return {
        lead: 'Peek at two of your cards.',
        support: 'Tap up to two face-down cards, then choose Peek done.',
      };
    }
    if (isTransferGiver) {
      return {
        lead: `Give one card to ${transferReceiver?.nickname ?? 'the claimant'}.`,
        support: 'Tap a card in your hand.',
      };
    }
    if (state.myPendingPower) {
      if (state.myPendingPower.stage === 'KING_DECISION') {
        return {
          lead: 'Swap it with one of yours, or skip.',
          support: 'Tap a highlighted card in your hand.',
        };
      }
      return {
        lead:
          state.myPendingPower.powerType === 'JACK'
            ? 'Look at one of your cards.'
            : "Look at an opponent's card.",
        support: 'Tap a highlighted card.',
      };
    }
    if (visiblePendingDraw) {
      return {
        lead: isUsablePowerCard ? 'Swap, discard or use power.' : 'Swap a card or discard.',
        support: 'Tap a card in your hand to swap it.',
      };
    }
    if (canDraw) {
      return { lead: 'Draw a card.', support: 'Tap the deck to draw.' };
    }
    if (canEndTurn) {
      return { lead: 'Your move is done.', support: 'End your turn, or call Kabbo.' };
    }
    if (state.phase === 'INITIAL_PEEK') {
      return { lead: 'Getting ready…', support: 'The other players are finishing their peeks.' };
    }
    if (activePlayer?.isBot) {
      const discarded = state.postActionDeadlineMs !== null;
      return {
        lead: discarded ? activeName + ' played a card.' : activeName + ' is thinking…',
        support: state.opportunity?.status === 'UNCLAIMED'
          ? 'Tap a matching card to burst.' : 'Watch the discard pile for a match.',
      };
    }
    if (activeName) {
      return {
        lead: `Waiting for ${activeName}.`,
        support: 'Tap a matching card when a burst opens.',
      };
    }
    return { lead: 'Watch the table.', support: 'Tap a matching card when a burst opens.' };
  })();

  const powerHint = state.myPendingPower
    ? state.myPendingPower.stage === 'SELECT_TARGET'
      ? state.myPendingPower.powerType === 'JACK'
        ? 'JACK · Look at one of your cards.'
        : `${state.myPendingPower.powerType} · Choose an opponent's card.`
      : 'KING · Swap it with one of yours, or skip.'
    : null;
  const heroHint =
    powerHint &&
    (state.myPendingPower?.powerType === 'JACK' ||
      state.myPendingPower?.stage === 'KING_DECISION')
      ? powerHint
      : null;
  const opponentHint =
    powerHint &&
    state.myPendingPower?.powerType !== 'JACK' &&
    state.myPendingPower?.stage === 'SELECT_TARGET'
      ? powerHint
      : null;

  const showDock =
    peekPending ||
    Boolean(visiblePendingDraw && !transferPending) ||
    state.myPendingPower?.stage === 'KING_DECISION' ||
    canEndTurn ||
    canCallKabbo ||
    visibleInspections.length > 0 ||
    Boolean(feedback);

  return (
    <div className="play-room harbor">
      <header className="room-header room-header--play" data-testid="hud">
        <TableIdentity caption={`Room ${state.roomCode}`} />
        <div className="room-header__tools">
          <button type="button" className="kabbo-btn kabbo-btn--ghost sound-switch"
            aria-label="Sound effects" aria-pressed={!muted} title={muted ? 'Enable sounds' : 'Mute sounds'}
            onClick={toggleSound}>
            {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          <span
            className={
              isConnected ? 'connection-state' : 'connection-state connection-state--offline'
            }
          >
            {isConnected ? 'Connected' : 'Reconnecting…'}
          </span>
          <button
            type="button"
            className="kabbo-btn kabbo-btn--ghost"
            onClick={() => setHowToOpen(true)}
          >
            <CircleHelp size={17} aria-hidden="true" /><span>How to play</span>
          </button>
          <button
            type="button"
            className="kabbo-btn kabbo-btn--ghost"
            onClick={() => void handleLeaveRoom()}
          >
            <LogOut size={17} aria-hidden="true" /><span>Leave room</span>
          </button>
        </div>
        <span className="kabbo-sr-only" data-testid="phase-label">
          Phase: {state.phase}
        </span>
        <span className="kabbo-sr-only" data-testid="draw-count">
          Deck: {state.drawCount}
        </span>
        <span className="kabbo-sr-only" data-testid="top-discard">
          Top: {state.topDiscard ? formatCardLabel(state.topDiscard) : 'None'}
        </span>
      </header>

      <main className="play-room__surface">
        <GameTable
          canDraw={canDraw}
          onDraw={() => sendAction({ type: 'DRAW' })}
          inspections={visibleInspections}
          centerContent={
            <div className="table-message">
              <span className="table-message__turn" data-testid="turn-player">
                {state.currentTurnPlayerId ? `Turn: ${activeName ?? 'Player'}` : 'At the table'}
              </span>
              <strong aria-live="polite">{tableInstruction.lead}</strong>
              <span>{tableInstruction.support}</span>
              <div className="table-center__events">
                {deadline && (
                  <span
                    className={`table-countdown${deadline.seconds <= 5 ? ' table-countdown--urgent' : ''}`}
                    data-testid="hud-timer"
                  >
                    <span className="kabbo-sr-only">{deadline.label}: </span>
                    <Timer size={15} aria-hidden="true" />{deadline.seconds}s
                  </span>
                )}
                {state.kabboCallerId && (
                  <span className="table-event table-event--kabbo" data-testid="kabbo-badge">
                    KABBO! · Final round
                  </span>
                )}
                {state.opportunity && (
                  <span
                    className={
                      state.opportunity.status === 'CLAIMED_OPEN'
                        ? 'table-event table-event--warning'
                        : state.opportunity.status === 'UNCLAIMED'
                          ? 'table-event table-event--burst'
                          : 'table-event'
                    }
                    data-testid="opportunity-status"
                  >
                    {state.opportunity.status === 'UNCLAIMED'
                      ? 'Burst: Open'
                      : state.opportunity.status === 'CLAIMED_OPEN'
                        ? 'Burst: Claimed (late penalty risk)'
                        : 'Burst: Expired'}
                  </span>
                )}
                {state.pendingTransfer && (
                  <span
                    className="table-event table-event--warning"
                    data-testid="transfer-status"
                  >
                    {isTransferGiver ? 'Transfer required: pick an own card' : 'Transfer pending'}
                  </span>
                )}
              </div>
            </div>
          }
          seats={state.players.map((p) => ({
            playerId: p.id,
            nickname: p.nickname,
            isBot: !!p.isBot,
            connected: p.connected,
            abandoned: p.abandoned,
            slots: p.slots,
          }))}
          localPlayerId={state.viewerId}
          {...(state.currentTurnPlayerId
            ? { activePlayerId: state.currentTurnPlayerId }
            : {})}
          drawCount={state.drawCount}
          topDiscard={state.topDiscard}
          turnSecondsLeft={
            state.turnDeadlineMs !== null
              ? Math.max(0, Math.ceil((state.turnDeadlineMs - estimatedServerUpperMs) / 1000))
              : null
          }
          gestureScopeKey={gestureScopeKey}
          claimedVacancy={claimedVacancy}
          isSlotTargetable={isSlotTargetable}
          onSelectSlot={handleSlotSelect}
          heroHint={heroHint}
          opponentHint={opponentHint}
          heroAside={
            visiblePendingDraw && !transferPending ? (
              <div className="drawn-card" data-testid="pending-draw">
                <span className="drawn-card__label">Drawn</span>
                <span className="drawn-card__face">
                  <PlayingCard card={visiblePendingDraw} occupied />
                </span>
                <span className="kabbo-sr-only">{formatCardLabel(visiblePendingDraw)}</span>
              </div>
            ) : null
          }
        />
      </main>

      {showDock && (
        <footer className="decision-dock" aria-label="Your actions">
          {feedback && (
            <div className="dock-feedback" data-testid="ack-feedback" role="status">
              {feedback}
            </div>
          )}
          <div className="decision-dock__actions">
            {peekPending && (
              <button
                type="button"
                className="kabbo-hud__btn kabbo-hud__btn--primary"
                onClick={() => sendAction({ type: 'PEEK_DONE' })}
              >
                Peek done
              </button>
            )}

            {visiblePendingDraw && !transferPending && (
              <>
                <button
                  type="button"
                  className="kabbo-hud__btn"
                  onClick={() => sendAction({ type: 'DISCARD_DRAWN' })}
                >
                  Discard drawn
                </button>
                {isUsablePowerCard && (
                  <button
                    type="button"
                    className="kabbo-hud__btn kabbo-hud__btn--gold"
                    onClick={() => sendAction({ type: 'USE_POWER' })}
                  >
                    Use power
                  </button>
                )}
              </>
            )}

            {state.myPendingPower?.stage === 'KING_DECISION' && (
              <button
                type="button"
                className="kabbo-hud__btn"
                onClick={() => sendAction({ type: 'KING_SKIP' })}
              >
                Skip swap
              </button>
            )}

            {canEndTurn && (
              <button
                type="button"
                className="kabbo-hud__btn kabbo-hud__btn--primary"
                onClick={() => sendAction({ type: 'END_TURN' })}
              >
                End turn
              </button>
            )}

            {canCallKabbo && (
              <button
                type="button"
                className={`kabbo-hud__btn ${canDraw ? 'kabbo-hud__btn--outline' : 'kabbo-hud__btn--gold'}`}
                onClick={() => sendAction({ type: 'CALL_KABBO' })}
              >
                <Spade size={16} fill="currentColor" aria-hidden="true" />Call Kabbo
              </button>
            )}

            {visibleInspections.length > 0 && (
              <div className="inspection-controls" data-testid="inspection-banner">
                <button
                  type="button"
                  className="kabbo-btn kabbo-btn--compact"
                  onClick={() =>
                    visibleInspections.forEach((insp) =>
                      sendAction({ type: 'DISMISS_INSPECTION', inspectionId: insp.inspectionId }),
                    )
                  }
                >
                  Dismiss inspection
                </button>
              </div>
            )}
          </div>
        </footer>
      )}

      <HowToPlayModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
};
