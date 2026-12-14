# Kabbo — System Architecture (`ARCHITECTURE.md`)

**Status:** Proposed MVP Architecture for Review & Approval  
**Stack:** Node.js LTS + TypeScript + Socket.IO (Backend) | React + Vite + TypeScript (Frontend)  
**References:** [PROJECT_IDEA.md](file:///d:/Kabbo/PROJECT_IDEA.md), [UI_UX_SPEC.md](file:///d:/Kabbo/UI_UX_SPEC.md), [TECH_STACK.md](file:///d:/Kabbo/TECH_STACK.md), [POC_RESULTS.md](file:///d:/Kabbo/POC_RESULTS.md)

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
- **Zero distributed-state complexity:** No Redis, no database, and no cross-process locks are needed for 100 CCU / 50 rooms.
- **Deterministic concurrency:** Every room owns an isolated `RoomController` with an explicit sequential promise queue, eliminating async race conditions during concurrent bursts.
- **Strict inward dependencies:** `ENG` never imports `socket.io`, `node:http`, `setTimeout`, or session-token logic.

---

## 2. Component Responsibilities & Dependency Boundaries

| Package / Module | Responsibility | Allowed Dependencies |
| --- | --- | --- |
| **`packages/shared`** | Canonical TypeScript types for `Card`, `ProjectedGameState`, `ClientAction`, `ServerEvent`, `GameConfig`, and error codes. | None (pure types & constants) |
| **`server/domain` (Pure Engine)** | Game rules, state transitions, 52-card conservation assertion, scoring, `projectStateForPlayer()`, and `RngPort` interface. | `packages/shared` only |
| **`server/application` (`RoomController`, `RoomManager`)** | Per-room FIFO command queue, `requestId` deduplication, guest session tokens, seat-ownership revalidation, timer scheduling (`setTimeout`), room TTL/cleanup. | `packages/shared`, `server/domain`, Node `crypto` |
| **`server/adapters` (`http`, `socket.io`, `logger`)** | HTTP room creation/lookup, Socket.IO handshake auth, per-socket `state` emission, targeted `inspect_result` delivery, `/health` metrics. | `packages/shared`, `server/application`, `socket.io` |
| **`client/` (React + Vite)** | Responsive circular table UI, local 3s inspection countdown display, optimistic-free server-confirmed animations, reconnection token persistence, accessibility/reduced-motion. | `packages/shared`, `socket.io-client` |

---

## 3. Proposed Project Directory Structure

A simple npm/pnpm workspace monorepo with three packages (`shared`, `server`, `client`):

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
│       │   └── rng.ts            # RngPort + crypto.randomInt prod adapter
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
    LOBBY --> INITIAL_PEEK: Host starts (>=2 ready players)
    INITIAL_PEEK --> PLAYING: All ready OR 15s peek timer expires

    state PLAYING {
        [*] --> AWAIT_DRAW: Turn starts (pre-draw lock 1.5s)
        AWAIT_DRAW --> PENDING_DRAW: DRAW
        AWAIT_DRAW --> TURN_END: Pre-draw CALL_KABBO (after lock)
        PENDING_DRAW --> ACTION_DONE: EXCHANGE_DRAWN / DISCARD_DRAWN
        PENDING_DRAW --> PENDING_POWER: USE_POWER (J / Q / K)
        PENDING_POWER --> ACTION_DONE: J/Q inspect OR K swap/skip
        ACTION_DONE --> TURN_END: END_TURN / Post-action CALL_KABBO / 3s Post-Action or 30s Turn Timeout
    }

    PLAYING --> FINAL_BURST_WAIT: Last final-round turn ends with open burst window
    PLAYING --> ENDED: Last final-round turn ends (no open burst) OR deck exhausted on draw OR <=1 active player
    FINAL_BURST_WAIT --> ENDED: 3s final burst timer expires (and any pending transfer resolves)
    ENDED --> INITIAL_PEEK: Host starts REMATCH (>=2 opted-in ready players)
    ENDED --> LOBBY: Return to lobby
```

**Cross-cutting Substates & Scoped Identifiers:**
- **Scoped IDs & Monotonic Revision:** Every match has a unique `matchId`, every turn has `turnId`, every burst opportunity has `discardId`, every transfer has `transferId`, and every authoritative snapshot carries a monotonically increasing `stateRevision`. Delayed commands or obsolete timer callbacks referencing an old ID are rejected safely.
- **`burstWindow` Lifecycle:** Explicitly tracks `status: 'UNCLAIMED' | 'CLAIMED_OPEN' | 'EXPIRED'`, `discardId`, `card`, `claimedByPlayerId`, and `expiresAtMs`.
  - `UNCLAIMED`: First matching burst succeeds; mismatch incurs 1 penalty card and leaves `UNCLAIMED`.
  - `CLAIMED_OPEN`: Another player already succeeded on this `discardId` and the next player has not drawn (or `FINAL_BURST_WAIT` has not expired) -> any burst attempt incurs 1 late penalty card.
  - `EXPIRED`: Next player drew, pre-draw Kabbo called, or `FINAL_BURST_WAIT` expired -> attempts are rejected without penalty. Chain bursting is never permitted, and expired opportunities never reopen.
- **`pendingTransfer`:** `{ transferId, fromPlayerId, toPlayerId, targetSlotIndex, expiresAtMs, pausedTurnRemainingMs }` — pauses the active turn timer and post-action decision timer while blocking conflicting actions until resolved or 10s timeout. All pending transfers and penalties resolve before final scoring.
- **`activeInspections`:** Per-player map of active private inspections (`{ source, targetPlayerId, slotIndex, card, expiresAtMs }`) capped at configurable `3000ms`, cleared on `DISMISS_INSPECTION` or expiration.

---

## 5. Authoritative State Model & Per-Player Projection

### Server-Only Authoritative State (`InternalGameState`)
Contains the full 52-card truth:
- `drawPile: Card[]` (exact shuffled order)
- `discardPile: DiscardEntry[]`
- `players[].slots: { slotIndex: number, card: Card | null }[]`
- `pendingDraw: { playerId, card } | null`
- `pendingPower: { playerId, powerType, powerCard, inspectedTarget } | null`
- `activeInspections: Record<string, ActiveInspection>` (each with `expiresAtMs`)
- `burstWindow`, `pendingTransfer`, `kabboCallerId`, `finalTurnsRemaining`, `scores`, `winnerIds`

### Per-Player Sanitized Projection (`projectStateForPlayer(state, playerId, nowMs)`)
Internal state types (`InternalGameState`, `drawPile`, full `Card` arrays) remain strictly server-only. Every broadcast constructs an **explicit allowlisted** `ProjectedGameState` object (with monotonic `stateRevision` and `matchId`):
1. **Deck:** Only `drawPileCount: number` is ever included.
2. **Player Slots:** For all phases except `ENDED`, slots expose `{ slotIndex, occupied: boolean }` only—**never** `card`. In `ENDED`, remaining cards of non-abandoned players are revealed.
3. **Pending Draw:** `myPendingDraw` is populated **only** when `pendingDraw.playerId === playerId`; all other players receive `null`.
4. **Private Inspections:** If `activeInspections[playerId]` exists and `nowMs < expiresAtMs`, the projection includes `activeInspection: { source, targetPlayerId, slotIndex, card, expiresAtMs }`; if `nowMs >= expiresAtMs`, it is omitted and purged. **Never** included for other players, and **never** replayed once expired.

---

## 6. Client–Server Message Contracts

### HTTP Endpoints (Pre-Socket Lobby Bootstrap)
- `POST /api/rooms` `{ nickname }` → `201 { roomCode, playerId, sessionToken }`
- `POST /api/rooms/:roomCode/join` `{ nickname }` → `200 { roomCode, playerId, sessionToken }`
- `GET /health` → `200 { status, rssBytes, roomsCount, activeConnections, eventLoopLagP99Ms }`

### Socket.IO Handshake & Events
- **Handshake `auth`:** `{ roomCode, playerId, sessionToken }`
- **Client → Server:**
  - `action` `{ requestId: string, matchId?: string, turnId?: number, action: ClientAction }` (validated at runtime via **Zod**) with Socket.IO **`ack` callback** `({ accepted: boolean, duplicate?: boolean, reason?: string, stateRevision?: number })`
  - `ClientAction` union: `SET_READY`, `START_MATCH`, `INSPECT_INITIAL`, `PEEK_DONE`, `DISMISS_INSPECTION`, `DRAW`, `EXCHANGE_DRAWN`, `DISCARD_DRAWN`, `USE_POWER`, `POWER_INSPECT`, `KING_SWAP`, `KING_SKIP`, `BURST_ATTEMPT` (`discardId`), `TRANSFER_CARD` (`transferId`), `CALL_KABBO`, `END_TURN`, `OPT_IN_REMATCH`, `RETURN_TO_LOBBY`, `LEAVE_ROOM`.
  - **Edge-case power contracts:** If a power has no valid target (e.g., Jack at 0 cards is rejected; Queen/King when all opponents have 0 cards), the power card is discarded normally without an inspection step. `KING_SWAP` revalidates that both the inspected opponent slot and chosen own slot are still occupied before swapping.
- **Server → Client (Unicast to `playerId`'s active socket):**
  - `state` `ProjectedGameState` (includes `matchId`, `turnId`, `stateRevision`, and allowlisted fields)
  - `inspect_result` `{ matchId, source, targetPlayerId, slotIndex, card, expiresAtMs }` (unicast only on legal inspection; never replayed if expired)
  - `kicked` `{ reason: 'REPLACED_BY_NEW_SESSION' | 'ROOM_CLOSED' }`
- **Server → Room (`io.to(roomCode)`):**
  - `public_event` `{ eventId, matchId, stateRevision, type, payload }` (used strictly for non-blocking animations and brief toast notifications, deduplicated on client by `eventId` + `matchId` so old-match events never replay on rematches).

---

## 7. Command Serialization, Timer Scheduling & Burst Arbitration

1. **Ingress Timestamp & Queue Serialization:** `RoomController` stamps `receivedAtMs = Date.now()` and a monotonic `ingressSeq` at server ingress, then chains every client action, connection event, and timer callback onto a single per-room promise queue (`this.queue = this.queue.then(..., err => ...)`). Unexpected errors inside a queued task are caught, logged, and never permanently break/poison the room's promise chain.
2. **In-Queue Revalidation & Obsolete Timer Rejection:** When a queued command executes, `RoomController` revalidates `(playerId, socket.id)` seat ownership, permissions, and `matchId`/`turnId` freshness. Timer callbacks capture `{ matchId, turnId, timerToken }` and are silently ignored if stale when they execute. Player commands and timer expirations share the exact same FIFO queue, guaranteeing deterministic ordering.
3. **Timer Pause/Resume Table During Mandatory Transfer:**
   - **Paused:** Active `turnDeadlineMs` and `postActionDeadlineMs` (remaining ms saved and restored on transfer completion).
   - **Active (NOT paused):** `transfer.expiresAtMs` (10s), `grace:<playerId>` (90s disconnect grace), `activeInspections` (3s).
   - **Post-Action Decision Window:** Completing a normal turn action starts a configurable `3s` post-action window (`END_TURN` or `CALL_KABBO`), capped by `turnDeadlineMs`. When it expires, the turn ends automatically while preserving any open burst window and the `1.5s` pre-draw lock.

## 8. Idempotency and Request Deduplication

- Every client `action` carries a client-generated UUID `requestId`.
- `RoomController` stores `{ requestId -> ActionAck }` (the **exact original outcome**, not blindly `accepted: true`) in a bounded FIFO/LRU map (max 500 entries per player, cleared on new `matchId`).
- Repeated `requestId`s return `{ ...originalOutcome, duplicate: true }` without re-executing `kabboEngine`. Requests carrying an old `matchId` are rejected cleanly without mutating the new match.

---

## 9. Guest Authentication, Room Authorization & Reconnection

1. **Guest Identity:** No accounts or passwords. Joining/creating a room issues a `playerId` + `256-bit` random `sessionToken` (`crypto.randomBytes(32).toString('hex')`), stored in browser `sessionStorage` (tab-scoped) or `localStorage` with room binding.
2. **Single-Seat Ownership:** `RoomController` maps `playerId -> activeSocketId`. Connecting with a valid `(roomCode, playerId, sessionToken)` replaces `activeSocketId` and immediately emits `kicked` + disconnects the old socket.
3. **Reconnection & Non-Replay of Expired Inspections:**
   - On disconnect, the match continues; **disconnect callbacks from sockets that no longer own their seat are ignored**; the player's turn timer switches to `10s` (`disconnectedTurnTimeoutMs`), and a `90s` (`reconnectGraceMs`) abandonment timer starts.
   - On reconnect within 90s, `RoomController` clears the grace timer, restores `connected = true`, and sends a fresh `ProjectedGameState`. **Reconnection never grants extra turn time or resets 3s inspection deadlines.**
   - Any `activeInspection` whose `expiresAtMs <= nowMs` is purged before projection—**never** replayed or extended on reconnect. If `nowMs < expiresAtMs`, only the remaining time is sent.

---

## 10. Hidden-Information Security & Threat Model

| Threat | Mitigation |
| --- | --- |
| **Inspecting network traffic / DevTools for opponent cards or deck order** | Server never includes `drawPile`, opponent `Card` objects, or other players' `pendingDraw` in allowlisted `ProjectedGameState` or `public_event`s. |
| **Reconnecting to replay or extend a 3s peek / Jack / Queen / King inspection** | `activeInspections` stores server-side `expiresAtMs`; expired entries are purged before projection and `INSPECT_INITIAL` / `POWER_INSPECT` counters are server-authoritative. |
| **Malformed payloads, oversized JSON, or nickname abuse** | **Zod** runtime validation on all untrusted HTTP & Socket.IO payloads; Socket.IO `maxHttpBufferSize` payload cap, per-socket/IP rate limits, and nickname length/charset validation. |
| **Spoofing `actorId` in action payloads** | Server binds `actorId` exclusively from the authenticated `socket.data.playerId`—client-supplied `actorId` is ignored. |
| **Bursting with stale `discardId` or timing attacks** | Server ignores client timestamps; burst validity is determined strictly by server ingress order and `burstWindow.discardId`. |
| **Session token interception** | `256-bit` `crypto.randomBytes` tokens; production deployment requires **HTTPS/WSS** exclusively. |
| **Predictable deck shuffle** | Production `RngPort` uses Node's `crypto.randomInt` CSPRNG (not `Math.random` or seeded PRNG). |

---

## 11. Lobby Lifecycle, Host Migration, Abandonment & Rematches

- **Lobby:** 2–6 players (configurable `maxPlayers`). Players join via 6-character uppercase room code, toggle `ready`, and host clicks `START_MATCH` only when **at least 2 seated players are present AND all participating players are connected and ready**.
- **Initial Peek Separation:** Lobby readiness is separate from initial inspection completion (`PEEK_DONE` ends a player's peek early; `PLAYING` begins when all active players send `PEEK_DONE` or the 15s peek timer expires).
- **Host Migration:** If `hostPlayerId` explicitly leaves or their 90s grace period expires, `RoomController` promotes the earliest-joined connected non-abandoned player without interrupting play.
- **Abandonment:** After 90s disconnect grace, pending draw/power/transfer actions resolve via timeout rules, remaining hand cards shuffle back into `drawPile` without revealing identities, and the seat is skipped. If ≤1 non-abandoned player remains, the match ends immediately (forfeit win at 1 player, no winner at 0).
- **Rematch:** In `ENDED`, players explicitly opt in (`OPT_IN_REMATCH`) or `RETURN_TO_LOBBY` while preserving the room code. Host can start a fresh 52-card match (`matchId` incremented) once ≥2 opted-in players are connected and ready.

---

## 12. Frontend Interaction Modes, Responsive Circular Table & Animation Architecture

- **Interaction Modes:** Explicit mode state derived from `ProjectedGameState` (`PEEK`, `BURST_ONLY`, `MY_TURN_DRAW`, `MY_TURN_EXCHANGE_OR_DISCARD`, `POWER_TARGET`, `KING_SWAP_CHOICE`, `MANDATORY_TRANSFER`) so a tap cannot be confused between bursting and exchanging.
- **Circular Table & Stable Slots:** CSS/SVG radial seating puts the local player at bottom (`0°`) and opponents clockwise. Each player's hand renders by fixed `slotIndex` (`0..3` in a 2×2 grid, plus appended penalty slots `4+`)—empty slots render as dashed/ghost placeholders so remaining cards never shift.
- **Non-Blocking Animation Queue:** Animations (`Draw`, `3D Flip Inspect`, `Burst`, `Penalty`, `King Swap`, `Kabbo Ripple`, `Final Reveal`) are driven by `public_event` + `state` diffs, never block input or alter server deadlines, and honor `prefers-reduced-motion` + user settings.
- **Private Inspection Timer:** Client starts a 3s visual countdown from `expiresAtMs`, hides the card immediately at `0ms` (or on early tap), and discards the local card reference.

---

## 13. Error Handling, Logging & Observability

- **Structured JSON Logs (`stdout`):** Log room lifecycle (`room_created`, `match_started`, `match_ended`, `room_disposed`), connection/auth failures, and unexpected exceptions with `roomCode` and `playerId`—**never** log card identities, `drawPile`, or `sessionToken`s in production logs.
- **Invariant Protection:** `assertCardConservation(state)` runs after every transition in tests and can run in production as a guarded check (logging critical alert + terminating corrupted room cleanly if ever triggered).
- **Health Endpoint:** `GET /health` exposes `rssBytes`, `heapUsedBytes`, `roomsCount`, `activeConnections`, and `eventLoopLagP99Ms` for host monitoring and soak testing.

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
  - *Vertical:* One Node process handles the 100-CCU target comfortably (~145 MB RSS in spike).
  - *Horizontal (if needed later):* `@socket.io/redis-adapter` alone only routes pub/sub broadcasts—it does **not** solve distributed authoritative room ownership, single-writer routing, or failover. Multi-node scaling would require consistent-hash room-affinity routing (or migrating `RoomController` to single-writer actors such as Cloudflare Durable Objects), which `server/domain` supports with zero rule rewrites.

---

## 16. Spike Reuse Review, Accepted Limitations & Resolved UX Decisions

### Spike Reuse Review
- **Audit & selectively reuse** proven spike logic and tests (`kabboEngine` state transitions, 52-card conservation checks, `correctness.ts` & `security.ts` scenarios), while rewriting production boundaries cleanly:
  1. Inject `RngPort` (`crypto.randomInt` in production, seeded PRNG in tests) instead of `mulberry32`.
  2. Add `activeInspections` 3s expiry tracking + non-replay on reconnect, `PEEK_DONE`, `KING_SKIP`, and 3s post-action decision window.
  3. Store `{ requestId -> ActionAck }` outcomes, `matchId`/`turnId`/`transferId` guards, and monotonic `stateRevision`.
  4. Add Zod validation, rate/payload caps, and `RoomManager` idle/ended room TTL cleanup.

### Accepted MVP Limitations
- Server restart drops active in-memory rooms (no DB/Redis).
- No public matchmaking, bots, bot takeover, or chat/reactions (Post-MVP).
- Browser memory cannot prevent a user from screenshotting/remembering a legitimately revealed 3s card.

### Resolved UI/UX Decisions (No Remaining Blockers)
1. **6-Player Mobile Circular Table:** Preserved on both desktop and mobile; an isolated **6-player responsive layout prototype** (testing narrow screens, stable slots, penalty overflow, and direct-tap accuracy) will be built and validated before full UI polish.
2. **Post-Action Pacing:** Configurable **3-second post-action decision window** for `End Turn` or `Call Kabbo` (auto-ends turn on expiry; normal 30s turn deadline still applies; bursting remains active; 1.5s pre-draw lock and transfer pause preserved).
3. **Lobby & Rematch Readiness:** Start requires **≥2 seated players with all participating players connected and ready**; rematches require **explicit opt-in**.
