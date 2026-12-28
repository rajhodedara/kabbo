# Kabbo — Verification Backlog

Items below are recorded for independent audit after M6 and before release:

1. **Windows WebKit `browserContext.close()` Teardown Hang**: On Windows, Playwright WebKit 27.2 (`webkit-2405`) intermittently hangs inside `guestCtx.close()` after WebSocket tests (`first-match.spec.ts`, `taps.spec.ts`) even after all assertions pass.
2. **M4 Scenarios Pending Dedicated Automated Coverage**:
   - Final burst expiry during a pending mandatory transfer followed by exactly-once scoring.
   - Late burst attempts during pending transfers.
   - Hidden-information wire audits for successful bursts, penalties, and transfers.
   - Deck recycling preserving the latest public discard and original `discardId`.
   - Stale requests after seat replacement and across subsequent matches (covered in M6).
   - Repeated uncontrolled concurrent race runs.
