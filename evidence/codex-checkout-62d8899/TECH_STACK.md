# Kabbo — Approved Technology Stack (`TECH_STACK.md`)

**Status:** Approved MVP Technology Stack (December 2026)  
**Source Evidence:** [RESEARCH.md](file:///d:/Kabbo/RESEARCH.md), [POC_RESULTS.md](file:///d:/Kabbo/POC_RESULTS.md), [UI_UX_SPEC.md](file:///d:/Kabbo/UI_UX_SPEC.md)

---

## 1. Approved Stack Summary

| Layer | Approved Choice | Rationale |
| --- | --- | --- |
| **Language** | **TypeScript** (end-to-end) | Shared domain types and message contracts between server and client; strong static safety; high solo + AI-assisted productivity. |
| **Backend Runtime** | **Node.js LTS** | Mature WebSocket ecosystem, predictable behavior, portable across any VPS or PaaS. |
| **Real-Time Transport** | **Socket.IO** (`4.x`) + **Zod** | Native request acknowledgments, built-in rooms & reconnection recovery, ~50% less adapter glue than Colyseus (197 vs. 386 LOC in spike), pure-function hidden-info projection, and Zod runtime validation for all untrusted payloads. |
| **Architecture Pattern** | **Lightweight Modular Monolith** (Hexagonal) | Pure, framework-independent Kabbo game engine at the core; serialized per-room controller; no excessive factories/repositories/abstractions; zero microservices, databases, or Redis for MVP. |
| **State Storage (MVP)** | **In-Memory Room State** | Ephemeral guest matches require no database; avoids DB latency on 50ms burst races and keeps hosting within ₹0–₹500/month. *(Server restart drops active matches—accepted for MVP.)* |
| **Frontend** | **React + Vite** | Fast HMR, rich ecosystem for responsive circular table UI, accessible controls, and incremental animation polish. |
| **Testing Tools (Proposed)** | **Vitest** (unit/engine/contract) + **Playwright** (E2E/mobile/multi-tab) | Fast TypeScript unit testing for the pure engine; real-browser multi-client verification for UI, touch targets, and reconnection. |
| **Hosting** | **Undecided (Deferred to Deployment Validation)** | Candidate low-cost options within ₹0–₹500/month: Railway Hobby (\$5/mo), Fly.io (\$5 credit), Hetzner CX22 (~€5.49/mo), or Oracle Cloud Always Free. Render Free is **rejected** due to 15-minute idle spin-down. |

---

## 2. Decision Rationale (Why Socket.IO Over Colyseus)

Both **Socket.IO** and **Colyseus** (`0.18.x`) passed all spike correctness and hidden-information wire audits and comfortably met the 100-concurrent-player target with 0 failed actions over 10 minutes. **Socket.IO** was selected because:

1. **Explicit Hidden-Information Security:** Projecting state through a single pure function (`projectStateForPlayer(state, playerId)`) is far easier to audit and unit-test than mirroring domain types into `@colyseus/schema` classes and managing `StateView` / `@view()` lifecycles.
2. **Half the Adapter Complexity:** Socket.IO required 197 LOC of server glue vs. 386 LOC for Colyseus, with native `ack` callbacks and no reserved option names (`roomId`), HTTP route collisions, or `experimentalDecorators` compiler constraints.
3. **Zero Vendor Lock-In:** Standard Node.js + Socket.IO runs identically on any Linux VPS, Docker host, or PaaS.

---

## 3. Rejected Alternatives

| Alternative | Reason Rejected |
| --- | --- |
| **Colyseus** | Nearly 2× adapter glue code, schema mirroring overhead, `StateView` lifecycle complexity, reserved option/HTTP routing friction. *(Strongest runner-up if Kabbo needed 60Hz continuous state sync.)* |
| **Cloudflare Workers + Durable Objects (`partyserver`)** | Strong serverless economics (\$0–\$5/mo) and actor model, but introduces Cloudflare runtime lock-in (`alarms`, DO storage APIs). Remains a viable future scaling/port target because the core engine is framework-independent. |
| **`boardgame.io`** | Low core maintainer activity and turn-centric model ill-suited to asynchronous out-of-turn burst races. |
| **Nakama** | Requires PostgreSQL/CockroachDB (3–4 GB + 8 GB RAM recommended), heavy operational overengineering for guest-only MVP. |
| **Supabase Realtime / Ably / Pusher** | Pub/sub transport only—cannot host authoritative hidden state or arbitrate millisecond burst races without an external game server. |
| **WebRTC / P2P** | Leaks hidden cards to browser hosts; brittle on mobile NATs. |

---

## 4. Known Spike Limitations & Validation Backlog

To separate **measured facts** from **unverified assumptions**, the following spike limitations are explicitly recorded and must be addressed during production development and deployment validation:

1. **Jitter Trial RTT Measurement Caveat:** In `spikes/harness/benchmark.ts`, the action timer (`performance.now()`) started *after* the artificial `sleep(baseLatencyMs + jitter)`. Thus, the measured `0.83–0.91ms` RTT in jitter trials reflects server processing + loopback transport only, **not** simulated 80ms WAN latency.
2. **Real-World CPU, Capacity & Hosting Affordability Unverified:** Estimated <2% CPU during normal human pacing, production room capacity, and exact monthly hosting bills are **unverified assumptions** until validated with deployment tests on the target host.
3. **10-Minute Test ≠ Memory Leak Proof:** Both prototypes stayed under 165 MB peak RSS over 10 minutes (Socket.IO: `89.7 → 132.9 MB`, peak `144.8 MB`; Colyseus: `103.7 → 160.8 MB`, peak `163.4 MB`). Multi-hour soak tests including **room creation/disposal churn** are required to rule out slow memory leaks.
4. **Jack & Queen Visibility Tests Missing in Spike:** The spike security suite explicitly verified initial peeks, private draws, King inspect, and reconnects, but did not run dedicated Jack and Queen permission/leak assertions. These must be added in production Vitest suites.
5. **Sustained 50-Room (50×2) Load Untested:** The 10-minute sustained test ran `25×4` (25 rooms × 4 players). Sustained `50×2` (50 rooms × 2 players) testing must be included in pre-launch deployment validation.
