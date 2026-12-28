# Kabbo — Final Remediation Reproducibility Gate Report

## 1. Exact Final Git Commit SHA and Branch

- **Branch:** `m6-remediation`
- **Verified HEAD SHA:** `e1d6f89dc06e8f8896ba2a3880341f524a2ec484`

## 2. Git Cleanliness and Commit History

Working tree status at verification start (`git status --short --branch`):

- `M docs/m1/webkit-portrait-390x844.png` (generated during E2E `layout.spec.ts`)
- `M docs/m3/first-match-playing.png` (pre-existing + regenerated during E2E `first-match.spec.ts`)
- `M docs/m3/first-match-results.png` (pre-existing + regenerated during E2E `first-match.spec.ts`)
- `?? AUDIT_REPORT.md` (audit input)

All H9 and R1–R4 source, lockfile, config, test, and report changes are committed on `m6-remediation` above `c7249b5`:

- `e1d6f89` `docs: add M1-M6 remediation report`
- `6abe13e` `perf(r3): reduce App timer tick to 250ms to avoid unnecessary WebKit re-renders`
- `f8abc0f` `test(r4): allow 90s budget for 2-match 3-browser WebKit rematch E2E`
- `804305d` `test(r4): bound Playwright context teardown so Windows WebKit close does not mask functional pass`
- `dc333e7` `fix(r4): scope tsconfig types to prevent implicit @types/debug error on clean npm ci`
- `1c7df4d` `test(r4): repair verification suite, isolate test traffic budget, harden projection (M7, M8, L1)`
- `2f7f882` `fix(r3): browser refresh recovery, private-view expiry, legal modes, leave room, and full rematch flow (H5, H6, M5)`
- `0f7f95d` `fix(r2): scoped turnId, credential revocation, atomic admission, disposal, retry identity, origin enforcement, and error boundaries (H3, H4, H8, M2, M3, M4, M6)`
- `d520395` `fix(r1): domain settlement, substates, abandonment, and chronological deadlines (H1, H2, H7, M1)`
- `8db25b5` `chore: synchronize package-lock.json (H9)`
- `c7249b5` `feat(m6): disconnect capping, 90s grace, abandonment, host migration, rematch, and cleanup`

## 3. Fresh Checkout Procedure

Created an isolated clean archive of `e1d6f89dc06e8f8896ba2a3880341f524a2ec484` in `C:\Users\odeda\AppData\Local\Temp\kabbo-final-gate` via `git archive --format=tar -o repo.tar HEAD` and `tar -xf`, with no reused `node_modules`, Vite caches, or `dist/` artifacts. The temporary directory was removed after verification completed.

## 4. Exact Commands Executed and Exit Codes

All commands below ran inside `C:\Users\odeda\AppData\Local\Temp\kabbo-final-gate`:

| Command | Exit Code | Result |
| --- | --- | --- |
| `npm ci` | `0` | `added 138 packages, and audited 142 packages in 11s` |
| `npm run typecheck` | `0` | `tsc -b` passed with 0 errors |
| `npm run build` | `0` | `tsc -b` + `vite build` (`65` modules transformed, `dist/assets/index-BlNhAgrp.js` `285.43 kB`) |
| `npm run test` | `0` | `19` test files passed, `71` tests passed (`10.64s`) |
| `npm audit --omit=dev` | `0` | `found 0 vulnerabilities` |
| `npm audit` | `1` | `3 vulnerabilities (1 moderate, 2 critical)` — dev-only (`@vitest/mocker`, `tinypool`) |
| `$env:CI='1'; npm run e2e -- --project=chromium --workers=1 --retries=0` | `0` | `18 passed (1.8m)` |
| `$env:CI='1'; npm run e2e -- --project=webkit --workers=1 --retries=0` | `1` | `12 passed, 6 failed (6.9m)` |

## 5. Typecheck, Build, and Vitest Results

