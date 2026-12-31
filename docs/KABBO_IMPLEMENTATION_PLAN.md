# Kabbo • The private table

Implementation plan for the browser game at 6237b22

**First playable milestone** — A six-player round from deal through the first contested discard on a phone. A player should see whose turn it is, what changed and where to tap with the sound off. The cards should look like objects resting under one lamp. Use this round to judge the art and motion before restyling the rest of the game.

## What the current game shows

Captured in a live local five-bot match using Edge through Playwright. These are viewport checks on Windows. The three draw views show the same turn at different sizes. The images stay in docs, outside the client bundle.

| View | Observation | Design response |
| --- | --- | --- |
| [Home, 390 × 844](kabbo-table-review/home-390.png) | The interactive fan already teaches the two-card peek. The chunky title shadow, busy backs and three different button finishes compete. | Keep the fan. Draw a distinctive wordmark, simplify the join area and use one primary finish. |
| [Draw, 390 × 844](kabbo-table-review/draw-390.png) | Four opponents fill the first line. The fifth looks promoted to the center. Gold filigree repeats on 25 backs. The instruction omits the available power. | Arrange five as centered rows of three and two. Simplify distant backs and generate the prompt from legal actions. |
| [Draw, 320 × 568](kabbo-table-review/draw-320.png) | Three plus two already works visually here. Opponent cards look very small. The Q and suit repeat below the card. | Measure actual hit boxes. Reclaim duplicate text space, keep the accessible name and give the drawn card a stable place. |
| [Draw, 1280 × 800](kabbo-table-review/draw-1280.png) | The lowest left hand crosses the rail while the central area has space to spare. | Size side seats against available height. Move the stack inward and use horizontal hands where height is scarce. |

**Art direction** — A quiet, late-night card room. The memorable detail is a pair of opposing K strokes forming the negative space of a spade. Use it on the back, the title and a small blind stamp in the rail. Reserve the intricate engraved pattern for the home fan and large cards. Keep the table free of unrelated chips, fake currency, floating particles and decorative status badges.

## 1 • Establish the constraints

- Reproduce the screenshots with the same test-server flow as tests/e2e/bots.spec.ts. Add deterministic cases for a drawn power, burst open/claimed/expired, extra slots, reconnect and results. Use tests/fixtures/table.ts for geometry and the real server for permissions, clocks and simultaneous taps.
- Record the production network waterfall with empty cache, then repeat through first deal with six distinct avatars. Count fonts, images, scripts and styles once per fetched URL. Report socket traffic separately. Trace 30 seconds idle, a six-seat deal and ten rapid actions. Use the same hardware, browser, viewport and throttling for comparisons.
- Inspect the 250 ms clock update in App.tsx with the React profiler. If unchanged cards commit on ticks, isolate countdown rendering and stabilize card props. Keep deadline and legal-action updates accurate. Profile the current felt.svg noise filter against a tiny baked seamless tile before choosing one.
- Write bounds checks before fixing layout. Record existing failures separately from new regressions. Keep the present visuals available through Git and the captures above.

### Proposed release budgets

The local Vite production build emitted 104.88 kB JS and 17.81 kB CSS gzipped, plus 0.30 kB HTML. The two Latin WOFF2 files total 50.29 kB on disk. These are build figures, not measured network or device performance. Repeat on the repository's Node 26+ toolchain before locking CI thresholds. Local inspection used Node 24.

| Measure | Target and verification |
| --- | --- |
| Code | Aim to hold 122.69 kB combined JS + CSS gzip. Fail above 130 kB combined across all chunks needed to play. Check compressed build output in CI. |
| Cold transfer | Aim for ≤220 kB through usable home and ≤300 kB cumulative through first deal, compressed static resources including fonts and avatars. Also compare with the measured baseline and investigate any growth. Test production compression and caching. |
| Art | ≤20 kB additional compressed art across the game, within the above caps. Reuse SVG symbols, existing fonts and procedural Web Audio. No new runtime dependency planned. |
| Responsiveness | On a representative midrange Android and iPhone aim for 60 fps, p95 frame interval ≤20 ms at 60 Hz during motion. On the low-end phone keep p95 ≤34 ms. Local press feedback p95 ≤50 ms. Measure input to local paint and command dispatch separately from network acknowledgement. |
| Startup and stability | Target usable home within 2.5 s on a cold 4 Mbps connection with 150 ms RTT, median of five runs. No font-induced card movement. After ten rematches, no retained flight nodes, growing audio contexts or accumulating listeners. |
| Idle | No continuous decorative animation or idle animation loop. Hidden tab stops cosmetic work. Check a performance trace for repeated full-table paint. |

