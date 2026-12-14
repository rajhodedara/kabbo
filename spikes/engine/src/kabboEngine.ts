import {
  Card,
  DEFAULT_GAME_CONFIG,
  GameCommand,
  GameConfig,
  GameState,
  PlayerState,
  PrivateEvent,
  ProjectedGameState,
  PublicEvent,
  Rank,
  Suit,
  TransitionResult,
} from './types.js';

const SUITS: Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

export function mulberry32(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  let nextSeed = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const val = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [val, nextSeed];
}

export function shuffleCards(cards: Card[], seed: number): { cards: Card[]; nextSeed: number } {
  const copy = cards.slice();
  let s = seed;
  for (let i = copy.length - 1; i > 0; i--) {
    const [rand, next] = mulberry32(s);
    s = next;
    const j = Math.floor(rand * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return { cards: copy, nextSeed: s };
}

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  let id = 0;
  for (const suit of SUITS) {
    for (let r = 1; r <= 13; r++) {
      deck.push({ id: id++, suit, rank: r as Rank });
    }
  }
  return deck;
}

export function cardPointValue(card: Card): number {
  if (card.rank === 1) return -1;
  if (card.rank === 13 && card.suit === 'hearts') return 0;
  if (card.rank >= 11) return 10;
  return card.rank;
}

export function scoreHand(slots: { card: Card | null }[]): number {
  let sum = 0;
  for (const s of slots) {
    if (s.card) sum += cardPointValue(s.card);
  }
  return sum;
}

export function createInitialGameState(
  roomId: string,
  players: { id: string; name: string }[],
  seed = 12345,
  config: Partial<GameConfig> = {}
): GameState {
  const mergedConfig: GameConfig = { ...DEFAULT_GAME_CONFIG, ...config };
  if (players.length < 2 || players.length > mergedConfig.maxPlayers) {
    throw new Error(`Invalid player count: ${players.length}`);
  }
  const deck = createStandardDeck();
  const state: GameState = {
    roomId,
    config: mergedConfig,
    phase: 'LOBBY',
    hostPlayerId: players[0].id,
    players: players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      seatIndex: idx,
      slots: [],
      initialPeeksRemaining: 2,
      initialPeekedSlots: [],
      ready: false,
      connected: true,
      abandoned: false,
    })),
    drawPile: deck,
    discardPile: [],
    nextDiscardId: 1,
    currentTurnIndex: 0,
    turnActionCompleted: false,
    turnDeadlineMs: null,
    peekDeadlineMs: null,
    preDrawLockUntilMs: null,
    burstWindow: null,
    pendingDraw: null,
    pendingPower: null,
    pendingTransfer: null,
    kabboCallerId: null,
    finalTurnsRemaining: [],
    winnerIds: [],
    scores: null,
    rngState: seed,
  };
  assertCardConservation(state);
  return state;
}

export function assertCardConservation(state: GameState): void {
  const seen = new Set<number>();
  const add = (card: Card | null | undefined, loc: string) => {
    if (!card) return;
    if (seen.has(card.id)) {
      throw new Error(`Card conservation violation: duplicate card ${card.id} at ${loc}`);
    }
    seen.add(card.id);
  };

  for (const c of state.drawPile) add(c, 'drawPile');
  for (const d of state.discardPile) add(d.card, 'discardPile');
  if (state.pendingDraw) add(state.pendingDraw.card, 'pendingDraw');
  if (state.pendingPower) add(state.pendingPower.powerCard, 'pendingPower');
  for (const p of state.players) {
    for (const s of p.slots) {
      add(s.card, `player:${p.id}:slot:${s.slotIndex}`);
    }
  }
  if (seen.size !== 52) {
    throw new Error(`Card conservation violation: expected 52 cards, found ${seen.size}`);
  }
}

function cloneState(state: GameState): GameState {
  return structuredClone(state);
}

function drawOneFromDeck(state: GameState): Card | null {
  if (state.drawPile.length > 0) {
    return state.drawPile.pop()!;
  }
  if (state.discardPile.length <= 1) {
    return null;
  }
  const topDiscard = state.discardPile[state.discardPile.length - 1];
  const recyclable = state.discardPile.slice(0, -1).map((d) => d.card);
  const shuffled = shuffleCards(recyclable, state.rngState);
  state.rngState = shuffled.nextSeed;
  state.drawPile = shuffled.cards;
  state.discardPile = [topDiscard];
  return state.drawPile.pop() ?? null;
}

