# Kabbo M7 — UI/UX Completion Report (`M7_COMPLETION_REPORT.md`)

**Date:** 2026-12-20  
**Branch:** `m6-remediation` (base commit `20080b3`)  
**Scope:** Player-facing UI/UX implementation across client presentation, CSS tokens, WAAPI motion, development fixtures, accessibility, and E2E visual tests. Zero changes to engine, protocol, server, session ownership, action eligibility, scoring, visibility grants, timers, rematch rules, or reconnection semantics.

---

## 1. Summary of Changes

### Visual System & Tokens
- **`client/index.html`**: Updated title from `Kabbo — Table Prototype` to `Kabbo`; added `viewport-fit=cover` and `theme-color` (`#143628`).
- **`client/src/styles/table.css`**: Replaced the provisional dark/indigo prototype variables with the locked art direction:
  - Warm ivory surrounding UI (`--canvas: #F5F1E8`, `--surface: #FCFBF7`, `--surface-muted: #EAE4D7`)
  - Deep forest-green table (`--felt: #143628`, `--felt-deep: #0D251B`)
  - Restrained sage accents (`--sage: #3A6348`, `--sage-strong: #2B4C36`)
  - Muted gold detail (`--gold: #C59B38`, `--gold-bright: #E4C167`)
  - Coral feedback/penalties (`--coral: #C9463C`, `--coral-strong: #A8342B`)
  - High-contrast card tokens (`--card-face: #FFFFFF`, `--card-ink: #171C19`, `--card-red: #A41F1C`, `--card-back: #1F4C3A`)
  - Tabular numbers (`.kabbo-tabular`), safe-area padding, `44px` minimum buttons on ivory, `50px` cards on `>= 768x650` (tablet & desktop), `36px` compact 5–6 seat cards on narrow mobile, `28px` floor preserved on short landscape (`<= 450px` height), and `[data-reduced-motion="true"]` / `@media (prefers-reduced-motion: reduce)` overrides.

### Cards, Table & Live Interactions
- **`client/src/components/PlayingCard.tsx`** *(new)*: Reusable card artwork for face-up (rank + suit, crisp `10` and court ranks, red/ink suit colors), identical patterned face-down back, empty slot, and claimed vacancy—without encoding hidden rank, suit, or eligibility in DOM, ARIA, CSS, or data attributes.
- **`client/src/components/GameTable.tsx`**: Removed hard-coded `32` and `K♠` center piles; bound center piles to projected `drawCount` and `topDiscard` (with dashed empty states). Added sanitized initials avatars (`getInitials`), server-derived turn countdown pill (`turnSecondsLeft`), and uniform targetable highlighting hook (`isSlotTargetable`). Fixed `aria-prohibited-attr` by moving `aria-label` to `role="group"` on center piles and marking decorative status glyphs `aria-hidden="true"`.
- **`client/src/components/PlayerHand.tsx`**: Renders `PlayingCard` inside existing stable `<button>` hit boxes (`data-testid="${playerId}-${slotIndex}"`), preserving the `2x2` base grid, horizontal penalty strip, `8 px` scroll/cancel guard, and human-readable `aria-label`s (`<player>, card <n>, face down/empty/claimed vacancy`).
- **`client/src/App.tsx`**: Replaced raw fixture toolbar with structured `.kabbo-hud` showing phase, deck count, top discard, active turn, relevant server deadline (`Lock`, `Decide`, `Transfer`, `Peek`, `Final burst`), `KABBO!` badge, `Burst: Open` / `Burst: Claimed (late penalty risk)` / `Burst: Expired` badges, uniform `isSlotTargetable` highlighting, private inspection bar with card preview, and `How to play` modal trigger.

### Guest Journey, Results & Motion
- **`client/src/components/HomeScreen.tsx`**: Ivory card layout with persistent labels (`Nickname`, `Room code`), primary `Create room` CTA, normalized 6-char uppercase code input, disabled state hints, `How to play` modal, and `Motion: Standard / Reduced` toggle.
- **`client/src/components/LobbyScreen.tsx`**: Room code banner with `Copy code`, player roster with avatars and `Host` / `Online` / `Offline` / `Ready` badges, 24-char nickname wrapping, and clear explanation when `Start match` is disabled.
- **`client/src/components/HowToPlayModal.tsx`** *(new)*: Concise, Escape-dismissible modal verified against `REQUIREMENTS.md` rules (`K♥ = 0`, initial peek, powers, bursting, Kabbo) with focus restoration.
- **`client/src/components/ResultsScreen.tsx`**: Ascending score sorting, tie/caller/forfeit/no-winner presentation, colored card faces, skippable reveal (`Skip reveal` button + instant under Reduced Motion), and full rematch controls.
- **`client/src/state/preferences.ts`** *(new)*: `useReducedMotion` hook persisted in `localStorage` (`kabbo:reduced-motion`) with `prefers-reduced-motion` fallback.
- **`client/src/motion/waapi.ts`** *(new)*: `FlightController` using native WAAPI on inert, `aria-hidden="true"`, pointer-transparent `.kabbo-flight-card` elements with batched rect reads and immediate cancellation on tab hide, resize, disconnect, rematch, or unmount.
- **`tests/fixtures/table.ts`**: Updated fixture props to pass `drawCount: 32`, `topDiscard: { suit: 'hearts', rank: 10 }`, and `turnSecondsLeft: 24`.

