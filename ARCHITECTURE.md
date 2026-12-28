# Kabbo — System Architecture (`ARCHITECTURE.md`)

**Status** — Current architecture, including unified deadlines, `CommandLedger`, client session and clock ownership, and bots.

**Stack** — Node.js 26, TypeScript and Socket.IO on the server. React, Vite and TypeScript in the browser.

**References** — [Overview](README.md), [Canonical requirements](REQUIREMENTS.md), [runbook](docs/runbook.md), [UI](UI_UX_SPEC.md), [stack](TECH_STACK.md), [release evidence](docs/release-evidence.md), [historical spike results](POC_RESULTS.md).

---

## 1. High-Level System Architecture

Kabbo is a **single-process Modular Monolith** structured around a **lightweight Hexagonal (Ports & Adapters)** core—avoiding excessive factories, repositories, or enterprise abstractions without concrete benefit. All game rules live in a pure, deterministic, framework-independent TypeScript domain engine, while Socket.IO, HTTP room endpoints, Zod validation, `crypto.randomInt` CSPRNG, and timers act as thin adapters around it.

```mermaid
flowchart TB
    subgraph Clients["Browser Clients (Desktop & Mobile)"]
        UI["React + Vite SPA<br/>(Circular Table, Animations, Accessibility)"]
    end

    subgraph Server["Node.js LTS Modular Monolith"]
        HTTP["HTTP API Adapter<br/>(Create Room, Join/Validate, /health)"]
        SIO["Socket.IO Transport Adapter<br/>(Auth Handshake, Room Sockets, Acks)"]
        RM["RoomManager<br/>(Invite Codes, Room Registry, TTL Cleanup)"]
        RC["RoomController (Per-Room)<br/>(Serialized Command Queue, Dedup, Timers, Sessions)"]
        ENG["Pure Kabbo Engine<br/>(State Machine, 52-Card Invariant, Projection)"]
        RNG["RNG Port<br/>(Prod: crypto.randomInt | Test: Seeded PRNG)"]
    end

    UI <-->|"HTTPS (JSON)"| HTTP
    UI <-->|"WebSocket (Socket.IO)"| SIO
    HTTP --> RM
    SIO --> RC
    RM --> RC
    RC --> ENG
    ENG -.->|"Dependency Inversion"| RNG
```

**Why this fits:**
- **Zero distributed-state complexity:** Use one writer per room in a single process. Verify the 100 CCU / 50 room target in M8.
- **Deterministic concurrency:** Every room owns an isolated `RoomController` with an explicit sequential promise queue, eliminating async race conditions during concurrent bursts.
- **Strict inward dependencies:** `ENG` never imports `socket.io`, `node:http`, `setTimeout`, or session-token logic.

---

## 2. Component Responsibilities & Dependency Boundaries

| Package / Module | Responsibility | Allowed Dependencies |
| --- | --- | --- |
| **`packages/shared`** | Canonical TypeScript types for `Card`, `ProjectedGameState`, `ClientAction`, `ServerEvent`, `GameConfig`, and error codes. | None (pure types & constants) |
| **`server/domain` (Pure Engine)** | Game rules, state transitions, 52-card conservation assertion, scoring, `projectStateForPlayer()`, and `RngPort` interface. | `packages/shared` only |
| **`server/application` (`RoomController`, `RoomManager`)** | Per-room FIFO command queue, `requestId` deduplication, guest session tokens, seat-ownership revalidation, timer scheduling (`setTimeout`), room TTL/cleanup. | `packages/shared`, `server/domain`, Node `crypto` |
| **`server/adapters` (`http`, `socket.io`, `logger`)** | HTTP room creation/lookup, Socket.IO handshake auth, per-socket `state` emission, strict Zod validation, `/health` metrics. | `packages/shared`, `server/application`, `socket.io`, `zod` |
| **`client/` (React + Vite)** | Responsive circular table UI, local 3s inspection countdown display, optimistic-free server-confirmed animations, reconnection token persistence, accessibility/reduced-motion. | `packages/shared`, `socket.io-client` |

---

## 3. Target Project Directory Structure

A simple npm workspace monorepo with three packages (`shared`, `server`, `client`):

