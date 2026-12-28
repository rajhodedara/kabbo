import { ArraySchema, MapSchema, Schema, type, view } from '@colyseus/schema';

export class CardSchema extends Schema {
  @type('number') id: number = -1;
  @type('string') suit: string = '';
  @type('number') rank: number = 0;
}

export class SlotSchema extends Schema {
  @type('number') slotIndex: number = 0;
  @type('boolean') occupied: boolean = false;
  @type(CardSchema) revealedCard: CardSchema = new CardSchema();
  @type('boolean') hasRevealedCard: boolean = false;
}

export class PlayerSchema extends Schema {
  @type('string') id: string = '';
  @type('string') name: string = '';
  @type('number') seatIndex: number = 0;
  @type([SlotSchema]) slots = new ArraySchema<SlotSchema>();
  @type('boolean') ready: boolean = false;
  @type('boolean') connected: boolean = false;
  @type('boolean') abandoned: boolean = false;

  // View-restricted fields: ONLY visible to the owning player via client.view.add(player)
  @view() @type('number') initialPeeksRemaining: number = 0;
  @view() @type(CardSchema) pendingDrawCard: CardSchema = new CardSchema();
  @view() @type('boolean') hasPendingDraw: boolean = false;
}

export class KabboRoomState extends Schema {
  @type('string') roomId: string = '';
  @type('string') phase: string = 'LOBBY';
  @type('string') hostPlayerId: string = '';
  @type({ map: PlayerSchema }) players = new MapSchema<PlayerSchema>();
  @type('number') drawPileCount: number = 0;
  @type('number') topDiscardId: number = 0;
  @type(CardSchema) topDiscardCard: CardSchema = new CardSchema();
  @type('boolean') hasTopDiscard: boolean = false;
  @type('string') currentTurnPlayerId: string = '';
  @type('boolean') turnActionCompleted: boolean = false;
  @type('number') turnDeadlineMs: number = 0;
  @type('number') peekDeadlineMs: number = 0;
  @type('number') preDrawLockUntilMs: number = 0;
  @type('boolean') burstAvailable: boolean = false;
  @type('number') activeDiscardId: number = 0;
  @type('string') pendingPowerPlayerId: string = '';
  @type('string') pendingPowerType: string = '';
  @type('boolean') pendingPowerHasInspected: boolean = false;
  @type('string') pendingTransferFrom: string = '';
  @type('string') pendingTransferTo: string = '';
  @type('number') pendingTransferTargetSlot: number = -1;
  @type('number') pendingTransferExpiresAtMs: number = 0;
  @type('string') kabboCallerId: string = '';
  @type(['string']) winnerIds = new ArraySchema<string>();
  @type({ map: 'number' }) scores = new MapSchema<number>();
}