If over budget, remove decorative layers, simplify shadows, reduce concurrent flights and drop grain in that order. Preserve target size, suit clarity and timing cues. Gate the cheaper presentation behind reduced effects if needed. Respect reduced motion independently.

## 2 • Fix table geometry before painting it

Work in GameTable.tsx, PlayerHand.tsx and the active room.css, club.css and game.css cascade. main.tsx imports those three. Trace conflicting selectors and consolidate touched rules by owner. Avoid adding another global override sheet.

1. Reserve safe-area insets, header, local hand and action dock first. Allocate remaining height to the felt. Keep the drawn slot and dock anchored through draw, swap, discard and power selection. Keep the player's four memory positions fixed, including holes left by successful bursts.
2. On portrait phones use one centered row for up to three opponents, 2 + 2 for four when space is tight, 3 + 2 for five. Use permanent seat order. Fit the prompt beside piles on short screens. Prioritize the public discard, player hand and live decision over secondary copy. For a drawn queen try “Swap, discard or use power” with actionable button labels.
3. On wide screens use the inner rail bounds as the grid. For three stacked seats calculate the space for headers, hands and gaps before selecting the layout. Try four cards across per seat where a 2 × 2 hand would breach the rail. In short landscape use side seats with a compact central decision and local controls within thumb reach.
4. Aim for separate 44 × 44 CSS px hit areas even when artwork is smaller. At 320 px three 2 × 2 hands need 264 px before gaps and margins. Test actual button rectangles and edge taps. Never expand invisible targets over neighbors. Reserve an adjacent strip for penalty slots in stable index order. Stress with several penalties on one and multiple seats. If overflow persists, prototype a compact layout with smaller headers and tighter gutters before accepting any target compromise. No hidden burst targets or extra confirmation step.
5. Pass when all seated hands stay inside their assigned bounds, the local hand remains clear of the dock, no legal target is obscured and no card changes position because a timer, label or selection changed. Test browser bars, keyboard open on forms and orientation changes.

## 3 • Build one finished table

Use CSS and reusable vector artwork in PlayingCard.tsx and TableArt.tsx. Keep React buttons, text and focus behavior. Review a still frame in grayscale first. The drawn face and public discard should read first, then the available action, then the active seat.

| Material | Starting colors | Treatment |
| --- | --- | --- |
| Room and rail | #081410, #271D19 | Dark matte leather with one upper edge reflection, a narrow brass inlay and a short inner shadow where the lip meets felt. Reduce concentric outlines. |
| Felt | #07382E edge, #12624B pool | Broad stationary oval light centered just above the piles, slightly left. Let grain disappear at normal phone distance. Keep the lower hand in the same pool of light. |
| Stock and ink | #FFF4DA, #171D20, #A22634 | Warm ivory, crisp black and red suits. Large corner indices, clear suit silhouettes, custom court marks. Check 6/9, J/Q/K and red versus black kings at the smallest face size. |
| Backs | #702336, #D5B574 | Oxblood linen with the spade monogram and a double hairline. Below 48 px artwork width use only a solid center mark and single inset line. |
| Attention | #F1CB7B, #FFF9E9 | Brushed brass for the primary action. Use a shape and text for turn, selection and urgency. Give keyboard focus a distinct contrasting outline. |

One lamp from upper left means shadows fall down and right. Start with a 1 px contact edge and soft 2–3 px cast shadow on resting cards. A lifted card separates by about 4 px with a wider shadow. Crossfade prepainted shadow layers only on the moving card. Use two edge offsets for the deck. Keep faces flat and readable. Avoid full-screen filters, animated blur, persistent layer promotion and live 3D rendering.

**Review gate** — Compare the same live turn at 320, 390 and 1280 with the captures. Check dim and bright displays. Verify 4.5:1 normal text contrast and 3:1 meaningful UI boundaries against actual backgrounds. Ask five unfamiliar players whose turn it is, which card was drawn and what they can do. Aim for four of five to answer each correctly within three seconds without coaching. Fix hierarchy before adding motion.

## 4 • Choreograph the round

Extend motion/waapi.ts and motion/audio.ts. Timings below are prototype values to tune with slow-motion recordings and normal-speed play. Only press feedback is speculative. Authoritative state and legal inputs take effect immediately. Never wait for a flight, sound or reveal before sending a command.

