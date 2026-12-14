# Kabbo — Comparative Technical Spike Results (`POC_RESULTS.md`)

## 1. Test Environment & Pinned Versions

- **OS:** Windows (12th Gen Intel Core i5-12450H, 15.7 GB RAM)
- **Runtime:** Node.js `v26.13.0`, npm `11.20.0`
- **Pinned Dependencies (`spikes/package.json`):**
  - `socket.io`: `4.8.4` / `socket.io-client`: `4.8.4`
  - `colyseus`: `0.18.12`, `@colyseus/core`: `0.18.30`, `@colyseus/schema`: `5.0.53`, `@colyseus/sdk`: `0.18.10`, `@colyseus/ws-transport`: `0.18.5`
  - `typescript`: `5.8.3`, `tsx`: `4.23.16`
- **Architecture Tested:**
  - Pure decoupled engine (`spikes/engine/src/kabboEngine.ts`, 898 LOC) + framework-agnostic serialized `RoomController` (`spikes/engine/src/roomController.ts`, 251 LOC).
  - Both prototypes ran as separate OS child processes (`child_process.spawn`), isolated from the load-generator process.

---

## 2. Correctness & Hidden-Information Security Results

All tests ran reproducibly with seeded deals against both prototypes via a unified client adapter (`spikes/harness/correctness.ts`, `spikes/harness/security.ts`).

| Test Category | Socket.IO | Colyseus | Notes |
| --- | :---: | :---: | --- |
| 52-card conservation invariant (every transition) | PASS | PASS | Verified on every `applyGameCommand` |
| Initial peek (max 2, 3rd rejected) | PASS | PASS | |
| Pre-draw lock enforcement (`DRAW` blocked until lock expires) | PASS | PASS | |
| Concurrent bursts (1 winner, 1 late penalty, 0 duplicates) | PASS | PASS | Caught & fixed late-burst vs. empty-slot ordering bug in engine |
| Stale burst after next draw (rejected without penalty) | PASS | PASS | |
| `requestId` deduplication | PASS | PASS | |
| Mandatory transfer timer pause & resume | PASS | PASS | Verified via Socket.IO end-to-end (`800ms > 700ms` turn timeout) |
| Guest reconnection & single-seat kick | PASS | PASS | Invalid tokens rejected; old socket kicked & blocked |
| Unauthorized / malformed action rejection | PASS | PASS | Non-host start, out-of-turn draw, invalid inspect |
| Wire-payload leak audit (initial peek, private draw, King inspect, reconnect) | PASS | PASS | Zero secret card IDs or deck order in decoded client payloads |

---

## 3. Benchmark Results (100 Concurrent Players)

### A. Short Trials (15s active play per trial, 3 trials per baseline config + 1 jitter trial)

| Backend | Workload | Trial | Actions Sent | Failed | RTT p50 (ms) | RTT p95 (ms) | RTT p99 (ms) | RSS Start → Peak (MB) | Server CPU (%) | Server Loop Lag p99 (ms) | LoadGen Loop Lag p99 (ms) | Approx RX (MB/s) |
| --- | --- | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Socket.IO** | 25×4 baseline | 1 | 4,325 | 0 | 2.90 | 6.18 | 8.44 | 98.8 → 116.8 | 7.26% | 24.33 | 24.41 | 2.00 |
| **Socket.IO** | 25×4 baseline | 2 | 4,346 | 0 | 3.14 | 5.33 | 6.37 | 86.5 → 103.6 | 7.89% | 23.31 | 23.54 | 2.01 |
| **Socket.IO** | 25×4 baseline | 3 | 4,400 | 0 | 2.23 | 4.43 | 6.17 | 87.9 → 103.8 | 7.57% | 23.45 | 23.61 | 2.04 |
| **Socket.IO** | 50×2 baseline | 1 | 8,680 | 0 | 3.11 | 6.61 | 9.71 | 87.4 → 106.1 | 10.32% | 23.25 | 23.71 | 1.46 |
| **Socket.IO** | 50×2 baseline | 2 | 8,662 | 0 | 2.53 | 6.38 | 8.72 | 88.0 → 106.8 | 9.34% | 23.48 | 24.00 | 1.45 |
| **Socket.IO** | 50×2 baseline | 3 | 8,701 | 0 | 3.19 | 5.47 | 9.29 | 88.2 → 106.9 | 9.02% | 23.36 | 23.25 | 1.46 |
| **Socket.IO** | 25×4 jitter (80±40ms) | 1 | 3,419 | 0 | 0.91 | 2.25 | 3.04 | 89.9 → 102.5 | 13.33% | 21.46 | 22.20 | 1.54 |
| **Colyseus** | 25×4 baseline | 1 | 4,351 | 0 | 1.84 | 4.11 | 7.34 | 112.9 → 129.2 | 7.79% | 23.35 | 22.82 | 0.80 |
| **Colyseus** | 25×4 baseline | 2 | 4,286 | 0 | 3.03 | 5.06 | 6.23 | 98.5 → 118.9 | 7.90% | 23.87 | 23.69 | 0.76 |
| **Colyseus** | 25×4 baseline | 3 | 4,359 | 0 | 2.50 | 5.02 | 6.16 | 98.4 → 118.6 | 6.45% | 23.99 | 23.23 | 0.76 |
| **Colyseus** | 50×2 baseline | 1 | 8,637 | 0 | 3.12 | 5.33 | 7.40 | 99.7 → 123.7 | 10.44% | 24.15 | 24.00 | 0.46 |
| **Colyseus** | 50×2 baseline | 2 | 8,570 | 0 | 2.17 | 7.39 | 14.19 | 102.4 → 120.9 | 12.42% | 24.13 | 23.13 | 0.49 |
| **Colyseus** | 50×2 baseline | 3 | 8,604 | 0 | 2.87 | 5.21 | 12.76 | 99.5 → 122.4 | 11.45% | 24.59 | 23.36 | 0.47 |
| **Colyseus** | 25×4 jitter (80±40ms) | 1 | 3,367 | 0 | 0.83 | 2.08 | 2.74 | 98.9 → 116.1 | 10.86% | 19.55 | 19.38 | 0.63 |

