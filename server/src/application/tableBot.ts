import type { Card, ProjectedGameState } from '@kabbo/shared';
import type { Command } from '../domain/model.js';
import { scoreCard } from '../domain/scoring.js';

// Only projected information enters a bot's memory. In particular an unseen
// exchange can make a remembered card wrong, just as it can for a human.
export class TableBot {
  private readonly known = new Map<string, Card>();
  private readonly seen = new Set<string>();
  private peeks = 0;
  private turns = 0;
  private attempted = '';

  constructor(private readonly style: number) {}

  private key(id: string, index: number) { return id + ':' + index; }

  decide(view: ProjectedGameState): Command | null {
    const playerId = view.viewerId;
    const me = view.players.find(p => p.id === playerId);
    if (!me || me.abandoned || view.phase === 'LOBBY') return null;
    if (view.phase === 'ENDED') return null;
    for (const inspection of view.activeInspections) {
      if (this.seen.has(inspection.inspectionId)) continue;
      this.seen.add(inspection.inspectionId);
      this.known.set(this.key(inspection.targetPlayerId, inspection.slotIndex), inspection.card);
    }
    if (view.phase === 'INITIAL_PEEK') {
      if (me.peekDone) return null;
      if (this.peeks >= 2) return { type: 'PEEK_DONE', playerId };
      return { type: 'INSPECT_INITIAL', playerId, slotIndex: (this.style + this.peeks) % 4,
        inspectionId: playerId + '-peek-' + this.peeks };
    }
    const occupied = view.players.filter(p => !p.abandoned).flatMap(p =>
      p.slots.flatMap(slot => {
        const key = this.key(p.id, slot.slotIndex);
        if (!slot.occupied) { this.known.delete(key); return []; }
        const card = this.known.get(key);
        return [{ id: p.id, index: slot.slotIndex, card, cost: card ? scoreCard(card) : 6 }];
      }));
    const own = occupied.filter(s => s.id === playerId).sort((a, b) => b.cost - a.cost);
    const worst = own[0];
    const transfer = view.pendingTransfer;
    if (transfer) {
      return transfer.giverId === playerId && worst
        ? { type: 'TRANSFER_CARD', playerId, transferId: transfer.transferId, slotIndex: worst.index }
        : null;
    }

    const offer = view.opportunity;
    if (worst && offer?.status === 'UNCLAIMED' && this.attempted !== offer.discardId) {
      const hit = [...own, ...occupied].find(s => s.card?.rank === offer.card.rank);
      if (hit) return { type: 'BURST_ATTEMPT', playerId, targetPlayerId: hit.id,
        slotIndex: hit.index, discardId: offer.discardId };
    }
    if (view.currentTurnPlayerId !== playerId) return null;
    const power = view.myPendingPower;
    if (power?.stage === 'KING_DECISION') {
      const target = occupied.find(s => s.id === power.targetPlayerId && s.index === power.targetSlotIndex);
      return worst && target?.card && target.cost < worst.cost
        ? { type: 'KING_SWAP', playerId, ownSlotIndex: worst.index }
        : { type: 'KING_SKIP', playerId };
    }
    if (power) {
      const options = power.powerType === 'JACK' ? own : occupied.filter(s => s.id !== playerId);
      const target = options.find(s => !s.card) ?? options[0];
      return target ? { type: 'POWER_INSPECT', playerId, targetPlayerId: target.id,
        slotIndex: target.index, inspectionId: playerId + '-power-' + view.turnId } : null;
    }
    const draw = view.myPendingDraw;
    if (draw) {
      if (worst && scoreCard(draw) < worst.cost) {
        return { type: 'EXCHANGE_DRAWN', playerId, slotIndex: worst.index };
      }
      if (draw.rank >= 11 && (worst || draw.rank !== 11)) return { type: 'USE_POWER', playerId };
      return { type: 'DISCARD_DRAWN', playerId };
    }
    const estimate = own.reduce((sum, s) => sum + s.cost, 0);
    if (view.phase === 'PLAYING' && (!worst || (this.turns >= 2 && estimate <= 9 + this.style % 5)
      || this.turns >= 6 + this.style % 3)) return { type: 'CALL_KABBO', playerId };
    return view.postActionDeadlineMs !== null ? { type: 'END_TURN', playerId } : { type: 'DRAW', playerId };
  }

  record(command: Command, before: ProjectedGameState, accepted: boolean) {
    const id = before.viewerId;
    if (command.type === 'BURST_ATTEMPT') {
      this.attempted = command.discardId;
      this.known.delete(this.key(command.targetPlayerId, command.slotIndex));
    }
    if (!accepted) return;
    if (command.type === 'INSPECT_INITIAL') this.peeks++;
    if (command.type === 'DRAW') this.turns++;
    if (command.type === 'EXCHANGE_DRAWN' && before.myPendingDraw) {
      this.known.set(this.key(id, command.slotIndex), before.myPendingDraw);
    }
    if (command.type === 'TRANSFER_CARD') this.known.delete(this.key(id, command.slotIndex));
    if (command.type === 'KING_SWAP') {
      const power = before.myPendingPower;
      if (power?.stage !== 'KING_DECISION') return;
      const other = this.key(power.targetPlayerId, power.targetSlotIndex);
      const card = this.known.get(other);
      this.known.delete(other);
      if (card) this.known.set(this.key(id, command.ownSlotIndex), card);
    }
  }
}

export function thinkTime(command: Command, view: ProjectedGameState, jitter: number) {
  switch (command.type) {
    case 'INSPECT_INITIAL': case 'PEEK_DONE': return 380 + jitter;
    case 'BURST_ATTEMPT': return 650 + jitter;
    case 'END_TURN': return 1650 + jitter;
    case 'POWER_INSPECT': return 1250 + jitter;
    case 'KING_SWAP': case 'KING_SKIP': return 1600 + jitter;
    case 'EXCHANGE_DRAWN': case 'DISCARD_DRAWN': case 'USE_POWER': return 1200 + jitter;
    case 'DRAW': case 'CALL_KABBO':
      return Math.max(650 + jitter, (view.preDrawLockUntilMs ?? 0) - view.serverNowMs + 80);
    default: return 820 + jitter;
  }
}