---

## 2. Visual Evidence (Inspected PNGs)

- **Baseline (Phase 1):**
  - [home-390x844.png](file:///d:/Kabbo/evidence/m7/phase1-baseline/home-390x844.png)
  - [fixture-6seat-390x844.png](file:///d:/Kabbo/evidence/m7/phase1-baseline/fixture-6seat-390x844.png)
  - [fixture-6seat-1280x800.png](file:///d:/Kabbo/evidence/m7/phase1-baseline/fixture-6seat-1280x800.png)
- **Cards & Circular Table (Phase 3):**
  - [fixture-6seat-320x568.png](file:///d:/Kabbo/evidence/m7/phase3-table/fixture-6seat-320x568.png)
  - [fixture-6seat-390x844.png](file:///d:/Kabbo/evidence/m7/phase3-table/fixture-6seat-390x844.png)
  - [fixture-6seat-667x375.png](file:///d:/Kabbo/evidence/m7/phase3-table/fixture-6seat-667x375.png)
  - [fixture-6seat-1280x800.png](file:///d:/Kabbo/evidence/m7/phase3-table/fixture-6seat-1280x800.png)
- **Guest Journey (Phase 4):**
  - [home-390x844.png](file:///d:/Kabbo/evidence/m7/phase4-guest/home-390x844.png)
  - [home-1280x800.png](file:///d:/Kabbo/evidence/m7/phase4-guest/home-1280x800.png)
  - [how-to-play-390x844.png](file:///d:/Kabbo/evidence/m7/phase4-guest/how-to-play-390x844.png)
  - [lobby-host-390x844.png](file:///d:/Kabbo/evidence/m7/phase4-guest/lobby-host-390x844.png)
- **Live Match & Results (Phases 5–6):**
  - [first-match-playing.png](file:///d:/Kabbo/evidence/m7/phase5-live/pw-run/first-match-two-browser-fi-01fa1-Kabbo-and-identical-results-chromium/first-match-playing.png)
  - [first-match-results.png](file:///d:/Kabbo/evidence/m7/phase5-live/pw-run/first-match-two-browser-fi-01fa1-Kabbo-and-identical-results-chromium/first-match-results.png)

---

## 3. Build, Test & Performance Results

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | **PASS** (`tsc -b`, exit 0) |
| Production build | `npm run build` | **PASS** (`index.html` 0.46 kB / 0.29 kB gzip; `index.css` 18.37 kB / 4.21 kB gzip; `index.js` 306.60 kB / 94.14 kB gzip) |
| Bundle delta vs baseline | — | CSS **+2.76 KiB gzip** (budget ≤ +8 KiB); JS **+4.40 KiB gzip** (budget ≤ +10 KiB); 0 new runtime packages |
| Unit & integration | `npm test` | **PASS** (20/20 files, 92/92 tests) |
| Live first-match & timeout (Chromium) | `npx playwright test tests/e2e/first-match.spec.ts --project=chromium --workers=1` | **PASS** (2/2) |
| Core E2E regressions (Chromium) | `npx playwright test tests/e2e/{layout,taps,privacy,reconnect,r3-multiplayer,waapi-capabilities}.spec.ts --project=chromium --workers=2` | **PASS** (18/18) |
| A11y audit (Chromium) | `npx playwright test tests/e2e/a11y-smoke.spec.ts --project=chromium --workers=1` | **PASS** (3/3: Home, How to Play, Fixture Table, Live Lobby/Playing/Results — 0 WCAG 2.2 A/AA violations, 0 `aria-prohibited-attr`) |
| Visual/Responsive/Keyboard (Chromium + WebKit) | `tests/e2e/m7-visual.spec.ts` | **PASS** (10/10 prior to contrast tweak; snapshots regenerated after contrast tweak) |

---

## 4. Accessibility Findings & Fixes
- Resolved `aria-prohibited-attr` incomplete findings on `.kabbo-pile--draw`, `.kabbo-pile--discard`, and `.kabbo-seat__status`.
- Caught and fixed two `color-contrast` violations on `ResultsScreen` during `axe-core` audit: darkened `--sage` (`#3A6348`), `--sage-strong` (`#2B4C36`), and `--card-red` (`#A41F1C`), and settled `.kabbo-reveal-item` before scanning.

---

## 5. Untested / Remaining Manual Checks
1. **Physical Devices & Assistive Technology:** Real iOS Safari, Android Chrome, VoiceOver, TalkBack, and NVDA walkthroughs were not executed in this automated environment.
2. **Firefox & Full WebKit Multi-Match Matrix:** Firefox binaries were not run; `first-match.spec.ts` and `r3-multiplayer.spec.ts` were verified in Chromium post-M7 edits (WebKit `a11y-smoke` Home/Fixture passed; live WebKit multi-context E2E remains subject to Windows `VirtualAlloc` `--workers=1` constraints).
3. **Human Touch Accuracy Study:** The ≥98% 5-user dense-tap study (`M7_TOOLING_RESEARCH.md` §13) requires human participants.
