# Kabbo · The last table in Yokohama

> **Art direction** — Keep the original characters, seating, composition, harbor artwork and curved table exactly as shown in the concept. Soften only the 3D effect. Use a fixed view with painted lighting, subtle contact shadows and restrained highlights. Keep the cards and controls nearly parallel to the screen. Avoid camera pushes, parallax, exaggerated bevels and perspective distortion.

Proposal for the next production pass • December 2026

**Start with one playable minute at six seats.** A player should feel the thickness of the deck, notice whose eyes are on the discard, and know which card to touch. Judge the room as a still image first. Then play it muted, under time pressure, with one thumb. The rest of the game inherits only what works in that minute.

| Current production reference | Proposed art direction |
| --- | --- |
| <img src="kabbo-table-review/harbor-draw-390.png" width="320" alt="Current six-player draw screen"> | <img src="kabbo-table-review/last-table-concept.png" width="320" alt="Proposed hand, lacquer controls and five opponents around one rail"> |

[Full concept](kabbo-table-review/last-table-concept.png) · [Prompt and provenance](kabbo-table-review/last-table-prompt.md) · [Existing deal](kabbo-table-review/deal.mp4) · [Earlier measurements](kabbo-table-review/HARBOR.md)

The concept sets the materials, camera and visual hierarchy. Its generated names, card dimensions and spacing are illustrative. The working game needs larger targets, an explicit clock, draw count, player identity, connection state, room access, help, audio and exit. All cards, values, names and controls stay live. Keep the 3 MB concept in docs.

## 1 · Make one room believable

| What weakens the current screen | Production decision | Check |
| --- | --- | --- |
| Five cutout heads hover above five competing panoramas. | Show shoulders and forearms leaning against a shared curved rail. Light faces from the same warm lamp, with a cooler edge from the windows. Use one quiet navy back for distant hands. Reserve the four-panel crane for the viewer. | At thumbnail size the eye goes to the drawn card and the local hand. All five seats are still identifiable in grayscale. |
| The deck and discard sit on an empty plane. The whole discard stack can travel with the top card. | Add a stitched leather rail, a thin brass seam, directional felt grain, an edge stack proportional to remaining deck depth and a soft contact shadow. Move only the top sheet. Keep the public discard readable from release. | Freeze pickup, midflight and landing. The stack stays grounded and shadows agree with the lamp. |
| Geometric court figures and flat borders feel unrelated to the room. | Draw original two-way Jack, Queen and King illustrations in the same limited inks as the crane. Use warm paper, precise corner indices, distinctive suit silhouettes, thin printed edges and a slight cut radius. | Review all 52 faces at hand, discard, peek and results sizes. Check red kings, black kings, 6/9 orientation and 10 at the smallest size. |
| Several labels, timers and button styles compete with the action. | Give the near rail two tactile lacquer keys. One short instruction sits above the hand. A fine arc and seconds share one clock. Put the burst countdown at the discard. Use a quiet top strip for utilities. | Each action has one obvious destination. Own turn, turn deadline and burst deadline remain distinguishable without sound or color. |

### Build the art in layers

1. Paint a clean room with lights, rain and the out-of-focus tower. Produce portrait and wide crops from one master. Keep the busy skyline above the hands.
2. Prepare five original, separately masked seated figures with consistent eyelines, sleeves and rail contact. Split the foreground rail from the rear surface to cover seams. Give each seat an anchor for its figure, name, cards and light. Preserve a person's visual identity across lobby, table, reconnect and results.
3. Bake the expensive light and material detail into small WebP layers. Make the near rail a stretchable center with fixed corners. Use one small repeating felt texture and a static falloff. Put only the active-seat accent, paper highlights and transient shadows into moving layers.
4. Keep ranks, pips, suit marks, names, room codes, timer values and button labels in HTML or shared SVG. Use one display treatment for titles and one highly legible family for action text and numerals. Draw a compact set of icons with the same stroke weight. Retain visible focus, pressed, unavailable, pending and error states.
5. Keep the existing React game, server rules and card permissions. Start with CSS and Web Animations. A new 3D runtime, streaming video and an always-running render loop have no place in the first prototype.

## 2 · Prove the most crowded turn