```text
kabbo/
├── package.json                  # Workspace scripts (dev, build, test, lint)
├── tsconfig.base.json
├── packages/
│   └── shared/
│       ├── package.json
│       └── src/
│           ├── types.ts          # Card, Slot, Phase, ProjectedGameState
│           ├── protocol.ts       # ClientAction, ActionAck, ServerEvent contracts
│           └── config.ts         # Default configurable timers & room limits
├── server/
│   ├── package.json
│   └── src/
│       ├── index.ts              # Process entrypoint & graceful shutdown
│       ├── domain/
│       │   ├── kabboEngine.ts    # Pure state machine & conservation checks
│       │   ├── projection.ts     # projectStateForPlayer() & leak-free views
│       │   ├── scoring.ts        # Ace=-1, K♥=0, J/Q/K=10, 2-10=face
│       │   └── rng.ts            # RngPort function type only, injected at server entry
│       ├── application/
│       │   ├── roomController.ts # Serialized queue, timers, sessions, dedup
│       │   └── roomManager.ts    # Invite codes, room creation, idle/ended TTL
│       └── adapters/
│           ├── httpRoutes.ts     # POST /api/rooms, POST /api/rooms/:code/join, GET /health
│           └── socketGateway.ts  # Socket.IO auth middleware, events, acks
├── client/
│   ├── package.json
│   └── src/
│       ├── net/                  # Socket.IO client, sessionStorage token, reconnect
│       ├── state/                # Client UI state + non-blocking animation queue
│       ├── components/
│       │   ├── HomeScreen.tsx
│       │   ├── LobbyScreen.tsx
│       │   ├── GameTable.tsx     # Circular seating, center piles, turn ring
│       │   ├── PlayerHand.tsx    # Stable slot grid + overflow handling
│       │   ├── ResultsScreen.tsx # Sequential reveal, scores, rematch opt-in
│       │   └── HowToPlayModal.tsx
│       └── styles/               # Dark-first tokens, reduced-motion media queries
└── tests/
    ├── unit/                     # Vitest pure engine, security projection, timers
    ├── integration/              # Vitest + socket.io-client protocol & races
    └── e2e/                      # Playwright multi-browser & mobile viewport tests
```

---

## 4. Game State Machine & Gameplay Substates

```mermaid
stateDiagram-v2
    [*] --> LOBBY: Room Created
    LOBBY --> INITIAL_PEEK: Host starts with at least two, all connected and ready
    INITIAL_PEEK --> PLAYING: All active seats done or peek timeout
    state PLAYING {
        [*] --> AWAIT_DRAW
        AWAIT_DRAW --> PENDING_DRAW: DRAW after any lock
        AWAIT_DRAW --> TURN_END: Legal pre-draw call
        PENDING_DRAW --> ACTION_DONE: Exchange or discard
        PENDING_DRAW --> PENDING_POWER: Use power
        PENDING_POWER --> ACTION_DONE: Resolve power or discard if no target
        ACTION_DONE --> TURN_END: End, legal call or deadline
        TURN_END --> AWAIT_DRAW: Another turn remains
    }
    PLAYING --> FINAL_BURST_WAIT: Last final turn ends with normal discard, claimed or unclaimed
    PLAYING --> ENDED: No last discard or impossible draw after settlement
    FINAL_BURST_WAIT --> ENDED: Window expired and mandatory work settled
    ENDED --> INITIAL_PEEK: Eligible host starts with at least two eligible seats
```

Forfeit can end any active phase after settlement. Return to lobby is per seat. Do not reset the entire room when one player withdraws.

- **Initial peek.** Track distinct used slots, done flag and independent grants per seat. Reject repeated slots and a third selection. Dismissal removes one grant without refund. PEEK_DONE revokes that player's initial views immediately. Phase exit removes all initial grants before first play projection. Earliest-joined active seat starts without a lock.
- **Normal action.** Move the drawn card between exclusive locations. Exchange publishes only the displaced face. Jack at zero is unavailable. Queen or King without targets discards normally. King stores the inspected target and original card identity separately from inspection visibility, rechecking both players and slots before swap. The swap choice survives face expiry. Timeout uses no hidden strategy.
- **Opportunity.** Normal discard creates UNCLAIMED and starts the 1500ms lock. Only a successful rank match changes it to CLAIMED_OPEN. Reveal and stack the burst card without chaining. Keep physical top on recycling and track the original discardId and status separately. Draw, pre-draw call or final expiry changes the opportunity to EXPIRED. Post-action call preserves it. Build the final queue clockwise from after the caller, excluding caller and abandoned seats. Caller remains burst-eligible.
- **Transfer.** Reserve the exact hole. Auto-give a sole card, otherwise permit the giver to choose or sample uniformly from occupied slots at 10s. Empty the giver slot. Block conflicting actions. Late attempts remain possible under §8. No transferred face is public.

