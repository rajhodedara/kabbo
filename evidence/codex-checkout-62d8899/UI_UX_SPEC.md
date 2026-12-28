# Kabbo — UI/UX Specification

Status: Design direction agreed; implementation details and usability validation pending.
Scope: Responsive browser-based private multiplayer MVP. This document is technology-neutral and supplements the approved gameplay requirements. If a visual interaction conflicts with an approved game rule, the game rule takes precedence.

## 1. Visual identity

Modern minimalist, dark-first interface with a circular card-table layout and expressive gameplay animations. Avoid casino-style decoration, visual clutter and unnecessary controls. The game should feel competitive, approachable and polished.

Proposed palette (visual defaults, not immutable requirements):

| Role | Color |
| --- | --- |
| Background | #111318 |
| Surface | #1C212B |
| Primary accent | #6366F1 |
| Success | #34D399 |
| Warning | #FBBF24 |
| Penalty | #F87171 |
| Primary text | #F1F5F9 |
| Secondary text | #94A3B8 |
| Card face | #F8FAFC |
| Card back | #262B3B |

Use readable modern sans-serif typography (Inter or Geist are candidates), consistent spacing, clear contrast and restrained decoration. Use standard suit symbols and large, prominent ranks instead of illustrated court cards. Card backs must not reveal rank, suit or value. Penalty cards use the same face-down design as other cards.

## 2. Screens and user journey

- Home: nickname/guest entry, create private room, join via invite code, how to play, settings.
- Private lobby: room code/link, player list, avatars, readiness, host start control, connection status.
- Initial inspection: choose any two of four face-down cards to privately inspect, subject to the approved peek phase timer.
- Game table: circular seating, draw/discard piles, player hands, turn indicator, contextual actions, brief live notifications.
- Results: sequential card reveal, animated score calculation, winner/tie announcement, rematch opt-in and return to lobby.
- How to play: explain card values, powers, bursting, penalties, Kabbo calls and scoring; interactive tutorial is optional pending scope review.
- Settings: sound and motion controls, including reduced-motion support.

Public matchmaking, bots, mixed human/bot rooms, bot takeover and chat/reactions remain post-MVP per the agreed scope. Do not surface nonfunctional buttons as if those features are available.

## 3. Table layout and responsive behavior

- Use a circular table on desktop AND mobile; do not replace it with a stacked player list on phones.
- Support 2–6 players. The local player is always at the bottom, with opponents seated in clockwise turn order. Seats remain stable throughout a match, including when a player disconnects or forfeits.
- Draw and discard piles are centrally located. Initial four-card hands use a proposed 2×2 arrangement.
- Maintain stable slot identities: bursts leave empty slots; exchanges and King swaps preserve slots; opponent-burst replacements fill the vacated slot; penalties append new slots. Never compact or reorder existing slots.
- Highlight the active player's area and provide readable turn/status text. Show connection and forfeit status without relying solely on color.
- Prototype narrow mobile screens and six-player rooms with several penalty cards. Card targets must remain reliably tappable without overlap, clipping, or obscuring the discard pile. Exact overflow strategy is unresolved; do not silently move existing card slots to solve it.

## 4. Interaction model

### Direct-tap bursting (confirmed)

Any player can directly tap an eligible own or opponent face-down card during a burst opportunity. No separate Burst button or confirmation dialog. Highlight all legally targetable slots uniformly; never reveal which rank matches. Apply only server-confirmed results. Clearly distinguish open, already-claimed (late attempt may incur penalty), and expired opportunities. Do not inadvertently turn a stale or duplicate tap into a new action. Use stable slot and discard-opportunity identifiers in commands.

On success, animate the card into the discard pile. On incorrect or qualifying late attempts, show a brief penalty notification and animate the face-down penalty card. For opponent-burst success, prompt the bursting player to choose a replacement card, respecting the mandatory transfer timeout and paused turn timer. All other conflicting actions must be unavailable.

### Tap-to-exchange (confirmed)

Tap the draw pile or Draw control when allowed. The drawn card is visible only to the current player. Tap an occupied own slot to exchange, or discard the drawn card. No drag-and-drop required. The replaced card becomes public; the kept card returns face-down. Clearly label the current interaction mode so a tap cannot be mistaken for a burst. Zero-card and other unavailable actions must be disabled according to game rules.

### Special powers

On drawing Jack, Queen or King, offer Use power, Exchange card, or Discard (where legal). Show a short explanation of the power. Jack selects one own slot; Queen selects one opponent slot; King selects one opponent slot and then optionally exchanges it with an own slot. No public reveal of inspected cards or private drawn cards. King of Hearts is worth zero and retains its power.

### Private inspection (confirmed)

Each permitted initial peek or Jack/Queen/King inspection is visible for a configurable 3 seconds and may be dismissed earlier. It cannot be reopened without a new authorized inspection. King swap remains available after the inspected card hides if the turn permits. Reconnection must not reset or extend the visibility deadline. The UI should immediately hide private views when their authorization expires; the server must not send unauthorized identities or replay expired private views. Previously legitimately revealed information cannot be reliably erased from a player's browser or memory; do not claim otherwise.

