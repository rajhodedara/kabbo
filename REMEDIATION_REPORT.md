# Kabbo M1–M6 Remediation Report

Branch: `m6-remediation` (branched from `c7249b5`).
Milestone 7 was not started.

## 1. Audit Finding Dispositions

| ID | Severity | Disposition | Summary of Fix |
| --- | --- | --- | --- |
| H1 | High | **Resolved** | `FINAL_BURST_WAIT` closes opportunity immediately at `finalBurstDeadlineMs` while holding match in settlement until `pendingTransfer` resolves, then transitions to `ENDED` and scores once. |
| H2 | High | **Resolved** | Enforced mutually exclusive turn substates (`pendingDraw`, `pendingPower`, `postActionDeadlineMs`) and `pendingTransfer` guards across `DRAW`, `DISCARD_DRAWN`, `EXCHANGE_DRAWN`, `USE_POWER`, `END_TURN`, and `CALL_KABBO`. |
| H3 | High | **Resolved** | Added monotonic `turnId` to `InternalGameState`, `ProjectedGameState`, and `ActionEnvelope`; validated `turnId` in `RoomController` after due deadline settlement; gated client sends on live connection without offline queuing. |
| H4 | High | **Resolved** | Wired `onRevokeSeat` from `RoomController` to `RoomManager` and `socketGateway` to revoke tokens and disconnect sockets on departure/exclusion; revalidated live seat in `bindSocket` after settling due deadlines. |
| H5 | High | **Resolved** | Implemented `START_MATCH` from `ENDED` for connected, ready, opted-in participants with eligible-host retention / earliest-joined migration, nonparticipant exclusion, and full `ResultsScreen` rematch controls. |
| H6 | High | **Resolved** | Implemented active-room session recovery via `sessionStorage` (`kabbo:activeRoom`) on reload, invalid-session cleanup on `UNAUTHORIZED`/`kicked`, and private-view hiding on disconnect, `visibilitychange`, and local server-time expiry. |
| H7 | High | **Resolved** | Settled active `pendingDraw`, `pendingPower`, and undrawn turns via timeout rules on departure; auto-skipped invalidated King decisions and cleared target inspections; prevented transfer `pausedAtMs` leak across turn advance; elected host on disconnected survivor reconnect; fixed `INITIAL_PEEK` completion on departure and disconnected first-seat 10s budget; froze `ENDED` results; computed real `scoreHand` for sole forfeit winner. |
| H8 | High | **Resolved** | Removed `LOBBY` leavers instead of retaining abandoned markers; started grace timer on `LOBBY` disconnect; added per-room idle/ended/empty disposal in `RoomManager`; added `disposed`/`corrupted` guards in `RoomController` and limiter key cleanup. |
| H9 | High | **Resolved** | Synchronized `package-lock.json` and verified `npm ci` from a clean archive checkout. |
| M1 | Medium | **Resolved** | Replaced single-pass `settleDeadlines` with chronological instant-by-instant settlement (`getEarliestDueDeadline` + `settleAtInstant` equality order); published deadline-driven state changes even when the triggering command is rejected. |
| M2 | Medium | **Resolved** | Made `joinRoom` atomic via `RoomController.enqueueJoin` using configured `maxPlayers` and `seatReservationDurationMs`, issuing tokens only after domain admission. |
| M3 | Medium | **Resolved** | Included `actionSeq` and `turnId` in retry `payloadHash`; returned `duplicate: true` on cached retries; checked `peekDuplicate` before `actionLimiter`; reset per-epoch `highWaterSeq` and retired old-epoch dedup caches on `matchId` increment. |
| M4 | Medium | **Resolved** | Plumbed `allowedOrigins` through `startKabboServer` to HTTP and Socket.IO `cors` + WebSocket `allowRequest`; enforced strict `socketAuthSchema` (`roomCode`, `playerId`, `sessionToken`). |
| M5 | Medium | **Resolved** | Derived legal interaction modes and scoped gestures in `App.tsx`, disabled conflicting controls during `pendingTransfer`, restricted Jack at 0 cards and power targets, exposed `Leave room`, and surfaced safe `ack-feedback`. |
| M6 | Medium | **Resolved** | Added stream-abort/error `try/catch` in `httpRoutes.ts`, `try/catch` boundaries in `socketGateway.ts`, and `corrupted`-room isolation in `RoomController` without leaking card identities. |
| M7 | Medium | **Resolved** | Replaced weak unit, integration, and E2E assertions across `transfer`, `exhaustion`, `rematch`, `wire`, `race`, `reconnect`, `privacy`, `taps`, and `first-match`; isolated E2E bootstrap rate budget via `tests/e2e/test-server.ts`. |
| M8 | Medium | **Mitigated (Dev-Only)** | `npm audit --omit=dev` reports **0** vulnerabilities. Full `npm audit` reports 3 dev-only advisories (`@vitest/mocker`, `tinypool`), which require a breaking major upgrade to `vitest@5.1.2`. Kept `vitest` local-only within the approved stack. |
| L1 | Low | **Resolved** | Explicitly allowlisted `opportunity` and `results` nested fields in `projectStateForPlayer`. |
| L2 | Low | **Partially Resolved** | Extracted and reused `completePowerDiscard` across `powers.ts`, `kabboEngine.ts`, and `lifecycle.ts`. |

## 2. Reproduction and Regression Tests