### B. Sustained 10-Minute Load Test (600s, 100 CCU in 25×4 rooms, continuous rematches)

| Backend | Actions Sent | Failed | RTT p50 (ms) | RTT p95 (ms) | RTT p99 (ms) | RSS Start → End (Peak) (MB) | Server CPU (%) | Server Loop Lag p99 (ms) | LoadGen Loop Lag p99 (ms) | Approx RX (MB/s) |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |
| **Socket.IO** | 169,063 | 0 | 4.21 | 16.88 | 25.53 | 89.7 → 132.9 (144.8) | 33.21% | 25.43 | 24.63 | 2.38 |
| **Colyseus** | 168,340 | 0 | 3.35 | 10.74 | 17.13 | 103.7 → 160.8 (163.4) | 15.31% | 24.48 | 24.05 | 1.65 |

*Note on observations:*
- Under heavy synthetic load (~280 actions/sec sustained), Colyseus used roughly **half the CPU** (15.31% vs 33.21%) and ~30% less decoded bandwidth because it sends binary delta patches rather than full JSON snapshots on every action.
- Both servers stayed well under **165 MB peak RSS** with **0 failed actions** over 10 minutes, and both comfortably fit inside a 512 MB–1 GB low-cost container.
- In real human Kabbo gameplay (1 action every ~5–15 seconds per room rather than ~11 actions/sec per room), CPU and bandwidth for both are negligible (<2% CPU).

---

## 4. Implementation Complexity & Framework Friction

| Dimension | Socket.IO (`spikes/socketio-proto`) | Colyseus (`spikes/colyseus-proto`) |
| --- | --- | --- |
| **Adapter Glue LOC** | **197 lines** | **386 lines** (57 schema + 329 server) |
| **State Projection** | Direct `projectStateForPlayer(state, pid)` JSON snapshot | Must mirror domain types into `@colyseus/schema` classes and manually sync every field on each update |
| **Hidden-Info Security** | Trivial to audit: one pure function strips hidden fields | Requires `@view()` + `StateView` + `client.view.add()` lifecycle management; mistakes risk exposing schema fields |
| **Request-Response Acks** | Built-in (`socket.emit(..., ack)`) | Manual (`ackId` correlation over `room.send` / `onMessage`) |
| **Framework Friction Observed** | None | Reserved `roomId` option silently ignored (`kabboRoomId` workaround); `WebSocketTransport` HTTP listener collided with custom routes (`ERR_HTTP_HEADERS_SENT`); `@colyseus/schema` v5 requires `experimentalDecorators: true` + `useDefineForClassFields: false` |
| **Vendor Lock-In** | Very low (standard Node + WebSocket) | Moderate (Colyseus Room/Schema/SDK conventions) |

---

## 5. Final Stack Recommendation

**Recommended Stack for Kabbo MVP: Node.js + TypeScript + Socket.IO (wrapping the framework-independent `kabboEngine` + `RoomController`).**

### Rationale
1. **Correctness & Security First:** Socket.IO lets us project state through a single, pure, unit-testable `projectStateForPlayer(state, playerId)` function—eliminating the entire class of schema-mirroring and `StateView` lifecycle bugs.
2. **Half the Glue Code & Faster AI-Assisted Iteration:** 197 LOC vs. 386 LOC, native request acknowledgments, zero TypeScript decorator/class-field quirks, and zero HTTP route collisions.
3. **More Than Enough Headroom:** 0 failed actions across 169,063 sustained actions at 100 CCU, 4.21ms median RTT (25.53ms p99), and 144.8 MB peak RSS—well within ₹0–₹500/month hosting limits (e.g., Railway Hobby \$5/mo, Fly.io \$5 credit, Hetzner CX22, or Oracle Always Free).
4. **Clean Future Path:** Because `kabboEngine` and `RoomController` are decoupled from Socket.IO, adding bots, public matchmaking, or even swapping transports later requires zero rewrite of game rules.

*When Colyseus would win:* If Kabbo were a high-frequency continuous-state game (20–60Hz physics/positions) where binary delta compression is essential, or if built-in Redis horizontal scaling across multiple game servers were needed on day one.
