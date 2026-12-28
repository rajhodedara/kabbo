# Kabbo — Technology-Neutral Architecture & Feasibility Research

*Prepared during project discovery (December 2026). All versions, limits, pricing, and maintenance statuses reflect current official documentation and public sources checked during this session.*

---

## 1. Confirmed Requirements & Constraints Driving the Architecture

### Functional & Security Needs (Known)
- **Authoritative hidden-information state:** Cards in hands, the drawing deck order, and reshuffled piles must never leak to unauthorized clients. Each client receives a strictly filtered projection of the match state.
- **Strict real-time burst arbitration:** Single-threaded / serialized server-arrival ordering per room, 1.5s configurable pre-draw lock, 3.0s final-discard burst window, 10s opponent-burst transfer pause, idempotent handling of duplicate packets.
- **Server-authoritative timers:** 15s initial peek, 30s normal turn, 10s disconnected turn, 90s reconnection grace period, plus burst/transfer timers.
- **52-card conservation invariant:** Every card exists in exactly one valid location at all times.
- **Guest-first, zero-DB MVP:** Nicknames + secure session tokens for reconnection; no accounts, rankings, or persistent stats required in MVP.
- **Post-MVP extensibility:** Architecture must cleanly accommodate public matchmaking, bots (with human-like memory, no peeking), bot takeover, and chat/emoji later without a rewrite.

### Scale, Budget & Team Constraints (Known)
- **Team:** Solo developer using AI-assisted development; willing to learn suitable tech; prioritizes simplicity, maintainability, documentation, and developer productivity.
- **Scale:** 20–50 expected initial players; MVP target of **100 concurrent players** across **up to 50 simultaneous rooms** (2–6 players/room).
- **Budget:** ₹0–₹500/month (~$0–$6 USD/month) initially; prefer free-tier development/testing and open-source tools; avoid unnecessary paid services and vendor lock-in.

---

## 2. Why Kabbo Is Architecturally Specific

Kabbo is **not** a generic CRUD app or a stateless REST API, and it is **not** a high-tick-rate 60fps physics shooter:
1. **Low bandwidth, high state-integrity:** A room only exchanges a few small messages per second, but every message mutates sensitive hidden state and can race with another player's burst.
2. **Per-room single-writer actor model fits naturally:** If each active game room is owned by a single-threaded in-memory loop/actor on the server, burst ordering, 52-card conservation, and timer pauses become deterministic without distributed locks or database transactions.
3. **Ephemeral state for MVP:** Active matches only need in-memory state (or lightweight room-scoped persistence if surviving server restarts is desired). Requiring an external database just to store transient 52-card hands adds latency and operational cost for zero MVP benefit.
4. **Idle spin-down is a trap:** Free-tier hosts that sleep after 15 minutes of inactivity or drop idle WebSockets will kill active matches mid-turn unless keep-alive heartbeats or always-on/hibernating runtimes are used.

---

## 3. Fundamentally Different Architectural Approaches

### Approach 1: Dedicated Multiplayer Game Frameworks

#### A. Colyseus (Node.js / TypeScript)
- **Status & License:** Actively maintained (0.16–0.18 releases through 2026); **MIT License** (free for commercial self-hosting).
- **How it fits Kabbo:**
  - Built around a **Room-per-match** actor model with built-in room codes, matchmaking/lobby listing, seat reservations, `allowReconnection(client, 90)` for grace periods, and room lifecycle hooks.
  - **Hidden information:** Since Colyseus v0.16+, `StateView` and `@view()` replace deprecated `@filter()` decorators, allowing per-client visibility filtering on schema fields—or targeted `client.send()` for private peeks (Jack/Queen/King).
  - **No database required** for MVP in-memory rooms; clean TypeScript types shared between server and browser client.
- **Limitations:**
  - Single-process by default (easily handles 100 CCU / 50 rooms on one small instance); multi-node horizontal scaling later requires adding RedisPresence / driver.
  - `StateView` docs note it is not optimized for thousands of per-client objects, though for a 52-card game (a few dozen objects per room) it is well within bounds.
  - Tied to Node.js / TypeScript ecosystem and Colyseus's room/schema conventions.