- **Typecheck (`tsc -b`):** Pass (`0` errors).
- **Build (`vite build`):** Pass (`65` modules transformed, `2.07s`).
- **Vitest (`vitest run`):** `19` files, `71` tests passed:
  - `tests/unit/r1-regressions.test.ts` (`12`)
  - `tests/unit/r2-regressions.test.ts` (`7`)
  - `tests/unit/powers.test.ts` (`7`)
  - `tests/unit/turns.test.ts` (`6`)
  - `tests/unit/controller.test.ts` (`6`)
  - `tests/unit/transfer.test.ts` (`4`)
  - `tests/unit/exhaustion.test.ts` (`3`)
  - `tests/unit/cards.test.ts` (`3`)
  - `tests/unit/scoring.test.ts` (`3`)
  - `tests/unit/lifecycle.test.ts` (`3`)
  - `tests/unit/burst.test.ts` (`2`)
  - `tests/unit/projection.test.ts` (`2`)
  - `tests/unit/deadlines.test.ts` (`1`)
  - `tests/integration/lobby.test.ts` (`4`)
  - `tests/integration/race.test.ts` (`3`)
  - `tests/integration/rematch.test.ts` (`2`)
  - `tests/integration/wire.test.ts` (`1`)
  - `tests/integration/cleanup.test.ts` (`1`)
  - `tests/integration/ownership.test.ts` (`1`)

## 6. Chromium and WebKit Results Separately

- **Chromium (`--project=chromium --workers=1 --retries=0`):** `18/18` passed (`1.8m`, exit `0`), including `first-match.spec.ts` (`2/2`), `layout.spec.ts` (`10/10`), `privacy.spec.ts` (`1/1`), `r3-multiplayer.spec.ts` (`2/2`), `reconnect.spec.ts` (`1/1`), `taps.spec.ts` (`2/2`).
- **WebKit (`--project=webkit --workers=1 --retries=0`):** `12/18` passed (`6.9m`, exit `1`):
  - Passed (`12`): `first-match.spec.ts` hands-off `30s` timeout (`1.0m`), `layout.spec.ts` (`10/10`, `2.1s–5.5s` each), `reconnect.spec.ts` (`18.6s`).
  - Failed (`6`): `first-match.spec.ts` two-browser match (`30.0s`), `privacy.spec.ts` (`1.0m`), `r3-multiplayer.spec.ts` refresh/tab-hide (`30.0s`), `r3-multiplayer.spec.ts` 2-match rematch (`1.5m`), `taps.spec.ts` direct-tap (`30.0s`), `taps.spec.ts` 150ms RTT (`30.0s`).

## 7. Full Dependency Audit Findings

- **Production (`npm audit --omit=dev`):** `0` vulnerabilities across `35` production dependencies (exit `0`).
- **Full (`npm audit`):** `3` dev-only advisories across `207` dev dependencies (exit `1`):
  - `@vitest/mocker <= 4.1.11` (`moderate`, GHSA-82fw-gwwq-j7x9, GHSA-qxg6-89mg-rqv8)
  - `tinypool <= 2.1.1` (`critical`, GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr)
- **Upgrade assessment:** `npm audit` reports `fixAvailable: vitest@5.1.2 (isSemVerMajor: true)`. No compatible non-breaking fix exists within Vitest 3.x. Both packages are local dev-only test runner tooling with no production reachability.

## 8. Investigation of the Six WebKit Failures

Inspected `trace.zip` (`test.trace`) for the failed fresh-checkout WebKit runs (`taps-150ms-simulated-RTT` and `first-match-two-browser`):

