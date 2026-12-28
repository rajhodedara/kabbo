import { isDeepStrictEqual } from 'node:util';
import { createInitialLobbyState, apply as applyCommand } from '../../server/src/domain/kabboEngine.js';
import { assertCardConservation } from '../../server/src/domain/cards.js';
import { getEarliestDeadline } from '../../server/src/domain/deadlines.js';
import { projectStateForPlayer } from '../../server/src/domain/projection.js';
import type { Card } from '@kabbo/shared';
import type { Command, InternalGameState } from '../../server/src/domain/model.js';

export interface SeededRng {
  getState(): number;
  next(): number;
  int(upper: number): number;
  pick<T>(items: readonly T[]): T;
  chance(probability: number): boolean;
}

export function createRng(seed: number): SeededRng {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    getState: () => state,
    next,
    int: (upper: number) => {
      if (upper <= 1) return 0;
      return Math.floor(next() * upper);
    },
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (p: number) => next() < p,
  };
}

export interface SimCoverage {
  starts: number;
  draws: number;
  discards: number;
  exchanges: number;
  powers: number;
  bursts: number;
  transfers: number;
  disconnects: number;
  rematches: number;
  rematchOptInRequests: number;
  rematchDistinctOptIns: number;
  rematchStartAttempts: number;
  rematchRejections: Record<string, number>;
  humanOnlyRematches: number;
  mixedRematches: number;
  rematchMatchCompletions: number;
  kabboCalls: number;
  ended: number;
  botsUsed: number;
  rejections: number;
  staleRejections: number;
}

export interface SimStepRecord {
  index: number;
  at: number;
  command: Command;
  accepted: boolean;
  reason: string;
  matchIdBefore: number;
  matchIdAfter: number;
  revBefore: number;
  revAfter: number;
  phaseBefore: InternalGameState['phase'];
  phaseAfter: InternalGameState['phase'];
  activeBotCount: number;
}

export interface SimFailure {
  seed: number;
  stepIndex: number;
  invariant:
    | 'CARD_CONSERVATION'
    | 'PROJECTION_PRIVACY'
    | 'SCORING'
    | 'REVISION_MONOTONICITY'
    | 'REJECTION_EQUIVALENCE'
    | 'REMATCH_RESET';
  message: string;
  command: Command;
  phase: InternalGameState['phase'];
  matchId: number;
}

export interface SimResult {
  seed: number;
  steps: SimStepRecord[];
  coverage: SimCoverage;
  failure: SimFailure | null;
  finalPhase: InternalGameState['phase'];
  finalMatchId: number;
}

export interface IndependentRematchCounts {
  optInRequests: number;
  distinctOptIns: number;
  startAttempts: number;
  rejections: Record<string, number>;
  genuineRematches: number;
  humanOnlyRematches: number;
  mixedRematches: number;
  matchCompletions: number;
}

export function emptyCoverage(): SimCoverage {
  return {
    starts: 0,
    draws: 0,
    discards: 0,
    exchanges: 0,
    powers: 0,
    bursts: 0,
    transfers: 0,
    disconnects: 0,
    rematches: 0,
    rematchOptInRequests: 0,
    rematchDistinctOptIns: 0,
    rematchStartAttempts: 0,
    rematchRejections: {},
    humanOnlyRematches: 0,
    mixedRematches: 0,
    rematchMatchCompletions: 0,
    kabboCalls: 0,
    ended: 0,
    botsUsed: 0,
    rejections: 0,
    staleRejections: 0,
  };
}

export function mergeRejectionCounts(
  a: Record<string, number>,
  b: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = { ...a };
  for (const [reason, count] of Object.entries(b)) {
    out[reason] = (out[reason] ?? 0) + count;
  }
  return out;
}

export function mergeCoverage(a: SimCoverage, b: SimCoverage): SimCoverage {
  return {
    starts: a.starts + b.starts,
    draws: a.draws + b.draws,
    discards: a.discards + b.discards,
    exchanges: a.exchanges + b.exchanges,
    powers: a.powers + b.powers,
    bursts: a.bursts + b.bursts,
    transfers: a.transfers + b.transfers,
    disconnects: a.disconnects + b.disconnects,
    rematches: a.rematches + b.rematches,
    rematchOptInRequests: a.rematchOptInRequests + b.rematchOptInRequests,
    rematchDistinctOptIns: a.rematchDistinctOptIns + b.rematchDistinctOptIns,
    rematchStartAttempts: a.rematchStartAttempts + b.rematchStartAttempts,
    rematchRejections: mergeRejectionCounts(a.rematchRejections, b.rematchRejections),
    humanOnlyRematches: a.humanOnlyRematches + b.humanOnlyRematches,
    mixedRematches: a.mixedRematches + b.mixedRematches,
    rematchMatchCompletions: a.rematchMatchCompletions + b.rematchMatchCompletions,
    kabboCalls: a.kabboCalls + b.kabboCalls,
    ended: a.ended + b.ended,
    botsUsed: a.botsUsed + b.botsUsed,
    rejections: a.rejections + b.rejections,
    staleRejections: a.staleRejections + b.staleRejections,
  };
}

