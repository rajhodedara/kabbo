# Kabbo M1–M6 Remediation Handoff Report for Astra

- **Repository:** `d:\Kabbo`
- **Branch:** `m6-remediation`
- **Audited Baseline HEAD SHA:** `e1d6f89dc06e8f8896ba2a3880341f524a2ec484`
- **Working Tree State:** All remediation edits are currently uncommitted in the working tree on top of `e1d6f89dc06e8f8896ba2a3880341f524a2ec484`. Existing audit inputs (`AUDIT_REPORT.md`, `FINAL_AUDIT_REPORT.md`, `FINAL_VERIFICATION_REPORT.md`) and pre-existing screenshot files under `docs/m1/` and `docs/m3/` were preserved.
- **Milestone 7 Status:** **Suspended** (not started).
- **Gate Decision:** **M6 remains blocked** — all unit/integration suites (`86/86`) and Chromium E2E (`19/19`) pass, but the full Windows WebKit E2E suite (`evidence/wk-full`, `13/19`) has not yet completed a clean `19/19` pass due to `first-match.spec.ts` / `taps.spec.ts` test fixes applied after `wk-full` and host `C:` drive low disk space (~31.8 MB free) causing WebKit browser context crashes.

---

## 1. Environment & Tooling

- **OS:** Windows
- **Node.js / npm:** Node `26.13.0`, npm `11.20.0` (invoked via `npm.cmd`)
- **Test / Build Stack:** Vitest `3.2.7`, Vite `6.4.6`, Playwright `1.66.0` (Chromium `1259`, WebKit `2405`)
- **Production Timers:** Unchanged (`peekDurationMs: 15000`, `inspectionDurationMs: 3000`, `turnDurationMs: 30000`, `disconnectedTurnDurationMs: 10000`, `postActionDurationMs: 3000`, `preDrawLockDurationMs: 1500`, `transferDurationMs: 10000`, `finalBurstDurationMs: 3000`, `reconnectGraceDurationMs: 90000`). No test seed, clock endpoint, or debug action was added to shipped client or server bundles.

---

## 2. Modified Files Inventory

### Production Server & Client (`16` files)
- `server/src/domain/kabboEngine.ts` — Raised `settleDeadlines` guard to `100_000` (260+ turns); reset `ready: false` at `START_MATCH`; delegated `FINAL_BURST_WAIT` completion to `endMatch`.
- `server/src/domain/turns.ts` — Added centralized `endMatch`, `forceDiscardPendingDraw`, and `forceTimeoutDrawAndDiscard`; preserved `FINAL_BURST_WAIT` when `pendingTransfer !== null`.
- `server/src/domain/transfer.ts` — Delegated finalization from `settleTransferTimeout` and `handleTransferCard` to `finalizeIfFinalBurstSettled` (via `endMatch`).
- `server/src/domain/lifecycle.ts` — Settled departing endpoint obligations via `forceDiscardPendingDraw` / `forceTimeoutDrawAndDiscard` (bypassing player draw lock); started 90s grace on `ENDED` disconnects (`!connected && !p.abandoned`); removed offline-host fallback promotion in `LOBBY`; cleared `pendingDraw`, `pendingPower`, `activeInspections`, `peekDeadlineMs`, and `preDrawLockUntilMs` on terminal forfeit/no-winner.
- `server/src/application/roomController.ts` — Added monotonic `stampNow()` ingress timestamping; settled due deadlines before duplicate/match/sequence checks; validated `wakeGeneration` and `matchId` inside `enqueueWake`; cleared per-seat maps on departure and `dispose()`; isolated `handleQueueError` without rethrowing an unhandled `ROOM_CORRUPTED` promise; added `expireDueReservations` and `onBindCommitted` / `onCorrupted` hooks.
- `server/src/application/roomManager.ts` — Set `DEFAULT_ENDED_TTL_MS` to 15 min; cancelled idle timer during active play; extended `ENDED` idle timer past active grace deadlines; wired `onBindCommitted` and `onCorrupted` -> `disposeRoom`.
- `server/src/adapters/validation.ts` — Added `isOriginAllowed` (safe same-origin + localhost dev defaults, rejects literal `"null"`) and `SlidingWindowLimiter.prune()`.
- `server/src/adapters/httpRoutes.ts` — Enforced `isOriginAllowed` on all HTTP routes.
- `server/src/adapters/socketGateway.ts` — Enforced `isOriginAllowed` in `allowRequest` and `httpServer.prependListener('upgrade', ...)` (covering polling-to-WebSocket upgrades); checked `peekDuplicate` before `actionLimiter`; installed `socketsByPlayer` only via `bindCommitted`; added `clock_sync` and `resync` handlers; typed `emitState` / `resync` with `ProjectedGameState` and `PublicEvent[]`.
- `server/src/index.ts` — Wired `bindCommittedFn` and typed `ProjectedGameState` / `PublicEvent[]` callbacks.
- `client/src/net/session.ts` — Gated `isConnected()` on `bound`; tracked `liveMatchId`; validated `ack.matchId` against `submittingMatchId` (or `+1` for accepted `START_MATCH`); added `syncClock()` and `resync()`.
- `client/src/App.tsx` — Implemented conservative `offsetUpperMs`/`offsetLowerMs` clock bounds via `performance.now()`, hid inspections/pending draw on disconnect/background/clock uncertainty, triggered `resync()` on foreground return, scheduled exact `setTimeout` inspection expiry, and passed `gestureScopeKey` and `claimedVacancy` to `GameTable`.
- `client/src/components/GameTable.tsx` — Forwarded `gestureScopeKey` and `claimedVacancy` props to `PlayerHand`.
- `client/src/components/PlayerHand.tsx` — Bound `gestureScopeKey` and `slotIndex` at `onPointerDown` (cancelling stale releases on scope/slot change or `onPointerCancel`), and enabled `claimedVacancySlotIndex` targeting during `CLAIMED_OPEN` transfers.

