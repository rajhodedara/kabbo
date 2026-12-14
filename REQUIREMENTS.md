# Kabbo — Canonical Requirements (`REQUIREMENTS.md`)

**Status:** Canonical Approved MVP Specification  
**Scope:** Browser-based real-time multiplayer adaptation of Kabbo (Private Rooms MVP). Post-MVP features (public matchmaking, bots, mixed human/bot rooms, automatic bot takeover, chat/reactions, advanced polish) are excluded from MVP implementation.

---

## 1. Setup, Deck & Scoring

- **Players:** Minimum **2**, maximum **6** (configurable `maxPlayers`, not hardcoded; no multi-deck support in MVP).
- **Deck:** Standard 52-card deck without Jokers. Strictly **52 unique cards** conserved across all valid locations (`drawPile`, `discardPile`, `pendingDraw`, `pendingPower`, `players[].slots`) at all times.
- **Initial Deal:** 4 face-down cards per player in stable slots (`slotIndex: 0..3`).
- **Scoring:**
  - Ace: **-1**
  - 2–10: **Face value**
  - Jack, Queen, King (Spades/Diamonds/Clubs): **10**
  - **King of Hearts:** **0** (retains normal King power)
- **Discard Recycling:** When `drawPile` is empty and a card is needed, keep the latest public discard (and its burst state) on the discard pile and shuffle all older discards into a new `drawPile` without revealing deck order.
- **Total Deck Exhaustion:** If neither `drawPile` nor recyclable discards have cards:
  - Skip unfulfillable penalty cards (failed burst remains recorded, does not force match end).
  - If a normal draw cannot be fulfilled, resolve any outstanding mandatory actions, end the match, and calculate final scores.

---

## 2. Initial Inspection & Lobby Readiness

- **Lobby Readiness:** Host can start a match only when **≥2 seated players** are present and **all participating players are connected and ready**.
- **Initial Peek Phase:** Separate from Lobby readiness. Configurable **15s** timer. Each player may privately inspect up to **2** of their own 4 cards (`INSPECT_INITIAL`), each visible for **3s** (configurable) or dismissed early (`DISMISS_INSPECTION`). Players may end peeking early via `PEEK_DONE`; play starts when all active players send `PEEK_DONE` or the 15s timer expires.

---

## 3. Normal Turns, Powers & Post-Action Pacing

- **Normal Turn (`30s` connected / `10s` disconnected):**
  1. `DRAW` one card (blocked while `1.5s` pre-draw lock is active). Drawn card is visible only to the drawing player.
  2. Choose one:
     - `EXCHANGE_DRAWN(slotIndex)` with an occupied own slot (old card is publicly discarded).
     - `DISCARD_DRAWN` publicly.
     - `USE_POWER` (Jack, Queen, or King) and publicly discard it upon completion.
  - **Special Powers:**
    - **Jack:** Privately inspect 1 own occupied slot (unavailable at 0 cards).
    - **Queen:** Privately inspect 1 occupied opponent slot.
    - **King:** Privately inspect 1 occupied opponent slot, then optionally `KING_SWAP(ownSlotIndex)` or `KING_SKIP`. Inspected slot is revalidated before swap.
    - **No Valid Target:** If a power has no valid target (e.g., Queen/King when all opponents have 0 cards), discard the power card normally without inspection.
- **Post-Action Decision Window (`3s` configurable):** After completing a normal action, the active player has 3s (capped by the 30s turn deadline) to choose `END_TURN` or `CALL_KABBO`. On expiry, the turn ends automatically while preserving any open burst window and the `1.5s` pre-draw lock.
- **Zero-Card Players:** Remain active; can draw/discard normally (cannot keep); Jack and bursting are unavailable; Queen and King-inspect (no swap) remain available; unavailable actions are disabled in UI and rejected server-side without penalty; score is 0 unless acquiring cards.

---

## 4. Real-Time Bursting & Mandatory Transfers