| Moment | Motion and timing | Sound or still cue |
| --- | --- | --- |
| Press / release | 60 ms down by 1 px, 90 ms return. Apply to inner artwork. | Immediate edge change. |
| Deal | 230–270 ms per back in seat order, stagger capped so the last lands by 850 ms. Group by seat on slower devices. | Soft paper brush per group, limit overlapping voices. |
| Private peek | 160–190 ms shallow hinge around the long edge. Remove private face immediately on expiry. | Dry flick, visible inspection state. |
| Draw | 200–230 ms from deck to reserved slot, fast start, gentle brake, settle once. | Single paper slide. |
| Swap / discard | 190–240 ms from actual slot to destination. Show the public discard and burst availability immediately. | Soft contact on landing. |
| Power / transfer | Mark source and target. For authorized visible endpoints use two offset back-only paths over 260 ms. | Distinct target outline and short status. |
| Burst / penalty | 140 ms contact accent at discard, 220 ms penalty back to new slot. Replace broad shockwave and seat shake. | Short muted tap. Show open, claimed or expired explicitly. |
| Turn / Call Kabbo | Shift seat marker over 140 ms. One 320 ms brass reflection for the call, then persistent final-round text. | One low knock. No repeated ticking. |
| Results / rematch | Reveal public scores in seat order within 600 ms. Show totals and available controls immediately. Clear effects on rematch. | Quiet final contact and explicit winner or tie. |

- Prefer existing public event or opportunity IDs over inferring action identity from rank, suit or deck count alone. Audit what the viewer actually receives. If the origin is ambiguous, accent the destination only. Never add hidden state to make an animation possible.
- Batch geometry reads before writes. Animate transform and opacity on pointer-transparent, aria-hidden artwork. Keep real buttons stationary. Cancel obsolete effects on a newer event, resize, hidden tab, reconnect or unmount. Resume from the latest projection, with no replay.
- All eligible burst cards receive identical treatment. No matching-rank hint in visual styling, DOM, audio or accessibility text. Test two simultaneous clients, stale taps and a reveal expiring mid-flight.
- Reduced motion uses instant placement and static markers. Support OS and in-game preferences. Keep persistent mute independent. Use the existing gesture-unlocked audio bus, short envelopes and no background loop. Test silent play first.

## 5 • Carry the look through the room

- **Home** — Keep the playable four-card fan. Replace the deep extrusion with a single letterpress edge and bespoke K. Remove drifting motes. Keep create, bots and join easy to find with the keyboard open.
- **Lobby** — Echo seat positions and avatars from the table. Make invite code, copied feedback, ready state and host start conditions obvious. Reserve space for long names and returning players.
- **Rules and settings** — Show actual cards at phone size in short examples. Explain direct burst taps, late penalties and private peeks. Restore focus on close. Keep sound and motion reachable.
- **Live interruptions** — Preserve the table during reconnection. Make unavailable commands visibly inactive and show the reason. Keep server clocks accurate. Reconcile to current state on return.
- **Results** — Use a restrained score slip with aligned totals, penalties, ties and a clear rematch path. Reuse the lobby's readiness language.

## 6 • Release checks and order of work

| Change set | Evidence required before moving on |
| --- | --- |
| A. Baseline and layout | Reproducible six-seat states, bounds tests, production size report and corrected phone/desktop captures. |
| B. Table art | One complete still table, simplified backs, final faces, contrast and first-read checks. |
| C. Motion and audio | Playable deal-to-burst slice, normal and reduced recordings, mute, privacy and reconnect checks. Expand to remaining events once this passes. |
| D. Remaining screens | Home through rematch captured with keyboard, touch, long names and errors. |
| E. Release | Production traces, physical phone results, reviewed visual diffs and all regression checks green. |

Run npm run build, npm test and npm run e2e. Extend layout, taps, m7-visual, a11y-smoke, privacy, reconnect, bots and multiplayer coverage. Review Chromium and WebKit diffs before replacing any baselines. Exercise 2–6 seats at 320 × 568, 360 × 640, 390 × 844, 430 × 932, 844 × 390, 768 × 1024, 1280 × 800 and 1440 × 900. Include touch-only operation, keyboard focus, VoiceOver and TalkBack. Test a low-end Android, midrange Android and iPhone Safari on physical devices. Record model, browser, refresh rate, battery saver and network profile.

Keep presentation changes separate from rules and transport. Each change set should be independently revertible. A failed performance gate sends the expensive effect back for simplification. A privacy, timing or hit-target failure blocks release.