export function emptyIndependentRematchCounts(): IndependentRematchCounts {
  return {
    optInRequests: 0,
    distinctOptIns: 0,
    startAttempts: 0,
    rejections: {},
    genuineRematches: 0,
    humanOnlyRematches: 0,
    mixedRematches: 0,
    matchCompletions: 0,
  };
}

export function mergeIndependentRematchCounts(
  a: IndependentRematchCounts,
  b: IndependentRematchCounts,
): IndependentRematchCounts {
  return {
    optInRequests: a.optInRequests + b.optInRequests,
    distinctOptIns: a.distinctOptIns + b.distinctOptIns,
    startAttempts: a.startAttempts + b.startAttempts,
    rejections: mergeRejectionCounts(a.rejections, b.rejections),
    genuineRematches: a.genuineRematches + b.genuineRematches,
    humanOnlyRematches: a.humanOnlyRematches + b.humanOnlyRematches,
    mixedRematches: a.mixedRematches + b.mixedRematches,
    matchCompletions: a.matchCompletions + b.matchCompletions,
  };
}

/**
 * Independently reduces raw SimStepRecord entries without consulting SimCoverage.
 * Counts a genuine rematch ONLY when an accepted START_MATCH transitions from ENDED
 * to INITIAL_PEEK and matchId advances by exactly 1.
 */
export function reduceRematchCountsFromSteps(
  steps: readonly SimStepRecord[],
): IndependentRematchCounts {
  const counts = emptyIndependentRematchCounts();
  let currentOptInsMatchId: number | null = null;
  let optedInHumans = new Set<string>();

  for (const step of steps) {
    if (currentOptInsMatchId !== step.matchIdBefore) {
      currentOptInsMatchId = step.matchIdBefore;
      optedInHumans = new Set<string>();
    }

    if (step.phaseBefore === 'ENDED' && step.command.type === 'OPT_IN_REMATCH') {
      counts.optInRequests++;
      if (step.accepted && !optedInHumans.has(step.command.playerId)) {
        optedInHumans.add(step.command.playerId);
        counts.distinctOptIns++;
      }
    }

    if (step.phaseBefore === 'ENDED' && step.command.type === 'RETURN_TO_LOBBY' && step.accepted) {
      optedInHumans.delete(step.command.playerId);
    }

    if (step.phaseBefore === 'ENDED' && step.command.type === 'START_MATCH') {
      counts.startAttempts++;
      const isGenuine =
        step.accepted &&
        step.matchIdAfter === step.matchIdBefore + 1 &&
        step.phaseAfter === 'INITIAL_PEEK';
      if (isGenuine) {
        counts.genuineRematches++;
        if (step.activeBotCount > 0) {
          counts.mixedRematches++;
        } else {
          counts.humanOnlyRematches++;
        }
      } else if (!step.accepted) {
        counts.rejections[step.reason] = (counts.rejections[step.reason] ?? 0) + 1;
      }
    }

    if (step.phaseBefore !== 'ENDED' && step.phaseAfter === 'ENDED' && step.matchIdAfter >= 2) {
      counts.matchCompletions++;
    }
  }

  return counts;
}

