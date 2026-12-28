import { DEFAULT_GAME_CONFIG, type GameConfig } from '@kabbo/shared';
import { assertCardConservation, buildCanonicalDeck, shuffleDeck } from './cards.js';
import {
  handleDismissInspection,
  handleInspectInitial,
  handlePeekDone,
} from './inspection.js';
import {
  advanceTurn,
  endMatch,
  handleCallKabbo,
  handleDiscardDrawn,
  handleDraw,
  handleEndTurn,
  handleExchangeDrawn,
} from './turns.js';
import {
  abandonPlayers,
  handleOptInRematch,
  handleReturnToLobby,
  handleSetConnected,
} from './lifecycle.js';
import { handleBurstAttempt } from './bursts.js';
import { handleTransferCard, settleTransferTimeout } from './transfer.js';
import {
  completePowerDiscard,
  handleKingSkip,
  handleKingSwap,
  handlePowerInspect,
  handleUsePower,
} from './powers.js';
import type { Command, InternalGameState, InternalPlayer, Transition } from './model.js';

export function createInitialLobbyState(
  roomCode: string,
  config: GameConfig = DEFAULT_GAME_CONFIG,
): InternalGameState {
  return {
    roomCode,
    matchId: 0,
    turnId: 0,
    stateRevision: 0,
    phase: 'LOBBY',
    config,
    players: [],
    drawPile: [],
    discardPile: [],
    pendingDraw: null,
    pendingPower: null,
    currentTurnPlayerId: null,
    peekDeadlineMs: null,
    turnDeadlineMs: null,
    preDrawLockUntilMs: null,
    postActionDeadlineMs: null,
    finalBurstDeadlineMs: null,
    kabboCallerId: null,
    finalRoundRemainingIds: [],
    lastTurnProducedDiscard: false,
    rematchOptIns: [],
    opportunity: null,
    pendingTransfer: null,
    activeInspections: [],
    results: null,
  };
}

function reject(state: InternalGameState, reason: Transition['reason']): Transition {
  return { state, accepted: false, reason, events: [] };
}

function getEarliestDueDeadline(state: InternalGameState): number | null {
  let earliest: number | null = null;
  const consider = (ts: number | null | undefined) => {
    if (ts === null || ts === undefined) return;
    if (earliest === null || ts < earliest) earliest = ts;
  };

  if (state.phase === 'INITIAL_PEEK') {
    consider(state.peekDeadlineMs);
  }
  if (state.pendingTransfer) {
    consider(state.pendingTransfer.deadlineMs);
  } else if (state.phase === 'PLAYING' || state.phase === 'FINAL_ROUND') {
    consider(state.turnDeadlineMs);
    consider(state.postActionDeadlineMs);
  }
  if (state.phase === 'FINAL_BURST_WAIT') {
    consider(state.finalBurstDeadlineMs);
  }
  for (const insp of state.activeInspections) {
    consider(insp.expiresAtMs);
  }
  for (const p of state.players) {
    if (!p.abandoned) consider(p.graceDeadlineMs);
  }
  return earliest;
}

