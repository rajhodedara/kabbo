# Kabbo M1–M6 Remediation Report (Second Pass)

- **Branch:** `m6-remediation`
- **Audited Baseline SHA:** `e1d6f89dc06e8f8896ba2a3880341f524a2ec484`
- **Milestone 7 Status:** Suspended (not started)

## 1. Finding-by-Finding Disposition (H1–H9, M1–M8, L1–L2)

| ID | Status | Summary of Remediation & Evidence |
| --- | --- | --- |
| H1 | **Resolved** | `server/src/domain/{turns,transfer,lifecycle,kabboEngine}.ts`: `endMatch` centralized; `advanceTurn` and `forceTimeoutDrawAndDiscard` hold `FINAL_BURST_WAIT` when `pendingTransfer !== null`; `settleTransferTimeout` and `handleTransferCard` delegate finalization to `finalizeIfFinalBurstSettled` (called after `abandonPlayers` settles endpoints). Verified in `tests/unit/r1-regressions.test.ts` (1A/1B) and `tests/unit/transfer.test.ts`. |
| H2 | **Resolved** | Enforced mutually exclusive turn substates and `pendingTransfer` guards across all conflicting verbs; preserved in `r1-regressions.test.ts`. |
| H3 | **Resolved** | `client/src/net/session.ts` gates `isConnected()` on `bound`, tracks `liveMatchId`, and validates `ack.matchId` against `submittingMatchId` (or `+1` for accepted `START_MATCH`). |
| H4 | **Resolved** | `server/src/domain/lifecycle.ts` starts 90s grace on `ENDED` disconnects (`!connected && !p.abandoned`); `tests/integration/cleanup.test.ts` verifies `89,999` vs `90,000` ms bind denial and token revocation. |
| H5 | **Resolved** | `server/src/domain/kabboEngine.ts` resets `ready: false` at deal (`START_MATCH`). Verified in `tests/integration/rematch.test.ts` (opt-in alone rejected with `MIN_PLAYERS_REQUIRED`) and `tests/e2e/r3-multiplayer.spec.ts`. |
| H6 | **Resolved** | `server/src/adapters/socketGateway.ts` adds `clock_sync` and `resync`; `client/src/App.tsx` computes conservative `offsetUpperMs`/`offsetLowerMs` via `performance.now()`, hides on disconnect/background/clock uncertainty, resyncs on foreground, and schedules exact expiry timers. Verified in `tests/e2e/privacy.spec.ts` (3,600ms delayed WS frame). |
| H7 | **Resolved** | `server/src/domain/lifecycle.ts` uses `forceDiscardPendingDraw` / `forceTimeoutDrawAndDiscard` (bypassing player lock) on active departure, removes lobby fallback host promotion when all seats are disconnected, and clears `pendingDraw`/`pendingPower`/`activeInspections`/`peekDeadlineMs` on terminal forfeit. |
| H8 | **Resolved** | `server/src/application/{roomController,roomManager}.ts` and `server/src/adapters/validation.ts`: `ENDED` idle TTL defaults to 15 min, active play cancels idle timer, `ENDED` grace extends idle timer, `dispose()` and `commitTransition` clear per-seat/map state, `SlidingWindowLimiter` prunes inactive keys, and `expireDueReservations` frees capacity on time. |
| H9 | **Resolved** | Tracked `package-lock.json` synchronized and clean install verified. |
| M1 | **Resolved** | `server/src/domain/kabboEngine.ts` raises `settleDeadlines` guard to `100_000` (260+ turns). `server/src/application/roomController.ts` stamps monotonic ingress time once, settles due deadlines before duplicate/match/seq checks, and validates wake `wakeGeneration` and `matchId` inside the queue. |
| M2 | **Resolved** | Atomic `enqueueJoin` admission and reservation expiry verified in `tests/integration/lobby.test.ts` and `tests/integration/cleanup.test.ts`. |
| M3 | **Resolved** | `server/src/adapters/socketGateway.ts` checks `peekDuplicate` before `actionLimiter` so exact retries bypass rate limiting. |
| M4 | **Resolved** | `server/src/adapters/validation.ts` (`isOriginAllowed`), `httpRoutes.ts`, and `socketGateway.ts` (`httpServer.prependListener('upgrade', ...)` + `allowRequest`) enforce safe same-origin/dev defaults when unconfigured and reject literal `"null"` and foreign polling->WS upgrades (`tests/integration/wire.test.ts`). |
| M5 | **Resolved** | `client/src/components/{PlayerHand,GameTable}.tsx` and `App.tsx` bind `gestureScopeKey` + `slotIndex` at pointerdown and enable `claimedVacancy` targeting during `CLAIMED_OPEN` transfers (`tests/e2e/taps.spec.ts`). |
| M6 | **Resolved** | `server/src/application/roomController.ts` isolates queue errors without rethrowing `ROOM_CORRUPTED` into an unhandled promise, clears room state, and notifies `RoomManager.disposeRoom`. Verified in isolated Node child process (`tests/unit/r2-regressions.test.ts` 2B). |
| M7 | **Resolved** | Strengthened assertions across `r1-regressions.test.ts`, `r2-regressions.test.ts`, `transfer.test.ts`, `lifecycle.test.ts`, `exhaustion.test.ts`, `cleanup.test.ts`, `ownership.test.ts`, `lobby.test.ts`, `rematch.test.ts`, `wire.test.ts`, `race.test.ts`, `taps.spec.ts`, `privacy.spec.ts`, `first-match.spec.ts`, and `r3-multiplayer.spec.ts`. |
| M8 | **Tracked (Dev-Only)** | `npm audit --omit=dev` exits `0` (0 vulnerabilities). `npm audit` exits `1` due to dev-only `@vitest/mocker` / `tinypool` (Vitest 5.1.2 major upgrade not forced). |
| L1 | **Resolved** | `server/src/index.ts` and `socketGateway.ts` use typed `ProjectedGameState` and `PublicEvent[]`; `wire.test.ts` recursively allowlists all nested keys and events with a negative control. |
| L2 | **Partially Resolved** | Centralized `endMatch`, `forceDiscardPendingDraw`, `forceTimeoutDrawAndDiscard`, and `finalizeIfFinalBurstSettled`; remaining `shuffleDeck` recycling blocks in `turns.ts` and `bursts.ts` preserved without architecture rewrite. |

