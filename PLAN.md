# Kabbo Private Rooms MVP Implementation Plan

> **Handoff to Antigravity.** Start with M1 only when implementation is requested. Stop for owner review after the isolated prototype and evidence package. M2 requires explicit approval. No prior chat, proprietary agent skill or earlier plan is required.

**Goal** — Let 2–6 guests finish a private match on phones or desktops, preserve hidden information through races and reconnection, and explicitly opt into a fresh match.

**Architecture** — One Node process owns ephemeral rooms. Each room serializes inputs and deadlines into a deterministic TypeScript engine. Only freshly constructed viewer-specific snapshots cross the private boundary.

**Tech Stack** — Node.js LTS, TypeScript, Socket.IO 4.x, Zod, React, Vite, npm workspaces, Vitest and Playwright.

**Spec** — [REQUIREMENTS.md](REQUIREMENTS.md) §§1–7 governs gameplay. [UI_UX_SPEC.md](UI_UX_SPEC.md) governs interaction subject to those rules. Keep [TECH_STACK.md](TECH_STACK.md). Treat [ARCHITECTURE.md](ARCHITECTURE.md) as the implementation contract, [PROJECT_IDEA.md](PROJECT_IDEA.md) as history and [RESEARCH.md](RESEARCH.md) and [POC_RESULTS.md](POC_RESULTS.md) as evidence with limits.

## Global Constraints

- **Final planning handoff, 15 December 2026.** Decisions A–E and the protocol are approved. All production tasks remain unverified. Commands below are for the implementing agent. Preserve the original spikes and historical reports unchanged.
- One standard deck, no Jokers. Exactly 52 distinct canonical cards across draw, discard, pending draw, pending power and occupied slots from deal through end. Inspections and opportunity metadata are references. Configurable maxPlayers within 2–6. Four initial slots 0–3. Never compact, renumber, fill a hole with a penalty or move a forfeited seat.
- Configurable defaults in milliseconds — peek 15000, inspection 3000, connected turn 30000, disconnected turn 10000, post-action 3000, pre-draw lock 1500, transfer 10000, final burst 3000, grace 90000. Server ingress decides races. No automatic Kabbo.
- Server-only secrets, 256-bit guest tokens, crypto.randomInt shuffle, strict runtime Zod input validation, size and rate limits, HTTPS/WSS in production. Restart loses rooms. Target 100 concurrent players across up to 50 rooms within ₹0–₹500/month, subject to measurement.
- Circular desktop and mobile table, stable slots, direct taps, keyboard support, non-color cues, reduced motion and mute. No history, memory aid, accounts, public queue, bots, takeover, chat, reactions, interactive tutorial or features beyond the approved design. No database, distributed coordination or second transport.

---

## Approved decisions and regression cases

Keep the selected stack. Use small functions and one writer per room. Keep clocks, crypto, scheduling and sockets outside the domain. Retain full projections until production measurements justify complexity.

| ID | Binding behavior | Regression case |
|---|---|---|
| A · M2–3 | Earliest-joined active player starts. Allow two distinct initial slots with independent inspection IDs, expiry and dismissal. Done revokes both for that seat. Phase exit revokes all before play. | Peek at 14.9s, enter play at 15s, reconnect and verify no face. Dismissing one earlier grant leaves the other intact and refunds neither. |
| B · M3–4 | Final turns keep capped post-action. Start a full 3s final wait at the end of the last turn if it produced a normal discard, even if claimed. Close attempts on time and settle mandatory actions before scoring. | Discard at t=0, post expires at 3s, transfer starts at 5s, window expires at 6s. Reject a burst at 6s. Reveal only after transfer. Also test an earlier successful claim before turn end. |
| C · M4 | Reveal successful burst face publicly, place it on top, retain physical top on recycle and track original discardId and opportunity independently. No chain or lock reset. Eligible claimed attempts incur late penalties during transfer. | Race for one opponent slot. Second eligible tap incurs one penalty despite vacancy. A stale ID has no effect. Show unmistakable claimed and expired labels. |
| D · M6 | Explicit leave forfeits immediately. Batch simultaneous grace expirations before winner selection. Settle each affected obligation exactly once, transfer before hand return, skip invalid King choice without another look. Preserve remaining final order when caller leaves. | Both transfer endpoints expire together. Verify no duplicate transfer, no abandoned cards, correct zero/one survivor outcome and deferred host election if none connected. |
| E · M6 | Separate opt-in and readiness. Require at least two connected, ready opt-ins. Previous host starts if eligible, otherwise earliest-joined eligible seat starts. Return withdraws one seat. Notify and release nonparticipants before the new deal. | A opts out, C opts in before earlier-joined B. B starts when both ready. A receives no next-match state. Recheck authority if B disconnects before start. |