#### B. `boardgame.io` (JavaScript / TypeScript)
- **Status:** Open source (MIT), **not officially archived**, but community issues/discussions indicate **low core maintainer activity** and slow PR/issue triage.
- **How it fits Kabbo:** Designed for turn-based board/card games with built-in `playerView` state stripping.
- **Limitations:** Built primarily around sequential turn/phase models rather than asynchronous out-of-turn real-time burst races with millisecond arrival ordering and mid-turn timer pauses. Low maintenance activity makes it risky for a new project.

#### C. Nakama (Go + CockroachDB / PostgreSQL)
- **Status & License:** Actively maintained by Heroic Labs; **Apache 2.0** for OSS core.
- **How it fits Kabbo:** Full-featured game backend (auth, friends, leaderboards, tournaments, authoritative match loops).
- **Limitations:** **Heavy overengineering for Kabbo MVP.** Requires an external SQL database (CockroachDB or PostgreSQL); Heroic Labs recommends 3–4 GB RAM for the Nakama node plus 8 GB RAM for the database in production, and warns against co-locating them on 1 GB free-tier VMs. Far outside a ₹0–₹500/month budget without heavy compromise.

---

### Approach 2: Stateful Edge Actors (Cloudflare Workers + Durable Objects / PartyServer)

- **Status:** Note that the hosted **PartyKit** platform (`*.partykit.dev`) **shut down on October 23, 2026** following Cloudflare's acquisition. Its official successor is **`partyserver`** (open-source library by Cloudflare) running on **Cloudflare Workers + Durable Objects**.
- **How it fits Kabbo:**
  - Each Kabbo room maps to **one Durable Object**—a globally addressable, single-threaded actor with in-memory state, optional embedded SQLite storage, and **WebSocket Hibernation API**.
  - **Pricing & Limits:**
    - **Workers Free:** 100,000 requests/day, 13,000 GB-s/day compute, 5 GB total account storage. Hard-fails at daily cap until 00:00 UTC.
    - **Workers Paid ($5/month ≈ ₹420–₹440/mo):** 1M requests/month (+$0.15/M), 400k GB-s/month. With WebSocket Hibernation, idle connections accrue **zero duration billing**; incoming WebSocket messages are billed at a **20:1 ratio** (20 messages = 1 request), and outgoing messages are free.
  - **Scaling:** Automatically scales from 0 to thousands of rooms without managing servers, OS patches, or Redis clusters.
- **Limitations:**
  - **Vendor lock-in:** Durable Objects APIs, `alarms()` (single scheduled alarm per DO—requiring a mini timer-queue wrapper if multiple timers run, though in Kabbo only 1–2 timers are active at a time), and Wrangler deployment are Cloudflare-specific. (Mitigable by keeping pure game rules in framework-agnostic TypeScript.)
  - Requires care with global routing latency: a Durable Object runs in one region (near the host who created the room), which is actually ideal for single-room burst fairness.

---

### Approach 3: General-Purpose Stateful WebSocket Server (Custom Room Engine)

Build a clean, modular monolith where a standard HTTP/WebSocket server hosts an in-memory `RoomManager` (a `Map<roomCode, GameRoom>`) and runs a pure, decoupled game-engine module.

#### Variant 3A: TypeScript / Node.js or Bun + Socket.IO or Native `ws`
- **Memory & Performance:**
  - Native `ws` on Node.js: ~15–25 KB RAM per connection.
  - Socket.IO on Node.js: ~30–52 KB+ RAM per connection, includes built-in rooms, auto-reconnection, and **Connection State Recovery (CSR)** out of the box.
  - Bun native WebSockets (or `@socket.io/bun-engine`): ~5–10 KB per connection for native WS, lower CPU overhead.
  - At **100 concurrent players**, even Socket.IO uses only ~5 MB of connection RAM—easily fitting inside a 512 MB–1 GB container.
- **Pros:** Zero framework magic, zero vendor lock-in (runs on any VPS, container, or PaaS), massive ecosystem and top-tier AI-assisted coding accuracy, shared TypeScript types between backend and frontend.
- **Cons:** You own writing the room registry, invite codes, reconnect token validation, and heartbeat/timeout plumbing (though for a 50-room card game this is ~200–400 lines of straightforward code, and Socket.IO handles transport reconnection automatically).