function checkProjectionInvariants(state: InternalGameState, at: number): string | null {
  const viewerIds = [...state.players.map((p) => p.id), 'outsider-viewer'];
  for (const viewerId of viewerIds) {
    const view = projectStateForPlayer(state, viewerId, at);

    // No card face may appear in any player's slots
    for (const p of view.players) {
      for (const slot of p.slots) {
        const keys = Object.keys(slot).sort();
        if (keys.length !== 2 || keys[0] !== 'occupied' || keys[1] !== 'slotIndex') {
          return `Leaked slot keys [${keys.join(',')}] to viewer ${viewerId}`;
        }
      }
    }

    // Active inspections must be owned by viewer and unexpired
    const ownedLive = state.activeInspections.filter(
      (i) => i.viewerId === viewerId && at < i.expiresAtMs,
    );
    if (view.activeInspections.length !== ownedLive.length) {
      return `Viewer ${viewerId} saw ${view.activeInspections.length} inspections, expected ${ownedLive.length}`;
    }
    for (const insp of view.activeInspections) {
      if (at >= insp.expiresAtMs) {
        return `Expired inspection ${insp.inspectionId} visible to ${viewerId} at ${at} >= ${insp.expiresAtMs}`;
      }
    }

    // myPendingDraw visible only to owner
    const ownsDraw = state.pendingDraw !== null && state.pendingDraw.playerId === viewerId;
    if (!ownsDraw && view.myPendingDraw !== null) {
      return `Leaked pendingDraw to non-owner ${viewerId}`;
    }
    if (ownsDraw && view.myPendingDraw === null) {
      return `Missing pendingDraw for owner ${viewerId}`;
    }

    // myPendingPower visible only to owner
    const ownsPower = state.pendingPower !== null && state.pendingPower.playerId === viewerId;
    if (!ownsPower && view.myPendingPower !== null) {
      return `Leaked pendingPower to non-owner ${viewerId}`;
    }

    // Results visible only in ENDED
    if (state.phase !== 'ENDED' && view.results !== null) {
      return `Results exposed in phase ${state.phase} to ${viewerId}`;
    }
  }
  return null;
}

// Independent rule table. Importing production scoring here would let a
// scoring regression change both the value and its expected result.
function referencePoints(card: Card): number {
  const ranks = [-1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10];
  return card.suit === 'hearts' && card.rank === 13 ? 0 : ranks[card.rank - 1]!;
}

function checkScoringInvariants(state: InternalGameState): string | null {
  if (state.phase !== 'ENDED' || !state.results) return null;
  const results = state.results;

  for (const r of results.players) {
    const player = state.players.find((p) => p.id === r.playerId);
    if (!player) return `Result player ${r.playerId} not found in state`;
    const frozenCardsScore = r.cards.reduce((sum, c) => sum + referencePoints(c), 0);
    if (r.score !== frozenCardsScore) {
      return `Frozen result score mismatch for ${r.playerId}: got ${r.score}, expected ${frozenCardsScore} from result.cards`;
    }
    if (!player.abandoned) {
      const expected = player.slots.reduce((sum, slot) => sum + (slot.card ? referencePoints(slot.card) : 0), 0);
      if (r.score !== expected) {
        return `Score mismatch for active player ${r.playerId}: got ${r.score}, expected ${expected}`;
      }
    }
    if (r.isCaller !== (r.playerId === results.callerId)) {
      return `isCaller mismatch for ${r.playerId}`;
    }
  }

  for (let i = 1; i < results.players.length; i++) {
    if (results.players[i]!.score < results.players[i - 1]!.score) {
      return `Results not sorted ascending at index ${i}`;
    }
  }

  if (results.players.length > 0) {
    const minScore = results.players[0]!.score;
    const expectedWinners = results.players.filter((p) => p.score === minScore).map((p) => p.playerId);
    if (!isDeepStrictEqual(results.winners, expectedWinners)) {
      return `Winners mismatch: got [${results.winners.join(',')}], expected [${expectedWinners.join(',')}]`;
    }
    for (const r of results.players) {
      if (r.isWinner !== expectedWinners.includes(r.playerId)) {
        return `isWinner mismatch for ${r.playerId}`;
      }
    }
  }
  return null;
}