function settleAtInstant(
  state: InternalGameState,
  t: number,
  randomInt: (upper: number) => number,
): InternalGameState {
  let next = state;

  // 1. Expire grants and windows first at equality
  const liveInspections = next.activeInspections.filter((i) => t < i.expiresAtMs);
  if (liveInspections.length !== next.activeInspections.length) {
    next = {
      ...next,
      stateRevision: next.stateRevision + 1,
      activeInspections: liveInspections,
    };
  }

  if (
    next.phase === 'FINAL_BURST_WAIT' &&
    next.finalBurstDeadlineMs !== null &&
    t >= next.finalBurstDeadlineMs
  ) {
    next = {
      ...next,
      stateRevision: next.stateRevision + 1,
      finalBurstDeadlineMs: null,
      opportunity: next.opportunity ? { ...next.opportunity, status: 'EXPIRED' } : null,
    };
  }

  // 2. Settle due transfers and simultaneous departures
  next = settleTransferTimeout(next, t, randomInt);

  const expiredGraceIds = next.players
    .filter((p) => !p.abandoned && p.graceDeadlineMs !== null && t >= p.graceDeadlineMs)
    .map((p) => p.id);
  if (expiredGraceIds.length > 0) {
    next = abandonPlayers(next, expiredGraceIds, t, randomInt);
  }

  // 3. Process still-current phase or turn deadlines once
  if (
    next.phase === 'FINAL_BURST_WAIT' &&
    next.finalBurstDeadlineMs === null &&
    next.pendingTransfer === null
  ) {
    next = endMatch(next);
  }

  if (next.phase === 'INITIAL_PEEK' && next.peekDeadlineMs !== null && t >= next.peekDeadlineMs) {
    const firstActive = next.players
      .filter((p) => !p.abandoned)
      .sort((a, b) => a.joinedOrder - b.joinedOrder)[0];
    const firstBudget = firstActive
      ? firstActive.connected
        ? next.config.turnDurationMs
        : next.config.disconnectedTurnDurationMs
      : 0;
    next = {
      ...next,
      stateRevision: next.stateRevision + 1,
      phase: 'PLAYING',
      turnId: firstActive ? 1 : 0,
      activeInspections: [],
      peekDeadlineMs: null,
      currentTurnPlayerId: firstActive ? firstActive.id : null,
      turnDeadlineMs: firstActive ? t + firstBudget : null,
    };
  }

  if (
    next.pendingTransfer === null &&
    (next.phase === 'PLAYING' || next.phase === 'FINAL_ROUND') &&
    next.currentTurnPlayerId !== null
  ) {
    if (next.postActionDeadlineMs !== null && t >= next.postActionDeadlineMs) {
      next = advanceTurn(next, t);
    } else if (next.turnDeadlineMs !== null && t >= next.turnDeadlineMs) {
      if (next.pendingDraw) {
        const disc = handleDiscardDrawn(
          next,
          next.currentTurnPlayerId,
          t,
          `disc-${next.stateRevision + 1}`,
        );
        next = advanceTurn(disc.state, t);
      } else if (next.pendingPower) {
        const afterPower = completePowerDiscard(next, t, `disc-${next.stateRevision + 1}`);
        next = advanceTurn(afterPower, t);
      } else {
        const drawn = handleDraw(next, next.currentTurnPlayerId, t, randomInt);
        if (drawn.state.phase === 'ENDED') {
          next = drawn.state;
        } else if (drawn.accepted) {
          const disc = handleDiscardDrawn(
            drawn.state,
            next.currentTurnPlayerId,
            t,
            `disc-${drawn.state.stateRevision + 1}`,
          );
          next = advanceTurn(disc.state, t);
        } else {
          next = advanceTurn(next, t);
        }
      }
    }
  }

  return next;
}

function settleDeadlines(
  state: InternalGameState,
  at: number,
  randomInt: (upper: number) => number,
): InternalGameState {
  let next = state;
  for (let guard = 0; guard < 100_000; guard++) {
    const earliest = getEarliestDueDeadline(next);
    if (earliest === null || earliest > at) break;
    const after = settleAtInstant(next, earliest, randomInt);
    if (after === next) break;
    next = after;
  }
  return next;
}