function appendPenaltyCard(state: GameState, player: PlayerState): boolean {
  const card = drawOneFromDeck(state);
  if (!card) return false;
  const nextSlotIndex = player.slots.length === 0 ? 0 : player.slots[player.slots.length - 1].slotIndex + 1;
  player.slots.push({ slotIndex: nextSlotIndex, card });
  return true;
}

function activePlayerCount(state: GameState): number {
  return state.players.filter((p) => !p.abandoned).length;
}

function getCurrentPlayer(state: GameState): PlayerState | null {
  return state.players[state.currentTurnIndex] ?? null;
}

function getTurnDurationForPlayer(state: GameState, player: PlayerState): number {
  return player.connected ? state.config.turnTimeoutMs : state.config.disconnectedTurnTimeoutMs;
}

function advanceToNextTurn(state: GameState, nowMs: number, publicEvents: PublicEvent[]): void {
  state.turnActionCompleted = false;
  state.pendingDraw = null;
  state.pendingPower = null;

  if (state.kabboCallerId !== null) {
    if (state.finalTurnsRemaining.length === 0) {
      if (state.burstWindow && !state.burstWindow.claimed) {
        state.phase = 'FINAL_BURST_WAIT';
        state.turnDeadlineMs = null;
        state.burstWindow.expiresAtMs = nowMs + state.config.finalBurstMs;
        return;
      }
      finalizeMatch(state, publicEvents);
      return;
    }
    const nextId = state.finalTurnsRemaining.shift()!;
    const idx = state.players.findIndex((p) => p.id === nextId);
    if (idx === -1 || state.players[idx].abandoned) {
      advanceToNextTurn(state, nowMs, publicEvents);
      return;
    }
    state.currentTurnIndex = idx;
    state.turnDeadlineMs = nowMs + getTurnDurationForPlayer(state, state.players[idx]);
    return;
  }

  const total = state.players.length;
  for (let step = 1; step <= total; step++) {
    const candidateIdx = (state.currentTurnIndex + step) % total;
    if (!state.players[candidateIdx].abandoned) {
      state.currentTurnIndex = candidateIdx;
      state.turnDeadlineMs = nowMs + getTurnDurationForPlayer(state, state.players[candidateIdx]);
      return;
    }
  }
}

function finalizeMatch(state: GameState, publicEvents: PublicEvent[]): void {
  state.phase = 'ENDED';
  state.turnDeadlineMs = null;
  state.peekDeadlineMs = null;
  state.preDrawLockUntilMs = null;
  state.burstWindow = null;

  const scores: Record<string, number> = {};
  let lowest = Infinity;
  for (const p of state.players) {
    if (p.abandoned) continue;
    const sc = scoreHand(p.slots);
    scores[p.id] = sc;
    if (sc < lowest) lowest = sc;
  }
  state.scores = scores;
  state.winnerIds = Object.entries(scores)
    .filter(([, s]) => s === lowest)
    .map(([id]) => id);

  publicEvents.push({
    type: 'MATCH_ENDED',
    payload: { scores, winnerIds: state.winnerIds },
  });
}

function pushDiscard(
  state: GameState,
  card: Card,
  byPlayerId: string,
  isBurstCard: boolean,
  nowMs: number
): number {
  const discardId = state.nextDiscardId++;
  state.discardPile.push({ discardId, card, byPlayerId, isBurstCard });
  if (!isBurstCard) {
    state.burstWindow = {
      discardId,
      card,
      claimed: false,
      claimedByPlayerId: null,
      expiresAtMs: null,
    };
    state.preDrawLockUntilMs = nowMs + state.config.preDrawLockMs;
  }
  return discardId;
}

function startPlayPhase(state: GameState, nowMs: number, publicEvents: PublicEvent[]): void {
  state.phase = 'PLAYING';
  state.peekDeadlineMs = null;
  state.currentTurnIndex = 0;
  state.turnActionCompleted = false;
  const first = state.players[0];
  state.turnDeadlineMs = nowMs + getTurnDurationForPlayer(state, first);
  publicEvents.push({ type: 'PLAY_STARTED', payload: { currentTurnPlayerId: first.id } });
}

function reject(state: GameState, publicEvents: PublicEvent[], reason: string): TransitionResult {
  publicEvents.push({ type: 'ACTION_REJECTED', payload: { reason } });
  return { state, privateEvents: [], publicEvents };
}

