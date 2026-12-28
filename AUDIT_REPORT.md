# Kabbo M1–M6 independent audit

## Executive summary

**Hold Milestone 7. M1–M6 have not cleared their exit gates.** The checkpoint cannot start a rematch or recover a seat after browser refresh. Departure leaves credentials and delivery routes live. Final burst expiry can reveal hands and announce a winner while a mandatory transfer is still pending. The first-match path, ordinary viewer-specific projection and stable slot model are in place. Keep the approved stack and correct the affected transitions and integrations before M7.

## Scope and provenance

- Branch `milestone-6`, commit `c7249b54ef24ec3abd9f94a78aefc8fdbd91b76d`. Reviewed the production engine, application and transport boundaries, shared contracts, client, actual test assertions, build/test configuration, manifests and lock.
- Governing documents reviewed were `REQUIREMENTS.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `UI_UX_SPEC.md`, `PLAN.md`, `POC_RESULTS.md` and `docs/verification-backlog.md`. Also reviewed `docs/mobile-check.md`. Spike results supply historical design evidence.
- Reviewed the implementation history from `bf11908` (table), `2dd5836` (lobby), `20cb501` (first match), `7dbe7c0` (bursts), `9fbb91d` (powers) through `c7249b5` (lifecycle), including test follow-ups. M6 changes neither manager nor gateway nor client lifecycle code.
- The checkout already had edits to `package-lock.json` and both tracked `docs/m3/first-match-*.png` screenshots. Report citations are checkpoint-relative. Browser runs used an isolated archive. Verification below distinguishes the exact tracked lock from an install using the pre-existing workspace lock.

## Verification

Environment was Windows NT 10.0.26300.0, Node 26.13.0, npm 11.20.0, Vitest 3.2.7 and Playwright 1.66.0 (Chromium 1259 and WebKit 2405). PowerShell invoked `npm.cmd`. Checks used the archive of `c7249b5` under `%TEMP%\kabbo-audit-c7249b5-9ad7f723` unless noted. The isolated runtime used the checkout's pre-existing lock changes after the clean-lock failure. No production source was edited.

| Command | Result |
| --- | --- |
| `git status --short --branch`, `git rev-parse HEAD`, `git log --oneline`, `git show --stat c7249b5` | Confirmed branch, full SHA and pre-existing worktree changes. |
| `npm ci` on the committed archive | **Fail.** EUSAGE, missing tsx and esbuild dependencies. This result stands independently of later passes. |
| `npm ci` after copying the existing workspace lock into the archive | **Pass.** 138 installed, npm emitted three development advisory entries and install-script warnings. An early check started before this installation finished and failed with missing tsc/Vitest and incomplete Playwright module resolution. Those commands were repeated after installation. |
| `npm run typecheck` and `npm run build` | **Pass**, both in the checkout's installed tree and the isolated completed install. Vite built 65 modules. The bundle search for TableFixtureApp, fixture=1 and command-count found none of those markers. |
| `npm run test` | **Pass**, 48 tests in 17 files in both environments. Coverage limitations below. |
| `npm run test -- tests/integration/race.test.ts` five times | **Pass**, 10 test executions. The existing random-deck and ordering assertions still leave the backlog open. |
| `npm audit --omit=dev --json` and `npm audit --json` | Production-only report **0**. Full report **3** package entries (2 critical, 1 moderate) in development tooling. Full audit exit 1. |
| `$env:CI='1'; npm run e2e -- --workers=2 --retries=0 --trace=retain-on-failure` | **Fail**, 28 passed, 4 failed across the existing five suites and both projects. Chromium 15/16, WebKit 13/16. Forced fresh servers and kept retries at zero. Failure triage below. |
| `node_modules/.bin/tsx.cmd audit-domain-probe.ts` | Diagnostic assertions reproduced H1, H2 and H5. H1 used a conservation-checked fixture with one card exchanged between inventory locations to force an eligible match. Tested final expiry, a qualifying vacant-slot late penalty and both subsequent gift paths. |
| `node_modules/.bin/tsx.cmd audit-lifecycle-probe.ts` | Reproduced the disconnected first seat's 30-second turn, an active departure returning the pending draw privately, a two-seat configuration issuing a third seat credential without a roster member, and inspection expiry swallowed from publication when an illegal action advanced the deadline. |
| `python audit-traces.py` and `python audit-trace-details.py` | Read retained Playwright trace archives to recover failed functional steps and HTTP status independently of the terminal error. |
| `npm run e2e -- --project=webkit --workers=1 --retries=0 --repeat-each=2 --trace=retain-on-failure --output=audit-webkit-results audit-browser.spec.ts audit-match.spec.ts -g "without app traffic\|refresh from stored\|two-browser first match"` | **3 passed, 3 failed** with the original 30-second test budget. The no-app two-context control closed twice. The active refresh diagnostic reached its functional marker twice and established H6. One of those runs exceeded budget in navigation to about:blank. Both instrumented first-match trials exceeded the total budget without reaching the results marker. |
| `node audit-webkit-socket.mjs` | **Pass.** Standalone Playwright 1.66.0 WebKit, two local contexts and confirmed Socket.IO WebSocket connections per variant. Blank navigation without explicit disconnect closed both contexts in 27/30 ms. Explicit disconnect reached zero server sessions and closed both contexts in 10/40 ms. One run of each variant. |
| `npm run e2e -- --project=webkit --workers=1 --retries=0 --timeout=90000 --trace=retain-on-failure --output=audit-webkit-focused audit-match.spec.ts privacy.spec.ts` | **3 failed.** Traces isolated two dismissal interactions and one navigation teardown failure after verified turn expiry. The hands-off test retained its own 60-second override. |
| `npm run e2e -- --project=chromium --workers=1 --retries=0 --trace=retain-on-failure --output=audit-chromium-focused taps.spec.ts` | **2 passed** on a fresh server, including the earlier 429 case. The assertion remained a bootstrap check, so this still supplies no RTT arbitration evidence. |

### Full-run browser failure triage

| Project and case | Outer error | Trace evidence and classification |
| --- | --- | --- |
| Chromium, 150 ms RTT case | Wait for room code at `tests/e2e/taps.spec.ts:64` | Room creation returned 429. The aggregate browser suite shares one IP budget of 10 bootstraps per minute at `packages/shared/src/config.ts:33` and `server/src/adapters/httpRoutes.ts:64–98`. This failure occurred before gameplay. |
| WebKit, first match | Guest close at `tests/e2e/first-match.spec.ts:77` | Room creation returned 429. The lobby wait at line 15 was pending before cleanup. This instance cannot establish either a completed match or a teardown-only failure. |
| WebKit, hands-off timeout | Host close at `tests/e2e/first-match.spec.ts:119` | The first expected Bob turn at line 112 failed after about 6.4 seconds of waiting. Setup consumed most of the 60-second test budget. The server has a 30-second turn and the test did not wait that long in this run. No server timing failure was established by this attempt. |
| WebKit, privacy | Target close at `tests/e2e/privacy.spec.ts:51` | The actor slot click at line 36 was still pending at timeout. No completed inspection/dismissal assertion preceded teardown. |

On the isolated focused rerun with no bootstrap contention, the first-match and privacy traces reached the inspection visibility assertions. The Dismiss inspection button resolved, then detached before Playwright completed its click. This is consistent with the three-second grant expiring during the automation step. Those two runs did not finish their functional assertions. The hands-off rerun **did** reach all functional checks at `tests/e2e/first-match.spec.ts:108–115`, including both clients seeing Bob and the auto-draw/discard evidence. It expired in the guest's navigation to about:blank, before the measured close steps. The confirmed teardown-only symptom in this run is navigation/budget, while the historical close-only claim remains open.

The shared limiter preserves intended production throttling. Isolate test server lifecycle or test traffic budgets to prevent test-to-test interference. Record functional completion before instrumented socket disconnect, blank navigation and context closure, with separate bounded cleanup and the original failure retained. Also test interactions whose authorization expires within three seconds independently of slow browser setup. The minimal WebSocket probe shows that a connection alone was insufficient to reproduce the timeout. The app-suite root cause of a close-only hang remains unverified. [Playwright BrowserContext.close](https://playwright.dev/docs/api/class-browsercontext#browser-context-close)

## Findings

**Confirmed** covers observed failures and direct source proofs. **Missing verification** identifies evidence the checks do not supply. **Suspected risk** needs a separate reproduction. **Optional** identifies a bounded maintenance improvement. No Critical finding was established. The High issues below block the M6 gate.

### High

#### H1. Final wait reveals hands and scores before the mandatory gift — confirmed

- Evidence in `server/src/domain/kabboEngine.ts:99,152–165`, `server/src/domain/transfer.ts:55–67,76–93`, `server/src/domain/projection.ts:89–90`.
- End the last final turn after a discard. During the final wait, have a player with at least two cards burst a matching opponent slot. At final-window equality, before transfer expiry, expect the opportunity to close and scores to remain private. The engine enters ENDED and reveals results computed with the receiver's vacancy and the gift still in the giver's hand. A subsequent transfer can change the hands while the scores remain stale.
- Expire the opportunity immediately, hold the match in settlement until the transfer resolves, and score once. Check manual and automatic settlement, a late tap before equality, a rejected burst at equality, and zero results packets until settlement.

#### H2. Unresolved power or transfer permits illegal normal actions — confirmed

- Evidence in `server/src/domain/turns.ts:93–106,125–134,252–289`, `server/src/domain/powers.ts:90–101`, `server/src/domain/kabboEngine.ts:106–147,386–419`.
- Draw a power with a valid target, use it and issue DRAW or CALL_KABBO before resolving it. Separately issue a legal-looking pre- or post-action call while a mandatory transfer is pending. Expect rejection and unchanged obligations. USE_POWER clears pendingDraw, and DRAW omits pendingPower, so a second draw is accepted. CALL_KABBO omits both pendingPower and pendingTransfer and may hand off with an inherited obligation. A pending draw and power can coexist and survive an incorrect timeout handoff.
- Enforce mutually exclusive turn substates and the transfer conflict rule in the domain. Verify rejection during target selection and King decision, pre/post-action call and an ordinary successor turn.

#### H3. Delayed actions have no turn scope — confirmed

- Evidence in `ARCHITECTURE.md:143,153–175`, `packages/shared/src/protocol.ts:25–34`, `server/src/adapters/validation.ts:71–78`, `server/src/application/roomController.ts:126–188`, `client/src/net/session.ts:70–92`.
- Hold a fresh DRAW until the same seat is eligible on a later turn in the same match. Its match and sequence still pass and it can consume a new card. The same scope problem affects exchange, power and end-turn verbs when their legality recurs. A disconnected client also uses ordinary Socket.IO emit, which queues events by default, and the app ignores acknowledgments.
- Add a per-turn ID to the specified commands and validate after due settlement. Preserve discard- and transfer-specific scope. Gate sends on the current bound connection, drop offline gestures and correlate acks by request and epoch. [Socket.IO event emission](https://socket.io/docs/v4/emitting-events/)

#### H4. Departed seats retain credentials and receive later state — confirmed

- Evidence in `server/src/domain/lifecycle.ts:16–17,49–59,110–122`, `server/src/domain/kabboEngine.ts:167–172,491–500`, `server/src/application/roomManager.ts:102–108,119–133`, `server/src/application/roomController.ts:75–96,187–212,316–321`, `server/src/adapters/socketGateway.ts:22–53,94–105`.
- Leave an active match, continue as a survivor, then reconnect with the leaver's token. Also bind at grace equality. Expect atomic revocation, disconnection and denial of further packets. Departure changes domain flags alone. Token and routes survive. Bind installs ownership before applying connection state, which can mark an abandoned player connected again. Fan-out still sends that seat later snapshots and eventual reveal.
- Tie committed release to serialized credential, route, receipt and timer cleanup. After due grace, revalidate the token and live seat before installing a route or emitting bind. Assert no later state or bind at and after expiry.

#### H5. Rematch start and results lifecycle controls are absent — confirmed

- Evidence in `server/src/domain/kabboEngine.ts:278–315,503–510`, `server/src/domain/lifecycle.ts:211–247`, `client/src/App.tsx:88–100`, `client/src/components/ResultsScreen.tsx:5–37`, `tests/integration/rematch.test.ts:13–23`.
- Finish with three seats. Have two opt in and the former host withdraw. Expect separate readiness, earliest eligible authority, notification and release of excluded seats before a same-code fresh deal at matchId + 1. Opt-in and withdrawal only edit an array. SET_READY and START_MATCH reject ENDED, and the results screen provides no lifecycle controls.
- Extend queued start and the browser flow to handle eligible rosters. Verify two matches with real clients, host opt-out, disconnect/withdrawal versus start, fresh deck and old-match request rejection.

#### H6. Browser refresh cannot reclaim a seat and old private views remain mounted — confirmed

- Evidence in `client/src/net/session.ts:12–31,37–68`, `client/src/App.tsx:14–40,58–70,276–305`, `server/src/domain/projection.ts:17–26`, `tests/e2e/reconnect.spec.ts:3–19`.
- Reload a started match in the same tab. Expect the stored credentials to reclaim the seat. The reader has no caller, refresh returns home, and joining attempts a new seat. During an inspection, disconnect or delay the next snapshot past expiry. Expect the private DOM to clear. The app has no disconnect/visibility response or local expiry filter and keeps rendering the previous grant. Fresh server projection does filter the grant by absolute expiry.
- Restore the room-scoped session and handle invalid sessions. Clear private UI on disconnect/background and apply a conservative local expiry using server time. Test actual refresh, transport loss and delayed/expired packets. Previously viewed faces can be recorded.

#### H7. Abandonment bypasses obligations and mishandles phase transitions — confirmed

- Evidence in `server/src/domain/lifecycle.ts:87–108,125–151,153–208`, `server/src/domain/kabboEngine.ts:84–95,106–172`, `server/src/domain/inspection.ts:69–95`.
- Leave on the active turn with a pending draw or power. Expected timeout discard goes public; departure shuffles that card into draw instead. An undrawn active departure also skips timeout draw/discard. A final actor can lose the required final window. If the King target leaves a three-seat match, the decision stays pending and grants are filtered only by viewer, so an already authorized view may persist while its card returns to the deck.
- In a four-seat match, let B burst C's card during A's post-action window. A leaves while the B→C transfer is pending. The transfer correctly remains mandatory, but departure advances to a new turn with the old transfer's pause timestamp still present. Settlement adds the whole old pause to the new deadline (`transfer.ts:17–25`), giving the new player extra time. Expected is settlement without restoring an old turn's budget. The engine filters departed final-round IDs and preserves clockwise order in the ordinary handoff, while this paused handoff needs dedicated coverage.
- Leave as host while the other seats are temporarily disconnected. Expected election on eligible reconnect never happens. During peek, departure of the last unfinished seat does not recompute completion. Both peek-to-play paths give a disconnected first seat 30 seconds. If all live seats later reach grace expiry in a completed room, NO_WINNER can overwrite completed results. A sole forfeit winner's displayed score is hardcoded zero even with a nonzero revealed hand.
- Reuse timeout and finish transitions in departure processing. Reevaluate peek, host, final order and survivor outcome in the same transition, and freeze completed results. Assert card locations and affected grants as well as flags and winner.

#### H8. Per-room disposal and lobby seat release are incomplete — confirmed

- Evidence in `server/src/application/roomManager.ts:61–99,110–133`, `server/src/application/roomController.ts:219–244,324–337`, `server/src/domain/lifecycle.ts:23–57,153–155`, `server/src/domain/kabboEngine.ts:305–315`, `server/src/adapters/validation.ts:80–99`, `tests/integration/cleanup.test.ts:5–14`.
- Create a room without binding, then wait for reservation expiry. The seat can disappear while the room survives. Disconnect a once-bound lobby seat or explicitly leave a full lobby. The former has no lobby grace and the latter remains counted against capacity and readiness. End and idle a room. No individual idle or ended TTL dispatches disposal. Shutdown clears the current wake but has no closed guard against queued work scheduling another; limiter keys are retained.
- Use the existing manager/controller boundary for individual eviction and cancellation, close queued work against the disposed generation, and verify token, route, timer and limiter release. A process-wide shutdown test covers a different lifecycle.

#### H9. The tracked lockfile prevents clean install — confirmed

- Evidence in `package.json:16–27`, `server/package.json:8–16`, `client/package.json:11–15`, and committed `package-lock.json:29–42`.
- Run npm ci in a clean archive. Expected reproducible installation. npm exits EUSAGE with missing tsx 4.23.16 and associated esbuild packages. The client Socket.IO dependency metadata is also absent from its workspace entry. The pre-existing workspace lock includes these entries.
- Review and commit the matching lock and re-run typecheck, build, Vitest and both browser projects from a fresh checkout.

### Medium

#### M1. Deadline settlement can drop state publication and reorder earlier obligations — confirmed

- Evidence in `server/src/application/roomController.ts:61–72,126–148,161–211,324–337`, `server/src/domain/kabboEngine.ts:69–174,183–203`, `server/src/application/roomManager.ts:47,125–131`, `ARCHITECTURE.md:165–177`.
- Deliver a fresh, illegal turn command just as a grant expires, with the wake still queued. The engine applies expiry before rejecting. The controller stores the changed state, cancels/reschedules the wake and broadcasts only when the command is accepted. If no more work arrives, the client can keep the previous view and turn status. Cached/stale paths return before domain settlement. A queued or delayed wake runs a single priority-ordered pass rather than processing chronological due instants. If multiple different grace deadlines are already due, it batches them all. Turn/final scoring runs before grace even when grace is earlier, or at equal time before the prescribed settlement order.
- Timestamp once at accepted ingress with a monotonic clock and stable FIFO order. Process due instants through that stamp, grouping exactly equal grace deadlines, and publish independently due changes separately from command outcomes. Recheck the wake version in the queue and validate date/phase before applying each effect. Preserve equality behavior for lock, transfer and grant expiration already covered by narrower tests.

#### M2. Join reports success before verifying a seat was accepted — confirmed

- Evidence in `server/src/application/roomManager.ts:73–99`, `server/src/application/roomController.ts:61–72`, `server/src/domain/kabboEngine.ts:208–218`, `server/src/adapters/httpRoutes.ts:106–115`.
- Create a room via the manager with maxPlayers set to 2, fill it, then call join again. The manager hardcodes six, pre-inserts a token, and ignores the queued transition's acceptance. It returns a session although the engine rejected the third seat. Concurrent callers that pass a stale precheck have the same failure mode. Join also hardcodes a 30-second reservation while create uses the configured one. A reservation timer relies on dispatch timing rather than checking an absolute deadline at bind.
- Return the actual queued join result, use configured capacity and reservation deadlines, and issue credentials only after admission. Assert successful joins have roster membership and refused joins have no usable token. Verify the final-seat versus start outcome as a pair.

#### M3. Retry identity is incomplete and the rate limiter precedes duplicate lookup — confirmed

- Evidence in `server/src/application/roomController.ts:150–185,192–208`, `server/src/adapters/socketGateway.ts:55–81`, `packages/shared/src/protocol.ts:72–79`, `tests/unit/controller.test.ts:45–96`.
- Retry a cached ID with the same action body but a different sequence. The code compares only the action and returns the original ack. An identical in-budget retry also lacks duplicate=true. When the adapter limit is exceeded, a retry returns RATE_LIMITED instead of the cached original outcome. The cached path and high-water mark do protect an exact in-scope duplicate against a second gameplay effect, including after eviction when its original sequence is reused.
- Include normalized command scope and sequence in retry identity, return the approved duplicate receipt, and make rate/receipt precedence explicit in contract tests. Retire old epochs on rematch and distinguish acceptance epoch from the resulting snapshot revision.

#### M4. The shipped server never enables the origin policy — confirmed boundary gap

- Evidence in `server/src/index.ts:15–24`, `server/src/adapters/httpRoutes.ts:42–54`, `server/src/adapters/socketGateway.ts:7–38`, `tests/integration/lobby.test.ts:257–322`, `ARCHITECTURE.md:148–163`.
- Expect an unapproved origin to be rejected by the actual bootstrap and transport handshake. HTTP enforcement is optional and startKabboServer passes no origins. Optional Socket.IO CORS covers polling and does not enforce WebSocket upgrade origin. The handshake uses manual type checks on two fields and lacks the strict agreed schema. The test sets up alternate adapters and asserts 403 only for HTTP.
- Plumb one configured origin policy through real startup and Engine.IO admission, use strict auth validation and test both transports at the normal entry point. Token validation remains required. Public HTTPS/WSS, serving the compiled client, and operational deployment are M8 evidence.
- [Socket.IO CORS and allowRequest](https://socket.io/docs/v4/handling-cors/)

#### M5. Client permits conflicting gestures and hides legal interaction outcomes — confirmed

- Evidence in `client/src/App.tsx:73–76,102–176,203–272`, `client/src/components/PlayerHand.tsx:51–85`.
- While a transfer is pending, other seats cannot send even legal claimed-window late bursts through the table, while buttons can still offer conflicting draw/end/discard actions. A zero-card actor can tap opponents and see Use power for Jack. Power targeting dispatches on any occupied slot and relies on rejection for invalid ownership. A press can resolve using the state at click, after its original mode or opportunity changed. The browser ignores outcomes, leaving mismatch, late and rejection feedback indistinguishable to the actor.
- `client/src/App.tsx:78–100,179–274` also never exposes LEAVE_ROOM, so ordinary clients have no explicit immediate forfeit action. Closing the tab uses the disconnect path.
- Use the current projection to derive legal gesture choices, keep the intended discard/turn scope for an in-progress press, and expose safe ack feedback. Keep zero-card Queen/King inspection and claimed late-burst behavior available where legal.

#### M6. Chunked HTTP body and unexpected-command failures lack a controlled boundary — suspected for body delivery, confirmed missing error handling

- Evidence in `server/src/adapters/httpRoutes.ts:19–39,49–119`, `server/src/index.ts:21`, `server/src/adapters/socketGateway.ts:55–88`, `server/src/application/roomController.ts:63–72,187–217,335–338`, `server/src/domain/cards.ts:40–67`.
- Exercise an aborted or oversized streamed bootstrap body and inject a room-transition exception in an isolated test. Expect bounded safe responses or a deliberate socket closure and a controlled corrupted-room outcome. HTTP only wraps JSON parsing, and async event handlers lack a rejection boundary. The queue's recovery catch keeps later work runnable but does not catch all public-facing callback promises or isolate a corrupted room. The invariant error strings contain card keys, so exception handling must keep them out of public errors and normal production logs.
- Cover stream cancellation and invariant failures and add specific safe error handling at ingress and room failure boundaries. The existing oversized-body test only establishes its concrete request outcome.

#### M7. Existing tests pass without demonstrating several claimed gates — confirmed gaps

| Evidence | What is actually asserted | Targeted replacement or extension |
| --- | --- | --- |
| `tests/integration/rematch.test.ts:13–23`, `tests/unit/lifecycle.test.ts:47–58` | One eligible opt-in then withdrawal, and a forfeit. Neither starts a second match or checks matchId increment despite the unit test name. | Two connected ready opt-ins, authority change, release before new snapshot and second finish. |
| `tests/integration/ownership.test.ts:20–66`, `tests/e2e/reconnect.spec.ts:3–19` | Socket replacement in LOBBY followed by readiness. The browser creates a room and checks a storage string. No active turn deadline, reload, new bind or private grant is exercised. | Rebind in play, paused and final phases; check deadlines, stale callbacks, 89999/90000/90001 ms and authenticated viewer state. |
| `tests/unit/transfer.test.ts:69–110,113–158` | Deterministic timeout and one-card immediate transfer. The latter test's name claims final expiry with a pending transfer but its assertion has no pending transfer or final settlement. | Use H1 as a regression and assert exact prior/final card locations and results. |
| `tests/integration/race.test.ts:70–144,147–222` | CSPRNG targets can both miss. At most one OK allows zero. The four-way matrix has only draw-first and burst-before-call, both await the first ack before sending the second. Ack equality does not assert no second draw or penalty. | Deterministically force matching targets, record ingress and exact effects, and cover all four orderings plus genuinely uncontrolled repetitions. |
| `tests/integration/lobby.test.ts:193–254` | Join status is one of 200/409 and start acceptance is a boolean. Inconsistent paired outcomes and ghost credentials pass. | Verify exactly one legal pair, inspect roster and token lifetime, and verify rejected requests have no state effect. |
| `tests/integration/wire.test.ts:59–119`, `tests/e2e/privacy.spec.ts:30–45` | An initial DOM dismissal, selected observer fields and a narrow injected inspection check. An empty inspection list passes every(), and the packet scanner omits private identities elsewhere in the schema. No power is used by the browser test. | Check every decoded packet class with independently enumerated allowed fields and known forbidden faces for each viewer, including King, burst, transfer and reconnect. |
| `tests/e2e/taps.spec.ts:29–40,55–70` | Visible status after a tap and visible table after a double tap. The 150 ms test delays one bootstrap leg and verifies lobby join. No match, burst, WebSocket delay or arbitration is asserted. | Assert emitted intent, exact result and state by seat. Simulate both transport legs and record server-arrival order and end-to-end timings. |
| `playwright.config.ts:4–39`, `tests/e2e/first-match.spec.ts:73–77,84,112–120`, `tests/e2e/privacy.spec.ts:38–52` | Suites share one bootstrap budget and short-lived controls are driven by serial browser steps. Cleanup can consume the remaining overall timeout and obscure the pending assertion. | Use isolated server budgets, bounded setup/action/cleanup diagnostics and separate verification of dismissal versus expiry with deterministic control of test timing. Keep production timers covered by a default-budget gameplay check. |
| `tests/unit/exhaustion.test.ts:70–93` | Fixed draw/discard/end loops for 2, 4 and 6 seats, with an invariant check and roster length. No 3 or 5 seats, outcome ledger, powers, transfers, departure or rematches. | Keep this smoke coverage and add deterministic scenario chains where the relevant transitions and card counts are proven to occur. |

#### M8. Dev dependencies have registry advisories — confirmed inventory, production reachability unverified

- Evidence in `package.json:22–28`, `package-lock.json` under the Vitest, mocker and Tinypool package entries, and `vitest.config.ts:1–7`. Full npm audit reports development tooling advisories for Vitest, its mocker and Tinypool. The production-only npm audit reports zero. Severity reflects the local test-tool exposure. No production gameplay entry into those facilities was established.
- Review advisory applicability to the actual CI and development setup. Keep test services local and evaluate a compatible tooling update within the approved stack. Re-run both dependency audits and test gates after the lock is corrected. [Vitest mocker advisory](https://github.com/advisories/GHSA-82fw-gwwq-j7x9) · [Vitest mock registration advisory](https://github.com/advisories/GHSA-qxg6-89mg-rqv8) · [Tinypool advisory](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3) · [Tinypool option advisory](https://github.com/advisories/GHSA-85c8-ppgw-ccpr)

### Low

#### L1. Publication relies on internal object shape in two fields — optional hardening

- Evidence in `server/src/domain/projection.ts:47–90`, `server/src/adapters/socketGateway.ts:92–99`, `server/src/index.ts:6–18`, `packages/shared/src/protocol.ts:81–87`.
- Opportunity and results are inserted verbatim, and the last serializer accepts unknown values. Current constructors put public face data there, subject to the H1 phase defect. A new server-only field on those nested shapes could serialize silently. Event IDs and enumerated gameplay events anticipated by the animation design are absent.
- Explicitly serialize nested public shapes and retain typed gateway hooks. Add packet allowlisting tests as fields evolve. Route animation effects from approved public data when M7 is authorized.

#### L2. Repeated discard, recycling and phase logic has already diverged — optional after correctness repairs

- Evidence in `server/src/domain/turns.ts:108–119,154–172,197–225`, `server/src/domain/bursts.ts:13–24,143–169`, `server/src/domain/powers.ts:11–33,64–85`, `server/src/domain/kabboEngine.ts:117–132`, `server/src/domain/lifecycle.ts:100–108`.
- Compare a power completing normally, timing out and departing with the power pending. The first two create a public opportunity, while departure returns the card privately. The normal draw and penalty branches independently preserve physical top, and immediate versus manual/timeout transfer duplicate slot-movement rules.
- Reuse the existing domain operations for those paths as H1, H2 and H7 are repaired. The pure engine and small application/adapter boundaries remain suitable.

## Requirement-to-implementation and test coverage

| Canonical area | Implementation and audit result | Existing verification and gaps |
| --- | --- | --- |
| §1. 2–6 seats, standard deck, four stable slots, score values and ties | `kabboEngine.ts:208–218,305–347`, `cards.ts:6–67`, `scoring.ts:1–44`. Canonical 52-face invariant, injected CSPRNG and scoring are present. Manager capacity, forfeit score and terminal results have exceptions in M2/H7/H1. | `cards.test.ts:11–57`, `scoring.test.ts:7–71`, `exhaustion.test.ts:70–93`. Card substitutions, all ranks, holes and no caller tie advantage covered. Generated smoke is limited to 2/4/6. |
| §1. Recycle physical top, skip impossible penalty, end on impossible draw | `turns.ts:93–138`, `bursts.ts:8–47`. Retain physical top and separate opportunity. Accepted exhaustion penalty reports false, normal exhaustion ends play. Draw blocks during a live transfer, with terminal settlement defect H1. | `turns.test.ts:117–153`, `exhaustion.test.ts:6–67`. No focused identity/ID proof through recycling with a claimed burst physical top. |
| §2. Readiness, two independent distinct own peeks, dismissal and phase cutoff | `kabboEngine.ts:278–365,74–97`, `inspection.ts:7–108`. Connected and ready lobby, no refund, separate IDs, cutoff and earliest seat implemented. First disconnected budget and departure completion fail H7. | `lobby.test.ts:68–190`, `controller.test.ts:97–170`, `projection.test.ts:8–88` and browser first match. Late grant/phase equality covered in controller. Browser refresh and offline expiry absent. |
| §3. Draw, exchange/discard, locks, post-action pacing | `turns.ts:93–249`, `kabboEngine.ts:106–150`. Normal loop, public displaced face, capped post window and lock carry work in ordinary play. H2/H3/M1 cover mode and deadline failures. | `turns.test.ts:21–117,154–165`, `wire.test.ts:106–119`, `first-match.spec.ts:40–70,108–115`. Need composed turn, transfer and departure timing cases. |
| §3. Jack/Queen/King, grant duration, target identity, skip, no target and zero cards | `powers.ts:36–261`, `inspection.ts:52–70`, `projection.ts:17–45`. Actor-specific projection and target identity revalidation exist. Zero-card Jack rejects, Queen/King can inspect when targets exist, zero-card swap rejects. H2/H6/H7/M5 cover invalid combinations, expired display and browser legality. | `powers.test.ts:34–211` tests power setup, discard, own/foreign grants, K♥ swap, skip, invalid target and zero Jack. The no-target test asserts Queen only and the browser privacy test only uses initial peek. Need zero-card King, same-slot replacement/abandonment, offline and cross-context power tests. |
| §4. Burst states, rank match, physical top, late/mismatch/expired, exactly-once | `bursts.ts:50–188`, `turns.ts:125–134,283–292`, `roomController.ts:126–214`. Rules work on ordinary scopes, no chaining, exact occupied slot checked before success. Late during transfer and vacancy supported in engine. H1/H3/M1/M3/M5 qualify integration completeness. | `burst.test.ts:22–182`, `race.test.ts:20–222`, `taps.spec.ts:3–76`, deterministic diagnostic. Need complete real-socket exact effect and scope coverage. |
| §4. Transfer pauses turn/post only, sole-card and timed RNG, exact hidden replacement | `bursts.ts:138–183`, `transfer.ts:7–94`, `lifecycle.ts:23–45,87–98`. Exact slot and blind gift paths, remaining budget arithmetic and RNG present. H1/H2/H7 cover conflicts or terminal ordering. | `transfer.test.ts:6–158` verifies one manual resume, RNG choice and immediate gift. Need simultaneous endpoints, strict deadline equality, recipient privacy and final score ordering. |
| §5. Call and clockwise final round, full last window, ties and exhaustion | `turns.ts:23–90,252–302`, `kabboEngine.ts:152–165`, `scoring.ts:1–44`. Ordinary pre/post call and clockwise order work. Pending obligation guards, final settlement and departure are incomplete. | `turns.test.ts:43–117`, `scoring.test.ts:42–71`, `first-match.spec.ts:53–70`. Last-turn claimed/unclaimed and caller departure need direct coverage. |
| §6. Defaults, ownership, time capping, reconnect, abandonment and host | `packages/shared/src/config.ts:15–27`, `server/src/application/roomController.ts:75–124,324–338`, `lifecycle.ts:10–208`. Default clocks and ordinary old-socket mapping exist. 90-second batching, lifecycle edge cases and reconnect incomplete in H4/H6/H7/M1. | `lifecycle.test.ts:20–58`, `controller.test.ts:31–44,209–262`, `ownership.test.ts:20–66`. Missing exact-boundary network rebind, paused clock and real mid-match ownership assertions. |
| §6. Rematch, withdrawal, disposal and invalidation | `lifecycle.ts:211–247`, `kabboEngine.ts:278–315`, `roomManager.ts:102–133`, `ResultsScreen.tsx:5–37`. Opt-in and withdrawal fields exist, full workflow absent. H4/H5/H8. | `rematch.test.ts:5–25`, `cleanup.test.ts:5–14`, `reconnect.spec.ts:3–24`. None verifies its full lifecycle. |
| §7. Untrusted input, confidentiality, immediate burst delivery, HTTPS/WSS | `validation.ts:4–99`, `socketGateway.ts:12–106`, `httpRoutes.ts:10–119`, `projection.ts:4–92`. Caps, strict action/body schemas, nickname rules, CSPRNG and no packet recovery present. H1/H3/H4/H6/M4 qualify the boundary. Public TLS verification belongs in M8. | `lobby.test.ts:26–65,257–322`, `wire.test.ts:20–119`, `controller.test.ts:45–96,172–190`. Full packet schemas, true upgrade enforcement and across-match replay missing. |
| §7 and UI spec. Circular stable table, direct tap, accessible states and presentation | `GameTable.tsx`, `PlayerHand.tsx:28–110`, `App.tsx:179–273`, `ResultsScreen.tsx:16–34`. Layout, stable slot identity and text opportunity status present. Interaction constraints incomplete (M5). Timer ring and visible seconds, preset avatars, expressive effects, motion/mute controls, skippable reveal, tie/forfeit/no-winner distinction and how-to/help still need UI milestone delivery. | `layout.spec.ts:14–141` exercises the fixture, both browsers and responsive widths. Historical owner approval in `docs/mobile-check.md:36–49` has no recorded selection counts. Live six-seat and physical timing, hit rate, keyboard and motion/mute evidence remain open for M7. |

### Outgoing payload and client boundary

| Surface | Audit observation |
| --- | --- |
| HTTP | Create/join serialize only the applicant's room code, seat ID and 256-bit credential under no-store. Health replies with liveness. Fixed HTTP errors contain no card data. Admission can issue an unusable credential (M2), and the startup origin policy is missing (M4). |
| Bind and state | `socketGateway.ts:41–53,92–98` emits through per-player routing. Slots carry index/occupancy, draw stack count only, public discard face, opportunity and face-free transfer metadata. Pending draw, pending power and inspection grant are viewer-gated. Rebind projects afresh and framework state recovery is disabled. Route lifetime, match release and terminal reveal have H4/H5/H1 limitations. |
| Ack and rejection | `roomController.ts:126–214`, `socketGateway.ts:55–81` emit command IDs, outcome/reason, revision and optional penalty boolean. No face/card ID fields found. Cached receipts do not carry views. Contract details in M3 and callback error behavior in M6 remain open. |
| Events and kick | `protocol.ts:81–87`, `kabboEngine.ts:185–201,229–244,282–300,335–364`, `socketGateway.ts:94–105`. Current events contain phase, revision, match or player IDs and are attached to state. Replacement reason is fixed. No separate private event channel found. Event identity and gameplay effects are incomplete (L1). |
| Browser DOM, state, storage and animation | `session.ts:12–31` persists only room credential data. `PlayerHand.tsx:61–89` renders occupancy, not secret values. Actor-only pending draw/inspection render from the viewer view and results render after server publication. See H1/H6 for early/late reveal. No animation queue currently carries faces. Test traces and screenshots can capture legitimately visible cards; audit artifacts are local. |

### Architecture assessment

The three npm workspaces, in-process registry, per-room promise queue, pure domain and injected RNG fit the lightweight modular monolith. Pure domain modules import shared types and other domain rules. No external database, worker architecture, separate game services or framework dependency in the engine was found. The components can remain in place. The concrete boundary fixes are serialized seat release, authoritative turn/epoch state, typed delivery and one consistent deadline/settlement ordering. The duplicated rule fragments in L2 are the immediate maintenance concern. Capacity, TLS and multi-hour resource reclamation were outside this local verification and remain M8 work.

## Verification backlog assessment

| Backlog entry | Audit disposition |
| --- | --- |
| Windows WebKit close timeout | **Open.** Full run surfaced close errors after earlier failures. Focused hands-off gameplay passed before guest blank navigation ran out of test budget. Minimal Socket.IO WebSocket cases closed cleanly. See verification for each observed failure. |
| Final expiry with mandatory transfer and exactly-once scoring | **Confirmed defect.** H1 reproduced with a real domain action flow and conservation-checked matched fixture. Both settlement paths retain stale results. |
| Late attempt during pending transfer | **Engine confirmed.** Diagnostic applied an accepted LATE penalty during a final transfer against its newly empty receiver slot, exactly one new slot. M5 explains the browser path gap. Dedicated real-socket transfer and duplicate timing proof remains open. |
| Burst, penalty and transfer wire audit | **Missing verification.** Reviewed allowlisted shapes. Existing empty/selected-field checks do not replace the multi-view decoded packet tests in M7 (finding). |
| Recycling preserves latest physical discard and original discardId | **Source-supported, incomplete proof.** Both branches retain physical top and preserve ID independently of the draw closing the opportunity. Existing test stops short of asserting a burst-top recycle with the original ID through both draw and penalty. |
| Stale after replacement and subsequent matches | **Partially verified.** Old socket disconnect dismissal is tested and controller checks current owner. No queued old action at replacement demonstrated by the browser suite. No second match exists to verify epoch reset/scope. The backlog's M6 parenthetical cannot close this. |
| Repeated uncontrolled races | **Still open.** Five repeats of the existing file passed, but its random targets allow zero successes and its order cases are sequential. Controlled and uncontrolled ingress evidence with real effects is still required. |

## Prioritized remediation

1. Fix final expiry, unresolved actions and departure settlement (H1/H2/H7). Require explicit results gates, exact card conservation and exactly-once state changes at equal deadlines.
2. Make ownership invalidation, deadline settlement, stale scopes and admission authoritative in the existing room queue (H3/H4/H8, M1–M4). Verify old sockets/tokens, revoked seats, equal-time joins/reconnects, obsolete wakes and no packets to nonparticipants.
3. Complete browser reconnect/private-view expiry and a full same-room rematch (H5/H6/M5). Require real active-match refresh, the eligible-host handoff and two complete matches across contexts. Keep aborted or stale UI gestures from changing meaning.
4. Commit the synchronized lock and repair the tests that failed to detect these gaps (H9, M6–M8). Keep runner failures visible, isolate browser bootstrap budgets and close contexts with separately measured teardown. Exercise the unverified wire and race scenarios.
5. Re-run the exact M2–M6 exit criteria on the remediation commit. **M7 may begin only after the owner reviews evidence that those gates pass. Do not begin M7 on c7249b5.** Live usability/presentation and later deployment/load checks retain their approved milestone scope.