#### Variant 3B: Elixir / Phoenix Channels (BEAM Actor Model)
- **Memory & Performance:** ~2–4 KB per WebSocket connection, ~10–50 KB per game `GenServer`, automatic process hibernation, built-in `Phoenix.PubSub` and `Presence`, zero external Redis needed even when clustering multiple nodes.
- **Pros:** Arguably the cleanest theoretical fit for isolated game rooms (`GenServer` per room) + supervision trees (a crash in one room never affects others).
- **Cons:** Smaller ecosystem/talent pool than TypeScript, separate language from the browser frontend (no shared types/validation between client and server without codegen/OpenAPI), slightly steeper learning curve if unfamiliar with OTP.

#### Variant 3C: Go (`coder/websocket` or `gorilla/websocket`)
- **Pros:** Tiny binary, low RAM (~5–15 MB baseline), goroutine-per-connection/room, easy single-binary deploy.
- **Cons:** No shared types with browser UI; manual JSON/protocol boilerplate; fewer off-the-shelf WebSocket room/CSR ergonomics than Socket.IO or Colyseus.

---

### Approach 4: Managed Real-Time / BaaS Services (Supabase Realtime, Ably, Pusher)

- **Supabase Realtime:**
  - **Free tier:** 200 peak concurrent connections, 2 million messages/month, 256 KB max message size. (Pro is $25/month ≈ ₹2,100/mo, above budget.)
  - **Critical Flaw for Kabbo:** Supabase Realtime is a **pub/sub broadcast and presence layer**, not an authoritative game server. Clients broadcasting to a channel can see channel payloads, and there is no persistent single-threaded server actor in memory to arbitrate 50ms burst races or hold a secret 52-card deck. Running game logic via stateless Edge Functions + Postgres row updates per card action adds unacceptable latency to real-time bursts and risks race conditions.
- **Ably / Pusher:** Similar issue—they solve message transport, not authoritative hidden-information state or server-side turn/burst timers. You still need your own backend server to hold the deck and run timers.

---

### Approach 5: Peer-to-Peer (WebRTC)

- **Why it is ruled out:** In P2P, either one player's browser acts as host (giving that player full access to hidden cards in memory/DevTools—violating anti-cheat requirements) or complex cryptographic mental-poker protocols are required (high latency, brittle on mobile NATs, broken on host refresh).

---

## 4. Hosting Options for ₹0–₹500/month (~$0–$6/month)

| Provider | Free / Low-Cost Tier | WebSockets & Idle Policy | Assessment for Kabbo MVP |
| --- | --- | --- | --- |
| **Render** | Free Web Service | **Spins down after 15 min** of zero HTTP/WS traffic; ~1 min cold-start wake-up. Paid starts ~$7/mo (~₹590/mo). | **Poor for free prod** (cold starts break invites/rematches; idle lobbies sleep). Fine for quick dev demos. |
| **Fly.io** | ~$5/mo usage credit (card required; $1 trial without card) | Native WebSockets; configurable `auto_stop_machines` (sends WS `GoAway` 1012 on stop) or can stay always-on within resource budget. | **Strong PaaS option** if kept always-on within the $5 credit/month; watch egress/RAM overages. |
| **Railway** | Free tier: $1/mo credit ($5 one-time trial); Hobby: $5/mo (~₹420/mo) | **Does not spin down** by default; WebSockets stay open indefinitely (requires app-level ping/pong). | **Good low-friction PaaS** on the $5/mo Hobby plan; $1 free tier is tight for 24/7 always-on. |
| **Cloudflare Workers + DO** | Free: 100k req/day, 13k GB-s/day; Paid: $5/mo (~₹420/mo) | Native WebSockets + **Hibernation API** (idle sockets cost 0 duration). Zero cold-start sleep delays. | **Best serverless/edge economics** for ₹0–₹420/mo, at the cost of Cloudflare DO lock-in. |
| **Oracle Cloud Always Free** | **$0/mo Always Free** (up to 4 ARM OCPUs, 24 GB RAM) | Full Linux VM; zero idle sleep; full WebSocket control. | **Best $0 raw compute**, but popular regions often hit *"Out of host capacity"* when provisioning. |
| **Hetzner Cloud (CX22)** | ~€5.39–€5.49/mo (~₹490–₹510/mo) | 2 vCPU, 4 GB RAM, 40 GB NVMe, 20 TB traffic (EU). Full Linux VPS, zero sleep. | **Best predictable dedicated VPS** right at the ₹500/mo ceiling (easily handles 1,000+ CCU). |

