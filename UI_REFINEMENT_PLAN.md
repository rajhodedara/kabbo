# Kabbo UI Refinement Plan

## Direction: Tray + hero hand

The room is warm ivory. The game lives on a single deep forest-green tray. The local
hand is the largest thing on screen and sits directly against a state-driven action
dock. Gold marks the one legal action available right now. Sage is structure. Coral is
reserved for burst openings, penalties, offline state, loss and the last five seconds.
There is no casino decoration, no ellipse ring, no marketing copy at the centre of the
table, and no decorative control.

### Why this direction

The previous pass moved gameplay onto the table but still treated every seat equally.
The local hand was the same size as an opponent's, actions were split between a 116px
static dock and controls on the deck, and the centre of the table carried a slogan
instead of the current decision. The redesign inverts that hierarchy:

1. The local hand is the hero (62–78px wide cards depending on seat count).
2. The action set lives immediately under that hand, changing with game state.
3. The centre instrument holds only the current instruction, the two piles, the timer
   and the latest event.
4. Opponents are compact rails around the tray, with names and card states legible but
   visually subordinate.

## References studied (real gameplay screenshots)

| Game | What was inspected | Borrowed relationship |
| --- | --- | --- |
| Balatro (Wikipedia gameplay screenshot) | Local hand at the bottom, large; action buttons directly beneath; deck count attached to the draw pile | Hand-first hierarchy; actions attached to the hand; pile metadata on the pile |
| Hearthstone (official gameplay imagery) | 1v1 mirror; opponent compressed at the top; oversized local hand at the bottom; permanent End Turn anchor at the right edge | Opponent compression; persistent right-edge primary action |
| Gwent (official gameplay imagery) | Horizontal banding; large tabular score numerals; row-based seat placement | Banded seating; tabular numeric emphasis for scores and timers |
| Slay the Spire (supporting) | Selected card enlarged centre-bottom above the hand | Drawn-card presentation above the hero hand |

Not inspectable: Board Game Arena Hanabi (gameplay requires login), Wingspan digital
(Steam API returned no media), Marvel Snap (only key art available). Recorded here so
the gap is explicit rather than implied.

## Layout system

### Portrait / desktop

- `game-table` is the stage wrapper. It contains the felt tray and the hero band, so
  every seat remains inside the measured table box.
- Tray: max-width 1160px, radius 28px, 14px inset keyline, centred.
- Seats use explicit positional classes per seat count instead of an ellipse:
  - 2 players: opponent top-centre; hero bottom.
  - 3 players: opponents top-left and top-right; hero bottom.
  - 4 players: opponents top-left, top-centre, top-right; hero bottom.
  - 5–6 players: two opponent rows (top row 3, second row 2 or 3), hero bottom.
- Centre instrument: 340px wide, centred, containing an eyebrow, one verb-first
  instruction line, the pile row (deck left, discard right), timer and event line.
- Hero band: local seat header, four base slots, penalty rail, then the action dock.
- Dock is state-driven. Possible contents: Peek done; drawn-card panel with Discard
  drawn / Use power; power instruction pill; End turn; Call Kabbo; single Dismiss
  inspection; contextual hint. It never duplicates controls that already exist on the
  table.

### Mobile portrait

- Utility bar stays at the top, 48px.
- Tray sits above the hero band. The hero hand and dock are on ivory below the felt.
- Dock is fixed to the bottom with safe-area padding: 76px (64px at 320px width).
- The centre instrument collapses to instruction + compact piles.
- Opponent cards use visual minis but keep at least 28×28 base hit boxes (44×44 at
  tablet widths where space allows).

### Mobile landscape

- Rail + centre stage: opponents on left and right rails, piles left of centre, hero
  bottom-centre-right, dock right edge.
- At 667×375 hero cards are 52×74 and opponent minis 36×51.
- At 568×320 hero cards are 42×59 and opponent minis 27×38 visual with ≥40px slop hit
  areas via padding.

## Card system

- 5:7 ratio everywhere. Radius `max(6px, 11% of width)`.
- Face: ivory stock, top-left rank + suit, rotated bottom-right index, pip layouts for
  2–10, single large suit for Ace, framed letter + suit for court cards.
- Back: deep forest, 1px muted-gold keyline, single four-point star inside a circle.
  No crosshatch, no printed slot numerals.
- Slot numerals appear only as a 20px pill during targeting or peek.
- States: claimed/targetable = 2px gold ring offset 2px + lift + numeral pill;
  selected = forest ring + gold ticks; penalty = coral keyline + `+1` pill in a
  reserved rail below the grid; empty = dashed sage outline, no numeral.
- Penalty cards append to a horizontally scrollable rail; base slot geometry never
  moves when a penalty is appended.

## Screens

### Home

Two columns on desktop: story and card art left, entry panel right. On mobile the
entry form is first and fits at 320×568 without scrolling: nickname, Create room,
divider, code + Join. Card art becomes a single restrained fan behind/below the form.

### Lobby

Desktop: tray preview of six seats, room code and ready controls on the tray edge.
Mobile: sticky room code at the top, sticky Ready/Start bar at the bottom, seat list in
between. Disabled Start always states its reason.

### Gameplay

- Utility nav holds only room identity, connection state, How to play, Leave room.
- Active player gets a gold dot and housing tint; the timer is tabular and turns coral
  at ≤5s.
- Latest outcome appears as a small ribbon near the centre instrument, not over cards.
- Burst opening: coral ring on the discard pile plus a compact ribbon; never a modal.
- Private inspection appears in the actual card slot and disappears the moment
  authorization ends.
- Drawn card is presented at ≥90% hero size adjacent to the hero hand, with Discard
  drawn and Use power directly beneath it.

### Results

Centred 560px panel. Standings sorted ascending by score, winner marked, caller marked,
single Rematch primary action. Rematch roster stays compact below the standings.

## Behavior preservation contract

- No changes to engine, protocol, Socket.IO transport, server authority, deadlines,
  scoring, reconnection or rematch semantics.
- Player and slot identities stay stable. Four base slots always render at 0–3. Penalty
  slots append at ≥4 in the scrollable strip.
- Gesture guard (8px threshold, scope key) stays in `PlayerHand`.
- Animations never block input or state updates. Private faces are removed immediately
  when authorization ends; no retained faces in exit animations or hidden DOM.
- Reduced motion is honored and persisted.
- Existing test IDs and accessible names are preserved.

## Verification

1. `node scripts/ui-measure.mjs` for geometry at 320×568, 390×844, 568×320, 667×375,
   768×1024, 1280×800, 1440×900 across 2–6 seats.
2. Screenshot capture and visual inspection for every required flow.
3. Muse critique with screenshots; iterate until P0/P1 checks pass.
4. `npm run typecheck`, `npm test`, `npm run build`, affected Playwright specs.
5. `UI_REFINEMENT_REPORT.md` with direction, references, changes, screenshots, review,
   test results, limitations and preview URL.