export function apply(
  state: InternalGameState,
  command: Command,
  at: number,
  randomInt: (upper: number) => number,
): Transition {
  const settled = settleDeadlines(state, at, randomInt);

  if (command.type === 'ADVANCE_DEADLINES') {
    const changed = settled !== state;
    return {
      state: settled,
      accepted: true,
      reason: 'OK',
      events:
        changed && settled.phase !== state.phase
          ? [
              {
                matchId: settled.matchId,
                stateRevision: settled.stateRevision,
                type: 'PHASE_CHANGED',
                phase: settled.phase,
              },
            ]
          : [],
    };
  }

  let result: Transition;

  switch (command.type) {
    case 'JOIN_LOBBY': {
      if (settled.phase !== 'LOBBY') return reject(settled, 'INVALID_PHASE');
      if (settled.players.length >= settled.config.maxPlayers) {
        return reject(settled, 'INVALID_PAYLOAD');
      }
      const isHost = settled.players.length === 0;
      const newPlayer: InternalPlayer = {
        id: command.playerId,
        nickname: command.nickname,
        joinedOrder: settled.players.length,
        connected: false,
        ready: false,
        abandoned: false,
        isHost,
        graceDeadlineMs: null,
        slots: [],
        initialPeeksUsed: 0,
        inspectedInitialSlots: [],
        peekDone: false,
      };
      const nextRev = settled.stateRevision + 1;
      result = {
        state: {
          ...settled,
          stateRevision: nextRev,
          players: [...settled.players, newPlayer],
        },
        accepted: true,
        reason: 'OK',
        events: [
          {
            matchId: settled.matchId,
            stateRevision: nextRev,
            type: 'PLAYER_JOINED',
            playerId: command.playerId,
          },
        ],
      };
      break;
    }

    case 'EXPIRE_RESERVATION': {
      if (settled.phase !== 'LOBBY') return reject(settled, 'INVALID_PHASE');
      const idx = settled.players.findIndex((p) => p.id === command.playerId);
      if (idx === -1) return reject(settled, 'UNAUTHORIZED');
      const remaining = settled.players.filter((p) => p.id !== command.playerId);
      // Reassign host to earliest joined if the host reservation expired
      const hasHost = remaining.some((p) => p.isHost);
      const nextPlayers =
        !hasHost && remaining.length > 0
          ? remaining.map((p, i) => (i === 0 ? { ...p, isHost: true } : p))
          : remaining;
      result = {
        state: {
          ...settled,
          stateRevision: settled.stateRevision + 1,
          players: nextPlayers,
        },
        accepted: true,
        reason: 'OK',
        events: [],
      };
      break;
    }

    case 'SET_CONNECTED': {
      result = handleSetConnected(settled, command.playerId, command.connected, at);
      break;
    }

    case 'SET_READY': {
      if (settled.phase !== 'LOBBY' && settled.phase !== 'ENDED') {
        return reject(settled, 'INVALID_PHASE');
      }
      const player = settled.players.find((p) => p.id === command.playerId && !p.abandoned);
      if (!player) return reject(settled, 'UNAUTHORIZED');
      const nextRev = settled.stateRevision + 1;
      result = {
        state: {
          ...settled,
          stateRevision: nextRev,
          players: settled.players.map((p) =>
            p.id === command.playerId ? { ...p, ready: command.ready } : p,
          ),
        },
        accepted: true,
        reason: 'OK',
        events: [
          {
            matchId: settled.matchId,
            stateRevision: nextRev,
            type: 'PLAYER_READY',
            playerId: command.playerId,
          },
        ],
      };
      break;
    }

    case 'START_MATCH': {
      if (settled.phase !== 'LOBBY' && settled.phase !== 'ENDED') {
        return reject(settled, 'INVALID_PHASE');
      }
      const caller = settled.players.find((p) => p.id === command.playerId && !p.abandoned);
      if (!caller) return reject(settled, 'UNAUTHORIZED');

      let participatingPlayers: InternalPlayer[];
      if (settled.phase === 'LOBBY') {
        if (!caller.isHost) return reject(settled, 'NOT_HOST');
        const count = command.botCount ?? 0;
        if (!Number.isInteger(count) || count < 0 || count > 5 ||
            settled.players.length + count > settled.config.maxPlayers) {
          return reject(settled, 'INVALID_PAYLOAD');
        }
        if (settled.players.length + count < 2) return reject(settled, 'MIN_PLAYERS_REQUIRED');
        if (settled.players.some((p) => !p.connected)) {
          return reject(settled, 'PLAYERS_DISCONNECTED');
        }
        // Starting solo explicitly confirms the host's readiness.
        if (settled.players.some((p) => !p.ready) && !(count && settled.players.length === 1)) {
          return reject(settled, 'PLAYERS_NOT_READY');
        }
        participatingPlayers = [...settled.players];
        const names = ['Roxy', 'Milo', 'Vega', 'Cleo', 'Dante', 'Jade', 'Rico', 'Luna'];
        const available = names.filter(name => !settled.players.some(p => p.nickname.toLowerCase() === name.toLowerCase()));
        for (let i = 0; i < count; i++) {
          const nickname = available.splice(randomInt(available.length), 1)[0]!;
          participatingPlayers.push({
            id: 'bot-' + nickname.toLowerCase(), nickname, isBot: true,
            joinedOrder: participatingPlayers.length, connected: true, ready: true,
            abandoned: false, isHost: false, graceDeadlineMs: null, slots: [],
            initialPeeksUsed: 0, inspectedInitialSlots: [], peekDone: false,
          });
        }
      } else {
        if (command.botCount !== undefined) return reject(settled, 'INVALID_PHASE');
        // Rematch from ENDED: only connected, ready, explicitly opted-in seats enter
        const eligible = settled.players
          .filter(
            (p) =>
              !p.abandoned &&
              p.connected &&
              p.ready &&
              settled.rematchOptIns.includes(p.id),
          )
          .sort((a, b) => a.joinedOrder - b.joinedOrder);
        if (eligible.length < 2) return reject(settled, 'MIN_PLAYERS_REQUIRED');
        const prevHostEligible = eligible.find((p) => p.isHost);
        const startAuthority = prevHostEligible ?? eligible.find(p => !p.isBot);
        if (!startAuthority) return reject(settled, 'NOT_HOST');
        if (caller.id !== startAuthority.id) return reject(settled, 'NOT_HOST');
        participatingPlayers = eligible.map((p, idx) => ({
          ...p,
          joinedOrder: idx,
          isHost: p.id === startAuthority.id,
        }));
      }

      const shuffled = shuffleDeck(buildCanonicalDeck(), randomInt);
      let cursor = 0;
      const dealtPlayers = participatingPlayers.map((p) => {
        const hand = shuffled.slice(cursor, cursor + 4);
        cursor += 4;
        return {
          ...p,
          ready: false,
          slots: hand.map((card, slotIndex) => ({ slotIndex, card })),
          initialPeeksUsed: 0,
          inspectedInitialSlots: [],
          peekDone: false,
          graceDeadlineMs: null,
        };
      });
      const drawPile = shuffled.slice(cursor);
      const nextMatchId = settled.matchId + 1;
      const nextRev = settled.stateRevision + 1;

      result = {
        state: {
          ...settled,
          matchId: nextMatchId,
          turnId: 0,
          stateRevision: nextRev,
          phase: 'INITIAL_PEEK',
          players: dealtPlayers,
          drawPile,
          discardPile: [],
          pendingDraw: null,
          pendingPower: null,
          currentTurnPlayerId: null,
          peekDeadlineMs: at + settled.config.peekDurationMs,
          turnDeadlineMs: null,
          preDrawLockUntilMs: null,
          postActionDeadlineMs: null,
          finalBurstDeadlineMs: null,
          kabboCallerId: null,
          finalRoundRemainingIds: [],
          lastTurnProducedDiscard: false,
          rematchOptIns: [],
          opportunity: null,
          pendingTransfer: null,
          activeInspections: [],
          results: null,
        },
        accepted: true,
        reason: 'OK',
        events: [
          {
            matchId: nextMatchId,
            stateRevision: nextRev,
            type: 'MATCH_STARTED',
            phase: 'INITIAL_PEEK',
          },
        ],
      };
      break;
    }

    case 'INSPECT_INITIAL': {
      result = handleInspectInitial(
        settled,
        command.playerId,
        command.slotIndex,
        command.inspectionId,
        at,
      );
      break;
    }

    case 'DISMISS_INSPECTION': {
      result = handleDismissInspection(settled, command.playerId, command.inspectionId);
      break;
    }

    case 'PEEK_DONE': {
      result = handlePeekDone(settled, command.playerId, at);
      break;
    }

    case 'DRAW': {
      result = handleDraw(settled, command.playerId, at, randomInt);
      break;
    }

    case 'DISCARD_DRAWN': {
      result = handleDiscardDrawn(
        settled,
        command.playerId,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'EXCHANGE_DRAWN': {
      result = handleExchangeDrawn(
        settled,
        command.playerId,
        command.slotIndex,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'END_TURN': {
      result = handleEndTurn(settled, command.playerId, at);
      break;
    }

    case 'CALL_KABBO': {
      result = handleCallKabbo(settled, command.playerId, at);
      break;
    }

    case 'BURST_ATTEMPT': {
      result = handleBurstAttempt(
        settled,
        command.playerId,
        command.discardId,
        command.targetPlayerId,
        command.slotIndex,
        at,
        randomInt,
        () => `tr-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'TRANSFER_CARD': {
      result = handleTransferCard(
        settled,
        command.playerId,
        command.transferId,
        command.slotIndex,
        at,
      );
      break;
    }

    case 'USE_POWER': {
      result = handleUsePower(
        settled,
        command.playerId,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'POWER_INSPECT': {
      result = handlePowerInspect(
        settled,
        command.playerId,
        command.targetPlayerId,
        command.slotIndex,
        command.inspectionId,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'KING_SWAP': {
      result = handleKingSwap(
        settled,
        command.playerId,
        command.ownSlotIndex,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'KING_SKIP': {
      result = handleKingSkip(
        settled,
        command.playerId,
        at,
        `disc-${settled.stateRevision + 1}`,
      );
      break;
    }

    case 'LEAVE_ROOM': {
      const exists = settled.players.some((p) => p.id === command.playerId && !p.abandoned);
      if (!exists) return reject(settled, 'UNAUTHORIZED');
      result = {
        state: abandonPlayers(settled, [command.playerId], at, randomInt),
        accepted: true,
        reason: 'OK',
        events: [],
      };
      break;
    }

    case 'OPT_IN_REMATCH': {
      result = handleOptInRematch(settled, command.playerId);
      break;
    }

    case 'RETURN_TO_LOBBY': {
      result = handleReturnToLobby(settled, command.playerId);
      break;
    }
  }

  assertCardConservation(result.state);
  return result;
}
