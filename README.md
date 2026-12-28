# Kabbo

Browser-based real-time multiplayer Kabbo card game with private rooms, solo and mixed human/bot play, server-authoritative timers and hidden-information projections, and a responsive circular table UI.

## Supported Runtime

- **Node.js:** `>=26.0.0` (verified on `v26.13.0`)
- **npm:** `>=11.0.0` (verified on `11.20.0`)
- **Windows PowerShell note:** Use `npm.cmd` and `npx.cmd` when PowerShell script execution policy blocks `.ps1` shims.

## Quick Start & Verification Commands

```powershell
npm.cmd ci
npm.cmd run dev              # Vite dev server (client)
npm.cmd start                # Run backend server (server/src/cli.ts)

npm.cmd run typecheck        # Runs typecheck:app + typecheck:tests
npm.cmd run typecheck:app    # Workspace app typecheck (tsc -b)
npm.cmd run typecheck:tests  # Strict test typecheck (tsconfig.tests.json)
npm.cmd test                 # Unit & integration tests (Vitest)
npm.cmd run build            # typecheck:app + Vite production client build

# Short local check with Chromium installed. Builds before CLI tests.
npm.cmd run verify:quick

# Full Playwright suites (one worker on Windows)
npx.cmd playwright test --project=chromium
npx.cmd playwright test --project=webkit
```

The quick check runs strict test compilation, the production build, Vitest and seven Chromium scenarios. Its browser stage has a four-minute limit. Allow extra time for compilation and Vitest. It excludes sustained load, WebKit and manual release checks.

[GitHub Actions](.github/workflows/ci.yml) builds before running the production CLI tests on Linux. Pushes and pull requests to main include Chromium multiplayer smoke tests. Scheduled and manual workflows also run cross-browser checks on Linux and the six visual comparisons on Windows.

## Key Architecture & Policy Notes

- **Invitations** — Copy link in the lobby shares a room code in a URL fragment. Recipients enter their own nickname and join explicitly. Use a reachable server origin when sharing across devices.
- **Opening peeks** — The server remembers which initial slots each viewer has used. Refreshing restores the remaining selection count without reopening expired cards.

- **Bot scope:** Solo and mixed human/bot rooms are preserved and supported in the current codebase (superseding the older MVP exclusion text).
- **In-memory failure policy & drain:** Active rooms, invite codes, and guest sessions exist strictly in single-process memory with no persistence guarantee; process restart or crash drops active rooms. On `SIGINT`/`SIGTERM`, the server performs a bounded drain (`DRAIN_GRACE_MS`, default `60000` ms): `GET /health` stays `200`, `GET /ready` flips to `503` (`SHUTTING_DOWN`), new HTTP room create/join return `503` (`SHUTTING_DOWN`), active-match reconnects remain allowed while non-active socket connects receive `SHUTTING_DOWN`, and post-drain `START_MATCH`/`OPT_IN_REMATCH` reject with `INVALID_PHASE`. See [docs/runbook.md](docs/runbook.md).
- **Retry semantics & dropped `START_MATCH` ack:** Same-match retries replay the stored outcome (`duplicate: true`) via [CommandLedger](server/src/application/commandLedger.ts) (bounded FIFO cache with payload-hash check and high-water sequence tracking). Because a successful `START_MATCH` advances `matchId` and retires old-epoch deduplication state, retrying an already-accepted `START_MATCH` returns `STALE_MATCH`; clients reconcile from the authoritative `state` broadcast/resync instead of issuing a second start.
- **Unified deadline policy:** [server/src/domain/deadlines.ts](server/src/domain/deadlines.ts) provides the single phase-gated `getEarliestDeadline` policy shared by engine settlement and `RoomController` wake scheduling.
- **Client session ownership & clock recovery:** [sessionOwner.ts](client/src/state/sessionOwner.ts) enforces single session ownership with intent invalidation, `AbortController` cancellation, and busy-through-bind recovery; [http.ts](client/src/net/http.ts) validates session responses and maps real server error codes; [clockSync.ts](client/src/state/clockSync.ts) implements bounded backoff (`0.5s`, `1s`, `2s`), manual retry, visibility-hide invalidation, and conservative inspection hiding; [useGameSession.ts](client/src/state/useGameSession.ts) owns the single hook lifecycle and [tableView.ts](client/src/state/tableView.ts) derives view/slot state purely.

## Documentation & Decision Index

| Document | Purpose |
| --- | --- |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Canonical rules, bot scope, timers, delivery, security, and UI requirements |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System boundaries, state machine, ordering, retry, and client/server modules |
| [docs/runbook.md](docs/runbook.md) | Build, Docker, HTTPS/WSS proxy, operator metrics, and load trial procedures |
| [docs/release-evidence.md](docs/release-evidence.md) | Local engineering and load evidence; hosted validation status |
| [docs/mobile-check.md](docs/mobile-check.md) | Physical mobile usability checklist and tap-target measurements |
| [docs/verification-backlog.md](docs/verification-backlog.md) | Open verification backlog items |
| [UI_UX_SPEC.md](UI_UX_SPEC.md) | Visual, motion, accessibility, and circular-table specification |
| [TECH_STACK.md](TECH_STACK.md) | Technology stack choices |

*Historic point-in-time reports (retained in place for traceability; not canonical specs):* [PLAN.md](PLAN.md), [POC_RESULTS.md](POC_RESULTS.md), [AUDIT_REPORT.md](AUDIT_REPORT.md), [ASTRA_REAUDIT_REPORT.md](ASTRA_REAUDIT_REPORT.md), [REMEDIATION_REPORT.md](REMEDIATION_REPORT.md), [FINAL_AUDIT_REPORT.md](FINAL_AUDIT_REPORT.md), [FINAL_VERIFICATION_REPORT.md](FINAL_VERIFICATION_REPORT.md), [M7_COMPLETION_REPORT.md](M7_COMPLETION_REPORT.md), [UI_REFINEMENT_REPORT.md](UI_REFINEMENT_REPORT.md).