---

## 5. State and publication boundary

Server-only InternalGameState holds config, roster with join order and stable seat/slot indices, deadlines, peek usage, current phase and substate, caller, final queue, scores and winners. Enforce the exact standard deck across drawPile, discardPile, pendingDraw, pendingPower and occupied slots. Grant records and opportunity metadata reference cards without adding inventory. Keep tokens, ownership, receipts and timer handles outside the engine.

- Track room-scoped monotonic stateRevision, numeric matchId (initial lobby 0), turnId and distinct discardId, transferId and inspectionId within a match. Never infer opportunity identity from the current top card.
- Store activeInspections per viewer keyed by inspectionId. Each grant contains source, targetPlayerId, slotIndex, original face and absolute expiresAtMs. Cap initial grants at the phase deadline. Never resolve an old grant against a replacement card.
- Construct `projectStateForPlayer(state, playerId, nowMs)` by allowlist at actual send time for the current owner only. Include serverNowMs, IDs, revision, phase, legal controls, public seat/status information, countdowns, draw count, public top, opportunity and transfer metadata. Slots contain only slotIndex and occupied until ENDED. Only then publish remaining eligible hands, scores and winners. No hidden IDs, deck order, premature power rank or target hints.
- Send myPendingDraw only to drawer, null elsewhere. Include activeInspections as a viewer-only array filtered by current authorization and `nowMs < expiresAtMs`. Return an empty array otherwise. Remove expired grants through queued transitions. Projection itself is pure. Never replay an inspection via another event, receipt or reconnect buffer.

## 6. HTTP and Socket.IO contracts

Validate all untrusted inputs with strict Zod schemas including nested variants. Cap body and packet size before parsing. Limit origins at HTTP and upgrade, throttle per IP and seat, bound queues. Reject client-supplied actor, roster, seed, configuration and internal commands. Use safe reason codes.

- POST /api/rooms and POST /api/rooms/:roomCode/join take nickname and optional preset avatar ID. Return only the joining seat's {roomCode, playerId, sessionToken} with no-store, status 201 and 200 respectively. GET /health provides public liveness only.
- Socket auth uses {roomCode, playerId, sessionToken}. On successful bind send fresh state with nextActionSeq for that seat. The action envelope requires {requestId, matchId, actionSeq, action}. Use UUID requestId and positive safe integer actionSeq. Require the following additional fields according to verb.

| Scope | Actions and fields |
|---|---|
| Room / current epoch | SET_READY(ready), START_MATCH, OPT_IN_REMATCH, RETURN_TO_LOBBY, LEAVE_ROOM |
| Inspection | INSPECT_INITIAL(slotIndex), PEEK_DONE, DISMISS_INSPECTION(inspectionId) |
| Turn, require turnId | DRAW, DISCARD_DRAWN, EXCHANGE_DRAWN(slotIndex), USE_POWER, POWER_INSPECT(targetPlayerId, slotIndex), KING_SWAP(ownSlotIndex), KING_SKIP, END_TURN, CALL_KABBO |
| Opportunity | BURST_ATTEMPT(discardId, targetPlayerId, slotIndex) across handoff, independent of turnId and current revision |
| Transfer | TRANSFER_CARD(transferId, slotIndex) |

Use turnId at envelope level where required. Other verb arguments belong to action. Derive actor from authenticated seat. Unicast state, action acknowledgments and kicked reason. Allowlist public_event {eventId, matchId, stateRevision, type, payload} to current participants for effects only. No raw engine objects or private inspection event.

## 7. Ordering and deadlines