**Canonical resolutions already available.** Lobby ready and PEEK_DONE are separate. An initial turn has no discard lock. Lock starts on discard, never at handoff. Jack at zero is unavailable despite generic no-target fallback. Queen/King with no opponent target discard normally. A claimed window stays open for late penalties. A pre-draw call closes the previous opportunity, a post-action call preserves it. Zero cards is a score of 0, never an automatic win.

### Evidence and reuse boundary

From `spikes/`, I ran `npm run typecheck`, `npm run test:correctness` and `npm run test:security` on Node v26.13.0. All exited 0. Both adapters passed the shared scenarios. Colyseus logged a connection closure during the negative connection checks. The additional 800ms pause test starts only the Socket.IO server. I did not rerun load trials. No browser or production behavior is established by these results.

| Source under spikes/ | Retain after characterization | Replace or strengthen |
|---|---|---|
| engine/src/kabboEngine.ts, types.ts | Port deck construction, point values, hand sum, Fisher–Yates loop, occupied-slot checks, conservation traversal and clockwise examples in small pieces. | Replace fixed seed, boolean claimed, unrestricted start/rematch, MARK_READY, null swap, missing no-target path and unchecked King destination. Verify identity against the canonical deck, beyond counting distinct IDs. A returned card in an abandoned hand can pass a simple count. |
| engine/src/roomController.ts | Queue recovery pattern, stale-disconnect guard, per-view projection concept. | Rebuild ownership, timers and dedup. Spike uses 16-byte tokens, timestamps at execution, returns success for duplicate rejections and treats stale burst as accepted. Disconnect does not shorten the running turn. Abandonment only handles transfer giver. |
| socketio-proto/src/server.ts and colyseus-proto/src/{server,schema}.ts | Keep Socket.IO acknowledgment and per-socket emission pattern. Preserve comparison as reference only. | Prototype bootstrap accepts client configuration, seed and roster and issues every token. Casts mix internal and client commands. Rejections become public. Pending power type can disclose rank before discard. Never copy these boundaries, wildcard origin, schema decorators or spike lockfile. |
| harness/{correctness,security,clientAdapter}.ts | Translate seeded cases into controlled decks, retain real clients, replace sleeps with state barriers and virtual time. | Promise order cannot establish cross-socket arrival. Assert actual ingress order and both outcomes. Stale test checks slot count only. String searches for selected numeric IDs miss suit/rank leaks and can match prefixes. Captures omit acks, Colyseus reconstructs selected fields. No real expiry or dedicated Jack/Queen audit. |
| harness/benchmark.ts | Retain separate process, workload sizes, percentiles and health sampling. | Rejected acks fall through an empty branch, rematch failures are swallowed, no deliberate call ensures rematch coverage. Delay precedes measurement. JSON of decoded objects is a poor proxy for network bytes. Historical 169,063 sends, 25.53ms p99 and 144.8MB peak in 25×4 over 10 minutes cannot establish acceptance, WAN latency, sustained 50×2, leak freedom or cost. |

### Interfaces and file ownership

All paths below are relative to the root. File groups in braces expand individually. Create on first mention in a milestone, extend thereafter. Keep `spikes/` outside builds, tests and imports.

| Owner | Contract |
|---|---|
| `packages/shared/src/{config,protocol,types}.ts` | GameConfig, public Card (suit and rank), ClientAction, scoped Envelope, ActionAck, ProjectedGameState and safe PublicEvent only. Types and constants, no server imports. |
| `server/src/domain/` | model.ts owns InternalGameState and server Command. cards.ts owns deck and invariant. kabboEngine.ts exports `apply(s: InternalGameState, c: Command, at: number, randomInt: (upper: number) => number): Transition`. Transition carries next state, accepted flag, reason code and public effects. Rejections preserve state. projection.ts exports `projectStateForPlayer(s: InternalGameState, viewer: string, now: number): ProjectedGameState`. |
| `server/src/application/` | roomManager.ts owns code registry and disposal. roomController.ts owns `enqueue(input: RoomInput): Promise<ActionAck>` for validated actions and internal join, bind, close and wake records. Stamp time and sequence synchronously before any await. Commit only checked transitions. deadlines.ts finds the earliest live deadline. |
| `server/src/adapters/` | HTTP and Socket.IO validate inputs, bind identity, serialize allowlisted outputs. index.ts in server/src wires crypto.randomInt, monotonic clock and one scheduler per room. No public test controls. |
| `client/src/` | net/session.ts owns room-scoped sessionStorage and live socket. state/view.ts reconciles matchId and stateRevision. components render only current authorization and local display preferences. |
| `tests/` | unit and integration use Vitest. e2e uses Playwright contexts with separate storage. Test-only fixtures inject decks and clocks in process. No fixture route, seed parameter or server state in the shipped bundle. |

### Approved protocol and test boundaries