### Calling Kabbo

Provide a clear Call Kabbo action during legal own-turn states only. Once accepted, show a dramatic KABBO! announcement and indicate final-round status. Caller remains eligible for bursting and penalties. Do not show scores or hidden cards until final scoring is authorized. Do not allow animation to delay the next legal action.

## 5. Timers, avatars and feedback

- Circular countdown ring around the active player's avatar, with numerical seconds and visible active-turn text. Indigo changes to amber then red as the deadline approaches (exact thresholds are design defaults to validate).
- Display server-authoritative deadlines; timer animations are presentation only. Pause/resume the displayed turn clock during mandatory transfers in accordance with server state. Show the applicable transfer, peek or final-burst countdown when relevant.
- Existing approved defaults: initial peek phase 15s, normal turn 30s, disconnected turn 10s, reconnect grace 90s, pre-draw lock 1.5s, transfer 10s, final burst 3s. Private inspection visibility is 3s, distinct from the initial peek phase. All configurable.
- Automatically generate initial-based avatars from guest nicknames and assigned colors; allow optional selection from a predefined avatar collection. No upload or mandatory avatar choice.
- Public actions appear as brief live notifications only. No player-accessible activity log, previous discard history or memory-aid panel. Server diagnostic logs may exist privately, with appropriate security controls.

## 6. Expressive animation direction (confirmed)

| Action | Treatment |
| --- | --- |
| Draw | Card slides from deck with slight rotation |
| Inspect | 3D card flip |
| Exchange | Cards move between slots |
| Successful burst | Rapid card movement, particles and impact |
| Incorrect burst | Brief error flash and restrained shake |
| Penalty | Face-down card flies from deck into appended slot |
| King swap | Two face-down cards animate between players |
| Kabbo call | Dramatic announcement and ripple |
| Final reveal | Sequential card flips and animated scores |
| Victory | Confetti and winner announcement |

Animations must be non-blocking, must not obscure tap targets or delay network input, and must not reveal private information. Use server-confirmed events; reconcile or cancel effects after reconnect. Respect reduced-motion preferences and allow reduced effects. Sound effects are optional and independently muteable. Exact assets, timings and effects are subject to playtesting; expressive polish can follow core MVP usability.

## 7. Results experience (confirmed)

- After server scoring, reveal remaining cards player by player, animate scores and announce the winner(s). Target approximately 3–5 seconds for the reveal sequence as a proposed visual default; offer Skip animation.
- Present final scores sorted ascending, with equal lowest scores shown as a tie. Calling Kabbo confers no tiebreaking advantage. Negative scores and zero-card hands are valid.
- Show each eligible player's remaining cards and total score. Indicate the Kabbo caller for context only. Distinguish forfeits and no-winner matches from normally scored outcomes.
- All scoring and outcomes come from the server; animations must not change the result. Skipping the reveal immediately shows the same final result.
- Provide Play again/rematch opt-in and Return to lobby controls. Preserve the room code for rematches and follow the approved host/ready rules.

## 8. Accessibility and usability acceptance checks

- All legal gameplay actions are operable using touch, mouse and keyboard; use visible focus states and accessible labels that do not expose hidden identities.
- Aim for comfortable 44×44 CSS-pixel touch targets on mobile, or validate an alternative that avoids accidental competitive taps. Test portrait and landscape orientations, 2–6 players, long nicknames, and penalty-heavy hands.
- Never communicate turn, penalty or burst eligibility solely through color. Maintain readable contrast and numerical time remaining.
- Check reduced-motion mode, muted sound, reconnect mid-action, and fast successive taps. Animations must not block input or change server timing.
- Verify no hidden cards are exposed by client rendering, DOM attributes, accessibility labels, snapshots or unauthorized private events. Known cards cannot be reopened merely by changing UI state.

## 9. Open design questions / decisions not yet made

- Exact six-player mobile layout and overflow behavior for many penalty slots, without disrupting stable positions.
- Exact component dimensions, type scale, avatar artwork, animation/sound assets, and timer warning thresholds.
- How to present the post-action Call Kabbo decision and turn handoff without conflicting with the approved burst windows; confirm against the final gameplay state machine.
- Whether an interactive tutorial and full expressive animation suite ship in the initial playable release or after core reliability is validated. The visual direction is confirmed, but the earlier MVP scope deferred advanced animations and sound.
- Final hosting, networking framework, frontend library and production architecture remain outside this document and depend on the comparative technical spike.

## 10. Implementation guidance

Use this specification after reviewing the technical spike results and approving the final stack. Start with a clickable or static layout prototype for 2–6 players, validate touch usability and interaction states, then implement the functional table. Build expressive polish incrementally after correctness, fairness, hidden-information security and responsiveness are established. Do not modify confirmed rules to simplify the UI without approval.
