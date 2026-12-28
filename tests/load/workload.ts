import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { io, type Socket } from 'socket.io-client';
import type { ActionAck, ClientAction, ProjectedGameState, ReasonCode } from '@kabbo/shared';
import { TableBot } from '../../server/src/application/tableBot.js';
import type { Command } from '../../server/src/domain/model.js';
import { TrialMetrics, type RoomProgress } from './metrics.js';

interface Session {
  roomCode: string;
  playerId: string;
  sessionToken: string;
}

type StreamCounters = { bytesRead: number; bytesWritten: number };
const deadlineMs = 5_000;

async function waitFor<T>(find: () => T | undefined, reason: string): Promise<T> {
  const until = performance.now() + deadlineMs;
  do {
    const found = find();
    if (found !== undefined) return found;
    await sleep(10);
  } while (performance.now() < until);
  throw new Error(reason);
}

class Seat {
  private socket: Socket;
  private stream?: StreamCounters;
  private sequence = 1;
  private match = -1;
  private lastDelivery = 0;
  private readonly history = new Map<number, number>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private view?: ProjectedGameState;
  private fault?: string;
  private kickReason?: string;

  constructor(readonly session: Session, private readonly trial: Workload) {
    this.socket = io(trial.url.origin, {
      transports: ['websocket'], reconnection: false, timeout: deadlineMs,
      auth: session, autoConnect: false,
    });
    this.socket.on('connect_error', () => { this.fault = 'Socket bind failed'; });
    this.socket.on('kicked', ({ reason }) => { this.kickReason = reason; });
    this.socket.on('bind', ({ state, nextActionSeq }) => {
      this.match = state.matchId;
      this.sequence = nextActionSeq;
      this.receive(state);
    });
    this.socket.on('state', ({ state }) => this.receive(state));
  }

  private receive(state: ProjectedGameState) {
    const at = Math.max(performance.now() + this.trial.legDelay(), this.lastDelivery);
    this.lastDelivery = at;
    const deliver = () => {
      if (state.viewerId !== this.session.playerId ||
        state.players.some(player => player.slots.some(slot =>
          Object.keys(slot).some(key => key !== 'slotIndex' && key !== 'occupied')))) {
        this.fault = 'Invalid private projection';
        return;
      }
      if (!this.view || state.stateRevision >= this.view.stateRevision) this.view = state;
      if (!this.history.has(state.stateRevision)) this.history.set(state.stateRevision, performance.now());
      if (this.history.size > 256) this.history.delete(this.history.keys().next().value!);
    };
    if (!this.trial.rttMs && !this.trial.jitterMs) {
      deliver();
      return;
    }
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      deliver();
    }, Math.max(0, at - performance.now()));
    this.timers.add(timer);
  }

  async bind() {
    this.socket.connect();
    this.socket.io.engine.once('open', () => {
      // Engine.IO's Node WebSocket transport uses ws. Count actual socket I/O,
      // including WebSocket framing. TLSSocket counters exclude TLS overhead.
      const transport = this.socket.io.engine.transport as unknown as { ws?: { _socket?: StreamCounters } };
      if (transport.ws?._socket) this.stream = transport.ws._socket;
    });
    await waitFor(() => {
      if (this.fault) throw new Error(this.fault);
      return this.view && this.match >= 0 ? this.view : undefined;
    }, 'Socket bind timeout');
    if (!this.stream) throw new Error('WebSocket byte counters unavailable');
  }

  get state() {
    if (this.fault) throw new Error(this.fault);
    if (!this.socket.connected || !this.view) throw new Error('Seat disconnected');
    return this.view;
  }

  receivedAt(view: ProjectedGameState): number {
    return this.history.get(view.stateRevision) ?? performance.now();
  }

  async confirmReplacement() {
    await waitFor(
      () => !this.socket.connected && this.kickReason === 'REPLACED_BY_NEW_CONNECTION' ? true : undefined,
      'Previous connection was not revoked when the seat was replaced',
    );
  }

  close() {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
    this.socket.disconnect();
    if (this.stream) {
      this.trial.retiredRead += this.stream.bytesRead;
      this.trial.retiredWritten += this.stream.bytesWritten;
      delete this.stream;
    }
    this.trial.live.delete(this);
  }

  bytes() {
    return { read: this.stream?.bytesRead ?? 0, written: this.stream?.bytesWritten ?? 0 };
  }

  async send(action: ClientAction, observer: Seat, rejection?: ReasonCode) {
    const before = this.state;
    if (this.match !== before.matchId) {
      this.match = before.matchId;
      this.sequence = 1;
    }
    const requestId = randomUUID();
    const envelope = {
      requestId, matchId: rejection ? this.match + 1 : this.match, actionSeq: this.sequence++,
      turnId: before.turnId, action,
    };
    const started = performance.now();
    const { metrics } = this.trial;
    metrics.sent++;
    await this.trial.delay();
    if (!this.socket.connected) {
      metrics.transportFailures++;
      throw new Error('Disconnected before sending action');
    }
    const ack = await new Promise<ActionAck | undefined>((resolve, reject) => {
      this.socket.timeout(deadlineMs).emit('action', envelope, (error: Error | null, response: ActionAck) => {
        if (!error) resolve(response);
        else if (this.socket.connected) resolve(undefined);
        else reject(new Error('Disconnected while awaiting acknowledgment'));
      });
    }).catch(error => {
      metrics.transportFailures++;
      throw error;
    });
    if (ack === undefined) {
      metrics.timeouts++;
      throw new Error('Action acknowledgment timed out: ' + action.type);
    }
    await this.trial.delay();
    const valid = metrics.recordAck(ack, {
      requestId,
      matchId: envelope.matchId + Number(action.type === 'START_MATCH' && !rejection),
      ...(rejection ? { rejection } : {}),
      burst: action.type === 'BURST_ATTEMPT',
    }, performance.now() - started);
    if (!valid) throw new Error('Action rejected or invalid: ' + action.type + ' ' + ack?.reason);
    if (rejection) return;
    try {
      const seenAt = await waitFor(() => observer.history.get(ack.stateRevision), 'Action revision never visible');
      metrics.visible.add(seenAt - started);
      await waitFor(() => this.state.stateRevision >= ack.stateRevision ? true : undefined, 'Sender state fell behind');
    } catch (error) {
      metrics.missingVisible++;
      throw error;
    }
  }
}