## 2. Verification Results

- `npm.cmd run typecheck`: **Pass** (exit 0)
- `npm.cmd run build`: **Pass** (exit 0, 65 modules, `dist/assets/index-BAYtlnRs.js` 288.17 kB)
- `npm.cmd run test`: **Pass** (19 files, 86 tests passed, 9.97s)
- `npm.cmd audit --omit=dev --json`: **Pass** (exit 0, 0 vulnerabilities)
- `npm.cmd audit --json`: Exit 1 (3 dev-only Vitest/Tinypool entries)
- Chromium E2E (`evidence/cr-full-2`): **19/19 Pass** (1.7m), plus re-verified `taps.spec.ts` + `first-match.spec.ts` (`evidence/cr-taps`, **4/4 Pass**, 52.8s)
- Windows WebKit E2E:
  - Focused 6-test run (`evidence/wk-focus`, `--trace=off`): **6/6 Pass** (1.4m)
  - Full WebKit run (`evidence/wk-full`, `--trace=retain-on-failure`): **13/19 Pass** (3.0m) — `first-match.spec.ts` (pre-timeout fix) hit 30s default budget; `taps.spec.ts` (pre-`routeWebSocket` order fix) failed at line 58; `privacy.spec.ts` and `r3-multiplayer.spec.ts` crashed (`Target page, context or browser has been closed`) on host C: drive with ~31.8 MB free space.

## 3. Gate Status

**M6 remains blocked** on repeatable full Windows WebKit E2E verification (`wk-full` did not pass 19/19 under host C: drive low-disk conditions). Do not begin Milestone 7.

## 4. Follow-up fixes and verification

- An unclaimed discard created by a departure no longer allows a second burst to replace an existing gift. Late attempts on a claimed discard retain their existing behavior.
- An exhausted automatic draw during departure defers scoring until the departure is applied. The regression checks the sole survivor's forfeit win and excludes the departing player.
- Admission returns `ROOM_NOT_FOUND` if expiring the last reservation disposes the room during the join. A separate regression keeps a bound host and checks that expiring a guest reservation frees capacity.
- The client drops acknowledgments from previous matches and connections and bounds the wait for a reply. Pointer gestures carry the current binding generation. The gateway handles disconnect during bind, and snapshots and clock synchronization share the server clock.
- Browser scenarios observe server-driven inspection expiry and turn handoff on their full gameplay paths. The delayed-inspection case verifies the grant reached the relay and records even a brief DOM insertion. Screenshots go to Playwright output directories.
- The three new gameplay and admission regressions failed before their fixes. The production build passed, all 92 Vitest tests passed, and the production dependency audit reported zero advisories. The first local WebKit run passed 17 of 19 tests and retained its failure traces under `evidence/wk-codex-baseline`.
