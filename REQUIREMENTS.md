# Kabbo — Canonical Requirements (`REQUIREMENTS.md`)

**Status** — Approved specification including the current bot scope and retry semantics.

**Scope:** Browser-based real-time multiplayer adaptation of Kabbo (Private Rooms), including solo and mixed human/bot rooms supported in the current codebase (superseding the earlier MVP exclusion of bots). Post-MVP items (public matchmaking, automatic bot takeover, chat/reactions, polish beyond the approved UI scope) remain excluded.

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
- **Initial inspection** is separate from lobby readiness. During the configurable 15s phase each player may inspect up to two distinct occupied own slots via `INSPECT_INITIAL`. Each grant has an independent inspectionId and runs for up to 3s (configurable). `DISMISS_INSPECTION(inspectionId)` closes only that grant. Dismissal and expiry never refund a selection.
- **Phase boundary.** `PEEK_DONE` immediately closes all of that player's initial views and prevents further selections. When every active player is done or the phase timer expires, revoke all initial views before starting play with the earliest-joined active player. A peek at 14.9s has at most 0.1s left. No initial view carries into play or reappears on reconnect.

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
- **Power inspections** last up to the configurable 3s or until dismissed. A hidden King inspection leaves the swap or skip choice available while legal. Never reveal the giver's card during a swap.
- **Post-Action Decision Window (`3s` configurable):** After completing a normal action, including on final turns, the active player has 3s (capped by the 30s turn deadline) to choose `END_TURN` or `CALL_KABBO`. Only End Turn remains available after a call. On expiry, the turn ends automatically while preserving any open burst window and the `1.5s` pre-draw lock.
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
- **Public burst.** Reveal the successful burst card and put it on the discard pile. Retain this physical top on recycling. The original normal discard's `discardId` and opportunity status remain independent of the top card. A burst creates neither a new opportunity nor a fresh lock.
- **Penalty versus rejection.** A mismatch or eligible late attempt is an accepted gameplay outcome, even if no penalty card is available. While claimed, an eligible late attempt still counts during transfer or against the slot just vacated by the successful attempt. Validate actor, identifiers and target address first. An empty unclaimed target, malformed or unauthorized command, stale opportunity or ineligible actor is rejected without penalty or game-state mutation. Duplicate delivery never applies a second effect.
- **Mandatory Opponent-Burst Transfer (`10s` configurable):**
  - Pause only the active turn and post-action decision budgets. Transfer, grace, inspection, pre-draw lock and final burst clocks keep running. Block conflicting actions until settlement.
  - Auto-transfers if bursting player holds 1 card; otherwise player picks any own card (`TRANSFER_CARD`), or server auto-picks randomly on 10s timeout.
  - Replacement card fills the **exact vacated opponent slot** face-down; giver's slot becomes empty.

---

## 5. Calling Kabbo & Match End

- **Calling Kabbo:** Allowed once per match on caller's own turn, either **before drawing** (after 1.5s pre-draw lock expires, closing previous burst window and ending caller's turn) or **after completing turn action** (preserving that action's burst window). Disallowed while any draw/power/transfer is unresolved. Never auto-called on timeout.
- **Final Round:** Every other non-abandoned player gets 1 final turn. Caller remains active for bursts and penalties.
- **Final Burst Window (3s configurable).** Keep the capped post-action decision window through the last turn. If that turn produced a normal discard, start a full `FINAL_BURST_WAIT` when the turn ends, including when already claimed. Close the opportunity at expiry even during a transfer. Settle all mandatory transfers and penalties before reveal and scoring. Without a last-turn normal discard, skip this wait.
- **Scoring & Ties:** Lowest score wins; equal lowest scores tie (no Kabbo-caller advantage or penalty).

---

## 6. Timers, Reconnection, Host Migration & Rematches

- **Server-Authoritative Timers (Configurable):** Peek `15s`, Private Inspection `3s`, Turn `30s`, Disconnected Turn `10s`, Post-Action Decision `3s`, Pre-Draw Lock `1.5s`, Transfer `10s`, Final Burst `3s`, Reconnect Grace `90s`.
- **Timeouts:** Auto-draw+discard (if un-drawn), auto-discard/skip power (if pending), or end turn. Never use hidden card values strategically.
- **Reconnection & Single-Seat Ownership:** Guest session tokens (`256-bit` CSPRNG); new valid connection kicks old socket; stale socket disconnects are ignored. Reconnect never grants extra turn time or resets/replays expired 3s inspections.
- **Disconnection.** Cap a running or paused turn's remaining budget at 10s on disconnect, never extend a shorter budget. A disconnected player's next turn starts with 10s.
- **Abandonment.** Explicit leave forfeits immediately. After 90s disconnected, batch seats with the same grace expiry before winner selection. Settle affected obligations exactly once using timeout rules, including a transfer involving either departing endpoint before returning hands. Auto-skip an invalidated King choice without another inspection. Shuffle remaining departed hands into the draw pile privately. Skip departed seats and retain the remaining final order even if the caller leaves. Promote the earliest-joined connected survivor if the host departs, deferring election if nobody is connected. One survivor wins by forfeit, zero means no winner.
- **Rematches.** Opt-in (`OPT_IN_REMATCH`) and readiness are separate. Only connected, ready, explicitly opted-in participants enter the next match, with at least two required. The eligible previous host retains start authority, otherwise the earliest-joined eligible participant takes it. `RETURN_TO_LOBBY` withdraws only that player. Inform and release nonparticipants before the next deal. Preserve room code, increment matchId, reset match-specific state and shuffle a fresh standard deck.

---

## 7. Security, Validation & UI/UX Requirements

- **Hidden-Information Security:** Allowlisted `ProjectedGameState` only; runtime Zod validation on all untrusted payloads; payload size/rate limits; nickname validation; HTTPS/WSS in production; `crypto.randomInt` CSPRNG for shuffling.
- **UI/UX:** Responsive **circular table on desktop and mobile** (validated via an early isolated 6-player mobile layout prototype before full UI polish), stable card slot positions (never compact/reorder), direct-tap bursting, clear mode indicators, non-blocking animations, reduced-motion & mute settings, and accessible non-color-only indicators.
- **Delivery and fairness.** Send fresh, allowlisted viewer snapshots only to the current seat owner. No duplicate inspection channel or automatic Socket.IO packet recovery. Validate scoped command IDs and monotonic per-seat sequences. Send bursts immediately without waiting for earlier acknowledgments. Order commands by server ingress, processing due deadlines first. *Dropped `START_MATCH` ack exception:* because a successful `START_MATCH` advances `matchId` and retires old-epoch deduplication state, retrying an already-accepted `START_MATCH` returns `STALE_MATCH` rather than `duplicate: true`; clients recover by reconciling against the authoritative `state` broadcast/resync. See [ARCHITECTURE.md](ARCHITECTURE.md) §§5–9.
- **Presentation.** Preserve [UI_UX_SPEC.md](UI_UX_SPEC.md). Distinguish open, claimed (late penalty risk) and expired opportunities explicitly. Include initial avatars with optional custom selection from presets, expressive non-blocking action animations, a dramatic KABBO! announcement and celebratory, skippable final reveal with sorted scores, tie and forfeit handling. Respect accessibility settings throughout.
