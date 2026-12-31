import type { TableMove } from '@kabbo/shared';
import React, { Suspense, useState } from 'react';
import { Volume2, VolumeX, Timer, Spade, CircleHelp, LogOut } from 'lucide-react';
import { formatCardLabel } from './state/view';
import { useGameSession } from './state/useGameSession';
import {
  deriveTableView,
  isSlotTargetableForState,
  resolveSlotAction,
} from './state/tableView';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { GameTable } from './components/GameTable';
import { TableActivity } from './components/TableActivity';
import { LazyHowToPlayModal } from './components/LazyHowToPlayModal';
import { PlayingCard } from './components/PlayingCard';
import { useReducedMotion } from './state/preferences';
import { TableIdentity } from './components/TableIdentity';
import { useTableEffects } from './motion/waapi';
import { useTableAudio } from './motion/audio';

const ResultsScreen = React.lazy(() =>
  import('./components/ResultsScreen').then((m) => ({ default: m.ResultsScreen })),
);

export const App: React.FC = () => {
  const [reducedMotion, setReducedMotion] = useReducedMotion();
  const [howToOpen, setHowToOpen] = useState<boolean>(false);
  const { audio, muted, toggleSound } = useTableAudio();
  const session = useGameSession();

  const {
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
    estimatedServerUpperMs,
    estimatedServerLowerMs,
    createRoom,
    joinRoom,
    cancelPending,
    retryRestore,
    sendAction,
    leaveRoom,
    retryClockSync,
  } = session;

  // A quick End Turn must not erase the card markers mid-flight.
  const [cardChange, setCardChange] = useState<{ move: TableMove; at: number } | null>(null);
  React.useEffect(() => {
    setCardChange(null);
  }, [bindingGeneration, state?.matchId, state?.roomCode, isConnected, isTabHidden]);
  React.useEffect(() => {
    if (state?.moveCue && 'slot' in state.moveCue) setCardChange({ move: state.moveCue, at: state.serverNowMs });
    else if (state?.moveCue || state?.powerCue) setCardChange(null);
  }, [state]);
  React.useEffect(() => {
    if (!cardChange) return;
    const timer = window.setTimeout(() => setCardChange(null), 1800);
    return () => window.clearTimeout(timer);
  }, [cardChange]);
  const activeSeats = state && state.phase !== 'LOBBY' && state.phase !== 'ENDED' ? state.players.length : 0;
  React.useEffect(() => {
    if (!activeSeats) return;
    for (const src of [
      '/salon-crane.webp',
      '/salon-deck.webp',
      '/salon-back.webp',
    ]) {
      const img = new Image();
      img.src = src;
      void img.decode?.().catch(() => {});
    }
  }, [activeSeats]);
  useTableEffects(state, isConnected && !isTabHidden, reducedMotion, audio);

  const soundButton = (
    <button
      type="button" data-audio-toggle
      className="kabbo-btn kabbo-btn--ghost sound-switch"
      aria-label="Sound effects"
      aria-pressed={!muted}
      title={muted ? 'Enable sounds' : 'Mute sounds'}
      onClick={toggleSound}
    >
      {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
    </button>
  );

  if (!state) {
    return (
      <HomeScreen
        soundButton={soundButton}
        onPeek={() => audio.card('peek', .12)}
        onCreateRoom={createRoom}
        onJoinRoom={joinRoom}
        error={error}
        isBusy={busy}
        busyLabel={busyLabel}
        onCancelPending={cancelPending}
        canRetryRestore={canRetryRestore}
        onRetryRestore={() => {
          retryRestore();
        }}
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
        onStartMatch={(botCount) => sendAction({ type: 'START_MATCH', botCount })}
        feedback={feedback}
        onLeaveRoom={() => void leaveRoom()}
        reducedMotion={reducedMotion}
        onToggleReducedMotion={setReducedMotion}
      />
    );
  }

  if (state.phase === 'ENDED' && state.results) {
    return (
      <Suspense fallback={<main role="status" style={{ textAlign: 'center', paddingTop: '42dvh' }}>Loading results…</main>}>
        <ResultsScreen
          soundButton={soundButton}
          results={state.results}
          state={state}
          onOptInRematch={() => sendAction({ type: 'OPT_IN_REMATCH' })}
          onToggleReady={(ready) => sendAction({ type: 'SET_READY', ready })}
          onStartRematch={() => sendAction({ type: 'START_MATCH' })}
          onReturnToLobby={() => sendAction({ type: 'RETURN_TO_LOBBY' })}
          onLeaveRoom={() => void leaveRoom()}
          feedback={feedback}
          reducedMotion={reducedMotion}
        />
      </Suspense>
    );
  }

  const tableClock = {
    clockCertain,
    bounds: clockSnap.bounds,
    perfNowMs,
    estimatedServerUpperMs,
    estimatedServerLowerMs,
    isConnected,
    bindingGeneration,
    isTabHidden,
  };

  const view = deriveTableView(state, tableClock, feedback);
  const clockSeconds = view.deadline ? null : view.turnSecondsLeft;
  const choosingDraw = view.visiblePendingDraw && !view.transferPending;
  const waitingForTransfer = state.pendingTransfer && !view.isTransferGiver;
  const kingDecision = !view.transferPending && state.myPendingPower?.stage === 'KING_DECISION';
  const instruction = choosingDraw
    ? { lead: 'Your move', support: 'Tap a card to swap' }
    : kingDecision
      ? { lead: 'King swap', support: 'Tap one of your cards to swap, or skip' }
      : view.tableInstruction;
  const showSalonSupport = Boolean(choosingDraw || view.isTransferGiver || state.myPendingPower);
  const liveMove = clockCertain && estimatedServerUpperMs !== null &&
    estimatedServerUpperMs - (state.moveCue ? state.serverNowMs : cardChange?.at ?? 0) < 1800
    ? state.moveCue ?? cardChange?.move ?? null : null;

  const handleSlotSelect = (playerId: string, slotIndex: number) => {
    const resolved = resolveSlotAction(state, playerId, slotIndex, tableClock);
    if (resolved) {
      sendAction(resolved.action, resolved.scope);
    }
  };

  return (
    <div className="play-room salon">
      <header className="room-header room-header--play" data-testid="hud">
        <TableIdentity caption={`Room ${state.roomCode}${view.me ? ' · ' + view.me.nickname : ''}`} />
        <div className="room-header__tools">
          {soundButton}
          <span
            className={
              isConnected && clockSnap.status === 'synced'
                ? 'connection-state'
                : 'connection-state connection-state--offline'
            }
          >
            {!isConnected
              ? 'Reconnecting…'
              : clockSnap.status === 'exhausted'
                ? 'Clock out of sync'
                : clockCertain ? 'Connected' : 'Syncing clock…'}
          </span>
          {isConnected && clockSnap.status === 'exhausted' && (
            <button
              type="button"
              className="kabbo-btn kabbo-btn--ghost"
              onClick={retryClockSync}
            >
              Retry sync
            </button>
          )}
          <button
            type="button"
            className="kabbo-btn kabbo-btn--ghost"
            onClick={() => setHowToOpen(true)}
          >
            <CircleHelp size={17} aria-hidden="true" />
            <span>How to play</span>
          </button>
          <button
            type="button"
            className="kabbo-btn kabbo-btn--ghost"
            onClick={() => void leaveRoom()}
          >
            <LogOut size={17} aria-hidden="true" />
            <span>Leave room</span>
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

      <TableActivity key={`${bindingGeneration}-${state.matchId}`} state={state} move={liveMove} />
      <main className="play-room__surface">
        <GameTable
          animateCast={!reducedMotion && isConnected && !isTabHidden}
          highlightedMove={liveMove}
          canDraw={view.canDraw}
          onDraw={() => sendAction({ type: 'DRAW' })}
          inspections={view.visibleInspections}
          centerContent={
            <div className="table-message">
              <span className="table-message__turn" data-testid="turn-player">
                {state.currentTurnPlayerId ? `Turn: ${view.activeName ?? 'Player'}` : 'At the table'}
              </span>
              {clockSeconds != null && (
                <span
                  className={`salon-clock${clockSeconds <= 5 ? ' salon-clock--urgent' : ''}`}
                  aria-hidden="true"
                >
                  <svg viewBox="0 0 80 22" fill="none" stroke="currentColor">
                    <path d="M2 20 Q40 -15 78 20" strokeWidth="2" opacity=".4" />
                    <path d="M2 20 Q40 -15 78 20" strokeWidth="2" pathLength="1"
                      strokeDasharray={Math.min(1, clockSeconds / 30) + ' 1'} />
                  </svg>
                  {clockSeconds}s
                </span>
              )}
              <strong aria-live="polite">
                {waitingForTransfer ? 'Transfer pending' : instruction.lead}
              </strong>
              <span className={showSalonSupport ? 'swap-hint' : undefined}>
                {instruction.support}
              </span>
              <div className="table-center__events">
                {clockSeconds != null && (state.kabboCallerId || state.opportunity) && (
                  <span
                    className={`table-countdown table-countdown--inline${clockSeconds <= 5 ? ' table-countdown--urgent' : ''}`}
                    aria-hidden="true"
                  >
                    <Timer size={13} aria-hidden="true" />
                    {clockSeconds}s
                  </span>
                )}
                {view.deadline && (
                  <span
                    className={`table-countdown${view.deadline.seconds <= 5 ? ' table-countdown--urgent' : ''}`}
                    data-testid="hud-timer"
                  >
                    <span className="kabbo-sr-only">{view.deadline.label}: </span>
                    <Timer size={15} aria-hidden="true" />
                    {view.deadline.seconds}s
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
                    className="kabbo-sr-only"
                    data-testid="transfer-status"
                  >
                    {view.isTransferGiver ? 'Transfer required: pick an own card' : 'Transfer pending'}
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
          turnSecondsLeft={view.turnSecondsLeft}
          gestureScopeKey={view.gestureScopeKey}
          claimedVacancy={view.claimedVacancy}
          isSlotTargetable={(playerId, slotIndex) =>
            isSlotTargetableForState(state, playerId, slotIndex, view.claimedVacancy, tableClock)
          }
          onSelectSlot={handleSlotSelect}
          heroHint={view.heroHint}
          opponentHint={view.opponentHint}
          heroAside={
            view.visiblePendingDraw && !view.transferPending ? (
              <div className="drawn-card" data-testid="pending-draw">
                <span className="drawn-card__label">Drawn</span>
                <span className="drawn-card__face">
                  <PlayingCard card={view.visiblePendingDraw} occupied />
                </span>
                <span className="drawn-card__name">{formatCardLabel(view.visiblePendingDraw)}</span>
              </div>
            ) : null
          }
        />
      </main>

      {view.showDock && (
        <footer className="decision-dock" aria-label="Your actions">
          {feedback && (
            <div className="dock-feedback" data-testid="ack-feedback" role="status">
              {feedback}
            </div>
          )}
          <div className="decision-dock__actions">
            {view.peekPending && (
              <button
                type="button"
                className="kabbo-hud__btn kabbo-hud__btn--primary"
                disabled={!view.canPeekDone}
                onClick={() => sendAction({ type: 'PEEK_DONE' })}
              >
                Peek done
              </button>
            )}

            {view.visiblePendingDraw && !view.transferPending && (
              <>
                <button
                  type="button"
                  className="kabbo-hud__btn"
                  disabled={!view.canDiscardDrawn}
                  aria-label="Discard drawn"
                  onClick={() => sendAction({ type: 'DISCARD_DRAWN' })}
                >
                  Discard
                </button>
                {view.isUsablePowerCard && (
                  <button
                    type="button"
                    className="kabbo-hud__btn kabbo-hud__btn--gold"
                    disabled={!view.canUsePower}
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
                disabled={!view.canKingSkip}
                onClick={() => sendAction({ type: 'KING_SKIP' })}
              >
                Skip swap
              </button>
            )}

            {view.canEndTurn && (
              <button
                type="button"
                className="kabbo-hud__btn kabbo-hud__btn--primary"
                onClick={() => sendAction({ type: 'END_TURN' })}
              >
                End turn
              </button>
            )}

            {view.canCallKabbo && (
              <button
                type="button"
                className={`kabbo-hud__btn ${view.canDraw ? 'kabbo-hud__btn--outline' : 'kabbo-hud__btn--gold'}`}
                onClick={() => sendAction({ type: 'CALL_KABBO' })}
              >
                <Spade size={16} fill="currentColor" aria-hidden="true" />
                Call Kabbo
              </button>
            )}

            {view.visibleInspections.length > 0 && (
              <div className="inspection-controls" data-testid="inspection-banner">
                <button
                  type="button"
                  className="kabbo-btn kabbo-btn--compact"
                  onClick={() =>
                    view.visibleInspections.forEach((insp) =>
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

      <LazyHowToPlayModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
};