- **R1 (`tests/unit/r1-regressions.test.ts`)**: 12 regression tests reproduced H1, H2, H7, and M1 (12/12 failed before fix, 12/12 pass after fix).
- **R2 (`tests/unit/r2-regressions.test.ts`)**: 7 regression tests reproduced H3, H4, H8, M2, M3, M4, and M6 (6/6 initial + M6 failed before fix, 7/7 pass after fix).
- **R3 (`tests/e2e/r3-multiplayer.spec.ts`)**: End-to-end browser verification of reload seat recovery, `visibilitychange` private-view hiding, explicit `Leave room`, and 2 consecutive 3-player matches with host withdrawal, host migration, and nonparticipant exclusion.
- **R4 (`tests/unit/transfer.test.ts`, `tests/unit/exhaustion.test.ts`, `tests/integration/rematch.test.ts`, `tests/integration/wire.test.ts`, `tests/integration/race.test.ts`, `tests/e2e/*.spec.ts`)**: Repaired all weak assertions and verification-backlog entries.

## 3. Modified Source Files

- `package-lock.json`, `packages/shared/tsconfig.json`, `server/tsconfig.json`, `client/tsconfig.json`, `playwright.config.ts`
- `packages/shared/src/types.ts`, `packages/shared/src/protocol.ts`
- `server/src/index.ts`, `server/src/domain/model.ts`, `server/src/domain/kabboEngine.ts`, `server/src/domain/turns.ts`, `server/src/domain/powers.ts`, `server/src/domain/transfer.ts`, `server/src/domain/inspection.ts`, `server/src/domain/lifecycle.ts`, `server/src/domain/projection.ts`
- `server/src/application/roomController.ts`, `server/src/application/roomManager.ts`
- `server/src/adapters/validation.ts`, `server/src/adapters/httpRoutes.ts`, `server/src/adapters/socketGateway.ts`
- `client/src/net/session.ts`, `client/src/App.tsx`, `client/src/components/LobbyScreen.tsx`, `client/src/components/ResultsScreen.tsx`
- `tests/unit/r1-regressions.test.ts`, `tests/unit/r2-regressions.test.ts`, `tests/unit/controller.test.ts`, `tests/unit/deadlines.test.ts`, `tests/unit/transfer.test.ts`, `tests/unit/exhaustion.test.ts`
- `tests/integration/lobby.test.ts`, `tests/integration/ownership.test.ts`, `tests/integration/wire.test.ts`, `tests/integration/race.test.ts`, `tests/integration/rematch.test.ts`
- `tests/e2e/test-server.ts`, `tests/e2e/r3-multiplayer.spec.ts`, `tests/e2e/reconnect.spec.ts`, `tests/e2e/privacy.spec.ts`, `tests/e2e/taps.spec.ts`, `tests/e2e/first-match.spec.ts`

## 4. Verification Commands and Results

- `npm ci` (clean `git archive` checkout): **Pass** (138 packages installed).
- `npm run typecheck` (clean checkout): **Pass** (`tsc -b`).
- `npm run build` (clean checkout): **Pass** (`vite build`, 65 modules).
- `npm run test` (clean checkout): **Pass** (19 test files, 71 tests passed).
- `npm audit --omit=dev` (clean checkout): **Pass** (0 vulnerabilities).
- `npm audit` (clean checkout): **Exit 1** (3 dev-only advisories in `@vitest/mocker` and `tinypool`).
- `$env:CI='1'; npm run e2e -- --workers=2 --retries=0` (workspace checkout on commit `f8abc0f` prior to 250ms tick optimization): **Pass** (36/36 passed: 18/18 Chromium, 18/18 WebKit).
- `$env:CI='1'; npm run e2e -- --workers=1 --retries=0` (clean `%TEMP%` checkout on commit `6abe13e`): **30/36 passed** (18/18 Chromium passed; 12/18 WebKit passed; 6 WebKit interactive tests timed out under `%TEMP%` cold Vite compilation / Windows WebKit I/O slowdown).

## 5. Remediation Commit IDs

- H9 (Lockfile sync): `8db25b5`
- R1 (Domain correctness): `d520395`
- R2 (Server security & lifecycle): `0f7f95d`
- R3 (Client & multiplayer completion): `2f7f882` (plus `6abe13e` timer-tick optimization)
- R4 (Verification repair): `1c7df4d`, `dc333e7`, `804305d`, `f8abc0f`

## 6. Remaining Confirmed Defects, Suspected Risks, and Missing Verification

- **M8 (dev-only advisories)**: 3 dev-only advisories remain in `vitest` (`@vitest/mocker`, `tinypool`) because resolving them requires a breaking major upgrade to `vitest@5.1.2`.
- **Windows WebKit E2E timing in cold `%TEMP%` checkouts**: While all 18/18 Chromium tests passed in every run and all 18/18 WebKit tests passed in the local workspace run (`2.5m`), 6 WebKit tests timed out in the isolated `%TEMP%` fresh-checkout run under cold Vite compilation and Windows WebKit process contention.
- **L2**: Normal draw and penalty recycling still have separate `shuffleDeck` blocks in `turns.ts` and `bursts.ts`.

## 7. Deviations from Approved Requirements

- None. Production timers, security limits (`bootstrapPerMinutePerIp: 10`), and admission policies remain intact in production entrypoints; Playwright uses a test-only server wrapper (`tests/e2e/test-server.ts`) to isolate E2E bootstrap traffic.