### Tests & Evidence (`15` test files + screenshots)
- Unit: `tests/unit/r1-regressions.test.ts`, `tests/unit/r2-regressions.test.ts`, `tests/unit/transfer.test.ts`, `tests/unit/lifecycle.test.ts`, `tests/unit/exhaustion.test.ts`
- Integration: `tests/integration/cleanup.test.ts`, `tests/integration/lobby.test.ts`, `tests/integration/ownership.test.ts`, `tests/integration/race.test.ts`, `tests/integration/rematch.test.ts`, `tests/integration/wire.test.ts`
- E2E: `tests/e2e/first-match.spec.ts`, `tests/e2e/privacy.spec.ts`, `tests/e2e/r3-multiplayer.spec.ts`, `tests/e2e/taps.spec.ts`

---

## 3. Finding-by-Finding Mapping (H1–H9, M1–M8, L1–L2)

| ID | Baseline (`e1d6f89`) | Candidate Status | Regression / Evidence |
| --- | --- | --- | --- |
| H1 | Premature `ENDED` & stale scores on C leaving at 2000ms during A→B gift; forfeiting A could win at 3500ms | **Resolved** | `r1-regressions.test.ts` (1A, 1B — 5/5 failed on baseline, pass after fix); `transfer.test.ts` |
| H2 | Resolved | **Resolved** | `r1-regressions.test.ts` (mutually exclusive substates & transfer conflict guards) |
| H3 | Client `isConnected` enabled pre-bind; ack match not checked | **Resolved** | `session.ts` bound gate + `submittingMatchId` check; `r2-regressions.test.ts` |
| H4 | Disconnect in `ENDED` created no 90s grace | **Resolved** | `cleanup.test.ts` (`ENDED` grace `89,999` pass vs `90,000` denied & token revoked) |
| H5 | `ready` carried across deal (`START_MATCH`) | **Resolved** | `rematch.test.ts` (opt-in alone rejected `MIN_PLAYERS_REQUIRED`); `r3-multiplayer.spec.ts` |
| H6 | 3,600ms delayed WS frame showed expired face in DOM | **Resolved** | `privacy.spec.ts` (3,600ms delayed WS frame test passes in Chromium & focused WebKit) |
| H7 | C leaving during lock bypassed draw/discard; `ENDED` kept `pendingDraw`/`activeInspections`; lobby promoted offline host | **Resolved** | `r1-regressions.test.ts` (1A/1C), `lifecycle.test.ts` (King target leave, exhaustion auto-draw), `cleanup.test.ts` (deferred lobby host election) |
| H8 | `ENDED` idle TTL 5m; active play evicted on 80ms TTL; retained maps & limiter keys | **Resolved** | `cleanup.test.ts` (`80ms` idleTtl preserves active play past `160ms`; `SlidingWindowLimiter.prune`; `expireDueReservations`) |
| H9 | Resolved | **Resolved** | Tracked `package-lock.json` |
| M1 | 256-step cap stopped at turn 257; cached retry at expiry emitted nothing | **Resolved** | `r2-regressions.test.ts` (2A: 260 turns to `7,800,000ms` & cached retry at expiry publishes due state — failed on baseline, passes after fix) |
| M2 | Atomic admission; unused reservation expiry | **Resolved** | `lobby.test.ts` (paired `start`/`join` outcomes), `cleanup.test.ts` |
| M3 | Rate limiter preceded `peekDuplicate` in `socketGateway.ts` | **Resolved** | `socketGateway.ts:86` checks `peekDuplicate` before `actionLimiter` |
| M4 | Unconfigured startup accepted foreign & `"null"` origins; no polling→WS upgrade test | **Resolved** | `wire.test.ts` (`5: enforces default same-origin policy...` tests HTTP, polling, direct WS, and raw polling→WS upgrade) |
| M5 | Stale held press emitted burst on `disc-22`; claimed vacancy disabled | **Resolved** | `PlayerHand.tsx`, `App.tsx`, `taps.spec.ts` (held press across opportunity change emits 0 `BURST_ATTEMPT` frames) |
| M6 | `handleQueueError` threw `ROOM_CORRUPTED` causing unhandled rejection & exit 1 | **Resolved** | `r2-regressions.test.ts` (2B isolated child process: failed exit 1 on baseline, passes exit 0 with `SURVIVED_MARKER` and sanitized logs after fix) |
| M7 | Weak race, wire, rematch, cleanup, taps, and ownership assertions | **Resolved** | `race.test.ts` (3-player guaranteed-match real-socket contention across forced & concurrent orders), `wire.test.ts` (recursive key allowlist + negative control), `ownership.test.ts`, `exhaustion.test.ts` |
| M8 | Dev-only Vitest/Tinypool advisories | **Tracked (Dev-Only)** | `npm audit --omit=dev --json` exits `0` (0 vulns); `npm audit --json` exits `1` (3 dev-only entries; no forced major upgrade) |
| L1 | `unknown` / `unknown[]` on final hooks | **Resolved** | Typed `ProjectedGameState` and `PublicEvent[]` in `index.ts` and `socketGateway.ts`; `wire.test.ts` |
| L2 | Duplicated end/discard/timeout helpers | **Partially Resolved** | Extracted `endMatch`, `forceDiscardPendingDraw`, `forceTimeoutDrawAndDiscard`, `finalizeIfFinalBurstSettled`; `shuffleDeck` blocks in `turns.ts`/`bursts.ts` preserved |