export function applyGameCommand(
  prevState: GameState,
  command: GameCommand,
  nowMs: number
): TransitionResult {
  const state = cloneState(prevState);
  const privateEvents: PrivateEvent[] = [];
  const publicEvents: PublicEvent[] = [];

  const finalize = (): TransitionResult => {
    assertCardConservation(state);
    return { state, privateEvents, publicEvents };
  };

  if (command.type === 'SET_PLAYER_CONNECTION') {
    const p = state.players.find((pl) => pl.id === command.actorId);
    if (!p) return reject(state, publicEvents, 'UNKNOWN_PLAYER');
    p.connected = command.connected;
    return finalize();
  }

  if (command.type === 'ABANDON_PLAYER') {
    const p = state.players.find((pl) => pl.id === command.actorId);
    if (!p || p.abandoned) return finalize();

    // Resolve pending actions for abandoned player first
    if (state.pendingDraw?.playerId === p.id) {
      pushDiscard(state, state.pendingDraw.card, p.id, false, nowMs);
      state.pendingDraw = null;
    }
    if (state.pendingPower?.playerId === p.id) {
      pushDiscard(state, state.pendingPower.powerCard, p.id, false, nowMs);
      state.pendingPower = null;
    }
    if (state.pendingTransfer?.fromPlayerId === p.id) {
      const occupied = p.slots.filter((s) => s.card !== null);
      if (occupied.length > 0) {
        const [rand, next] = mulberry32(state.rngState);
        state.rngState = next;
        const chosen = occupied[Math.floor(rand * occupied.length)];
        const recipient = state.players.find((pl) => pl.id === state.pendingTransfer!.toPlayerId);
        const targetSlot = recipient?.slots.find((s) => s.slotIndex === state.pendingTransfer!.targetSlotIndex);
        if (targetSlot) {
          targetSlot.card = chosen.card;
          chosen.card = null;
        }
      }
      if (state.pendingTransfer.pausedTurnRemainingMs !== null) {
        state.turnDeadlineMs = nowMs + state.pendingTransfer.pausedTurnRemainingMs;
      }
      state.pendingTransfer = null;
    }

    // Return remaining cards to draw pile & shuffle without revealing
    const returned: Card[] = [];
    for (const s of p.slots) {
      if (s.card) {
        returned.push(s.card);
        s.card = null;
      }
    }
    if (returned.length > 0) {
      const shuffled = shuffleCards([...state.drawPile, ...returned], state.rngState);
      state.rngState = shuffled.nextSeed;
      state.drawPile = shuffled.cards;
    }
    p.abandoned = true;
    p.connected = false;
    state.finalTurnsRemaining = state.finalTurnsRemaining.filter((id) => id !== p.id);

    if (state.hostPlayerId === p.id) {
      const nextHost = state.players.find((pl) => !pl.abandoned && pl.connected) ?? state.players.find((pl) => !pl.abandoned);
      if (nextHost) state.hostPlayerId = nextHost.id;
    }

    publicEvents.push({ type: 'PLAYER_ABANDONED', payload: { playerId: p.id } });

    const remaining = state.players.filter((pl) => !pl.abandoned);
    if (remaining.length <= 1 && state.phase !== 'ENDED' && state.phase !== 'LOBBY') {
      if (remaining.length === 1) {
        state.phase = 'ENDED';
        state.scores = { [remaining[0].id]: scoreHand(remaining[0].slots) };
        state.winnerIds = [remaining[0].id];
        state.turnDeadlineMs = null;
        publicEvents.push({
          type: 'MATCH_ENDED',
          payload: { scores: state.scores, winnerIds: state.winnerIds, forfeit: true },
        });
      } else {
        state.phase = 'ENDED';
        state.scores = {};
        state.winnerIds = [];
        state.turnDeadlineMs = null;
        publicEvents.push({ type: 'MATCH_ENDED', payload: { scores: {}, winnerIds: [] } });
      }
      return finalize();
    }

    if (getCurrentPlayer(state)?.id === p.id && state.phase === 'PLAYING') {
      advanceToNextTurn(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'START_MATCH' || command.type === 'REMATCH') {
    const allowedPhase = command.type === 'START_MATCH' ? 'LOBBY' : 'ENDED';
    if (state.phase !== allowedPhase || command.actorId !== state.hostPlayerId) {
      return reject(state, publicEvents, 'CANNOT_START');
    }
    const freshDeck = createStandardDeck();
    const shuffled = shuffleCards(freshDeck, state.rngState);
    state.rngState = shuffled.nextSeed;
    state.drawPile = shuffled.cards;
    state.discardPile = [];
    state.nextDiscardId = 1;
    state.burstWindow = null;
    state.pendingDraw = null;
    state.pendingPower = null;
    state.pendingTransfer = null;
    state.kabboCallerId = null;
    state.finalTurnsRemaining = [];
    state.winnerIds = [];
    state.scores = null;
    state.turnActionCompleted = false;
    state.turnDeadlineMs = null;
    state.preDrawLockUntilMs = null;
    for (const p of state.players) {
      p.slots = [];
      if (!p.abandoned) {
        for (let i = 0; i < 4; i++) {
          p.slots.push({ slotIndex: i, card: state.drawPile.pop()! });
        }
      }
      p.initialPeeksRemaining = 2;
      p.initialPeekedSlots = [];
      p.ready = false;
    }
    state.phase = 'INITIAL_PEEK';
    state.peekDeadlineMs = nowMs + state.config.initialPeekMs;
    publicEvents.push({ type: 'MATCH_STARTED', payload: {} });
    return finalize();
  }

  if (command.type === 'INSPECT_INITIAL') {
    if (state.phase !== 'INITIAL_PEEK') return reject(state, publicEvents, 'NOT_IN_PEEK_PHASE');
    const p = state.players.find((pl) => pl.id === command.actorId);
    if (!p || p.initialPeeksRemaining <= 0) return reject(state, publicEvents, 'NO_PEEKS_LEFT');
    const slot = p.slots.find((s) => s.slotIndex === command.slotIndex);
    if (!slot || !slot.card || p.initialPeekedSlots.includes(command.slotIndex)) {
      return reject(state, publicEvents, 'INVALID_PEEK_SLOT');
    }
    p.initialPeeksRemaining -= 1;
    p.initialPeekedSlots.push(command.slotIndex);
    privateEvents.push({
      targetPlayerId: p.id,
      type: 'INSPECT_RESULT',
      payload: { source: 'INITIAL', targetPlayerId: p.id, slotIndex: slot.slotIndex, card: slot.card },
    });
    return finalize();
  }

  if (command.type === 'MARK_READY') {
    if (state.phase !== 'INITIAL_PEEK') return reject(state, publicEvents, 'NOT_IN_PEEK_PHASE');
    const p = state.players.find((pl) => pl.id === command.actorId);
    if (!p) return reject(state, publicEvents, 'UNKNOWN_PLAYER');
    p.ready = true;
    if (state.players.every((pl) => pl.abandoned || pl.ready)) {
      startPlayPhase(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'PEEK_TIMEOUT') {
    if (state.phase !== 'INITIAL_PEEK') return finalize();
    startPlayPhase(state, nowMs, publicEvents);
    return finalize();
  }

  if (command.type === 'FINAL_BURST_TIMEOUT') {
    if (state.phase !== 'FINAL_BURST_WAIT') return finalize();
    if (!state.pendingTransfer) {
      finalizeMatch(state, publicEvents);
    }
    return finalize();
  }

  // Handle pending transfer first (blocks normal actions)
  if (command.type === 'TRANSFER_CARD' || command.type === 'TRANSFER_TIMEOUT') {
    if (!state.pendingTransfer) return reject(state, publicEvents, 'NO_PENDING_TRANSFER');
    const transfer = state.pendingTransfer;
    const fromPlayer = state.players.find((p) => p.id === transfer.fromPlayerId)!;
    const toPlayer = state.players.find((p) => p.id === transfer.toPlayerId)!;
    const occupied = fromPlayer.slots.filter((s) => s.card !== null);

    let chosenSlot: typeof occupied[number] | undefined;
    if (command.type === 'TRANSFER_CARD') {
      if (command.actorId !== transfer.fromPlayerId) return reject(state, publicEvents, 'NOT_TRANSFER_OWNER');
      chosenSlot = occupied.find((s) => s.slotIndex === command.slotIndex);
      if (!chosenSlot) return reject(state, publicEvents, 'INVALID_TRANSFER_SLOT');
    } else {
      if (occupied.length > 0) {
        const [rand, next] = mulberry32(state.rngState);
        state.rngState = next;
        chosenSlot = occupied[Math.floor(rand * occupied.length)];
      }
    }

    if (chosenSlot) {
      const destSlot = toPlayer.slots.find((s) => s.slotIndex === transfer.targetSlotIndex);
      if (!destSlot || destSlot.card !== null) throw new Error('Invalid destination slot for transfer');
      destSlot.card = chosenSlot.card;
      chosenSlot.card = null;
    }

    const pausedRemaining = transfer.pausedTurnRemainingMs;
    state.pendingTransfer = null;
    if (pausedRemaining !== null && state.phase === 'PLAYING') {
      state.turnDeadlineMs = nowMs + pausedRemaining;
    }
    publicEvents.push({
      type: 'TRANSFER_COMPLETED',
      payload: { fromPlayerId: fromPlayer.id, toPlayerId: toPlayer.id, targetSlotIndex: transfer.targetSlotIndex },
    });

    if (state.phase === 'FINAL_BURST_WAIT' && state.burstWindow?.expiresAtMs && nowMs >= state.burstWindow.expiresAtMs) {
      finalizeMatch(state, publicEvents);
    }
    return finalize();
  }

  // Burst attempts work in PLAYING and FINAL_BURST_WAIT
  if (command.type === 'BURST_ATTEMPT') {
    if (state.phase !== 'PLAYING' && state.phase !== 'FINAL_BURST_WAIT') {
      return reject(state, publicEvents, 'BURST_NOT_ALLOWED_IN_PHASE');
    }
    const actor = state.players.find((p) => p.id === command.actorId);
    if (!actor || actor.abandoned) return reject(state, publicEvents, 'INVALID_ACTOR');

    const actorOccupied = actor.slots.filter((s) => s.card !== null);
    if (actorOccupied.length === 0) {
      return reject(state, publicEvents, 'ZERO_CARD_PLAYER_CANNOT_BURST');
    }

    const targetPlayer = state.players.find((p) => p.id === command.targetPlayerId);
    if (!targetPlayer || targetPlayer.abandoned) return reject(state, publicEvents, 'INVALID_TARGET_PLAYER');
    const targetSlot = targetPlayer.slots.find((s) => s.slotIndex === command.slotIndex);
    if (!targetSlot) return reject(state, publicEvents, 'INVALID_TARGET_SLOT');

    // Stale check: no active burst window or different discardId
    if (!state.burstWindow || state.burstWindow.discardId !== command.discardId) {
      publicEvents.push({ type: 'BURST_STALE_REJECTED', payload: { actorId: actor.id, discardId: command.discardId } });
      return finalize();
    }

    // Final burst window expiration check
    if (
      state.phase === 'FINAL_BURST_WAIT' &&
      state.burstWindow.expiresAtMs !== null &&
      nowMs > state.burstWindow.expiresAtMs
    ) {
      publicEvents.push({ type: 'BURST_STALE_REJECTED', payload: { actorId: actor.id, discardId: command.discardId } });
      return finalize();
    }

    // Late check: already claimed before next draw (checked before empty-slot so racing the same card penalizes!)
    if (state.burstWindow.claimed) {
      const penalized = appendPenaltyCard(state, actor);
      publicEvents.push({
        type: 'BURST_PENALTY',
        payload: { actorId: actor.id, reason: 'LATE', penaltyDealt: penalized },
      });
      return finalize();
    }

    if (!targetSlot.card) return reject(state, publicEvents, 'EMPTY_TARGET_SLOT');

    // Rank match check
    if (targetSlot.card.rank !== state.burstWindow.card.rank) {
      const penalized = appendPenaltyCard(state, actor);
      publicEvents.push({
        type: 'BURST_PENALTY',
        payload: { actorId: actor.id, reason: 'MISMATCH', penaltyDealt: penalized },
      });
      return finalize();
    }

    // Successful burst!
    state.burstWindow.claimed = true;
    state.burstWindow.claimedByPlayerId = actor.id;
    const burstCard = targetSlot.card;
    targetSlot.card = null;
    pushDiscard(state, burstCard, actor.id, true, nowMs);

    if (targetPlayer.id === actor.id) {
      publicEvents.push({
        type: 'BURST_SUCCESS',
        payload: { actorId: actor.id, targetPlayerId: targetPlayer.id, slotIndex: targetSlot.slotIndex, card: burstCard },
      });
      return finalize();
    }

    // Opponent burst -> mandatory transfer
    const remainingOwned = actor.slots.filter((s) => s.card !== null);
    if (remainingOwned.length === 1) {
      targetSlot.card = remainingOwned[0].card;
      remainingOwned[0].card = null;
      publicEvents.push({
        type: 'BURST_SUCCESS',
        payload: {
          actorId: actor.id,
          targetPlayerId: targetPlayer.id,
          slotIndex: targetSlot.slotIndex,
          card: burstCard,
          autoTransferred: true,
        },
      });
      return finalize();
    }

    const pausedRemaining =
      state.turnDeadlineMs !== null ? Math.max(0, state.turnDeadlineMs - nowMs) : null;
    state.turnDeadlineMs = null;
    state.pendingTransfer = {
      fromPlayerId: actor.id,
      toPlayerId: targetPlayer.id,
      targetSlotIndex: targetSlot.slotIndex,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + state.config.transferTimeoutMs,
      pausedTurnRemainingMs: pausedRemaining,
    };
    publicEvents.push({
      type: 'BURST_SUCCESS',
      payload: {
        actorId: actor.id,
        targetPlayerId: targetPlayer.id,
        slotIndex: targetSlot.slotIndex,
        card: burstCard,
        transferPending: true,
      },
    });
    return finalize();
  }

  // All remaining commands require PLAYING phase and no pending transfer
  if (state.phase !== 'PLAYING') return reject(state, publicEvents, 'NOT_PLAYING');
  if (state.pendingTransfer) return reject(state, publicEvents, 'TRANSFER_PENDING');

  const currentPlayer = getCurrentPlayer(state);
  if (!currentPlayer) return reject(state, publicEvents, 'NO_CURRENT_PLAYER');

  if (command.type === 'TURN_TIMEOUT') {
    if (state.pendingDraw) {
      pushDiscard(state, state.pendingDraw.card, currentPlayer.id, false, nowMs);
      state.pendingDraw = null;
    } else if (state.pendingPower) {
      pushDiscard(state, state.pendingPower.powerCard, currentPlayer.id, false, nowMs);
      state.pendingPower = null;
    } else if (!state.turnActionCompleted) {
      state.burstWindow = null;
      state.preDrawLockUntilMs = null;
      const card = drawOneFromDeck(state);
      if (!card) {
        finalizeMatch(state, publicEvents);
        return finalize();
      }
      pushDiscard(state, card, currentPlayer.id, false, nowMs);
    }
    advanceToNextTurn(state, nowMs, publicEvents);
    return finalize();
  }

  if (command.actorId !== currentPlayer.id) {
    return reject(state, publicEvents, 'NOT_YOUR_TURN');
  }

  if (command.type === 'DRAW') {
    if (state.pendingDraw || state.pendingPower || state.turnActionCompleted) {
      return reject(state, publicEvents, 'DRAW_NOT_ALLOWED');
    }
    if (state.preDrawLockUntilMs !== null && nowMs < state.preDrawLockUntilMs) {
      return reject(state, publicEvents, 'PRE_DRAW_LOCK_ACTIVE');
    }
    state.burstWindow = null;
    state.preDrawLockUntilMs = null;
    const card = drawOneFromDeck(state);
    if (!card) {
      finalizeMatch(state, publicEvents);
      return finalize();
    }
    state.pendingDraw = { playerId: currentPlayer.id, card };
    publicEvents.push({ type: 'CARD_DRAWN', payload: { playerId: currentPlayer.id } });
    return finalize();
  }

  if (command.type === 'EXCHANGE_DRAWN') {
    if (!state.pendingDraw || state.pendingDraw.playerId !== currentPlayer.id) {
      return reject(state, publicEvents, 'NO_PENDING_DRAW');
    }
    const slot = currentPlayer.slots.find((s) => s.slotIndex === command.slotIndex);
    if (!slot || !slot.card) return reject(state, publicEvents, 'INVALID_SLOT_FOR_EXCHANGE');
    const oldCard = slot.card;
    slot.card = state.pendingDraw.card;
    state.pendingDraw = null;
    const discardId = pushDiscard(state, oldCard, currentPlayer.id, false, nowMs);
    state.turnActionCompleted = true;
    publicEvents.push({ type: 'CARD_DISCARDED', payload: { playerId: currentPlayer.id, card: oldCard, discardId } });
    if (state.kabboCallerId !== null) {
      advanceToNextTurn(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'DISCARD_DRAWN') {
    if (!state.pendingDraw || state.pendingDraw.playerId !== currentPlayer.id) {
      return reject(state, publicEvents, 'NO_PENDING_DRAW');
    }
    const card = state.pendingDraw.card;
    state.pendingDraw = null;
    const discardId = pushDiscard(state, card, currentPlayer.id, false, nowMs);
    state.turnActionCompleted = true;
    publicEvents.push({ type: 'CARD_DISCARDED', payload: { playerId: currentPlayer.id, card, discardId } });
    if (state.kabboCallerId !== null) {
      advanceToNextTurn(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'USE_POWER') {
    if (!state.pendingDraw || state.pendingDraw.playerId !== currentPlayer.id) {
      return reject(state, publicEvents, 'NO_PENDING_DRAW');
    }
    const card = state.pendingDraw.card;
    if (card.rank < 11 || card.rank > 13) return reject(state, publicEvents, 'NOT_A_POWER_CARD');
    const ownOccupied = currentPlayer.slots.filter((s) => s.card !== null);
    if (card.rank === 11 && ownOccupied.length === 0) {
      return reject(state, publicEvents, 'JACK_UNAVAILABLE_AT_ZERO_CARDS');
    }
    const powerType = card.rank === 11 ? 'JACK' : card.rank === 12 ? 'QUEEN' : 'KING';
    state.pendingDraw = null;
    state.pendingPower = {
      playerId: currentPlayer.id,
      powerType,
      powerCard: card,
      inspectedTarget: null,
    };
    return finalize();
  }

  if (command.type === 'POWER_INSPECT') {
    if (!state.pendingPower || state.pendingPower.playerId !== currentPlayer.id) {
      return reject(state, publicEvents, 'NO_PENDING_POWER');
    }
    if (state.pendingPower.inspectedTarget) {
      return reject(state, publicEvents, 'ALREADY_INSPECTED');
    }
    const { powerType } = state.pendingPower;
    if (powerType === 'JACK' && command.targetPlayerId !== currentPlayer.id) {
      return reject(state, publicEvents, 'JACK_MUST_TARGET_SELF');
    }
    if ((powerType === 'QUEEN' || powerType === 'KING') && command.targetPlayerId === currentPlayer.id) {
      return reject(state, publicEvents, 'QUEEN_KING_MUST_TARGET_OPPONENT');
    }
    const targetPlayer = state.players.find((p) => p.id === command.targetPlayerId);
    if (!targetPlayer || targetPlayer.abandoned) return reject(state, publicEvents, 'INVALID_TARGET_PLAYER');
    const targetSlot = targetPlayer.slots.find((s) => s.slotIndex === command.slotIndex);
    if (!targetSlot || !targetSlot.card) return reject(state, publicEvents, 'EMPTY_TARGET_SLOT');

    privateEvents.push({
      targetPlayerId: currentPlayer.id,
      type: 'INSPECT_RESULT',
      payload: { source: powerType, targetPlayerId: targetPlayer.id, slotIndex: targetSlot.slotIndex, card: targetSlot.card },
    });

    if (powerType === 'KING') {
      state.pendingPower.inspectedTarget = { playerId: targetPlayer.id, slotIndex: targetSlot.slotIndex };
      return finalize();
    }

    const powerCard = state.pendingPower.powerCard;
    state.pendingPower = null;
    const discardId = pushDiscard(state, powerCard, currentPlayer.id, false, nowMs);
    state.turnActionCompleted = true;
    publicEvents.push({ type: 'CARD_DISCARDED', payload: { playerId: currentPlayer.id, card: powerCard, discardId } });
    if (state.kabboCallerId !== null) {
      advanceToNextTurn(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'KING_SWAP') {
    if (!state.pendingPower || state.pendingPower.powerType !== 'KING' || !state.pendingPower.inspectedTarget) {
      return reject(state, publicEvents, 'NO_PENDING_KING_SWAP');
    }
    if (command.ownSlotIndex !== null) {
      const ownSlot = currentPlayer.slots.find((s) => s.slotIndex === command.ownSlotIndex);
      if (!ownSlot || !ownSlot.card) return reject(state, publicEvents, 'INVALID_OWN_SLOT');
      const oppPlayer = state.players.find((p) => p.id === state.pendingPower!.inspectedTarget!.playerId)!;
      const oppSlot = oppPlayer.slots.find((s) => s.slotIndex === state.pendingPower!.inspectedTarget!.slotIndex)!;
      const tmp = ownSlot.card;
      ownSlot.card = oppSlot.card;
      oppSlot.card = tmp;
    }
    const powerCard = state.pendingPower.powerCard;
    state.pendingPower = null;
    const discardId = pushDiscard(state, powerCard, currentPlayer.id, false, nowMs);
    state.turnActionCompleted = true;
    publicEvents.push({ type: 'CARD_DISCARDED', payload: { playerId: currentPlayer.id, card: powerCard, discardId } });
    if (state.kabboCallerId !== null) {
      advanceToNextTurn(state, nowMs, publicEvents);
    }
    return finalize();
  }

  if (command.type === 'CALL_KABBO') {
    if (state.kabboCallerId !== null) return reject(state, publicEvents, 'KABBO_ALREADY_CALLED');
    if (state.pendingDraw || state.pendingPower || state.pendingTransfer) {
      return reject(state, publicEvents, 'UNRESOLVED_ACTION');
    }
    if (!state.turnActionCompleted) {
      if (state.preDrawLockUntilMs !== null && nowMs < state.preDrawLockUntilMs) {
        return reject(state, publicEvents, 'PRE_DRAW_LOCK_ACTIVE');
      }
      state.burstWindow = null;
      state.preDrawLockUntilMs = null;
    }
    state.kabboCallerId = currentPlayer.id;
    const order: string[] = [];
    const total = state.players.length;
    for (let step = 1; step < total; step++) {
      const idx = (state.currentTurnIndex + step) % total;
      if (!state.players[idx].abandoned) {
        order.push(state.players[idx].id);
      }
    }
    state.finalTurnsRemaining = order;
    publicEvents.push({ type: 'KABBO_CALLED', payload: { callerId: currentPlayer.id, finalTurnsOrder: order } });
    advanceToNextTurn(state, nowMs, publicEvents);
    return finalize();
  }

  return reject(state, publicEvents, 'UNKNOWN_COMMAND');
}

export function endTurnCommand(prevState: GameState, actorId: string, nowMs: number): TransitionResult {
  const state = cloneState(prevState);
  const publicEvents: PublicEvent[] = [];
  const current = getCurrentPlayer(state);
  if (
    state.phase !== 'PLAYING' ||
    !current ||
    current.id !== actorId ||
    !state.turnActionCompleted ||
    state.pendingTransfer ||
    state.pendingDraw ||
    state.pendingPower
  ) {
    return reject(state, publicEvents, 'CANNOT_END_TURN');
  }
  advanceToNextTurn(state, nowMs, publicEvents);
  assertCardConservation(state);
  return { state, privateEvents: [], publicEvents };
}

export function projectStateForPlayer(state: GameState, playerId: string): ProjectedGameState {
  const revealAll = state.phase === 'ENDED';
  const current = getCurrentPlayer(state);
  const topDiscard =
    state.discardPile.length > 0 ? state.discardPile[state.discardPile.length - 1] : null;

  return {
    roomId: state.roomId,
    phase: state.phase,
    hostPlayerId: state.hostPlayerId,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      seatIndex: p.seatIndex,
      slots: p.slots.map((s) => ({
        slotIndex: s.slotIndex,
        occupied: s.card !== null,
        ...(revealAll && s.card ? { card: s.card } : {}),
      })),
      ready: p.ready,
      connected: p.connected,
      abandoned: p.abandoned,
      initialPeeksRemaining: p.id === playerId ? p.initialPeeksRemaining : 0,
    })),
    drawPileCount: state.drawPile.length,
    topDiscard,
    currentTurnPlayerId: current ? current.id : null,
    turnActionCompleted: state.turnActionCompleted,
    turnDeadlineMs: state.turnDeadlineMs,
    peekDeadlineMs: state.peekDeadlineMs,
    preDrawLockUntilMs: state.preDrawLockUntilMs,
    burstAvailable: Boolean(state.burstWindow && !state.burstWindow.claimed),
    activeDiscardId: state.burstWindow ? state.burstWindow.discardId : null,
    myPendingDraw:
      state.pendingDraw && state.pendingDraw.playerId === playerId ? state.pendingDraw.card : null,
    pendingPower: state.pendingPower
      ? {
          playerId: state.pendingPower.playerId,
          powerType: state.pendingPower.powerType,
          hasInspected: state.pendingPower.inspectedTarget !== null,
        }
      : null,
    pendingTransfer: state.pendingTransfer
      ? {
          fromPlayerId: state.pendingTransfer.fromPlayerId,
          toPlayerId: state.pendingTransfer.toPlayerId,
          targetSlotIndex: state.pendingTransfer.targetSlotIndex,
          expiresAtMs: state.pendingTransfer.expiresAtMs,
        }
      : null,
    kabboCallerId: state.kabboCallerId,
    winnerIds: state.winnerIds,
    scores: state.scores,
  };
}