1. Stamp each ingress synchronously with monotonic server time and room sequence before asynchronous work. Serialize joins, starts, binds, disconnects, actions and wakes in one room FIFO. Never await network acknowledgments inside it. Catch failures without poisoning the queue. Stop corrupted rooms before publishing.
2. Schedule the earliest live deadline. A callback only wakes the queue, guarded by room generation, epoch and timer version. Before each input settle deadlines through its ingress time chronologically. At equality expire grants/windows first, settle due transfers and simultaneous departures, then process still-current phase or turn deadlines once. A lock permits action at equality. Recheck scope after every settlement.
3. On normal completion set post deadline to min(turn deadline, completion + 3000ms), including final turns. Allow END_TURN or an unused legal call. Expiry hands off without restarting lock or closing the opportunity. Turn timeout auto-draws and discards, discards pending draw, skips unresolved power and discards it, or ends a completed turn. Never auto-call.
4. Transfer stores both remaining turn and post budgets. Restore only for the same live turn. Grace, inspection, lock, transfer and final clocks continue. When the last final turn ends after a normal discard, start a fresh 3000ms wait even if claimed. On expiry close bursts immediately. Await outstanding mandatory settlement before scoring. All durations use GameConfig.

## 8. Retry safety and outcomes

- Allocate actionSeq at send time in ascending order per seat and match. Emit immediately on the current bound connection with multiple requests in flight. Never gate a burst on receipt of an earlier ack. Correlate replies by requestId and epoch. Ignore obsolete replies. Never buffer gestures offline or retarget on reconnect.
- In the queue verify owner and epoch, then look up the request before checking transient legality. Keep the last 500 outcomes per seat and match keyed by requestId with normalized payload and sequence. An identical retry returns the original ack plus duplicate=true, without new effects. Reject altered reuse. Reject uncached sequences at or below the high-water mark even after eviction. Accept gaps without waiting. Track the highest processed sequence across rebinds and reset on new epoch. Sequence bookkeeping never determines order between seats.
- ActionAck contains requestId, matchId, accepted, stateRevision and an outcome or safe rejection reason. A mismatch or qualifying late attempt is accepted with outcome MISMATCH or LATE and penaltyDealt true or false. Append exactly one hidden penalty if available. Otherwise record the failure and continue. Validate eligibility and target address before late classification, but test claimed status before current occupancy so the same-slot race counts.
- Malformed, unauthorized, ineligible, obsolete and otherwise illegal commands are rejected privately. No penalty, transition, revision increment or public effect from rejection. Separate receipt bookkeeping and independently due timer transitions from gameplay. Never include faces in acks.

## 9. Guest ownership and fresh reconnection

Use `crypto.randomBytes(32)` per seat, stored client-side in room-bound sessionStorage. Never place tokens in links, logs or public state. Revalidate inside the queue, atomically replace the socket, kick the previous owner and ignore stale disconnects. Reject commands before bind. Keep Socket.IO connection state recovery disabled. On transport reconnect reauthenticate and issue only a new projection. A kicked client stops retrying.

Disconnect starts 90s grace and caps a running or paused active budget at min(remaining, 10s), also capping post time. New disconnected turns start with 10s. Reconnect before grace expiry cancels grace only. Never extend a deadline. Hide private faces on disconnect, tab hide or uncertain clock offset. Resync on foreground using serverNowMs and measured round trips. Drop expired faces even if received late.

## 10. Hidden-Information Security & Threat Model

| Threat | Mitigation |
| --- | --- |
| **Inspecting network traffic / DevTools for opponent cards or deck order** | Server excludes deck order, unauthorized faces and other players’ pending draws in allowlisted `ProjectedGameState` or `public_event`s. |
| **Reconnecting to replay or extend a 3s peek / Jack / Queen / King inspection** | `activeInspections` stores server-side `expiresAtMs`; expired entries are purged before projection and `INSPECT_INITIAL` / `POWER_INSPECT` counters are server-authoritative. |
| **Malformed payloads, oversized JSON, or nickname abuse** | **Zod** runtime validation on all untrusted HTTP & Socket.IO payloads; Socket.IO `maxHttpBufferSize` payload cap, per-socket/IP rate limits, and nickname length/charset validation. |
| **Spoofing `actorId` in action payloads** | Server binds `actorId` exclusively from the authenticated `socket.data.playerId`—client-supplied `actorId` is rejected. |
| **Bursting with stale `discardId` or timing attacks** | Server ignores client timestamps; burst validity is determined strictly by server ingress order and `burstWindow.discardId`. |
| **Session token interception** | `256-bit` `crypto.randomBytes` tokens; production deployment requires **HTTPS/WSS** exclusively. |
| **Predictable deck shuffle** | Production `RngPort` uses Node's `crypto.randomInt` CSPRNG (not `Math.random` or seeded PRNG). |