---

## 4. Verification Commands & Observed Results

| Command | Outcome | Details |
| --- | --- | --- |
| `npm.cmd run typecheck` | **Pass** (exit 0) | `tsc -b` clean across all workspaces |
| `npm.cmd run build` | **Pass** (exit 0) | 65 modules, `dist/assets/index-BAYtlnRs.js` 288.17 kB |
| `npm.cmd run test` | **Pass** (exit 0) | **19 files, 86/86 tests passed** in `9.97s` |
| `npm.cmd audit --omit=dev --json` | **Pass** (exit 0) | 0 production vulnerabilities |
| `npm.cmd audit --json` | **Exit 1** | 3 dev-only advisories (`@vitest/mocker`, `tinypool`) |
| `npm.cmd run e2e -- --project=chromium --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/cr-full-2` | **Pass** (exit 0) | **19/19 passed** (`1.7m`) |
| `npm.cmd run e2e -- --project=chromium --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/cr-taps tests/e2e/taps.spec.ts tests/e2e/first-match.spec.ts` | **Pass** (exit 0) | **4/4 passed** (`52.8s`) after final `taps.spec.ts` & `first-match.spec.ts` edits |
| `npm.cmd run e2e -- --project=webkit --workers=1 --retries=0 --trace=off --output=evidence/wk-focus tests/e2e/first-match.spec.ts tests/e2e/privacy.spec.ts tests/e2e/r3-multiplayer.spec.ts` | **Pass** (exit 0) | **6/6 passed** (`1.4m`) |
| `npm.cmd run e2e -- --project=webkit --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/wk-full` | **Fail** (exit 1) | **13/19 passed** (`3.0m`). `first-match.spec.ts` (pre-60s timeout) hit 30s; `taps.spec.ts` (pre-`routeWebSocket` order fix) failed at line 58; `privacy.spec.ts` and `r3-multiplayer.spec.ts` crashed (`Target page, context or browser has been closed`) on host `C:` with ~31.8 MB free. |

---

## 5. Verification Backlog Status (`docs/verification-backlog.md`)

1. **Windows WebKit teardown hang:** Bounded cleanup in E2E specs; functional assertions complete before teardown. Full WebKit `19/19` run remains blocked by host `C:` low disk space causing WebKit context crashes.
2. **M4 scenarios:** All listed scenarios (final burst expiry during pending transfer, late bursts during pending transfer, hidden-info wire audit across burst/penalty/transfer, recycling preserving physical top & `discardId`, stale requests after replacement/rematch, and repeated uncontrolled + guaranteed-match concurrent socket races) now have automated unit/integration regressions.

---

## 6. Next Action to Unblock M6 Re-Audit

1. Free disk space on `C:` (for WebKit profile/crashpad/trace temp files).
2. Run a fresh clean-archive verification and full Windows WebKit pass:
   ```powershell
   $env:CI = '1'
   npm.cmd run e2e -- --project=webkit --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/wk-final
   ```
3. Commit the reviewed remediation changes once `wk-final` passes `19/19`.
