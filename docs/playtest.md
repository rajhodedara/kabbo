# Kabbo — Human Playtest Protocol (`docs/playtest.md`)

**Purpose:** Repeatable, uncoached **2-to-4-player** human usability and recovery playtest. Collects anonymous observations only—**do not record real names, invite codes, session tokens, private card identities, or use third-party analytics/tracking services.**

---

## 1. Session Setup & Privacy Rules

- **Participants:** 2 to 4 players using their own phones or laptops (mix of portrait/landscape and touch/pointer where possible). Use anonymous participant IDs (`P1`–`P4`) on the observation sheet only.
- **Environment:** Dedicated test origin running the current build (`npm.cmd run build` + `npm.cmd start`, or the approved staging URL). Verify `/health` before participants arrive.
- **No Sensitive Capture:** Screen recordings (if used with consent) must not be shared publicly; do not write down session tokens, invite codes, or specific hidden card ranks/suits seen during play.
- **Roles:** One facilitator (reads the script, stays neutral during tasks, logs timestamps and observations). Optional silent note-taker.

---

## 2. Facilitator Script

Read aloud verbatim before starting:

> "Thanks for testing Kabbo. We are testing the app, not you—there are no wrong answers. One of you will create a room and invite the others. Try to figure everything out from the screen without asking me how to play. If you get completely stuck for more than a minute, tell me and I will give you a minimal nudge and note it. I am timing a few steps and taking anonymous notes on how clearly the app works."

### Task Sequence (Do Not Coach Unless Stuck > 60s)

1. **Join without coaching:** `P1` creates a private room; `P2`–`P4` join using the room code. Everyone marks ready and `P1` starts the match.
2. **Initial peeks:** Each player completes initial card inspection (viewing up to 2 cards and/or tapping Done).
3. **Normal turns & power:** Play turns until at least one player uses a **Jack, Queen, or King** power (or completes a full draw → exchange/discard cycle).
4. **Burst attempt:** Attempt at least one burst (match or mismatch) on an open or claimed discard opportunity.
5. **Mandatory transfer (if triggered) or King choice:** Observe whether participants understand the transfer prompt / King swap-or-skip choice without coaching.
6. **Brief app switching (recovery):** Have one player switch away from the tab/app for ~5–10 seconds during active play, then return. Note whether private cards stayed hidden on return until resync and whether gameplay resumed cleanly.
7. **Finish the match:** Have one player call Kabbo and complete the final round through the results screen.
8. **Rematch:** Attempt to opt in, ready up, and start a second match (or return to lobby).

---

## 3. Anonymous Observation Sheet (Blank Template)

Keep **observed behavior** strictly separate from **self-reported feedback**.

- **Session ID:** `____` | **Date:** `____-__-__` | **Player Count:** `___ / 4`
- **Build / Commit:** `________________` | **Network:** `Wi-Fi / Cellular / Mixed`
- **Device Mix (anonymous OS/form factor only, e.g., iOS portrait, Android landscape, Desktop):**
  - `P1`: `________________`
  - `P2`: `________________`
  - `P3`: `________________`
  - `P4`: `________________`

### A. Observed Behavior (Facilitator-Recorded Only)

| Task | Started (mm:ss) | Completed (mm:ss) | Outcome (`Pass` / `Nudge` / `Fail`) | Notes (UI state, confusion, accidental taps, no card/token data) |
| --- | --- | --- | --- | --- |
| 1. Create / join / ready / start | | | | |
| 2. Initial peeks (up to 2, Done) | | | | |
| 3. Draw, exchange/discard, power | | | | |
| 4. Burst attempt | | | | |
| 5. Transfer or King swap/skip | | | | |
| 6. Tab/app switch & return | | | | |
| 7. Call Kabbo & results reveal | | | | |
| 8. Rematch opt-in & start | | | | |

**Observed Incidents (count only + brief neutral description):**
- Rule/mode confusion events (e.g., burst vs. exchange, post-action wait, penalty risk): `____`
- Accidental reveals observed (e.g., private card visible after switch, expired card flashing): `____`
- Unintended taps / missed targets: `____`
- Recovery failures (stuck busy button, missing sync, kicked seat): `____`

### B. Self-Report (Debrief Responses — Verbatim / Summary)

Ask after Task 8 ends. Do not interrupt earlier tasks to ask these.

1. *"What felt clearest during your first match?"*
2. *"What moment felt most confusing or surprising?"*
3. *"When you tried to burst (or watched someone burst), could you tell whether it was open, claimed, or expired?"*
4. *"After switching away and coming back, did you trust that the table was up to date?"*
5. *"How likely are you to play another round right now?"* (`Yes` / `Maybe` / `No` — record reason)

| Participant | Rule clarity (1–5) | Burst clarity (1–5) | Recovery trust (1–5) | Willing to replay? (`Yes`/`Maybe`/`No`) | Key quote / note |
| --- | --- | --- | --- | --- | --- |
| `P1` | | | | | |
| `P2` | | | | | |
| `P3` | | | | | |
| `P4` | | | | | |

---

## 4. Metrics & Explicit Denominators

Calculate per session (and aggregate across sessions with totals shown alongside ratios):

| Metric | Source | Formula / Denominator |
| --- | --- | --- |
| **Time to first playable game** | Observed | `T(INITIAL_PEEK visible for all joined players) - T(session start)` in seconds (per session) |
| **Match completion rate** | Observed | `matches reaching ENDED normally / matches started` |
| **Uncoached task completion** | Observed | `tasks marked Pass without nudge / total attempted tasks` |
| **App-switch recovery rate** | Observed | `app switches resuming playable state without manual reload / total app switches tested` |
| **Rule confusion rate** | Observed | `observed confusion events / player-matches completed` |
| **Accidental reveal count** | Observed | `count of unexpected private-card exposures / total inspection + app-switch events` (target: `0`) |
| **Willingness to replay** | Self-report | `participants answering "Yes" / total participants debriefed` |