Build a development-only scene in [the table fixture](../tests/fixtures/table.ts) with fixed names, cards and clocks. Put the new composition behind a development switch for direct comparisons. Reuse [GameTable](../client/src/components/GameTable.tsx), [PlayerHand](../client/src/components/PlayerHand.tsx) and [PlayingCard](../client/src/components/PlayingCard.tsx). Replace overlapping rules in room.css, club.css, game.css and harbor.css as each component migrates. Give each component one owner for layout and visual states.

**First deliverable** — Render the same King draw as the concept at 390 × 844, 320 × 568 and 1280 × 800. Include a second frame with a claimed burst, a vacant slot and a long nickname. Evaluate these stills before commissioning alternate poses or polishing transitions.

- At 390 px, reserve about 350 px for the four local cards plus a distinct fifth position. Aim for 62–66 px faces with a wider gap before the draw. Keep this footprint steady even with no pending draw. Use a 2 × 2 group for each distant hand with independent, nonoverlapping touch boxes.
- Target 44 × 44 CSS px per actionable card and at least 48 px high for primary keys. At 320 px, three groups of two 44 px columns consume 264 px before margins. Shrink portraits and remove decorative padding first. Keep burst actions single-tap. Never require a zoom or confirmation to win a timed race.
- Keep slot centers stable from peek to draw and exchange. When targeting a rival, brighten eligible cards and suppress the surrounding scenery. A magnified preview may sit above a target without changing its hit box. A removed card leaves a hole. Give penalties a separate scrollable strip with a visible count and no taps during scroll.
- At short landscape heights, place the hand and controls alongside the field. Give the desktop table a wider arc and more visible forearms. Avoid stretching the portrait illustration.

### A minute of play, with the sound muted

| Beat | Where the player looks | Interaction and failure case |
| --- | --- | --- |
| Deal and two peeks | Deck, then local hand | Keep the staggered circuit. A fast tap interrupts an individual landing. Fold the back down when the private face expires. |
| Draw a King | Fifth position, then near rail | Show “Tap a card to swap” with Discard and Use power if legal. Keep discard and power choices apart. A quick discard continues from the current position. |
| Inspect and swap | Eligible rival cards, then local cards | Only the viewer sees the inspection. Show Skip when allowed. Cross the two backs on separate arcs and settle both changed-slot markers. |
| Discard and burst | Exposed rank and countdown | Label open, claimed and closed states distinctly. Show the winning vacancy, required transfer or miss penalty in place. Keep hit testing live during every effect. |
| Call Kabbo and finish | Caller, remaining turns, final hands | Signal the final round once. Keep the remaining order readable. Offer a skippable reveal and show ties and score arithmetic. |

Run the same sequence against the real server with two browsers. Include a late response, simultaneous burst, tab hide, resize, disconnect, refresh and rematch. Never duplicate private faces in animation overlays, leak an inspection target, or postpone a command to finish an effect.

## 3 · Give motion and sound a physical cause

- Extend [the motion code](../client/src/motion/waapi.ts) with a shared pickup, travel and contact model. Use the existing 300–500 ms moves as a starting point. Give a short toss less lift than a cross-table swap. Preserve the deck's plane, bend the light across the paper and narrow the shadow at contact. Reconcile rapid moves from the current pose.
- Hold the same view from entry through scoring. Use a brief change in the active seat's light and a soft transition to the final hands. Cut directly to the stable state on reduced motion, interruption or late join.
- Tune [the existing sound effects](../client/src/motion/audio.ts) for paper slide, leather contact and lacquer key press. Keep the most distinctive cue for a burst. Cap overlapping voices. Respect mute and tab visibility. Defer room ambience until the silent version passes usability tests.
- Test all presentation states through [tableView](../client/src/state/tableView.ts) and [TableActivity](../client/src/components/TableActivity.tsx). Use one source for legal actions, prompts and accessible announcements. Ensure a power option never disappears from guidance while available.

## 4 · Take the room through the whole game