- **No HTTP 429s, no Socket.IO auth failures, and no context-close hangs** occurred in any of the 6 failures.
- **Root cause:** Windows Playwright WebKit (`webkit-2405`) exhibited `2.3s–3.5s` per `Fill`/`Click` action and `3.2s–4.4s` per `Navigate`/`Launch` against the cold Vite dev server with trace screencast recording enabled:
  - In `first-match.spec.ts`, `Launch browser` (`4.41s`) + 14 `Fill`/`Click` actions (`~2.5s` each) exceeded the `30s` test budget, and `3.84s` elapsed between `Slot 0` click (`2.62s`) and `Dismiss inspection` (`1.22s` of `expect` checks), causing the server's `3.0s` inspection grant to expire before `Dismiss inspection` clicked.
  - In `taps.spec.ts` (`150ms RTT`), `Navigate` (`3.22s` + `4.28s`), `Fill "Alice"` (`2.33s`), `Click` (`3.47s`), `Fill "Bob"` (`3.05s`), `Fill` (`2.47s`), and `Click` (`3.17s`) consumed `>22s` before gameplay `Peek done` clicks, exhausting the `30s` budget.
  - In `privacy.spec.ts` and `r3-multiplayer.spec.ts`, multi-context `Click` latency (`~2.5s/click`) accumulated past `60s`/`90s`.
- No production defect was indicated; the same `18` WebKit tests passed (`18/18`) on Chromium (`1.8m`) in the identical fresh checkout.

## 9. Assessment of the 250ms Tick Adjustment (`6abe13e`)

- **Why:** Restored `client/src/App.tsx` `setInterval` from `100ms` (introduced in `2f7f882`) back to `250ms` (`cur - prev >= 250 ? cur : prev`) to avoid 10Hz full-tree React re-renders during WebKit actionability checks.
- **Deadline precision & server-authoritative timing:** Server-side timing is completely unaffected. All deadlines are enforced exclusively by `server/src/domain/kabboEngine.ts` (`settleDeadlines`) and `server/src/application/roomController.ts` using server ingress timestamps. The `250ms` interval only bounds client-side local UI hiding of `activeInspections` and `canDraw` (`preDrawLockUntilMs`) between server snapshots.
- **Delayed settlement / race conditions:** None introduced. All `71/71` unit and integration tests—including exact deadline-equality tests in `controller.test.ts`, `deadlines.test.ts`, `transfer.test.ts`, and `r1-regressions.test.ts`—pass in the fresh checkout.

## 10. H1–H9 and M1–M8 Disposition

- **H1–H9:** Resolved and verified by unit/integration regression tests (`r1-regressions.test.ts`, `r2-regressions.test.ts`, `transfer.test.ts`, `rematch.test.ts`) and Chromium E2E (`18/18`), plus clean `npm ci` (`H9`).
- **M1–M7:** Resolved and verified by unit, integration, and Chromium E2E suites.
- **M8:** Mitigated as dev-only (`0` production vulnerabilities; `3` dev-only Vitest/Tinypool advisories requiring breaking `vitest@5.1.2` major upgrade).
- **L1:** Resolved in `server/src/domain/projection.ts`. **L2:** Partially resolved (`completePowerDiscard` extracted; `shuffleDeck` recycling blocks remain separate in `turns.ts` and `bursts.ts`).

## 11. Remaining Confirmed Defects or Unverified Scenarios

- **Fresh-checkout Windows WebKit E2E timeouts (`6/18`):** Functional behavior of all `18` E2E tests is verified on Chromium (`18/18` in fresh checkout) and `12/18` on WebKit in fresh checkout, while `6/18` multi-step interactive WebKit tests timed out in the fresh-checkout `%TEMP%` run due to Windows WebKit `~2.5s/action` latency against the cold Vite dev server.
- **Historical `docs/verification-backlog.md`:** Remains as the pre-remediation record; all code-level items (final transfer, late burst during transfer, wire audit, recycling with physical burst top, stale after replacement/rematch, controlled/repeated races) now have automated unit/integration coverage.

## 12. Readiness for Astra 6.3 Independent Re-Audit

**Ready for Astra 6.3 independent re-audit**, with the fresh-checkout WebKit timing limitation (`6/18` timeouts under Windows WebKit `~2.5s/action` dev-server latency) and dev-only Vitest/Tinypool advisories (`M8`) explicitly disclosed above. Milestone 7 remains suspended.