function chooseCommand(
  state: InternalGameState,
  rng: SeededRng,
  at: number,
  stepIndex: number,
  useBots: boolean,
  intentionalStaleCounter: { count: number },
): { command: Command; nextAt: number; intentionalStale: boolean } {
  const activePlayers = state.players.filter((p) => !p.abandoned);
  const humanPlayers = activePlayers.filter((p) => !p.isBot);
  const anyPlayer = activePlayers.length > 0 ? rng.pick(activePlayers) : null;
  const host = activePlayers.find((p) => p.isHost) ?? null;

  // Occasionally inject intentional stale/invalid commands to test rejection equivalence
  if (stepIndex > 6 && anyPlayer && rng.chance(0.1)) {
    intentionalStaleCounter.count++;
    const kind = rng.int(4);
    if (kind === 0) {
      return {
        command: {
          type: 'BURST_ATTEMPT',
          playerId: anyPlayer.id,
          discardId: 'stale-disc-id',
          targetPlayerId: anyPlayer.id,
          slotIndex: 0,
        },
        nextAt: at + rng.int(200),
        intentionalStale: true,
      };
    }
    if (kind === 1) {
      return {
        command: {
          type: 'TRANSFER_CARD',
          playerId: anyPlayer.id,
          transferId: 'stale-transfer-id',
          slotIndex: 0,
        },
        nextAt: at + rng.int(200),
        intentionalStale: true,
      };
    }
    if (kind === 2) {
      return {
        command: {
          type: 'DRAW',
          playerId: anyPlayer.id,
        },
        nextAt: at + 50,
        intentionalStale: true,
      };
    }
    return {
      command: {
        type: 'CALL_KABBO',
        playerId: anyPlayer.id,
      },
      nextAt: at + 50,
      intentionalStale: true,
    };
  }

  // Occasionally toggle disconnect/reconnect during active play
  if (
    state.phase !== 'LOBBY' &&
    state.phase !== 'ENDED' &&
    humanPlayers.length > 1 &&
    rng.chance(0.06)
  ) {
    const target = rng.pick(humanPlayers);
    return {
      command: { type: 'SET_CONNECTED', playerId: target.id, connected: !target.connected },
      nextAt: at + 100 + rng.int(400),
      intentionalStale: false,
    };
  }

  // Occasionally jump straight to earliest deadline to test timeout settlement
  const earliest = getEarliestDeadline(state);
  if (earliest !== null && earliest > at && rng.chance(0.08)) {
    return {
      command: { type: 'ADVANCE_DEADLINES' },
      nextAt: earliest,
      intentionalStale: false,
    };
  }

  switch (state.phase) {
    case 'LOBBY': {
      const targetCount = useBots ? 1 : 2 + (rng.int(2)); // 1 human (+bots) or 2-3 humans
      if (state.players.length < targetCount) {
        const idx = state.players.length + 1;
        return {
          command: { type: 'JOIN_LOBBY', playerId: `p${idx}`, nickname: `P${idx}` },
          nextAt: at + 50,
          intentionalStale: false,
        };
      }
      const disconnected = activePlayers.find((p) => !p.connected);
      if (disconnected) {
        return {
          command: { type: 'SET_CONNECTED', playerId: disconnected.id, connected: true },
          nextAt: at + 50,
          intentionalStale: false,
        };
      }
      const unready = activePlayers.find((p) => !p.ready);
      if (unready) {
        return {
          command: { type: 'SET_READY', playerId: unready.id, ready: true },
          nextAt: at + 50,
          intentionalStale: false,
        };
      }
      if (host) {
        return {
          command: useBots
            ? { type: 'START_MATCH', playerId: host.id, botCount: 1 + rng.int(2) }
            : { type: 'START_MATCH', playerId: host.id },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }
      break;
    }

    case 'INITIAL_PEEK': {
      const notDone = activePlayers.filter((p) => !p.peekDone);
      if (notDone.length > 0) {
        const p = rng.pick(notDone);
        if (p.initialPeeksUsed < 2 && rng.chance(0.55)) {
          const unusedSlots = p.slots
            .filter((s) => s.card !== null && !p.inspectedInitialSlots.includes(s.slotIndex))
            .map((s) => s.slotIndex);
          if (unusedSlots.length > 0) {
            return {
              command: {
                type: 'INSPECT_INITIAL',
                playerId: p.id,
                slotIndex: rng.pick(unusedSlots),
                inspectionId: `insp-${stepIndex}`,
              },
              nextAt: at + 150,
              intentionalStale: false,
            };
          }
        }
        return {
          command: { type: 'PEEK_DONE', playerId: p.id },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }
      break;
    }

    case 'PLAYING':
    case 'FINAL_ROUND':
    case 'FINAL_BURST_WAIT': {
      // Pending transfer takes priority
      if (state.pendingTransfer) {
        const giver = state.players.find((p) => p.id === state.pendingTransfer!.giverId);
        if (giver && !giver.abandoned) {
          const occupied = giver.slots.filter((s) => s.card !== null).map((s) => s.slotIndex);
          if (occupied.length > 0) {
            return {
              command: {
                type: 'TRANSFER_CARD',
                playerId: giver.id,
                transferId: state.pendingTransfer.transferId,
                slotIndex: rng.pick(occupied),
              },
              nextAt: at + 100,
              intentionalStale: false,
            };
          }
        }
      }

      // Pending power takes priority
      if (state.pendingPower) {
        const actor = state.pendingPower;
        if (actor.stage === 'SELECT_TARGET') {
          const candidates: Array<{ playerId: string; slotIndex: number }> = [];
          for (const p of activePlayers) {
            if (actor.powerType === 'JACK' && p.id !== actor.playerId) continue;
            if (actor.powerType === 'QUEEN' && p.id === actor.playerId) continue;
            if (actor.powerType === 'KING' && p.id === actor.playerId) continue;
            for (const s of p.slots) {
              if (s.card !== null) candidates.push({ playerId: p.id, slotIndex: s.slotIndex });
            }
          }
          if (candidates.length > 0) {
            const pick = rng.pick(candidates);
            return {
              command: {
                type: 'POWER_INSPECT',
                playerId: actor.playerId,
                targetPlayerId: pick.playerId,
                slotIndex: pick.slotIndex,
                inspectionId: `pinsp-${stepIndex}`,
              },
              nextAt: at + 150,
              intentionalStale: false,
            };
          }
        } else {
          // KING_DECISION
          const owner = state.players.find((p) => p.id === actor.playerId);
          const ownSlots = owner?.slots.filter((s) => s.card !== null).map((s) => s.slotIndex) ?? [];
          if (ownSlots.length > 0 && rng.chance(0.6)) {
            return {
              command: {
                type: 'KING_SWAP',
                playerId: actor.playerId,
                ownSlotIndex: rng.pick(ownSlots),
              },
              nextAt: at + 150,
              intentionalStale: false,
            };
          }
          return {
            command: { type: 'KING_SKIP', playerId: actor.playerId },
            nextAt: at + 150,
            intentionalStale: false,
          };
        }
      }

      // Opportunity open: try matching burst often so bursts & transfers get rich coverage
      if (state.opportunity && state.opportunity.status === 'UNCLAIMED' && rng.chance(0.35)) {
        const oppRank = state.opportunity.card.rank;
        const matches: Array<{ targetPlayerId: string; slotIndex: number }> = [];
        for (const p of activePlayers) {
          for (const s of p.slots) {
            if (s.card && s.card.rank === oppRank) {
              matches.push({ targetPlayerId: p.id, slotIndex: s.slotIndex });
            }
          }
        }
        const actor = rng.pick(activePlayers);
        if (matches.length > 0 && rng.chance(0.75)) {
          const target = rng.pick(matches);
          return {
            command: {
              type: 'BURST_ATTEMPT',
              playerId: actor.id,
              discardId: state.opportunity.discardId,
              targetPlayerId: target.targetPlayerId,
              slotIndex: target.slotIndex,
            },
            nextAt: at + 100,
            intentionalStale: false,
          };
        }
        const targetPlayer = rng.pick(activePlayers);
        const occupied = targetPlayer.slots.filter((s) => s.card !== null);
        if (occupied.length > 0) {
          return {
            command: {
              type: 'BURST_ATTEMPT',
              playerId: actor.id,
              discardId: state.opportunity.discardId,
              targetPlayerId: targetPlayer.id,
              slotIndex: rng.pick(occupied).slotIndex,
            },
            nextAt: at + 100,
            intentionalStale: false,
          };
        }
      }

      if (state.phase === 'FINAL_BURST_WAIT') {
        const target = state.finalBurstDeadlineMs ?? at + 1000;
        return {
          command: { type: 'ADVANCE_DEADLINES' },
          nextAt: Math.max(at + 100, target),
          intentionalStale: false,
        };
      }

      // Current turn actions
      const curId = state.currentTurnPlayerId;
      if (curId) {
        const curPlayer = state.players.find((p) => p.id === curId);
        if (curPlayer && !curPlayer.abandoned) {
          if (state.pendingDraw && state.pendingDraw.playerId === curId) {
            const rank = state.pendingDraw.card.rank;
            if ((rank === 11 || rank === 12 || rank === 13) && rng.chance(0.7)) {
              return {
                command: { type: 'USE_POWER', playerId: curId },
                nextAt: at + 150,
                intentionalStale: false,
              };
            }
            const occupied = curPlayer.slots.filter((s) => s.card !== null).map((s) => s.slotIndex);
            if (occupied.length > 0 && rng.chance(0.45)) {
              return {
                command: {
                  type: 'EXCHANGE_DRAWN',
                  playerId: curId,
                  slotIndex: rng.pick(occupied),
                },
                nextAt: at + 150,
                intentionalStale: false,
              };
            }
            return {
              command: { type: 'DISCARD_DRAWN', playerId: curId },
              nextAt: at + 150,
              intentionalStale: false,
            };
          }

          if (state.postActionDeadlineMs !== null) {
            return {
              command: { type: 'END_TURN', playerId: curId },
              nextAt: at + 150,
              intentionalStale: false,
            };
          }

          // Pre-draw: either CALL_KABBO (in PLAYING) or DRAW
          const nextAt =
            state.preDrawLockUntilMs !== null && state.preDrawLockUntilMs > at
              ? state.preDrawLockUntilMs + 10
              : at + 200;

          if (state.phase === 'PLAYING' && stepIndex > 20 && rng.chance(0.18)) {
            return {
              command: { type: 'CALL_KABBO', playerId: curId },
              nextAt,
              intentionalStale: false,
            };
          }

          return {
            command: { type: 'DRAW', playerId: curId },
            nextAt,
            intentionalStale: false,
          };
        }
      }
      break;
    }

    case 'ENDED': {
      // Handle recoverable disconnects first so eligible humans can opt in & ready.
      const disconnectedHuman = activePlayers.find((p) => !p.isBot && !p.connected);
      if (disconnectedHuman) {
        return {
          command: { type: 'SET_CONNECTED', playerId: disconnectedHuman.id, connected: true },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }

      // Guard terminal rooms: need at least 2 non-abandoned seats and at least 1 human
      // successor; otherwise avoid spinning on impossible START_MATCH commands.
      if (activePlayers.length < 2 || humanPlayers.length === 0) {
        return {
          command: { type: 'ADVANCE_DEADLINES' },
          nextAt: earliest !== null ? Math.max(at + 100, earliest) : at + 500,
          intentionalStale: false,
        };
      }

      // Occasional intentional negative rematch case for rejection-breakdown coverage.
      if (rng.chance(0.05)) {
        const negKind = rng.int(3);
        const actor = rng.pick(humanPlayers);
        if (negKind === 0 && state.rematchOptIns.includes(actor.id)) {
          return {
            command: { type: 'OPT_IN_REMATCH', playerId: actor.id },
            nextAt: at + 50,
            intentionalStale: true,
          };
        }
        if (negKind === 1) {
          return {
            command: { type: 'START_MATCH', playerId: actor.id, botCount: 1 },
            nextAt: at + 50,
            intentionalStale: true,
          };
        }
        const nonHost = humanPlayers.find((p) => !p.isHost);
        if (nonHost) {
          return {
            command: { type: 'START_MATCH', playerId: nonHost.id },
            nextAt: at + 50,
            intentionalStale: true,
          };
        }
      }

      // Opt in all connected, non-abandoned human players (bots are auto-opted-in).
      const notOpted = humanPlayers.filter((p) => !state.rematchOptIns.includes(p.id));
      if (notOpted.length > 0) {
        return {
          command: { type: 'OPT_IN_REMATCH', playerId: notOpted[0]!.id },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }

      // Ready all connected, non-abandoned human players (bots are auto-ready on ENDED).
      const notReady = humanPlayers.filter((p) => !p.ready);
      if (notReady.length > 0) {
        return {
          command: { type: 'SET_READY', playerId: notReady[0]!.id, ready: true },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }

      // Choose the eligible previous host, or the lawful earliest-joined human successor.
      const eligible = state.players
        .filter(
          (p) =>
            !p.abandoned &&
            p.connected &&
            p.ready &&
            state.rematchOptIns.includes(p.id),
        )
        .sort((a, b) => a.joinedOrder - b.joinedOrder);
      const startAuthority = eligible.find((p) => p.isHost) ?? eligible.find((p) => !p.isBot);

      if (eligible.length >= 2 && startAuthority && rng.chance(0.95)) {
        // Omit botCount on rematch (server rejects botCount !== undefined from ENDED).
        return {
          command: { type: 'START_MATCH', playerId: startAuthority.id },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }
      if (startAuthority) {
        return {
          command: { type: 'RETURN_TO_LOBBY', playerId: startAuthority.id },
          nextAt: at + 100,
          intentionalStale: false,
        };
      }
      break;
    }
  }

  return {
    command: { type: 'ADVANCE_DEADLINES' },
    nextAt: earliest !== null ? Math.max(at + 100, earliest) : at + 500,
    intentionalStale: false,
  };
}

export function runSimulation(seed: number, maxSteps = 120): SimResult {
  const rng = createRng(seed);
  const useBots = rng.chance(0.25);
  let state = createInitialLobbyState(`S${(seed % 100000).toString().padStart(5, '0')}`);
  let at = 1000;
  const coverage = emptyCoverage();
  const steps: SimStepRecord[] = [];
  const staleCounter = { count: 0 };

  if (useBots) coverage.botsUsed++;

  for (let i = 0; i < maxSteps; i++) {
    const choice = chooseCommand(state, rng, at, i, useBots, staleCounter);
    at = choice.nextAt;
    const prevState = state;
    const rngStateBefore = rng.getState();

    // Clone deterministic randomInt stream for both command & deadline-only comparison
    const rngForCmd = createRng(rngStateBefore);
    const rngForSettle = createRng(rngStateBefore);
    const cmdRand = (upper: number) => rngForCmd.int(upper);
    const settleRand = (upper: number) => rngForSettle.int(upper);

    const settledOnly = applyCommand(prevState, { type: 'ADVANCE_DEADLINES' }, at, settleRand);
    const result = applyCommand(prevState, choice.command, at, cmdRand);

    // Advance primary RNG deterministically by step index
    rng.next();

    const activeBotCount = result.state.players.filter((p) => p.isBot && !p.abandoned).length;
    const stepRecord: SimStepRecord = {
      index: i,
      at,
      command: choice.command,
      accepted: result.accepted,
      reason: result.reason,
      matchIdBefore: prevState.matchId,
      matchIdAfter: result.state.matchId,
      revBefore: prevState.stateRevision,
      revAfter: result.state.stateRevision,
      phaseBefore: prevState.phase,
      phaseAfter: result.state.phase,
      activeBotCount,
    };
    steps.push(stepRecord);

    // Track coverage (rematch counters strictly separate opt-ins, attempts, genuine starts, completions)
    if (prevState.phase === 'ENDED' && choice.command.type === 'OPT_IN_REMATCH') {
      coverage.rematchOptInRequests++;
      if (result.accepted && !prevState.rematchOptIns.includes(choice.command.playerId)) {
        coverage.rematchDistinctOptIns++;
      }
    }
    if (prevState.phase === 'ENDED' && choice.command.type === 'START_MATCH') {
      coverage.rematchStartAttempts++;
      if (!result.accepted) {
        coverage.rematchRejections[result.reason] =
          (coverage.rematchRejections[result.reason] ?? 0) + 1;
      }
    }

    if (result.accepted) {
      switch (choice.command.type) {
        case 'START_MATCH':
          coverage.starts++;
          if (
            prevState.phase === 'ENDED' &&
            result.state.matchId === prevState.matchId + 1 &&
            result.state.phase === 'INITIAL_PEEK'
          ) {
            coverage.rematches++;
            if (activeBotCount > 0) coverage.mixedRematches++;
            else coverage.humanOnlyRematches++;
          }
          break;
        case 'DRAW':
          coverage.draws++;
          break;
        case 'DISCARD_DRAWN':
          coverage.discards++;
          break;
        case 'EXCHANGE_DRAWN':
          coverage.exchanges++;
          break;
        case 'USE_POWER':
        case 'POWER_INSPECT':
        case 'KING_SWAP':
        case 'KING_SKIP':
          coverage.powers++;
          break;
        case 'BURST_ATTEMPT':
          coverage.bursts++;
          break;
        case 'TRANSFER_CARD':
          coverage.transfers++;
          break;
        case 'SET_CONNECTED':
          if (!choice.command.connected) coverage.disconnects++;
          break;
        case 'CALL_KABBO':
          coverage.kabboCalls++;
          break;
      }
    } else {
      coverage.rejections++;
      if (choice.intentionalStale) coverage.staleRejections++;
    }

    // Track ENDED transitions regardless of command acceptance, because a rejected
    // command still settles expired deadlines and may finish the match.
    if (prevState.phase !== 'ENDED' && result.state.phase === 'ENDED') {
      coverage.ended++;
      if (result.state.matchId >= 2) {
        coverage.rematchMatchCompletions++;
      }
    }

    // Invariant 6: Per-match reset on genuine rematch start (ENDED -> INITIAL_PEEK)
    if (
      result.accepted &&
      choice.command.type === 'START_MATCH' &&
      prevState.phase === 'ENDED' &&
      result.state.matchId === prevState.matchId + 1 &&
      result.state.phase === 'INITIAL_PEEK'
    ) {
      const next = result.state;
      const resetErr =
        next.turnId !== 0
          ? `Expected turnId=0, got ${next.turnId}`
          : next.discardPile.length !== 0
            ? `Expected empty discardPile, got ${next.discardPile.length}`
            : next.pendingDraw !== null
              ? 'Expected pendingDraw=null'
              : next.pendingPower !== null
                ? 'Expected pendingPower=null'
                : next.currentTurnPlayerId !== null
                  ? 'Expected currentTurnPlayerId=null'
                  : next.kabboCallerId !== null
                    ? 'Expected kabboCallerId=null'
                    : next.finalRoundRemainingIds.length !== 0
                      ? 'Expected empty finalRoundRemainingIds'
                      : next.lastTurnProducedDiscard !== false
                        ? 'Expected lastTurnProducedDiscard=false'
                        : next.rematchOptIns.length !== 0
                          ? 'Expected empty rematchOptIns'
                          : next.opportunity !== null
                            ? 'Expected opportunity=null'
                            : next.pendingTransfer !== null
                              ? 'Expected pendingTransfer=null'
                              : next.activeInspections.length !== 0
                                ? 'Expected empty activeInspections'
                                : next.results !== null
                                  ? 'Expected results=null'
                                  : next.players.some(
                                        (p) =>
                                          p.ready ||
                                          p.initialPeeksUsed !== 0 ||
                                          p.inspectedInitialSlots.length !== 0 ||
                                          p.peekDone ||
                                          p.graceDeadlineMs !== null ||
                                          p.slots.filter((s) => s.card !== null).length !== 4,
                                      )
                                    ? 'Expected all dealt players reset with ready=false, 0 peeks, peekDone=false, 4 cards'
                                    : null;
      if (resetErr) {
        return {
          seed,
          steps,
          coverage,
          failure: {
            seed,
            stepIndex: i,
            invariant: 'REMATCH_RESET',
            message: resetErr,
            command: choice.command,
            phase: result.state.phase,
            matchId: result.state.matchId,
          },
          finalPhase: result.state.phase,
          finalMatchId: result.state.matchId,
        };
      }
    }

    // Invariant 1: 52-card conservation once dealt
    if (result.state.phase !== 'LOBBY') {
      try {
        assertCardConservation(result.state);
      } catch (err) {
        return {
          seed,
          steps,
          coverage,
          failure: {
            seed,
            stepIndex: i,
            invariant: 'CARD_CONSERVATION',
            message: err instanceof Error ? err.message : String(err),
            command: choice.command,
            phase: result.state.phase,
            matchId: result.state.matchId,
          },
          finalPhase: result.state.phase,
          finalMatchId: result.state.matchId,
        };
      }
    }

    // Invariant 2: Projection privacy per viewer
    const projErr = checkProjectionInvariants(result.state, at);
    if (projErr) {
      return {
        seed,
        steps,
        coverage,
        failure: {
          seed,
          stepIndex: i,
          invariant: 'PROJECTION_PRIVACY',
          message: projErr,
          command: choice.command,
          phase: result.state.phase,
          matchId: result.state.matchId,
        },
        finalPhase: result.state.phase,
        finalMatchId: result.state.matchId,
      };
    }

    // Invariant 3: Scoring invariants on ENDED
    const scoreErr = checkScoringInvariants(result.state);
    if (scoreErr) {
      return {
        seed,
        steps,
        coverage,
        failure: {
          seed,
          stepIndex: i,
          invariant: 'SCORING',
          message: scoreErr,
          command: choice.command,
          phase: result.state.phase,
          matchId: result.state.matchId,
        },
        finalPhase: result.state.phase,
        finalMatchId: result.state.matchId,
      };
    }

    // Invariant 4: Revision monotonicity within a match
    if (
      result.state.matchId === prevState.matchId &&
      result.state.stateRevision < prevState.stateRevision
    ) {
      return {
        seed,
        steps,
        coverage,
        failure: {
          seed,
          stepIndex: i,
          invariant: 'REVISION_MONOTONICITY',
          message: `Revision decreased from ${prevState.stateRevision} to ${result.state.stateRevision} within match ${prevState.matchId}`,
          command: choice.command,
          phase: result.state.phase,
          matchId: result.state.matchId,
        },
        finalPhase: result.state.phase,
        finalMatchId: result.state.matchId,
      };
    }

    // Invariant 5: Rejection equivalence to advancing deadlines alone
    if (!result.accepted && !isDeepStrictEqual(result.state, settledOnly.state)) {
      return {
        seed,
        steps,
        coverage,
        failure: {
          seed,
          stepIndex: i,
          invariant: 'REJECTION_EQUIVALENCE',
          message: `Rejected command ${choice.command.type} (${result.reason}) mutated state differently from ADVANCE_DEADLINES`,
          command: choice.command,
          phase: result.state.phase,
          matchId: result.state.matchId,
        },
        finalPhase: result.state.phase,
        finalMatchId: result.state.matchId,
      };
    }

    state = result.state;
  }

  return {
    seed,
    steps,
    coverage,
    failure: null,
    finalPhase: state.phase,
    finalMatchId: state.matchId,
  };
}