- **Pre-Draw Lock:** Configurable **1.5s** after any normal public discard; blocks next player's `DRAW` and pre-draw `CALL_KABBO`.
- **Discard Opportunity States:** `UNCLAIMED` → `CLAIMED_OPEN` (once 1 successful burst occurs) → `EXPIRED` (when next player draws, pre-draw Kabbo is called, or final burst window expires). No chain bursting; expired opportunities never reopen.
- **Burst Arbitration:** Strict server-ingress arrival order. Any non-abandoned player with ≥1 card may attempt `BURST_ATTEMPT(discardId, targetPlayerId, slotIndex)` regardless of turn:
  - Rank match on `UNCLAIMED`: **Success** (removes card; own-burst leaves empty slot; opponent-burst triggers transfer).
  - Rank mismatch on `UNCLAIMED`: **1 penalty card** appended to a new slot; opportunity stays `UNCLAIMED`.
  - Any attempt on `CLAIMED_OPEN`: **1 late penalty card** appended to a new slot.
  - Any attempt on `EXPIRED` / wrong `discardId`: **Rejected without penalty**.
- **Mandatory Opponent-Burst Transfer (`10s` configurable):**
  - Pauses active turn timer and post-action decision timer (transfer, grace, and inspection timers remain active).
  - Auto-transfers if bursting player holds 1 card; otherwise player picks any own card (`TRANSFER_CARD`), or server auto-picks randomly on 10s timeout.
  - Replacement card fills the **exact vacated opponent slot** face-down; giver's slot becomes empty.

---

## 5. Calling Kabbo & Match End

- **Calling Kabbo:** Allowed once per match on caller's own turn, either **before drawing** (after 1.5s pre-draw lock expires, closing previous burst window and ending caller's turn) or **after completing turn action** (preserving that action's burst window). Disallowed while any draw/power/transfer is unresolved. Never auto-called on timeout.
- **Final Round:** Every other non-abandoned player gets 1 final turn. Caller remains active for bursts and penalties.
- **Final Burst Window (`3s` configurable):** If the last final-round turn creates a public discard, `FINAL_BURST_WAIT` runs for 3s before reveal. All pending transfers and penalties resolve before scoring.
- **Scoring & Ties:** Lowest score wins; equal lowest scores tie (no Kabbo-caller advantage or penalty).

---

## 6. Timers, Reconnection, Host Migration & Rematches

- **Server-Authoritative Timers (Configurable):** Peek `15s`, Private Inspection `3s`, Turn `30s`, Disconnected Turn `10s`, Post-Action Decision `3s`, Pre-Draw Lock `1.5s`, Transfer `10s`, Final Burst `3s`, Reconnect Grace `90s`.
- **Timeouts:** Auto-draw+discard (if un-drawn), auto-discard/skip power (if pending), or end turn. Never use hidden card values strategically.
- **Reconnection & Single-Seat Ownership:** Guest session tokens (`256-bit` CSPRNG); new valid connection kicks old socket; stale socket disconnects are ignored. Reconnect never grants extra turn time or resets/replays expired 3s inspections.
- **Abandonment:** After 90s grace expiry, resolve pending actions, shuffle remaining cards into `drawPile` without revealing, skip seat, and migrate host if needed (earliest-joined connected player). ≤1 active player ends match (forfeit win at 1, no winner at 0).
- **Rematches:** Preserves room code; requires explicit opt-in (`OPT_IN_REMATCH`) and ≥2 connected ready players; increments `matchId` and deals a fresh shuffled 52-card deck.

---

## 7. Security, Validation & UI/UX Requirements

- **Hidden-Information Security:** Allowlisted `ProjectedGameState` only; runtime Zod validation on all untrusted payloads; payload size/rate limits; nickname validation; HTTPS/WSS in production; `crypto.randomInt` CSPRNG for shuffling.
- **UI/UX:** Responsive **circular table on desktop and mobile** (validated via an early isolated 6-player mobile layout prototype before full UI polish), stable card slot positions (never compact/reorder), direct-tap bursting, clear mode indicators, non-blocking animations, reduced-motion & mute settings, and accessible non-color-only indicators.