- Use a single delivery path with viewer-only activeInspections in state. Include inspectionId, original face, source, target, slot and absolute expiry. Revoke initial grants at Done or phase exit even before expiry. Filter at actual send time, even for queued work. No cached private packets. [Socket.IO recovery](https://socket.io/docs/v4/connection-state-recovery/) can replay missed packets. Leave it disabled, reauthenticate and project afresh. Send serverNowMs in the same clock domain as deadlines. Estimate offset from timed round trips, hide conservatively on uncertain time, background or disconnect, and resync on foreground. Previously seen faces can be recorded by a user.
- Each action requires UUID requestId and matchId (0 in initial lobby). Require turnId on turn actions, discardId on bursts even across a turn handoff, transferId on gifts, inspectionId on dismissal. Bind caller identity to active socket. Avoid a global revision equality requirement on bursts. It would reject legitimate simultaneous late attempts.
- Check ownership and match epoch, then cached outcome before transient legality. Cache accepted and rejected acks per seat and epoch, including original revision, never faces. Reject same ID with changed payload. A 500-entry cache alone allows replay after eviction. Add per-seat monotonic action sequence with a high-water mark, return stale on uncached old sequences, provide next sequence on bind, allocate actionSeq synchronously and emit in order with multiple acknowledgments outstanding. Never wait for an earlier ack to burst. Correlate by requestId and matchId. Allow sequence gaps, ignore stale responses and never use per-seat sequences to order different seats. Retry only the identical envelope. Never retry a tap under a fresh discard. Prevent lobby commands crossing a start boundary.
- Treat MISMATCH and LATE as accepted outcomes with penaltyDealt indicating availability. Rejection never changes game state, revision or public effects. A receipt or independent deadline transition is separate. Apply [architecture §§6–9](ARCHITECTURE.md) for exact envelope fields, retry checks and clock ordering.
- A timer callback only wakes the queue. Before each input settle deadlines due through its stamped time in chronological order. At equality process expiry first, lock permits at equality. At ties expire visibility and windows, settle mandatory timeouts and due departures, then advance the turn once if still current. Invalidate obsolete wakes by generation. Keep lock and final expiry independent of paused clocks. Bound work per pass without letting later commands overtake it.
- Use one socket ownership map inside the queue including initial publication, replacement and close. Reject input until bound. Strictly separate client verbs from internal timers and lifecycle commands. Apply origin checks on HTTP and WebSocket upgrade, cap bytes before parsing and redact logs per [OWASP WebSocket guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html). Room codes invite guests, only tokens reclaim seats.

## Execution and verification

**Order** — M1 tests the table. After owner approval M2 establishes the protected boundary. M3 joins them for the first two-browser finish. M4–M6 add competitive play, powers and lifecycle. M7 and M8 gate release. Intermediate builds stay local. Never advertise a subset as a full game.

**Test cycle for each row below.** Use rigorous red/green cycles for rules, protocol, privacy, security, deadlines and concurrency. For styling and animations use screenshot comparison and manual interaction checks, with automated assertions for hit testing, input, accessibility and visibility. Split parameterized rows by case. Write one failing assertion, run the milestone's focused command filtered with `-t` (Vitest) or `-g` (Playwright), verify the intended failure, add the smallest behavior, rerun green, then refactor. Run the whole listed command before checking the row. Code blocks are test targets inside the named files, not production changes. After each green group review the diff and commit only the reviewed files locally. Never publish remotely. Test snippets illustrate assertions inside the named suites. Define fixtures locally from the described states and use the canonical rules as the expected result, independently of engine output.

### M1 — Can six people reliably tap the table?

**Depends on** owner authorization to begin M1. **Files** `.gitignore`, `package.json`, `package-lock.json`, `tsconfig.base.json`, `{client,server,packages/shared}/{package.json,tsconfig.json}`, `vitest.config.ts`, `playwright.config.ts`, `client/{vite.config.ts,index.html,src/main.tsx,src/components/GameTable.tsx,src/components/PlayerHand.tsx,src/styles/table.css}`, `tests/{fixtures/table.ts,e2e/layout.spec.ts}`, `docs/mobile-check.md`.

- [x] Inspect the root including hidden files. Run `git rev-parse --show-toplevel`, then `git status --short --branch` and `git log -1 --oneline` if present. The original handoff folder already has a local baseline, .gitignore and milestone-1 branch from an interrupted start. Preserve them and any unrelated changes. Verify the three final documents are included in a local planning commit before workspace edits. If handed a fresh copy outside Git, initialize locally with `git init -b main`, ignore node_modules, dist, coverage, *.tsbuildinfo, test-results, playwright-report, logs and .env secrets, review staged paths and commit the planning documents, spike sources and spike lockfile as the baseline. Switch to a local milestone-1 branch if needed. Never stage dependencies or touch original experiment files.
- [x] Establish npm workspaces, strict TS, root Vitest restricted to tests/unit and tests/integration, Playwright Chromium and WebKit using Vite on localhost. Define root scripts test = vitest run, e2e = playwright test, typecheck = tsc -b, build = typecheck then Vite build and server compilation once M2 lands. Pin a compatible Node LTS and npm version in the root manifest and record actual versions. Install React, React DOM, Vite and its React plugin in client, TypeScript, corresponding type packages, Vitest and @playwright/test for development. Leave server and shared as empty workspace packages with no gameplay code. Provide root dev script running Vite in client. Use a development-only dynamic import for the fixture and verify the production build excludes it. Use npm install to create the lock, then verify a clean install. Keep fixture entry in test/dev only.
- [x] Render a synthetic table of seats with playerId, nickname, connected, abandoned and slots of {slotIndex, occupied}. GameTable emits (playerId, slotIndex) only. Pin local bottom, clockwise opponents, center piles, 2×2 base hands. Record bounding boxes before removing slot 1, forfeiting a seat and appending penalties. Require identical coordinates for unaffected base targets at fixed viewport.
- [x] Try dedicated scrollable penalty strips with visible range and empty placeholders. Exercise 2–6 seats at 320×568, 375×667, 390×844, reversed dimensions and 1280×800, long names, six hands of eight, one large hand and sparse historical indices above 52. Scroll must never trigger a burst. Preserve slot identities, focus and deliberate scroll offset. Test every reachable slot center against actual hit testing and emitted identity.
- [x] Record screenshots, measured CSS sizes, misses and accidental taps on a physical narrow phone in both orientations. Aim for 44×44. Proposed gate for smaller targets or overflow is at least 29/30 correct prompted selections per orientation and zero unintended commands, including timed off-screen targets. If unreachable or slow, compare a different radial spacing or overflow design and seek review before integrating it. No silent list, confirmation step or compacting.

```ts
// layout.spec.ts, fixture exposes the last selected seat and index
const slot = page.getByTestId('p4-3')
const before = await slot.boundingBox()
await page.getByRole('button', { name: 'Append penalty' }).click()
expect(await slot.boundingBox()).toEqual(before)
await slot.tap()
await expect(page.getByTestId('selection')).toHaveText('p4-3')
```

- [x] Give the owner a reproducible phone check in docs/mobile-check.md. On a trusted LAN run `npm run dev -- --host 0.0.0.0`, open the displayed LAN address on the phone and stop the server afterward. Provide seat count, long names, remove-slot, forfeit, append-penalty, overflow and reset controls, plus the last emitted seat/slot and command count. Prompt 30 selections per orientation including edge, center-adjacent and initially off-screen slots. Record device, browser, viewport, zoom, intended/actual IDs, latency, misses and unintended selections.
- [x] Deliver portrait, landscape, overflow and desktop screenshots under `docs/m1/`, minimum and maximum clickable width and height in CSS pixels by viewport and engine, clipping/overlap findings, exact test commands and counts including failures, reproduction steps and remaining issues. Report physical results as pending until supplied. Do not infer human accuracy from automation.

**Verify** `npm ci`, `npm run typecheck`, `npm run build`, `npx playwright install chromium webkit`, `npm run e2e -- layout.spec.ts` with hasTouch enabled, then the physical check. **Exit** geometry, direct selection and human checks pass. Emulation alone cannot clear the gate. **Stop here.** Report the prototype and any failures to the owner. Wait for physical feedback and explicit approval before M2.

### M2 — Secure room to first private peek

**Depends on** completed M1 gate and explicit owner approval. Apply A. **Files** shared and server files in the ownership table, `server/src/adapters/{httpRoutes,socketGateway,validation}.ts`, `server/src/domain/inspection.ts`, `tests/fixtures/{room,deck,clock}.ts`, `tests/unit/{cards,projection,deadlines}.test.ts`, `tests/integration/{lobby,wire}.test.ts`, root package scripts.

- [x] Characterize deck construction against all 4×13 pairs, reject duplicate, missing and substituted identities. Inject deterministic integer choices only in tests. Deal four per seated player with Fisher–Yates. Assert conservation after every accepted input and unchanged state after rejection. On invariant failure stop the room before publication and log only a safe error code.
- [x] Create a one-host lobby via POST /api/rooms, join via POST /api/rooms/:roomCode/join, return only {roomCode, playerId, sessionToken} with no-store. Generate unique six-character uppercase codes with collision retry and 32 random token bytes. Serialize last-seat joins against start. Reject over-capacity, in-match joins, client seeds/config, invalid nicknames, forged identity, unsupported verbs and wrong-room tokens.
- [x] Apply proposed initial limits of 4 KiB per request/message, 1–24 trimmed printable nickname characters excluding controls and bidi overrides, 10 bootstrap attempts/minute/IP, 20 actions/second/seat with a bounded queue. Test limit and limit+1, reconnect churn and shared IP use. Constrain origins, validate handshake and nested action variants strictly, render names as text. Tune limits against M8.
- [x] Implement queued ownership, scoped receipts, wake handling and SET_READY/START_MATCH. Test unready host, missing connection, non-host, double start, two simultaneous binds, old close, expired unused reservation, rejected duplicate and receipt eviction. One ready guest alone cannot start. Seat reservation expiry proposed at 30s before first bind.
- [x] Exercise INSPECT_INITIAL, DISMISS_INSPECTION and PEEK_DONE. Refuse repeated, third, invalid, late or post-Done selections. Verify two concurrent grants, dismissal by ID, per-seat Done revocation and all-seat phase revocation under A. All active Done or 15s advances once. Inspect only for owner, including reconnect at expiry−1ms versus expiry. Test late wake, stale wake and one malformed command followed by a valid one.
- [x] In wire.test.ts capture every decoded HTTP response, snapshot, ack, error, kick and event for each viewer. Compare exact allowed shapes and independently expected faces at that revision. Mutate hidden ranks and shuffle unseen order while keeping public facts fixed. Require identical observer outputs. Include a deliberately injected unauthorized face to prove the checker detects it. Repeat the suite for every new action in M3–M6.

```ts
// projection.test.ts, deal, observer and owner are fixture values
const view = projectStateForPlayer(deal, observer, 2999)
expect(view.players[0].slots[0]).toStrictEqual({ slotIndex: 0, occupied: true })
expect(view.activeInspections).toEqual([])
expect(projectStateForPlayer(deal, owner, 2999).activeInspections).toHaveLength(1)
expect(projectStateForPlayer(deal, owner, 3000).activeInspections).toEqual([])
```

**Verify** `npm run test -- cards projection deadlines lobby wire`, `npm run typecheck`. **Exit** two real sockets reach first turn with exactly 44 draw cards, no foreign faces and one owner per seat. Stop on any disclosure. Audit the output path before adding more private states.

### M3 — First playable match in two browsers

**Depends on** M1 table gate, M2 and B. **Files** extend shared contracts, engine, deadlines, projection, gateway, client main and table. Add `server/src/domain/{turns,scoring}.ts`, client net/session and state/view, `client/src/components/{HomeScreen,LobbyScreen,ResultsScreen}.tsx`, `tests/unit/{turns,scoring}.test.ts`, `tests/e2e/first-match.spec.ts`, extend wire and Playwright config.

- [x] Test all 52 point values, holes, empty hand, negative total and tied minima. Sum only remaining non-abandoned hands at ENDED. Construct exact winner IDs independently of caller. Fail any pre-end score or unauthorized hand face.
- [x] Drive create → invite code → join → ready → host start → peek/dismiss → Done in isolated contexts. Start the real test server and Vite via Playwright webServer with same-origin proxy. Bind only after authenticated snapshot. Display current seat, deck count, legal controls and clocks from state. Store only credentials and preferences, never cards.
- [x] Reject out-of-turn/double DRAW. Show myPendingDraw to drawer only. DISCARD_DRAWN or EXCHANGE_DRAWN with occupied own slot publishes only outgoing face. Verify kept face disappears. Every normal discard creates one opportunity and absolute lock. Post deadline = min(turn deadline, completion + 3000). END_TURN or expiry hands off without resetting lock. At lock−1 reject draw/pre-call, at lock allow both in separate runs.
- [x] Support CALL_KABBO before draw or after action exactly once. Reject unresolved actions. Verify clockwise wrap 3→4→1→2 in four seats. Test disconnected/connected turn budgets, auto-draw/discard, pending discard, post expiry, no automatic call, final wait and reveal. Recycle all but physical top when needed. Impossible normal draw settles obligations then scores.
- [x] Run the two-browser flow through an exchange, discard, call, last turn and server results with identical scores. Include a hands-off timeout run. This local slice deliberately exercises normal actions only. Burst attempts and power use are the next two increments.

```ts
// scoring.test.ts, scoreHand consumes occupied or empty slots
expect(scoreHand([{slotIndex: 0, card: {rank: 1, suit: 'clubs'}},
                  {slotIndex: 1, card: {rank: 13, suit: 'hearts'}}])).toBe(-1)
expect(scoreHand([])).toBe(0)
```

**Verify** `npm run test -- turns scoring wire`, `npm run e2e -- first-match.spec.ts`. **Exit** both contexts finish without developer intervention and neither receives premature results. Review post-action pacing before introducing competitive gestures.

### M4 — Bursts, transfers and exhaustion under contention

**Depends on** M3 and C. **Files** `server/src/domain/{bursts,transfer}.ts`, extend cards, turns, engine, projection, controller, deadlines, shared contracts, validation, GameTable and PlayerHand. Add `client/src/state/interaction.ts`, `tests/unit/{burst,transfer,exhaustion}.test.ts`, `tests/integration/race.test.ts`, `tests/e2e/taps.spec.ts`, extend wire.

- [x] Build a transition table for UNCLAIMED, CLAIMED_OPEN and EXPIRED. Any eligible player including caller may guess. Match rank only (K♥ matches K♣, J differs from Q). Mismatch appends exactly one unseen penalty, leaves target and window intact. Publish the burst face as physical top without changing the opportunity ID. Own success leaves a hole. Same-target late race penalizes once before testing occupancy. Wrong ID, expired or zero-hand actor rejects without penalty. No chains.
- [x] Opponent success reserves the exact hole. One card transfers immediately, otherwise only giver can TRANSFER_CARD from an occupied slot, or uniform random occupied choice at 10s. Leave giver hole. Save both remaining turn and post budgets, block conflicting actions, keep inspection, grace, lock and final deadlines running. Test a claimed final window expiring mid-transfer and exact-once reveal after settlement.
- [x] Force recycling during penalty and normal draw with zero, one and several discards. Check retained top and opportunity identity, no deck order leak. Record failed attempt with penaltyDealt false at exhaustion and continue. Generate legal and rejected sequences for 2–6 seats, assert all card locations and slot monotonicity after every step, print failing test seed.
- [x] Race two real sockets in both forced orders plus repeated uncontrolled runs. Compare server ingress sequence to winning seat. Cover wrong then correct, duplicate winner, duplicate rejection, draw versus burst, pre-call versus burst, handoff without draw, timer at equality, delayed queue and replacement during dispatch. No state mutation from a failed request or duplicate.
- [x] Delay the acknowledgment for a valid earlier request while leaving its state delivery intact. Trigger a burst and assert the server receives it before releasing that ack. Deliver replies in reverse order. Verify one effect, no revision rollback, no cross-seat sequence ordering and no retry on a new opportunity. Assert accepted MISMATCH and LATE with penaltyDealt true and false. Compare full game state, revision and public output before and after each rejection with virtual time held fixed.
- [x] Bind pointer-down to match, mode, opportunity and slot. Cancel on scroll, mode change or stale release. One gesture sends one request. Label open, claimed with penalty risk, expired and mandatory transfer explicitly. Uniform targets, no hint based on rank. Test rapid double taps and 150ms simulated round trip in two browsers. Log perceived delay separately from server ordering.

```ts
// transfer.test.ts, virtual clock, post due at 3000 and turn at 30000
// Fixture pauses at 1000 and resolves at 9000
expect(resumed.postActionDeadlineMs).toBe(11000)
expect(resumed.turnDeadlineMs).toBe(38000)
expect(resumed.pendingTransfer).toBeNull()
```

**Verify** `npm run test -- burst transfer exhaustion race wire`, `npm run e2e -- taps.spec.ts`. **Exit** one success per opportunity, exact penalties, no lost deadlines or secret gifts. If network order disagrees with recorded ingress, inspect timestamp placement and queue serialization. Never introduce client timestamps or compensation without rule approval.

### M5 — Powers and private visibility through every transition

**Depends on** M4. **Files** `server/src/domain/powers.ts`, extend engine, inspection, turns, projection, validation, protocol, interaction, view and GameTable. Add `tests/unit/powers.test.ts`, `tests/e2e/privacy.spec.ts`, extend wire.

- [x] USE_POWER consumes a pending J/Q/K exclusively. POWER_INSPECT permits one occupied self slot for Jack or one occupied opponent slot for Queen/King. Reject repeat and invalid targets. Complete J/Q with one normal public discard. Never publish power rank before completion. Exercise ordinary exchange and discard of each power without activation.
- [x] Keep King selection separate from face visibility. After dismissal or expiry, KING_SWAP rechecks player, original card and both slots, never revealing the given card. KING_SKIP and timeout discard exactly once. Cover K♥, missing targets on entry or before selection, and invalidation after inspection. No legal Queen/King target means ordinary discard without inspection.
- [x] At zero cards verify active draw/discard, Queen and King look, skip, no exchange, Jack, swap or burst. Assert disabled controls and matching rejection without penalty. Test timeout before inspection and after King look.
- [x] Parameterize initial, Jack, Queen and King over actor, target and bystander. Inspect frames before, during and after discard, movement, dismissal, tab hide, refresh and expiry. Verify pending draw survives authorized reconnection only. No suit, rank or internal identity in hidden DOM, accessibility tree, styles, storage, notifications or old animation nodes.

```ts
// privacy.spec.ts, private inspection is unmounted on dismissal
await actor.getByRole('button', { name: 'Dismiss inspection' }).click()
for (const page of [actor, target, bystander])
  await expect(page.getByTestId('inspection-face')).toHaveCount(0)
await expect(actor.getByRole('button', { name: 'Skip swap' })).toBeEnabled()
```

**Verify** `npm run test -- powers projection wire`, `npm run e2e -- privacy.spec.ts`. **Exit** every power works across contexts, every authorized face has a tested end, no hidden value crosses an unauthorized boundary. Reject any second private delivery path that bypasses projection.

### M6 — Disconnect, departure and another match

**Depends on** M5 and D/E. **Files** `server/src/application/sessions.ts`, `server/src/domain/lifecycle.ts`, extend manager, controller, deadlines, engine, powers, transfer, projection, protocol, validation, gateway, session, view, LobbyScreen and ResultsScreen. Add `tests/unit/lifecycle.test.ts`, `tests/integration/{ownership,rematch,cleanup}.test.ts`, `tests/e2e/reconnect.spec.ts`, extend wire.

- [x] On disconnect shorten current remaining time to min(remaining, 10000), including paused budget, cap post window accordingly. Subsequent disconnected turns start at 10s. Rebind before 90s cancels grace only. Test 89999/90000/90001ms, repeated flaps, final wait, paused transfer, obsolete disconnects, simultaneous tabs and a queued old action. Kicked client drops secrets and stops reconnecting. No buffered offline actions.
- [x] Test LEAVE_ROOM and grace expiry in lobby, peek, pending draw, pending power, both transfer roles, unrelated current player during transfer, caller and remaining final seats. Resolve obligations once, shuffle remaining cards into draw, invalidate token and inspections, keep seat marker, skip abandoned turns and recompute all-Done. A paused old turn must never resume over a new seat.
- [x] Migrate host on departure or expiry to earliest joined connected survivor. If none connected, defer election until a valid bind. Test one survivor wins by forfeit regardless of score, none produces no winner. Freeze results after end.
- [x] Exercise OPT_IN_REMATCH, SET_READY, RETURN_TO_LOBBY and eligible host START_MATCH under E. Test host opt-out, unready or disconnected host, reverse opt-in order and simultaneous start/withdrawal. Verify nonparticipants are released before any private or public new-match packet. Verify same code, incremented matchId, fresh 52-card shuffle, four each and reset peek counts. Clear old timers, events, dedup, scores, windows, ready flags and UI. Replay old transfer, burst, ack, timer and event with reused local IDs. No new match changes.
- [x] Dispose unused reservations, empty rooms and idle lobby/ended rooms. Start with configurable 15-minute lobby/ended inactivity, never expire an active match or cut short grace. Test code reuse against old callbacks, release timers, sockets, tokens, limiters and maps. Show restart/room-closed recovery back to home.

```ts
// ownership.test.ts, fixture disconnects with 4200ms remaining
expect(offline.turnDeadlineMs).toBe(connected.turnDeadlineMs)
expect(rebound.turnDeadlineMs).toBe(offline.turnDeadlineMs)
expect(rebound.players.find(p => p.id === owner)?.connected).toBe(true)
```

**Verify** `npm run test -- lifecycle ownership rematch cleanup wire`, `npm run e2e -- reconnect.spec.ts`. **Exit** recovery never extends authorization or a clock, no abandoned cards or sessions survive, and two consecutive matches complete in the same room.

### M7 — Usability and release-candidate browser checks

**Depends on** M6. **Files** `client/src/components/{HowToPlayModal,Settings,TurnClock}.tsx`, `client/src/state/effects.ts`, `client/src/styles/accessibility.css`, extend screens, view, interaction, table CSS, shared avatar contract, server validation and projection. Add `tests/e2e/{journey,accessibility}.spec.ts`, extend layout, privacy, taps and docs/mobile-check.md.

- [ ] Cover nickname, code-only invite link, initials/color avatar and optional preset, connection and readiness text, host controls, concise rules and independent mute/motion settings. No uploads, fake controls or permanent feed. Check keyboard-only completion, visible focus, screen-reader names, numeric countdown and active seat ring, distinct paused, post, peek, transfer and final states. Check text contrast at least 4.5:1 for normal text.
- [ ] Drive brief effects from confirmed state and typed public events with matchId, eventId and stateRevision. Deduplicate, cancel on resync, keep overlays outside hit testing. Follow UI_UX_SPEC.md §§5–7. Include sliding draws, 3D private flips, exchanges, burst impact and particles, incorrect flash/shake, face-down penalty flight, transfer and King swap, dramatic KABBO! announcement and ripple, sequential reveal, animated scores, confetti and celebratory winner announcement. Capture normal and reduced-motion evidence. Test mute and Skip. Effects cannot delay input, prolong private faces or obscure legal targets.
- [ ] Reveal server results only after ENDED, sequentially over a proposed 3–5s with Skip. Assert same ascending totals, negative and empty hands, caller marker, tie, forfeit or no-winner outcome with skip and reduced motion. Rematch controls stay responsive.
- [ ] Repeat M1 against live 2–6 context rooms in both orientations including penalty overflow, stale gestures, mid-power refresh, transition animations and large historical slot indices. Compare payload and render time as sparse slots accumulate. If growth matters, render a window of indexed placeholders with the same stable coordinates. Never cap penalties or renumber slots.

```ts
// accessibility.spec.ts, compare independently run copies of one fixed deal
await animated.getByRole('button', { name: 'Skip animation' }).click()
await expect(animated.getByTestId('results')).toHaveText(expectedResults)
await expect(reduced.getByTestId('results')).toHaveText(expectedResults)
```

**Verify** `npm run e2e`, `npm run build`, repeat physical checklist. **Exit** every action usable by keyboard, pointer and touch, no motion-dependent outcome, no unsupported disclosure. Reopen layout only on recorded misses, occlusion or measurable slowdown.

### M8 — Validate an actual release candidate

**Depends on** M7. Local checks precede any separately authorized hosting or spend. **Files** `Dockerfile`, `.dockerignore`, `server/src/adapters/{health,logger}.ts`, server index and root scripts, `tests/integration/{operations,metrics}.test.ts`, `tests/load/{run,metrics}.ts`, `docs/{runbook,release-evidence}.md`.

See the [release runbook](docs/runbook.md) and [verification results](docs/release-evidence.md).

- [x] Serve built Vite assets and Socket.IO from one process behind HTTPS/WSS. Test origin, payload, rate and session rejection, static file boundaries, absent test entrypoints, graceful shutdown, clean restart and invalidated room handling. Public /health provides liveness. Restrict detailed CPU, RSS, heap, loop lag, room, connection, timer and queue counts to operators. Verify logs exclude tokens, room invite codes, hands, raw payloads and request bodies.
- [x] Define root load script as `tsx tests/load/run.ts` targeting an isolated test instance via KABBO_LOAD_URL. Require explicit test target. Use separate generator process, default production timers and controlled legal workloads including calls, powers, bursts, transfers, replacements, rematches and room churn. Check every acknowledgment including setup. Assert progress per room, real rematch counts, no silent skips and resource return after cleanup.
- [x] Unit-test metrics with deliberate rejection, timeout, stalled room and known delay. Count accepted ordinary actions and accepted gameplay penalties separately from expected rejections, unexpected acks, transport failures and missing responses. Report input-to-ack and input-to-visible p50/p95/p99 including both legs of injected delay, server queue wait and actual transport bytes. Sample server and generator independently.
- [ ] Run 25×4 and 50×2 for 30 minutes each, a jitter trial, then at least 4 hours with create/play/rematch/dispose churn. On an approved candidate host verify idle connections, TLS, restart, regional latency, memory and CPU headroom and current all-in monthly price including traffic. Record build, host, configuration, raw aggregate results and repeatability. No provider recommendation from historical prices.

```ts
// metrics.test.ts, three sent, one accepted, one unexpected refusal, one timeout
expect(report.sent).toBe(3)
expect(report.unexpectedRejections).toBe(1)
expect(report.timeouts).toBe(1)
expect(report.passed).toBe(false)
```

**Verify** from root with the isolated test URL configured for load commands.

```powershell
npm ci
npm run typecheck
npm run test
npm run build
npm run e2e
docker build -t kabbo:review .
npm run load -- --rooms=25 --players=4 --minutes=30
npm run load -- --rooms=50 --players=2 --minutes=30
npm run load -- --rooms=25 --players=4 --minutes=10 --rttMs=150 --jitterMs=40
npm run load -- --rooms=50 --players=2 --minutes=240 --churn
```

**Release decision** — Require zero unexpected rejections, timeouts, leaks of hidden information, invariant failures, stuck rooms or duplicate effects. All disposed-room resources must return to baseline. Investigate increasing post-cleanup heap floors across successive hours. Proposed performance gates are p99 queue wait below 50ms, p95 action-to-ack below 300ms in the 150ms RTT trial, peak RSS below 80% of host limit and total cost within budget. Agree thresholds before trials. A failed trial blocks release. Profile serialization, sparse slots, fan-out and host saturation first. Revisit full snapshots or host sizing only with a measured bottleneck. A finite soak cannot establish leak freedom.

## Review checklist

| Canonical section | Primary proof |
|---|---|
| §1 deck and scoring | M2 deck identity, M3 scoring, M4 exhaustion |
| §2 readiness and peek | M2 lobby and projection, M6 departures |
| §3 turns and powers | M3 first match, M5 powers and privacy |
| §4 burst and transfer | M4 races, M6 interrupted transfers |
| §5 call and end | M3 order, M4 final expiry, M6 forfeits |
| §6 time and lifecycle | M2 deadline ordering, M3 and M4 clocks, M6 ownership and rematch |
| §7 security and UX | M1 physical trial, M2–M6 wire checks, M7 browser journey, M8 operational gates |

Antigravity should report each gate with local commit IDs, environment, exact commands and results, deviations, unresolved issues and evidence paths. Planning approval does not establish that any production component has passed. The first handoff ends at M1.