| Surface | What to build | Transition |
| --- | --- | --- |
| [Home](kabbo-table-review/opening.png) | A private invitation on the near rail, an embossed Kabbo mark and four playable crane cards. A prominent Play action opens a quick choice of bots or private room. Keep direct join and invite links accessible. | Tapping a card teaches peek. Keep the same rail and camera horizon as the invitation opens. |
| [Lobby](kabbo-table-review/invitation.png) | Show real places at the same table. Seats fill as people join. Put the code, invite controls and bot count on a small guest check. Separate ready, offline and joining-at-deal states. | Seat a newcomer once. Retract the guest check at the deal. No delays for the first legal action. |
| Two through six seats | Duel opposite one rival, split two rivals across the far rail, center three, space four symmetrically, then use three across and two on the sides. Reuse the deck and local hand anchors. | Set the camera when the round starts. Preserve seat positions through disconnect and return. |
| Help, settings and interruptions | A house-rules booklet with playable card examples. Show connection loss and clock uncertainty explicitly. Preserve rejoin, copy failure, keyboard and screen-reader flows. | Keep the live timer visible whenever play continues. Restore focus when an overlay closes. |
| [Results](kabbo-table-review/standings.png) | Turn the table into the score surface. Reveal each final hand, count to its total, explain winners and ties, and put rematch readiness beside each name. | The winning hand stays lit. A rematch gathers the cards back to the deck. Always offer Skip and Leave. |

## 5 · Production gates

| Order | Delivery | Proceed when |
| --- | --- | --- |
| A · Evidence and composition | Reproducible fixtures, before captures, room layers and two real six-seat states | The side-by-side stills read at actual phone size. The local hand, active seat and public discard lead the picture. |
| B · Playable hand | Finished card family, controls, clock, bursts, powers and input handling | Five first-time players try the muted build. At least four identify the active player, legal next move and changed slot without coaching. Log every mistaken tap. |
| C · Motion and performance | Record an uninterrupted hand at normal speed and inspect key frames slowed down | No clipped paths, duplicate cards, drifting hits, stale overlays or gameplay delays. Meet device budgets below before adding more effects. |
| D · Rest of game | All counts, home, private room, tutorial, results, rematch and recovery | The same design survives real names, bots, penalties, long text, late joins, ties, touch, keyboard and reduced motion. |
| E · Release | Remove obsolete styles and development-only assets from production. Run builds, unit tests and browser checks. Archive captures, device traces and transfer figures. | Compare with the baseline on the same hardware. Review visual diffs before accepting snapshots. Verify ten rematches without retained overlays, listeners or growing audio contexts. |

### Proposed mobile budgets

The current build measures about 137.8 kB combined gzip JS and CSS. That already exceeds the earlier 130 kB proposal. The earlier 202 kB home and 241 kB through deal figures came from a two-player production run before the latest motion work. Measure a fresh cold six-seat baseline before allocating art.

| Measure | Proposed acceptance test |
| --- | --- |
| Delivery | Keep combined JS and CSS at or below 138 kB gzip for the first slice. Recover space from retired CSS. Retain the 220 kB cold home and 300 kB cumulative first-deal static transfer goals. Count actual compressed bodies once, track API and socket bytes separately. Load one viewport's assets only. |
| Gameplay | At 60 Hz aim for p95 frame intervals ≤20 ms on mainstream devices and ≤34 ms on the low-end Android. Measure input to visible press feedback ≤50 ms p95 separately from server confirmation. Investigate any main-thread stall above 50 ms during a live choice. |
| Startup | Median usable home ≤2.5 seconds across five cold runs at 4 Mbps and 150 ms RTT. Record first table paint and time to first deal separately. Trace the first audio unlock, room layout, image decode and exchange layout. |
| Coverage | Chromium and WebKit at 320 × 568, 375 × 667, 390 × 844, 568 × 320, 844 × 390 and desktop. Verify on a physical low-end Android, mainstream Android and iPhone. Test weak connectivity, hand overflow and reduced motion. |

A prior throttled run recorded intervals up to 200 ms on table entry and 100 ms during deal or exchange. Fix those spikes early. Batch measurements before writes, isolate timer renders, decode critical table assets ahead of the deal and cap concurrent moving layers. If the scene exceeds budget, reduce background resolution, lighting passes and alternate poses first. Protect the legibility of faces, deadlines and tap targets.

**Decision after the first slice** — compare the new King draw and one uninterrupted muted round against the current build. If players still study the controls instead of reading the hand, revisit the layout before expanding the art library.
