import type { TableMove, ProjectedGameState, ReasonCode } from '@kabbo/shared';
import type { Command } from '../domain/model.js';

// Called only after acceptance. A King inspection is still private until
// the player completes its decision. Only a completed swap names the endpoints.
export function describeTableMove(
  command: Command, before: Pick<ProjectedGameState, 'viewerId' | 'myPendingPower'>, reason: ReasonCode,
): TableMove | null {
  const base = { actor: before.viewerId };
  const power = before.myPendingPower;
  switch (command.type) {
    case 'DISCARD_DRAWN': return { ...base, kind: 'discard' };
    case 'EXCHANGE_DRAWN': return { ...base, kind: 'exchange', slot: command.slotIndex };
    case 'POWER_INSPECT':
      if (power?.powerType === 'JACK') return { ...base, kind: 'jack' };
      if (power?.powerType === 'QUEEN') return { ...base, kind: 'queen' };
      return null;
    case 'KING_SWAP':
      if (power?.stage !== 'KING_DECISION') return null;
      return { ...base, kind: 'kingSwap', slot: command.ownSlotIndex,
        other: power.targetPlayerId, otherSlot: power.targetSlotIndex };
    case 'KING_SKIP': return { ...base, kind: 'kingSkip' };
    case 'CALL_KABBO': return { ...base, kind: 'call' };
    case 'BURST_ATTEMPT': return { ...base, kind: reason === 'OK' ? 'burst' : 'miss' };
    case 'TRANSFER_CARD': return { ...base, kind: 'transfer' };
    default: return null;
  }
}