---

## 5. High-Level Comparison Matrix

*(1 = Poor / High Friction, 5 = Excellent)*

| Criterion | Weight | Colyseus (Node/TS) | Custom TS Server (Socket.IO / `ws`) | Cloudflare DO (`partyserver`) | Elixir / Phoenix Channels | `boardgame.io` / Nakama / Supabase |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Hidden-Info & Burst Correctness** | High | 5 (`StateView` / `send`, single-thread room) | 5 (Full control, single-thread room) | 5 (1 DO actor = 1 room) | 5 (1 `GenServer` = 1 room) | 2–3 (Race/auth gaps or heavy fit) |
| **Simplicity & AI-Assisted Velocity** | High | 4 (Structured rooms, some schema learning) | 5 (Standard TS, zero magic) | 4 (Clean API, DO quirks) | 3 (Steeper OTP/Elixir curve) | 2 (Maintenance/setup friction) |
| **Low Cost (₹0–₹500/mo)** | High | 4 (Fits Fly/Railway/OCI/Hetzner) | 4 (Fits Fly/Railway/OCI/Hetzner) | 5 (Generous Free + $5 Paid) | 4 (Tiny RAM on Fly/VPS) | 1–3 (Nakama RAM / Supabase Pro $) |
| **Low Vendor Lock-In** | Med | 4 (MIT, runs anywhere Node runs) | 5 (100% portable) | 2 (Cloudflare DO runtime) | 5 (100% portable) | 2–4 |
| **Future Bots & Matchmaking Path** | Med | 5 (Built-in matchmaking + server bots) | 5 (Straightforward modules) | 4 (Needs coordinator DO for lobby) | 5 (OTP supervision + PubSub) | 3 |

---

## 6. Riskiest Technical Assumptions & Recommended Spikes

Before committing to a final stack and writing product code, two areas carry the highest uncertainty:

1. **Pure Game Engine Decoupling (Reversibility Check):**
   - *Risk:* Tightly coupling Kabbo's rules, timers, and 52-card conservation logic to a specific transport framework (Colyseus schemas, Socket.IO events, or Cloudflare Durable Object alarms) makes switching hosts or frameworks expensive later.
   - *Mitigation:* Design the core Kabbo rules engine as a **pure, framework-agnostic state machine** (`(state, action, now) -> { nextState, events, timers }`) with zero network dependencies. Any transport layer (Colyseus, Socket.IO, `ws`, or Cloudflare DO) becomes a thin shell around it.
2. **Burst-Race & Pre-Draw Lock Feel:**
   - *Risk:* A 1.5s pre-draw lock might feel slightly sluggish on consecutive quick turns, or 100ms network jitter might still feel harsh on burst penalties.
   - *Validation:* Keep all timers configurable and run a small **isolated spike** (minimal room + 2–3 browser tabs + artificial 150ms latency) before building full lobby/UI polish.
3. **Free-Tier Hosting Reality:**
   - *Risk:* Oracle Cloud ARM capacity shortages or Cloudflare Free Tier daily request limits under heavy testing.
   - *Validation:* Verify account provisioning on the chosen host during the spike phase rather than at launch.

---

## 7. Next Step

Review the architectural approaches above and let me know which direction you want to explore or combine—specifically:
1. **Custom TypeScript Stateful Server** (e.g., Node/Bun + Socket.IO or `ws` on Fly.io / Railway / Oracle Free / Hetzner),
2. **Colyseus** (dedicated MIT multiplayer framework on Node/TypeScript), or
3. **Cloudflare Workers + Durable Objects (`partyserver`)** (serverless edge actors).

Once you confirm your preferred direction, I will prepare the concrete architecture proposal (including C4/sequence diagrams, state/message contracts, and an ADR) for your approval before any implementation begins.