---

## 11. Lobby Lifecycle, Host Migration, Abandonment & Rematches

- **Lobby:** 2–6 players (configurable `maxPlayers`). Players join via 6-character uppercase room code, toggle `ready`, and host clicks `START_MATCH` only when **at least 2 seated players are present AND all participating players are connected and ready**.
- **Initial Peek Separation:** Lobby readiness is separate from initial inspection completion (`PEEK_DONE` ends a player's peek early; `PLAYING` begins when all active players send `PEEK_DONE` or the 15s peek timer expires).
- **Host Migration:** If `hostPlayerId` explicitly leaves or their 90s grace period expires, `RoomController` promotes the earliest-joined connected non-abandoned player without interrupting play.
- **Departure.** Explicit leave forfeits immediately. Batch all grace expirations at the same instant before winner selection. Settle each affected obligation once, including a transfer for either departing endpoint before returning hands. Resolve pending draws and powers by timeout rules. Auto-skip an invalidated King choice without a new look. Revoke credentials and inspections, privately shuffle remaining hands into draw, retain seat markers, recompute peek completion and skip departed final seats even if the caller leaves. Defer migration if no survivor is connected. One remaining player wins by forfeit, none means no winner. Freeze completed results.
- **Rematch.** In ENDED, opt-in and readiness are separate. RETURN_TO_LOBBY withdraws only that player. Recompute eligibility and start authority in the queue on every roster change and START_MATCH. Include only connected, ready, opted-in seats. Require at least two. Retain previous host if eligible, otherwise earliest-joined eligible participant starts. Notify and release others before publishing the new deal. Retain room code, increment matchId, reset all match data and deal a fresh shuffled deck.

## 12. Frontend Interaction Modes, Responsive Circular Table & Animation Architecture

- **Interaction Modes:** Explicit mode state derived from `ProjectedGameState` (`PEEK`, `BURST_ONLY`, `MY_TURN_DRAW`, `MY_TURN_EXCHANGE_OR_DISCARD`, `POWER_TARGET`, `KING_SWAP_CHOICE`, `MANDATORY_TRANSFER`, `POST_ACTION`, `FINAL_BURST_WAIT`) so a tap cannot be confused between bursting and exchanging.
- **Circular Table & Stable Slots:** CSS/SVG radial seating puts the local player at bottom (`0°`) and opponents clockwise. Each player's hand renders by fixed `slotIndex` (`0..3` in a 2×2 grid, plus appended penalty slots `4+`)—empty slots render as dashed/ghost placeholders so remaining cards never shift.
- **Non-Blocking Animation Queue:** Animations (`Draw`, `3D Flip Inspect`, `Burst`, `Penalty`, `King Swap`, `Kabbo Ripple`, `Final Reveal`) are driven by `public_event` + `state` diffs, never block input or alter server deadlines, and honor `prefers-reduced-motion` + user settings.
- **Private Inspection Timer:** Client starts a 3s visual countdown from `expiresAtMs`, hides the card immediately at `0ms` (or on early tap), and discards the local card reference.

---

Use explicit open, claimed (late penalty risk) and expired text. Direct taps use the original opportunity ID. Giver selection takes priority during transfer. Revoke both initial faces on Done or phase exit, including any animation copies. Preserve initial-based avatars with optional custom preset selection, a dramatic KABBO! ripple, expressive card movement, sequential skippable reveals and celebratory winner effects under UI_UX_SPEC.md. Respect mute, reduced motion and non-color cues.

## 13. Error Handling, Logging & Observability

- **Structured JSON Logs (`stdout`):** Log room lifecycle (`room_created`, `match_started`, `match_ended`, `room_disposed`), connection/auth failures, and unexpected exceptions with an internal correlation ID, excluding invite codes—**never** log card identities, `drawPile`, or `sessionToken`s in production logs.
- **Invariant Protection:** `assertCardConservation(state)` runs after every transition in tests and can run in production as a guarded check (logging critical alert + terminating corrupted room cleanly if ever triggered).
- **Health.** Public GET /health reports liveness. Restrict detailed memory, connection, room, CPU, timer, queue and event-loop metrics to operators.

---

## 14. Testing Strategy

1. **Unit Tests (`Vitest` — `server/domain`):**
   - Deterministic seeded tests for every rule: scoring (Ace `-1`, `K♥ = 0`), all 3 powers, zero-card restrictions, own/opponent bursts, late vs. stale bursts, deck recycling, total exhaustion, abandonment, forfeit, and 52-card conservation.
   - Explicit hidden-information projection tests for **Initial Peek, Private Draw, Jack, Queen, King**, and **expired inspection non-replay on reconnect**.
2. **Integration Tests (`Vitest` + `socket.io-client`):**
   - Full room lifecycle, concurrent burst races, `requestId` deduplication, timer pause/resume during transfers, seat-kick on reconnect, malformed/unauthorized action rejection, and wire-payload leak scans.
3. **E2E & Usability Tests (`Playwright`):**
   - Multi-tab desktop + mobile viewport (`375×667`) tests for 2–6 players, touch-target spacing, reduced-motion mode, and mid-game browser refresh reconnection.
4. **Pre-Launch Deployment Validation:**
   - Multi-hour soak test with room churn (create/play/rematch/dispose) and sustained **50-room (50×2, 100 CCU)** benchmark on the selected production host.

---

## 15. Deployment Strategy & Scalability Path

- **MVP Deployment:** Single containerized Node.js LTS process serving both the built Vite static bundle (`client/dist`) and Socket.IO WebSockets over HTTPS/WSS on one origin. Hosting costs and actual production capacity remain **unverified** until deployment load/soak tests on the chosen provider (candidates within ₹0–₹500/month: Railway Hobby, Fly.io, Hetzner CX22, or Oracle Cloud Always Free).
- **Scaling Path (Post-MVP):**
  - *Capacity gate.* The historical 25×4 trial counted 169,063 Socket.IO sends. The benchmark ignored negative acknowledgments in its failure count and swallowed rematch errors. Accepted totals are unknown. Delay was outside the timed interval. Require corrected acknowledgment accounting, measured latency, sustained 50×2 and churn on the candidate host before claiming capacity.
  - *Horizontal (if needed later):* `@socket.io/redis-adapter` alone only routes pub/sub broadcasts—it does **not** solve distributed authoritative room ownership, single-writer routing, or failover. Multi-node scaling would require consistent-hash room-affinity routing (or migrating `RoomController` to single-writer actors such as Cloudflare Durable Objects), which `server/domain` supports with zero rule rewrites.

---

## 16. Spike Reuse Review, Accepted Limitations & Resolved UX Decisions

### Spike Reuse Review
- **Audit & selectively reuse** proven spike logic and tests (`kabboEngine` state transitions, 52-card conservation checks, `correctness.ts` & `security.ts` scenarios), while rewriting production boundaries cleanly:
  1. Inject `RngPort` (`crypto.randomInt` in production, seeded PRNG in tests) instead of `mulberry32`.
  2. Add `activeInspections` 3s expiry tracking + non-replay on reconnect, `PEEK_DONE`, `KING_SKIP`, and 3s post-action decision window.
  3. Store `{ requestId -> ActionAck }` outcomes, `matchId`/`turnId`/`transferId` guards, and monotonic `stateRevision`.
  4. Add Zod validation, rate/payload caps, and `RoomManager` idle/ended room TTL cleanup.

- **Current Scope & Modules:**
  - *Bots:* Solo and mixed human/bot rooms are implemented and preserved in the current codebase (superseding the older MVP exclusion).
  - *Unified Domain Deadlines:* [deadlines.ts](server/src/domain/deadlines.ts) provides a single phase-gated `getEarliestDeadline` policy shared by domain settlement ([kabboEngine.ts](server/src/domain/kabboEngine.ts)) and application wake scheduling ([roomController.ts](server/src/application/roomController.ts), with [application/deadlines.ts](server/src/application/deadlines.ts) re-exporting it).
  - *Command Ledger:* [commandLedger.ts](server/src/application/commandLedger.ts) encapsulates the bounded per-seat/per-match FIFO deduplication cache, payload-hash verification, and high-water sequence tracking outside the legality and ownership logic in [roomController.ts](server/src/application/roomController.ts).
  - *Client Ownership & Clock Recovery:* [http.ts](client/src/net/http.ts) validates room create/join responses and maps server error codes; [sessionOwner.ts](client/src/state/sessionOwner.ts) enforces single session ownership with intent invalidation before fetch/restore, `AbortController` cancellation, and busy-through-bind timeout/cancel recovery; [clockSync.ts](client/src/state/clockSync.ts) implements `unsynced`/`syncing`/`synced`/`recovering`/`exhausted` with bounded backoff (`0.5s`, `1s`, `2s`), manual retry, single in-flight measurement, visibility-hide invalidation, and conservative inspection hiding; [useGameSession.ts](client/src/state/useGameSession.ts) owns the single session/clock lifecycle and timers/listeners; [tableView.ts](client/src/state/tableView.ts) holds pure slot/view derivation.
  - *Strict Test Typechecking:* [tsconfig.tests.json](tsconfig.tests.json) covers all `tests/**/*.ts` and `client/src/vite-env.d.ts` separately from the Docker app build (`npm run typecheck:app` vs. `npm run typecheck:tests`).
- **Accepted MVP Limitations & In-Memory Failure Policy:**
  - Active rooms exist strictly in single-process memory with no persistence guarantee (server restart or crash drops active rooms, room codes, and sessions).
  - No public matchmaking, automatic bot takeover, or chat/reactions (Post-MVP).
  - Browser memory cannot prevent a user from screenshotting/remembering a legitimately revealed 3s card.
- **Dropped `START_MATCH` Ack Exception:** Because advancing `matchId` retires the old-epoch `CommandLedger` entries and high-water mark, retrying an already-accepted `START_MATCH` returns `{ accepted: false, reason: 'STALE_MATCH', matchId: oldEpoch, stateRevision }` rather than `duplicate: true`. Clients treat authoritative `state` broadcasts/resyncs as the source of truth and reconcile without issuing a second start or rolling back state.

### Decision & Documentation Index

| Document | Role |
| --- | --- |
| [README.md](README.md) | Runtime, local commands, CI overview, current scope, and quick links |
| [REQUIREMENTS.md](REQUIREMENTS.md) | Canonical gameplay, bot, delivery, security, and UI requirements |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Current module boundaries, retry/ordering contracts, and ownership design |
| [docs/runbook.md](docs/runbook.md) | Production packaging, HTTPS/WSS proxy, metrics, and load trial procedures |
| [docs/release-evidence.md](docs/release-evidence.md) | Local engineering and load evidence; hosted sign-off status |
| [docs/mobile-check.md](docs/mobile-check.md) | Physical mobile usability checklist and measured tap-target dimensions |
| [docs/verification-backlog.md](docs/verification-backlog.md) | Open verification backlog items |
| [UI_UX_SPEC.md](UI_UX_SPEC.md) | Visual, motion, accessibility, and circular-table UI specification |
| [TECH_STACK.md](TECH_STACK.md) | Technology choices |

*Historic reports & planning artifacts (retained as point-in-time references, not canonical specs):* [PLAN.md](PLAN.md), [POC_RESULTS.md](POC_RESULTS.md), [AUDIT_REPORT.md](AUDIT_REPORT.md), [ASTRA_REAUDIT_REPORT.md](ASTRA_REAUDIT_REPORT.md), [REMEDIATION_REPORT.md](REMEDIATION_REPORT.md), [FINAL_AUDIT_REPORT.md](FINAL_AUDIT_REPORT.md), [FINAL_VERIFICATION_REPORT.md](FINAL_VERIFICATION_REPORT.md), [M7_COMPLETION_REPORT.md](M7_COMPLETION_REPORT.md), [UI_REFINEMENT_REPORT.md](UI_REFINEMENT_REPORT.md).

### Resolved UI/UX Decisions (Physical Validation Pending)
1. **6-Player Mobile Circular Table:** Preserved on both desktop and mobile; an isolated **6-player responsive layout prototype** (testing narrow screens, stable slots, penalty overflow, and direct-tap accuracy) will be built and validated before full UI polish.
2. **Post-Action Pacing:** Configurable **3-second post-action decision window** for `End Turn` or `Call Kabbo` (auto-ends turn on expiry; normal 30s turn deadline still applies; bursting remains active; 1.5s pre-draw lock and transfer pause preserved).
3. **Lobby & Rematch Readiness:** Start requires **≥2 seated players with all participating players connected and ready**; rematches require **explicit opt-in**.