export class Workload {
  readonly metrics = new TrialMetrics();
  readonly progress: RoomProgress[] = [];
  readonly coverage: Partial<Record<ClientAction['type'], number>> = {};
  readonly live = new Set<Seat>();
  retiredRead = 0;
  retiredWritten = 0;

  constructor(readonly url: URL, readonly rttMs: number, readonly jitterMs: number) {}

  legDelay() {
    return Math.max(0, (this.rttMs + (Math.random() * 2 - 1) * this.jitterMs) / 2);
  }

  async delay() {
    if (this.rttMs || this.jitterMs) await sleep(this.legDelay());
  }

  bytes() {
    let read = this.retiredRead;
    let written = this.retiredWritten;
    for (const seat of this.live) {
      const counts = seat.bytes();
      read += counts.read;
      written += counts.written;
    }
    return { read, written };
  }

  private async bootstrap(index: number, roomCode?: string): Promise<Session> {
    const url = roomCode ? '/api/rooms/' + roomCode + '/join' : '/api/rooms';
    const response = await fetch(new URL(url, this.url), {
      method: 'POST', signal: AbortSignal.timeout(deadlineMs),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: 'Load seat ' + index }),
      redirect: 'error',
    });
    if (response.status !== (roomCode ? 200 : 201)) throw new Error('Bootstrap status ' + response.status);
    const session = await response.json() as Session;
    if (!/^[A-Z2-9]{6}$/.test(session.roomCode) ||
      (roomCode && roomCode !== session.roomCode) ||
      !/^[a-f0-9-]{36}$/.test(session.playerId) ||
      !/^[a-f0-9]{64}$/.test(session.sessionToken)) throw new Error('Invalid bootstrap response');
    return session;
  }

  async runRoom(players: number, until: number, recycleAfter: number): Promise<void> {
    const progress = { turns: 0, completedMatches: 0, rematches: 0, replacements: 0 };
    this.progress.push(progress);
    const seats: Seat[] = [];
    const open = async (session: Session) => {
      const seat = new Seat(session, this);
      this.live.add(seat);
      try {
        await seat.bind();
        return seat;
      } catch (error) {
        seat.close();
        throw error;
      }
    };
    const send = async (seat: Seat, action: ClientAction, rejection?: ReasonCode) => {
      const observer = seats.find(other => other !== seat) ?? seat;
      await seat.send(action, observer, rejection);
      if (!rejection) this.coverage[action.type] = (this.coverage[action.type] ?? 0) + 1;
    };
    try {
      for (let index = 0; index < players; index++) {
        seats.push(await open(await this.bootstrap(index, seats[0]?.session.roomCode)));
      }
      const original = seats[1]!;
      const replacement = await open(original.session);
      seats[1] = replacement;
      try {
        await original.confirmReplacement();
      } finally {
        original.close();
      }
      progress.replacements++;

      await send(seats[0]!, { type: 'SET_READY', ready: true }, 'STALE_MATCH');
      let lastProgress = performance.now();
      let lastGameplay = lastProgress;
      let greatestRevision = -1;
      let match = -1;
      let turnsThisMatch = 0;
      let seenEnd = -1;
      let burstDiscard = '';
      let bots = new Map<Seat, TableBot>();
      while (performance.now() < until) {
        const view = seats[0]!.state;
        for (const seat of seats) void seat.state;
        if (view.stateRevision > greatestRevision) {
          greatestRevision = view.stateRevision;
          lastProgress = performance.now();
        } else if (performance.now() - lastProgress > 40_000) {
          throw new Error('Room stalled without revision progress');
        }
        if (performance.now() - lastGameplay > 40_000) {
          throw new Error('Room stalled without accepted gameplay');
        }
        if (match !== view.matchId) {
          match = view.matchId;
          turnsThisMatch = 0;
          bots = new Map(seats.map((seat, index) => [seat, new TableBot(index)]));
          burstDiscard = '';
        }
        if (view.phase === 'LOBBY' || view.phase === 'ENDED') {
          if (view.phase === 'ENDED' && seenEnd !== match) {
            progress.completedMatches++;
            seenEnd = match;
            if (progress.completedMatches >= recycleAfter && performance.now() + 60_000 < until) return;
          }
          for (const seat of seats) {
            if (view.phase === 'ENDED') await send(seat, { type: 'OPT_IN_REMATCH' });
            await send(seat, { type: 'SET_READY', ready: true });
          }
          await send(seats[0]!, { type: 'START_MATCH' });
          lastGameplay = performance.now();
          if (view.phase === 'ENDED') progress.rematches++;
          continue;
        }

        const current = seats.find(seat => seat.session.playerId === view.currentTurnPlayerId);
        const candidates = current ? [current, ...seats.filter(seat => seat !== current)] : seats;
        let played = false;
        for (const seat of candidates) {
          const before = seat.state;
          if (before.stateRevision !== view.stateRevision) continue;
          const bot = bots.get(seat)!;
          const estimatedServerNow = before.serverNowMs + performance.now() - seat.receivedAt(before);
          const command = choose(bot, before, burstDiscard, estimatedServerNow,
            this.rttMs + this.jitterMs + 250, turnsThisMatch >= players * 3);
          if (!command) continue;
          await send(seat, toWireAction(command));
          lastGameplay = performance.now();
          // The wire adapter generates inspection IDs. Bot memory consumes the
          // subsequent projected inspection and never reads the server's deck.
          bot.record(command, before, true);
          if (command.type === 'DRAW') {
            progress.turns++;
            turnsThisMatch++;
          }
          if (command.type === 'BURST_ATTEMPT') burstDiscard = command.discardId;
          played = true;
          break;
        }
        if (!played) await sleep(40);
      }
    } finally {
      for (const seat of seats) seat.close();
    }
  }
}

