# Kabbo M7 — UI/UX Implementation Plan (`M7_PLAN.md`)

**Branch:** `m6-remediation` (base `20080b3`)  
**Goal:** Complete the player-facing UI/UX milestone end-to-end while preserving all M1–M6 engine, protocol, server, session, and gameplay semantics.

## Locked Art Direction & Design System
- **Theme:** Modern minimalist. Warm ivory surrounding UI (`#F5F1E8` / `#FCFBF7`), deep forest-green game surface (`#143628` / `#0D251B`), restrained sage accents (`#3A6348` / `#2B4C36`), muted gold detail (`#C59B38`), coral for warnings/penalties/events (`#C9463C`).
- **Cards:** Crisp ranks (distinct `10`, `J`, `Q`, `K`, `A`), recognizable suit glyphs (`♠`, `♥`, `♦`, `♣`), refined borders, subtle elevation, strongest optical contrast. Identical face-down card backs with zero hidden rank/suit/eligibility encoding in DOM, accessible name, CSS, data attributes, or animation layer.

## Baseline Inventory (2026-12-20)
- `npm run typecheck`: **PASS**
- `npm test`: **PASS** (20 files, 92/92 tests)
- `npm run build`: **PASS** (`index.html` 0.41 kB / 0.28 kB gzip; `index.css` 4.36 kB / 1.45 kB gzip; `index.js` 288.81 kB / 89.74 kB gzip)

## Phases

### Phase 1: Audit and Establish a Visual Baseline
- [x] Verify `typecheck`, `npm test`, `npm run build` baseline metrics
- [x] Capture baseline screenshots via `agent-browser` (`/` Home, `/?fixture=1` 6-seat portrait/desktop) in `evidence/m7/phase1-baseline/`
- [x] Visually inspect baseline PNGs and record specific visual/UX defects

### Phase 2: Establish One Visual System
- [x] Extend `client/src/styles/table.css` with semantic design tokens (ivory canvas, forest-green felt, sage, muted gold, coral, typography scale, tabular-nums, spacing, radii, shadows, focus rings, hit areas, motion curves, reduced-motion overrides)
- [x] Update `client/index.html` title to `Kabbo` and configure `viewport-fit=cover` + `theme-color`
- [x] Consolidate inline styles across `HomeScreen`, `LobbyScreen`, `ResultsScreen`, and `App` into `table.css`
- [x] Fix `aria-prohibited-attr` incomplete findings on center piles and seat status indicators

### Phase 3: Finish Cards and Table Before Polishing Secondary Surfaces
- [x] Build reusable `PlayingCard` component (`client/src/components/PlayingCard.tsx`) supporting face-up, identical face-down back, empty slot, and claimed vacancy with zero hidden identity
- [x] Bind `GameTable` center piles to actual `drawCount` and `topDiscard` (including empty states) and remove hard-coded `32` and `K♠`
- [x] Upgrade `PlayerHand` to render `PlayingCard` inside existing stable `<button>` hit boxes, preserving `data-testid`, 2x2 base grid, penalty strip, 8 px scroll guard, and understandable accessible names
- [x] Upgrade seat headers in `GameTable` with initials avatar, nickname, connection/forfeit badge, active turn label, and server-derived countdown
- [x] Visually inspect Phase 3 screenshots (`320x568`, `390x844`, `667x375`, `1280x800`) and refine `You (P1)` initials + `320x568` seat width + landscape `DISCARD` label + tablet `768x1024` 50px touch targets

### Phase 4: Finish the Guest Journey
- [x] Polish `HomeScreen` (persistent visible labels, invalid code/busy/error states, narrow keyboard layout, paste/uppercase handling, clear primary Create vs Join hierarchy)
- [x] Polish `LobbyScreen` (24-char nickname wrapping, host/online/ready badges, room code copy, clear disabled Start explanation)
- [x] Add concise, accessible `HowToPlayModal` (`client/src/components/HowToPlayModal.tsx`) and `useReducedMotion` preference (`client/src/state/preferences.ts`) with Escape/focus restoration
- [x] Capture & inspect Phase 4 screenshots in `evidence/m7/phase4-guest/`

### Phase 5: Finish All Live Interactions
- [x] Redesign live HUD in `App.tsx` with active player, phase, deck/top discard, turn/mode deadlines, burst open/claimed/expired badges, transfer status, and uniform legal target highlighting
- [x] Ensure private inspection bar dismisses cleanly, never extends grants on reconnect/visibility, and never exposes private values in persistent announcements
- [x] Capture & inspect live `first-match-playing.png`

### Phase 6: Finish Results and Repeat Play
- [x] Polish `ResultsScreen`: ascending score order, tie handling, caller badge, negative scores, empty hands, `FORFEIT` and `NO_WINNER` outcomes, skippable visual reveal, and rematch controls
- [x] Capture & inspect live `first-match-results.png`

### Phase 7: Refine Motion and Feedback
- [x] Implement `client/src/motion/waapi.ts` (`FlightController`) using inert pointer-transparent generic backs, batched rect reads, and cancellation on hide/resize/rematch/unmount
- [x] Ensure Reduced Motion / Reduced Effects skips travel and settles immediately

### Phase 8: Verify, Correct, and Repeat
- [x] Run `m7-visual.spec.ts` and `a11y-smoke.spec.ts` across Chromium and WebKit (zero violations after contrast fix, deterministic snapshots)
- [x] Run existing E2E regression suite in Chromium (`first-match.spec.ts`, `layout.spec.ts`, `taps.spec.ts`, `privacy.spec.ts`, `reconnect.spec.ts`, `r3-multiplayer.spec.ts`, `waapi-capabilities.spec.ts`)
- [x] Run final `npm run typecheck`, `npm test`, `npm run build`
- [ ] Write `M7_COMPLETION_REPORT.md` and stop local test/dev daemons

## Evidence Paths
- `evidence/m7/phase1-baseline/`
- `evidence/m7/phase3-table/`
- `evidence/m7/phase4-guest/`
- `evidence/m7/phase5-live/`
