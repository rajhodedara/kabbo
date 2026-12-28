# Antigravity handoff — Kabbo M1–M6 remediation after the second independent audit

You are the implementation agent for the next M6 remediation pass. **M6 was rejected. Keep milestone 7 suspended.** Repair the M1–M6 defects below, prove the corrections with durable regressions, and return a candidate for independent re-audit. Stop there. You have no authority to approve M6 or begin M7.

## Establish the baseline

1. Record branch, full SHA, `git status --short --branch` and local changes. The audited baseline is `m6-remediation` at `e1d6f89dc06e8f8896ba2a3880341f524a2ec484`. If HEAD has moved, record the intervening diff and reproduce against the audited SHA in isolation. Preserve unrelated work, the three previously modified screenshots and all audit inputs. Do not reset or clean the user's tree.
2. Read `FINAL_AUDIT_REPORT.md` first, then `AUDIT_REPORT.md`, `REMEDIATION_REPORT.md`, `FINAL_VERIFICATION_REPORT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `UI_UX_SPEC.md`, `PLAN.md` and `docs/verification-backlog.md`. Some audit inputs are untracked. Read them from the original workspace before making an archive. Use REQUIREMENTS §§1–7, ARCHITECTURE §§4–11, PLAN decisions A–E and milestone exit gates, and the approved UI rules. Checked boxes and earlier completion claims are insufficient evidence.
3. Look for the private audit evidence at `C:\Users\odeda\AppData\Local\Temp\kabbo-reaudit-e1d6f89-484212`. Useful files include `domain.ts`, `manager.ts`, `fault.ts`, `wire2.ts`, `lifecycle.ts`, `client5.ts`, `background.ts`, `latency.ts`, `timing.mjs`, their logs, `prior/comparison.log`, `wk/`, `wk-on/` and `trace-summary.txt`. Preserve originals. Treat traces as sensitive. If temporary files are unavailable, recreate the scenarios below. The final committed tests must work without this directory. Some probes print the defect or assert the old behavior. Convert those observations into assertions of the **required** behavior.
4. Keep the approved single-process design, server authority, stable slots, one viewer-specific projection path, Socket.IO recovery disabled, production shuffle and security limits. Keep all timers configurable with the approved defaults in milliseconds. Peek 15,000, inspection 3,000, connected turn 30,000, disconnected turn 10,000, post-action 3,000, pre-draw lock 1,500, gift 10,000, final burst 3,000 and grace 90,000. No longer inspection or decision windows, hidden client grace, new gameplay rules, new architecture, deployment, UI polish or forced major dependency upgrades.

## Evidence rules for every task

- Work in the order below. Use small reviewable changes. For each confirmed defect, first run a narrow regression on the baseline and save the failure at the intended assertion. Run it again after remediation. For a risk or coverage gap, state whether it reproduced and retain the positive and negative controls. Never manufacture a failure or silently replace a failed run.
- Use a deterministic server-side test deck, virtual server clock and controllable scheduler for boundary cases. Keep a separate run with production timing and real sockets and browsers. No seed, clock, private-state endpoint, debug action or test fixture in the shipped client or server.
- Check every setup acknowledgment, intended phase, actor and pending obligation before testing a branch. At each step verify exactly 52 unique canonical cards across valid inventory locations, unique stable slot indices and the exact changed cards and hands. Compute expected totals and winners independently from the fixture. Do not use production scoring or projection to generate its own expected answer.
- With time fixed, compare gameplay state, revision and public output before and after a rejection or retry. Separately account for independently due deadlines. Capture all participants' packets at the relevant revision, using barriers instead of sleeps or another player's acknowledgment. A result may appear in multiple later snapshots. Count the terminal decision and scoring execution separately from deliveries.
- Finding IDs H1–H9, M1–M8 and L1–L2 are audit references. **Finding M7 means inadequate tests. Address it in this pass. Project milestone 7 remains out of scope.**

## 1. Settle the full action before scoring or exposing hands

**H1, H7, M1, L2.** Start in `server/src/domain/{kabboEngine,lifecycle,turns,transfer,powers,scoring,projection}.ts`. Extend `r1-regressions.test.ts`, `transfer.test.ts`, `lifecycle.test.ts` and real-socket `wire.test.ts`. Inspect every exit to ENDED, including exhaustion, forfeit and departure inside transfer settlement.

### 1A. Last final actor leaves during another pair's gift

Recreate the audit fixture with A, B, C joining in that order. For the exact numbers use a test RNG returning zero, complete all peeks at time zero, then swap the first draw-pile card matching B's slot-0 rank with the draw-pile top. Do not duplicate a card.

| Time in ms | Action |
| --- | --- |
| 0 | A calls Kabbo before drawing. B and C have the final turns. |
| 100, 200, 300 | B draws, discards, then ends the turn. Verify C is active and undrawn. |
| 400 | A successfully bursts B's slot 0. Verify the vacancy and the multi-card A→B gift due at 10,400. |
| 2,000 | C leaves after the lock. The audited server revealed A and B at 14 and 24 while the gift remained actionable. |
| 2,500 | A chooses slot 0 for the gift. The old server accepted it after ENDED and left stale scores despite hands worth 12 and 26. Repeat from scratch using automatic settlement at 10,400. |

**Required assertions**

- C forfeits immediately, loses access and cannot act. Preserve A's mandatory selection or timeout. Complete C's timeout obligation exactly once in the legal order. Do not silently skip an undrawn turn because an ordinary draw guard rejects it. Verify a full final wait when the last turn produces a normal discard, including an already claimed discard. Skip the wait only when the rules call for it.
- While mandatory work or a required final window remains, assert zero terminal decisions, zero scoring executions, zero ENDED projections and zero premature result or hand disclosures in **every** state, bind, event and acknowledgment. Observe reconnect during settlement too.
- Verify the physical gift moved from the intended slot into B's exact hole once. Verify the independently computed final scores, winner set and eligible revealed hands. The 14/24 and 12/26 observations describe the old fixture. Derive the expected outcome from the correctly settled inventory.
- Repeat with C leaving at 500 during the lock **without** a burst. Verify the automatic draw/discard obligation and final wait. Test immediately before, at and after lock expiry. Ordinary player DRAW and pre-draw CALL remain blocked before equality.

### 1B. Endpoint departure after final-window expiry

Use A and B only. Repeat through the burst at 400. B is the last actor and the final window ends at 3,300. B attempts the same newly vacant slot at 3,299. Verify accepted LATE with exactly one penalty in this fixture. At 3,300 require EXPIRED and reject a fresh burst without penalty. Keep the gift pending and all results private.

Run each row from a fresh fixture.

| Branch | Required regression result |
| --- | --- |
| A leaves at 3,500 | Settle the gift before returning A's remaining hand. Exclude A before selecting the winner. B alone wins by FORFEIT with the actual score. The baseline incorrectly names A with 12 against 36. |
| B leaves at 3,500 | Resolve the gift once before returning B's cards. Only A wins by FORFEIT. Exclude B's hand from results. |
| Neither leaves | Test A giving slot 0 at 3,500 and a deterministic automatic gift at 10,400 separately. The audit controls scored A 12 and B 36. Independently verify the cards and both totals. |
| Transfer and grace due together | Arrange exact ties with a controlled clock or test-only configuration. Cover each endpoint, both endpoints and an unrelated departing seat. Expire windows first, settle the gift once and process the complete equal-time departure batch before choosing winners. Zero survivors means NO_WINNER, one means FORFEIT, otherwise apply the normal rules. |
| Distinct deadlines and delayed wake | Deliver a wake after both deadlines. Preserve chronological order. Distinct grace times must not become simultaneous. Include gift before, at and after final expiry, and a gift command exactly at transfer timeout. |

**Common acceptance.** No nested helper can commit results from a partly processed departure. Count one terminal decision per match and one normal score computation when normal scoring applies. For forfeit and no-winner paths verify one appropriate outcome. Repeat wakes, delivery retries, stale transfers, reconnects, late grace expirations and results-screen departures. No rescoring, change to frozen results or post-end gameplay mutation. Rematch lifecycle controls must still work.

### 1C. Remaining abandonment, exclusivity and King cases

- In two seats, A draws and B leaves. Repeat with a selected power, a King decision and a live initial peek. At the first ENDED publication there must be no actionable draw, `myPendingDraw`, power, gift, live grant, gameplay deadline, unresolved final action or usable burst opportunity. Reconcile inventory under the approved timeout and return rules. Keep legitimate lifecycle deadlines separate.
- Parameterize explicit leave and grace expiry over lobby, peek, active undrawn, pending draw, power targeting, King choice, post-action, each transfer role, an unrelated active actor during a transfer, caller and remaining final seats. Cover exhaustion during automatic draw. Verify public timeout discards exactly once, private hand returns, survivor order, skipped departed seats, all-Done reevaluation, 10-second disconnected first turn and no inherited pause from a previous actor. Test one-card immediate gift and multi-card choice separately.
- Preserve H2. Reject a second draw, conflicting calls, exchanges, discards, power actions and handoff in every incompatible substate without losing the obligation. Test pre- and post-action call during a transfer, then a legal successor turn. Allow only legal late bursts while the transfer remains open.
- Exercise both ingress orders of a previous-discard burst versus draw. A prior successful opponent burst blocks draw until its gift settles. A prior draw expires that discard. Then inspect with King, try the stale burst against the inspected target, and make that target leave. Require EXPIRED_OPPORTUNITY with the decision intact, followed by grant revocation, automatic skip and one public King discard on departure. Separately verify original-card identity revalidation with a controlled invalidated slot. Never expose a replacement face. Dismissal or expiry alone leaves a legal King decision available.

## 2. Unify deadline handling and isolate failures

**M1, M6, H8, L2.** Inspect `server/src/application/{roomController,roomManager,deadlines}.ts`, `domain/kabboEngine.ts` and `adapters/socketGateway.ts`. Extend controller, deadline, cleanup and real transport tests.

### 2A. Chronology and retries

- Create an inspection, hold its wake and deliver an exact cached retry at expiry. Repeat with stale epoch, old sequence, altered duplicate, illegal fresh action and a delayed valid action. The baseline duplicate and stale paths left a stored grant and emitted nothing. Require due transitions to commit and publish independently of the receipt. Do not replay a cached view or change the cached outcome. A request that causes no gameplay or deadline change produces no new gameplay publication.
- Stamp each room ingress once, synchronously, with monotonic server time and a stable room sequence before asynchronous work. Exercise equal timestamps, delayed queue execution and wall-clock changes. Serialize joins, starts, binds, closes, actions and wakes. Recheck owner, epoch and scope after settlement. Bound work without letting a later input overtake unfinished settlement.
- Advance 260 connected turns to 7,800,000 ms. The baseline stopped at turn 257 with a deadline of 7,710,000. Compare with stepping through the same deadlines individually. Require equivalent state and no due work left before the next command is evaluated. Verify exact grant, post/turn, lock, transfer, grace and final-window ties.
- Invalidate a wake after it is queued but before execution. Check room generation, match and timer version again at execution. Reuse a room code, and repeat across rematch. Obsolete callbacks must have no effect.
- Preserve M3. Test the 20th and 21st fresh actions in a second, exact accepted and rejected retries after saturation, changed sequence, turn or body, eviction past 500 receipts, old high-water sequences, sequence gaps, rebind and real epoch rollover. Require the original receipt and revision plus `duplicate=true` for exact current-epoch retries, PAYLOAD_MISMATCH for altered reuse, RATE_LIMITED for the over-budget fresh command and no duplicate effect. Preserve bounded queue and rate protections.

### 2B. Room failure must not take down the process

In an isolated Node child process create two rooms. Inject a throwing test RNG on START_MATCH in one room and catch the command promise at the normal boundary. The audited queue handler at `roomController.ts:391,484–501` created a second rejected promise and exited 1 after logging `room_corrupted`. Exercise an internal wake failure and an invariant failure with a recognizable synthetic secret as well.

**Require** the child to reach an explicit survival marker, complete a valid action in the other room, answer health and shut down normally with exit 0. Assert no unhandled rejection or uncaught exception, no corrupted publication, a controlled safe reply or disconnect, removal of the failed room and **all** its credentials, sockets and timers, and sanitized diagnostic output. Do not hide failures with a global exception handler. Keep separate real aborted chunked request and oversized streamed-body tests, verify controlled abort or closure, 413 for oversize and subsequent health 200. A timed fetch cancellation alone does not exercise a room fault.

## 3. Make lifecycle and ownership verifiable end to end

**H3, H4, H5, H7, H8, M2, M3.** Extend `cleanup.test.ts`, `lobby.test.ts`, `ownership.test.ts`, `rematch.test.ts`, `reconnect.spec.ts` and `r3-multiplayer.spec.ts`.

### 3A. Cleanup, admission and host election

| Reproduce | Require |
| --- | --- |
| A inspects in two-player INITIAL_PEEK and B leaves. Advance past 15,000 ms. Also use a short test peek and a 100 ms ended TTL. The audit saw 18 unchanged ENDED packets in 240 ms. | Revoke the grant on phase exit. Engine and scheduler select only live deadlines. No recurring wake, unchanged broadcast or idle reset. Verify actual registry eviction at the correct deadline. |
| Set test idle TTL to 80 ms and keep a match PLAYING for 155 ms. Repeat in peek, paused transfer and final wait. Disconnect near lobby or ended inactivity expiry. | Never evict active play or shorten valid grace. Use configurable 15-minute lobby and ended inactivity defaults. Verify actual idle eviction, last-seat release and cancellation on genuine activity. |
| Disconnect for the first time in ENDED. Test reconnect in separate fixtures at 89,999, 90,000 and 90,001 ms. Repeat in lobby and play. | Before expiry, preserve entitlement and original deadlines. At or after expiry, deny bind, revoke credentials and delivery, remove eligibility and preserve completed results. Verify the existing active-play behavior remains correct. |
| Fill a configured two-seat lobby with an unused reservation. Hold the callback and issue join or bind exactly at expiry. Race a third join with start in a three-seat room with two ready players, in both forced orders. | Expired reservations free capacity on time. Expired binds fail. Start-first leaves two players and two tokens with join refused. Join-first leaves three players and three tokens and rejects start for the disconnected new seat. Every returned credential belongs to an admitted seat. |
| In a lobby disconnect B and C, then have host A leave. Reconnect C first. Repeat on host expiry and in play. | No host while nobody is connected. C becomes host on the first eligible bind. Otherwise choose the earliest joined connected survivor. Never promote an offline reservation. |
| Retain a controller reference through leave, reservation expiry, room disposal and code reuse. Exercise stale epochs and many short-lived seats and limiter keys in a bounded local test. | Release room entries, reservation/idle/wake handles, tokens, routes, ownership maps, bound-seat history, receipt caches, high-water marks and seat limiter entries as applicable. Expire inactive IP limiter entries without resetting live shared budgets. Reject stale epochs before allocating maps. No stale callback changes a replacement room. Verify behavior beyond `disposeAll()`. |

### 3B. Bind, replacement and stale responses

- Delay queued bind while another state change occurs. Exercise two tabs, replacement during a pending draw, a queued old action and a late old disconnect. Observe actual gateway routing, including before the new bind succeeds and when it fails. Revalidate token and live seat inside serialized ownership changes. No pre-authorization delivery, no route stolen before commit, one current owner, no packets to a displaced or departed socket after release. Await the actual old close separately from the new bind.
- A transport connection alone must not enable commands. Require a current authenticated bind, fresh viewer state and `nextActionSeq`. Drop offline and pre-bind gestures. Stop retries and clear private UI and credentials on kick or invalid session. Verify recovery to home on closure or restart. Keep valid room-scoped credentials for ordinary reconnect.
- Test mid-turn, shorter 4,200 ms remainder, paused transfer, final wait and repeated disconnects. Cap active and paused turn/post budgets without adding time. Preserve the independent gift, lock, inspection, final and grace clocks. Resume only the same turn's budget.
- Hold a fresh DRAW until the same seat is active two turns later. Parameterize the other turn-scoped verbs. Reject obsolete scopes even when the action is legal again. Preserve valid discard-scoped bursts across a handoff. Delay and reverse acknowledgment delivery across replacement, reconnect and rematch. Correlate request, submitting epoch, live match and connection generation. Account explicitly for START_MATCH returning the new match ID. No old feedback, sequence change, rollback, retry or effect. Bursts must still leave immediately with other receipts outstanding.

### 3C. Fresh readiness and two complete matches

Play A/B/C to results in three independent browser contexts. Check identical outcome, sorted scores and hands for all viewers against the independently expected result. Prove readiness was cleared at deal. Have A opt in then withdraw. Have C opt in before B. **Opt-in alone must not authorize a start.** Require separate fresh readiness from B and C. Check the server and controls before and after each action. B starts as earliest eligible. Also test eligible previous host retention, unready and disconnected hosts, fewer than two eligible seats and simultaneous start versus withdrawal or disconnect in both ingress orders.

Verify exclusion notice and route/token release before the first new-match publication. A must receive zero new state, events or private data and cannot reconnect. Verify same code, exactly one match ID increment, new shuffled canonical deck, four occupied slots per participant, 44 in draw, and reset readiness, opt-ins, peek usage, scores, pending work, clocks, windows, receipts, events and client UI. Replay prior-match PEEK_DONE, DRAW, burst, gift, acknowledgment, timer and event with otherwise plausible reused identifiers. Require zero effect. Finish B/C through real gameplay and compare both complete result lists. Replace tests that assume players are “already ready.”

## 4. Protect private views and preserve the original gesture

**H3, H6, M5.** Inspect `client/src/App.tsx`, `net/session.ts`, `state/view.ts`, `components/PlayerHand.tsx`, `GameTable.tsx` and the lobby and results controls. Use the built client, actual server and isolated browsers for the critical reproductions.

### 4A. Delayed snapshots, disconnect and background

1. Establish a valid connection and time estimate. Relay real WebSocket state frames to the actor with **3,600 ms inbound delay**, keeping their order and contents, including the later revocation. Grant a 3,000 ms inspection. The audited DOM showed the face 926 ms after server expiry and 800 ms later. Instrument DOM changes from before delivery so even a brief remount fails. Compare with the absolute grant deadline and current server authorization. Assert no expired face appears, even while the revocation frame is delayed.
2. Repeat for initial, Jack, Queen and King separately, with actor, target as applicable and bystander. Include a visible positive control for each source, independent initial grants, dismissal without selection refund, Done, peek at 14,900 ms capped at 15,000, phase exit, card movement, stale lower-revision snapshots, older matches, delayed binds and uncertain clock offset. Verify the original face only and no replacement face or second delivery channel.
3. Use measured round trips and a conservative estimate in the server deadline clock domain. A rejected snapshot must not reset that estimate. Hide on uncertainty, disconnection or background. Resync on foreground before revealing anything still authorized. Verify expiry even without another state packet. The 250 ms display tick is not a time guarantee. Check draw and pre-call availability near the lock boundary. Preserve all server equality rules.
4. Actually close the transport and take the browser offline with a visible grant. Confirm the server saw disconnect, the private DOM clears immediately, and reconnect after expiry cannot replay it. Switch a real tab to the background with time left, record native `visible → hidden → visible` and require face counts `1 → 0 → 0` when returning after expiry. A synthetic visibility override alone is insufficient. Also test return before expiry without restarting the clock.
5. Actually reload the active player's tab during a pending draw and during a power. Verify a new authenticated bind, identical seat and authorized pending state, no deadline extension, no expired grant and continued legal play. A storage assertion alone is insufficient. Check DOM text, accessible names, attributes, styles, storage and notifications for unauthorized private data. Do not claim previously seen information can be erased from memory.

### 4B. Stale presses, legal vacancy and feedback

- Hold Alice's pointer down on her occupied slot 2 while a burst is open. Have Bob draw and discard, then release without moving. The audit emitted a burst against `disc-22` from a press on `disc-19`. Require **zero commands from that release**, no penalty, gift, revision change or gameplay effect attributable to it. Capture outbound frames and compare against the state just before release.
- Bind the original match, connection, mode, target, slot and applicable turn, discard or transfer scope at gesture start. Test release after mode change, new discard, expired opportunity, replaced connection, rematch, scroll and pointer cancellation. Do not cancel a still-legal burst merely because the turn or an unrelated revision changed. Preserve direct touch, mouse and keyboard actions. One deliberate gesture emits one intended command. For a rapid double tap assert exact emissions and outcomes, including a legitimate late penalty where applicable.
- Verify an eligible actor can target a claimed vacancy during transfer. Empty unclaimed, abandoned and otherwise invalid targets stay unavailable. Preserve giver selection priority, legal non-giver late attempts, explicit open/claimed-risk/expired labels and visible safe mismatch, late, no-penalty and rejection feedback. Check no conflicting draw, exchange, power, end or call controls during mandatory settlement.
- Verify zero-card actors cannot burst, keep, activate Jack or swap. They can draw/discard, inspect with Queen or King and skip. Enforce correct self/opponent targeting and no-target behavior in UI and engine. Test explicit Leave room in lobby, play and results.

## 5. Enforce origin policy and prove the complete wire boundary

**M4, L1, H1, H4, H6.** Inspect `server/src/{cli,index}.ts`, `adapters/{httpRoutes,socketGateway,validation}.ts`, `domain/projection.ts` and shared contracts. Use only local test instances and synthetic sessions.

- Start via the normal entry point without an origin option or environment variable, then with a configured allowlist. The unconfigured audit accepted a foreign supplied Origin for HTTP creation (201), polling (200) and a direct WebSocket bind using a valid test credential. Establish a safe default or require explicit configuration at startup. Keep approved local development and same-origin use working. Document and test treatment of missing and literal null origins per transport, accounting for legitimate same-origin requests. Origin never substitutes for a token.
- Pair allowed and denied tests for create, join, initial polling, direct WebSocket and polling-to-WebSocket upgrade of an existing session. Include an allowed initial polling session with a disallowed upgrade origin. Verify denial at the intended policy boundary using status or server-side reason and absence of unauthorized bind/state. A generic connection error is insufficient. Confirm valid upgrades, strict auth and action schemas, invalid and revoked credentials, no-store, payload and rate limits. Existing-session upgrade coverage was missing in the audit. Do not presume an observed bypass.
- Use typed projected state and public event hooks through the last serializer. Capture and validate decoded HTTP, bind, state, acknowledgment, rejection, kick, error and event envelopes recursively for every viewer. Require the exact allowed nested keys and independently expected faces at that revision. Verify viewer, phase, authorization, source and original inspection identity. Check every collected event. No unapproved internal ID, raw card, deck order, other player's pending draw, premature power rank or target, secret gift, penalty face, credential or pre-settlement hand reveal. Permit only the bootstrap recipient's own credential in the intended response.
- Cover initial, all powers, draw, exchange, swap, dismissal, expiry, burst success, mismatch, late penalty, manual/automatic gift, departure, rebind, exclusion and final results. Change hidden faces and deck order while holding public facts fixed and compare unauthorized observers. Inject an extra forbidden field or face into a test-only copy to prove the checker detects it. Require expected packets and positive actor observations so an empty capture cannot pass.

## 6. Replace weak race, latency and exhaustion evidence

**Finding M7, L2 and `docs/verification-backlog.md`.** Convert the independent experiments into repeatable checked-in tests. Preserve successful H2, H4, H9, M2 and M3 controls. Keep lower-priority recycling cleanup subordinate to correctness.

1. **Real contention.** In `race.test.ts` give two authorized senders a guaranteed rank match on the same third player's occupied slot. Force both arrival orders, then repeat uncontrolled concurrent sends with alternating launch order. Record actual server ingress order and outcomes per trial. Do not await the first ack before sending the competitor. Require exactly one OK for the first legal arrival, one accepted LATE for the other, one physical burst card, one vacancy, one appended hidden penalty when available, one gift into that vacancy and no duplicate effect on either retry. A bound of “at most one” permits zero and fails this gate.
2. **Competing commands.** Cover wrong then correct, handoff without draw, DRAW versus burst and pre-call versus burst in all four orders, equality with relevant deadlines, queued replacement and delayed dispatch. Draw or pre-call first expires the opportunity. Burst first takes its actual effect, including blocking the competing action during a gift. Verify accepted and rejected retries, exact inventory, deadlines, revision and events. Test both MISMATCH and LATE with `penaltyDealt` true and false. No available penalty card must not end play.
3. **Real 150 ms trial.** In `taps.spec.ts` use two actual browsers. Add 75 ms to each direction of the upgraded WebSocket frames. Record frame send, server ingress, ack receipt and visible result. Check both legs were exercised. Delay an earlier valid acknowledgment while delivering its state, send the burst before releasing that ack, then return replies in reverse order. Require the correct first arrival, precise effects and feedback, no rollback, retargeting or duplicate. HTTP routing delays and table visibility do not prove this. The independent 161 ms sample is an observation, not an acceptance threshold.
4. **Recycling and exhaustion.** Force zero, one and several discards in both normal and penalty draws. Prove physical burst top and original discard ID survive recycling, with status retained through penalty and closed by a normal draw. No chained burst or fresh lock. Verify exhausted normal draw settles obligations before terminal scoring. Run deterministic 2–6 seat sequences that actually reach powers, gifts, rejected actions, departure and rematch where eligible. Assert branch coverage, exact locations, score and slot monotonicity after each step. Print the seed on failure.

## 7. Make Windows WebKit evidence repeatable

The independent cold run passed 15/18. First match stalled at `first-match.spec.ts:57` after a screenshot and Call, by which point Bob was active. Privacy reached `privacy.spec.ts:81–82` after a non-power draw despite an outer pending-draw error. In `r3-multiplayer.spec.ts:104` End turn detached during the first match and Charlie became active. All six historically failing cases later passed focused runs with tracing off and on. Tracing slowed static HTML too. These observations support automation overhead and a race against the real post-action window. They do not establish cold Vite as the sole cause. The original six historical failure archives were unavailable.

**Reproduce and verify**

- Run the full cold suite, then the six focused cases with tracing off and on in distinct directories. Include first match, power privacy, refresh/tab hide, two matches, direct tap and 150 ms RTT. Keep the hands-off production timeout case. Compare actual failure traces with the retained re-audit evidence when available.
- Remove optional screenshots and unrelated serial work from expiring decisions. Use deterministic power fixtures and state barriers. Separate an explicit timely End turn or Dismiss test from a natural expiry test. Assert the intended command, ack and handoff. Automatic expiry cannot stand in for a successful explicit action. Keep at least one complete real-time default-budget gameplay path per browser. Never force clicks through detached controls, extend production timers, suppress failures, skip assertions or rely on retries.
- Record setup, browser actionability, actual input dispatch, server receipt, authoritative expiry, visible outcome and cleanup separately. If timing failures persist, compare plain static controls, built assets and Vite, traced and untraced, under comparable conditions. Inspect `test.trace`, browser action logs, network statuses, error snapshots and target ownership. Identify the first failed functional step. Distinguish application latency, automation cost, deadline races and teardown. Mark unknown causes open.
- Keep functional completion markers. Bound and measure socket disconnect, blank navigation, page close and context close independently. Preserve any original error and report cleanup timeouts or failures separately. A swallowed exception or an unobserved close behind `Promise.race` cannot establish successful cleanup. Historical close-only hangs remain unproven until supported by evidence.

## 8. Fresh verification and stop conditions

Verify the final candidate SHA from a fresh checkout or archive with the tracked lockfile. Use new private output directories for every run. Record the environment, commands, SHA, exit codes, counts, durations and artifact locations. Run both dependency audits independently so a known development-only advisory does not prevent browser verification. Example PowerShell commands for a new isolated run follow.

```powershell
git rev-parse HEAD
git status --short --branch
node --version
npm.cmd --version
npm.cmd ci
npm.cmd run typecheck
npm.cmd run build
npm.cmd run test
npm.cmd audit --omit=dev --json
npm.cmd audit --json
$env:CI = '1'
npm.cmd run e2e -- --project=webkit --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/wk-cold
npm.cmd run e2e -- --project=chromium --workers=1 --retries=0 --trace=retain-on-failure --output=evidence/cr-full
```

If using a Git archive, record Git identity at the source immediately before export. Run the non-Git commands inside the archive. Verify the production bundle excludes test controls. Repeat the full WebKit run with a distinct output path and record focused runs using the final test names. Keep cold and warm outcomes separate. Run focused checks for every work package, including built-client probes. No cherry-picking successful retries or rolling failures into an aggregate pass.

**Candidate acceptance checklist**

- [ ] Every confirmed defect has a meaningful baseline failure, a durable passing regression and source evidence. Every open risk has a recorded test outcome or remains explicitly open.
- [ ] No premature reveal, unresolved terminal action, stale score, forfeiting winner, second terminal decision, unauthorized packet, expired private display or stale gesture effect. All tested inventory and fairness invariants hold.
- [ ] Chronological settlement, admission, retry safety, ownership, origin policy, cleanup, host migration and process isolation meet the assertions above. Authenticated recovery and two full matches with changed rosters pass.
- [ ] Clean install, typecheck, production build and all Vitest tests pass. Full Chromium and repeatable full Windows WebKit runs pass with zero retries, no skipped required cases and no concealed teardown failures. Include new tests in the totals. Focused passes alone cannot clear a failed full run.
- [ ] Production-only dependency audit remains clear. Record the full audit separately. Finding M8 previously affected `@vitest/mocker`, `tinypool` and `vitest` in development. Evaluate compatible remediation and document residual exposure. Do not force a breaking Vitest upgrade or use `npm audit fix --force` solely for these warnings. Existing dev-only warnings are tracked separately from the M6 blockers.
- [ ] Preserve original reports and failing evidence. Deliver a new remediation report with exact baseline and candidate SHAs, changed files, finding-by-finding mapping for H1–H9, M1–M8 and L1–L2, reproducible commands, before/after results, independent expected values, browser trace index, remaining limitations and status of each verification-backlog item. Keep raw traces and secrets private. Record any residual L2 duplication without expanding into an architecture rewrite.

If a gate still fails, state **M6 remains blocked**, identify the first failing assertion and preserve its evidence. If all gates pass, report **Ready for independent M6 re-audit**. In either case, stop. Do not start milestone 7, perform deployment or load work, or claim independent acceptance.