function toWireAction(command: Command): ClientAction {
  if (command.type === 'INSPECT_INITIAL') {
    return { type: command.type, slotIndex: command.slotIndex };
  }
  if (command.type === 'POWER_INSPECT') {
    return { type: command.type, targetPlayerId: command.targetPlayerId, slotIndex: command.slotIndex };
  }
  const { playerId: _playerId, ...action } = command as Command & { playerId: string };
  return action as ClientAction;
}

function choose(
  bot: TableBot, view: ProjectedGameState, burstDiscard: string, now: number, margin: number,
  timeToCall: boolean,
): Command | null {
  const playerId = view.viewerId;
  if (view.pendingTransfer) {
    return view.pendingTransfer.deadlineMs - now > margin ? bot.decide(view) : null;
  }
  if ([view.peekDeadlineMs, view.turnDeadlineMs, view.postActionDeadlineMs,
    view.finalBurstDeadlineMs]
    .some(deadline => deadline != null && deadline - now <= margin)) return null;
  const occupied = view.players.find(player => player.id === playerId)?.slots.some(slot => slot.occupied);
  const mine = view.currentTurnPlayerId === playerId;
  const draw = view.myPendingDraw;
  if (mine && draw && draw.rank >= 11 && (occupied || draw.rank !== 11)) {
    return { type: 'USE_POWER', playerId };
  }
  const offer = view.opportunity;
  const alreadyTried = offer?.discardId === burstDiscard;
  const command = bot.decide(alreadyTried ? { ...view, opportunity: null } : view);
  if (offer?.status === 'UNCLAIMED' && !alreadyTried &&
    occupied && (view.phase === 'PLAYING' ||
    view.phase === 'FINAL_ROUND' || view.phase === 'FINAL_BURST_WAIT')) {
    if (command?.type === 'BURST_ATTEMPT') return command;
    // Some guests play by guessing an opponent slot. A mismatch is a game
    // outcome and a matching rank exercises the required card transfer.
    const other = view.players.find(player => player.id !== playerId && !player.abandoned &&
      player.slots.some(slot => slot.occupied));
    const slot = other?.slots.find(slot => slot.occupied);
    if (other && slot) return {
      type: 'BURST_ATTEMPT', playerId, discardId: offer.discardId,
      targetPlayerId: other.id, slotIndex: slot.slotIndex,
    };
  }
  if (command?.type === 'BURST_ATTEMPT') return null;
  if (timeToCall && mine && view.phase === 'PLAYING' && !draw && !view.myPendingPower &&
    (view.postActionDeadlineMs !== null || (view.preDrawLockUntilMs ?? 0) + 30 <= now)) {
    return { type: 'CALL_KABBO', playerId };
  }
  if ((command?.type === 'DRAW' || command?.type === 'CALL_KABBO') &&
    (view.preDrawLockUntilMs ?? 0) + 30 > now) {
    return null;
  }
  return command;
}
