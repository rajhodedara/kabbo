# Kabbo M7 — implement, playtest and verify the complete UI

Work in D:\Kabbo as the frontend lead, product designer and QA engineer. This is an implementation assignment. Complete the player-facing UI/UX milestone end to end. Start with a short plan, then implement, inspect the running product, fix problems and retest. Continue through all phases without waiting for routine design choices. A plan, a mockup or a green build alone does not finish M7.

## Establish the starting point

Read repository guidance, M7_TOOLING_RESEARCH.md (especially sections 12–14), UI_UX_SPEC.md, REQUIREMENTS.md, the approved architecture and current code. Inspect git status and diffs first. Preserve existing work, including local screenshots, evidence, package changes and tests. Check package.json, tests/e2e/a11y-smoke.spec.ts, helpers/a11y.ts and waapi-capabilities.spec.ts before adding anything. Reuse existing axe and WAAPI coverage. Verify actual installed versions. Do not reinstall or introduce packages, update the stack, overwrite prior evidence, commit, push or deploy without permission.

Create M7_PLAN.md with checkboxes for the phases below, baseline failures, acceptance tests and evidence paths. Update it as you go. When resuming, verify previous progress and continue at the first unfinished item. Keep changes incremental and reviewable.

Preserve M1–M6 behavior. Work within client presentation, CSS, development fixtures, tests and M7 documentation. Do not change engine, protocol, server, session ownership, action eligibility, scoring, visibility grants, timers, rematch rules or reconnection semantics. Use only existing authorized projections. If a feature genuinely requires changes outside scope, record the exact missing capability and finish everything else. Check for an actual casual matchmaking flow and polish it if present. Never invent a queue, fake an action or add unavailable controls. Bots are separate.

## Required visual workflow

Use agent-browser for hands-on visual review and Playwright for reproducible regression tests. The skill may be hidden from discovery. Read C:\Users\odeda\.agents\skills\agent-browser\SKILL.md and run the installed CLI's guide first.

~~~powershell
agent-browser skills get core
agent-browser skills get dogfood
agent-browser session id --scope worktree --prefix kabbo-m7
~~~

Use the returned name with --session on every browser operation. Use separate named sessions for host and guest with isolated storage. Follow the installed guide for viewport and screenshot flags. Verify local Vite and server commands from the project. Start only missing local services. Check the real app and the DEV-only /?fixture=1 route. For example, if Vite is on 5173, replace SESSION with the returned name and use the following.

~~~powershell
agent-browser --session SESSION open http://127.0.0.1:5173/
agent-browser --session SESSION snapshot -i
agent-browser --session SESSION screenshot
~~~

At baseline and after each visible change, follow this loop.

1. Navigate to the exact state with synthetic players. Wait for visible state and loaded fonts. Refresh element refs after navigation. Capture the viewport, including the full HUD, and close-ups of details. Use full-page captures separately for overflow.
2. **Open and visually inspect the PNGs using your image viewer.** Accessibility snapshots describe controls. They cannot show crowding, poor alignment, weak hierarchy or illegible cards. Compare before/after side by side at intended display size. Inspect motion at normal speed and midway through interruption.
3. Record specific issues, fix the most consequential first and recapture the same state. Repeat until the screen meets the gates below. If agent-browser fails, use existing Playwright screenshots and an image viewer. If image viewing is unavailable, report the exact limitation and leave visual review pending.
4. Save representative sanitized evidence under evidence/m7/ by phase, state, viewport and engine. Use synthetic public states for retained screenshots. Avoid recording secrets, private faces, credentials or session material in traces, logs and images. Test private content with transient assertions in isolated contexts. Close only sessions and services you started.

Use available frontend-design for composition, emil-design-eng and review-animations for motion, web-design-guidelines for final review and wcag-audit-patterns for accessibility. Use UI UX Pro Max selectively for typography or touch research. Do not generate a competing theme. Apply skills only within these constraints.

## Locked art direction

Modern minimalist. Warm ivory surrounding UI, deep forest-green game surface, restrained sage accents, muted gold detail and coral for meaningful warning or event feedback. This supersedes the older dark/indigo defaults. Give the cards the strongest optical contrast. Use crisp ranks, recognizable suits, refined borders, subtle elevation and quiet backgrounds. Avoid casino ornament, gratuitous glow, generic dashboard panels, decorative clutter and oversized marketing content. The first screen should let a guest play quickly.

## Implementation plan

### 1. Audit and establish a visual baseline

Map every existing screen, player role, action, loading, empty, disabled, error, pending, disconnect and recovery state. Record current build sizes and relevant test results. Capture a real two-player flow and six-seat stress fixture. Identify inconsistencies between live screens and fixtures. Prioritize misleading game information and unreliable taps.

### 2. Establish one visual system

Extend the existing CSS tokens in place for surfaces, text, type scale, spacing, radii, shadows, focus, hit areas and motion. Consolidate inline styling in touched screens. Standardize buttons, labeled inputs, notices and status treatment. Validate suit glyphs, tabular timers, long nicknames and fallback fonts. Update obsolete prototype titles and player-visible debug language. Keep test hooks and development tools isolated from live play.

### 3. Finish cards and table before polishing secondary surfaces

Build reusable card artwork inside existing stable interactive elements. Cover face, identical hidden back, empty, claimed vacancy, selected, focused, targetable, unavailable and penalty states. Test all ranks and suits, especially 10 and court cards. Never encode hidden rank, suit or match eligibility in the DOM, accessible name, CSS, data attributes or animation layer.

Use actual projected draw count and top discard in GameTable. Remove hard-coded 32 and K♠ from live play. Handle empty states. Verify pile and HUD agreement after exchange, discard, burst and reconnect. Preserve the circular 2–6 seat layout with the viewer at bottom and opponents clockwise. Keep player and slot identities, 2×2 base slots, gaps, forfeited seats and appended penalty strip stable. Retain the existing gesture scope, scroll threshold, cancellation and keyboard paths. No drag requirement.

Make each seat readable with initials, nickname, connection/forfeit state, active turn label and server-derived countdown where available. Reserve space for changing instructions, timers and penalties. Check the smallest six-player layouts before settling dimensions. Keep center piles visible and check actual hit regions.

### 4. Finish the guest journey

Polish Home, create/join, invalid code, busy, retry, lobby, sharing where supported, readiness, host controls, waiting and leave. Explain disabled start states. Handle virtual keyboard, paste, long names and narrow widths. Provide concise accessible How to Play content from verified current rules and a working reduced-effects preference. Respect system reduced motion. Expose sound controls only if real sound exists. Avoid blocking gameplay with overlays. Restore focus on dismissal.

### 5. Finish all live interactions

Make the active player, current mode, legal next action, discard and relevant deadline understandable at a glance. Cover initial peek, draw, exchange, discard, end turn, Call Kabbo, final round, timeout, rejected action and reconnect. Show open, claimed with late penalty risk, and expired burst states. Highlight legal targets uniformly. Preserve direct tap, mandatory transfer selection and server-controlled paused clock. No extra confirmation, action log or memory aid.

Clearly explain Jack own inspection, Queen opponent inspection and King opponent inspection followed by optional own swap or skip, including King of Hearts. Test actor and observer. Dismiss or hide immediately when required. Never extend a grant through animation, backgrounding or reconnect. Keep the legal King decision available after its face disappears. Verify rapid taps, stale opportunities and disconnect during selection.

### 6. Finish results and repeat play

Present authorized remaining hands and server scores in ascending order, ties, caller, negative scores, empty hands, forfeits and no-winner outcomes where supported. Make the reveal skippable with identical final content and immediate access to legal actions. Verify opt-in, withdrawal, readiness, host migration, lobby return, leaving and a second match in the same room. Prevent stale visual state crossing matches.

### 7. Refine motion and feedback

Use CSS and native WAAPI. Add purposeful press feedback, selection elevation, deal, draw, flip, exchange, burst success, incorrect attempt, penalty arrival, transfer, paired face-down King swap, Kabbo announcement and results reveal. Use restrained celebration. Start with 80–120 ms press and 160–240 ms travel, then tune by observation. Keep results skippable throughout.

Send actions immediately using existing handlers. Only confirmed state drives game outcomes. Animate artwork or inert, pointer-transparent generic backs. Keep hit boxes fixed. Never retain private faces for exit animations. Cancel stale effects on superseding state, resize, hide, disconnect, rematch or unmount. Skip uncertain transitions. Verify interruptions at start, halfway and near completion. Reduced motion gives immediate equivalent information.

### 8. Verify, correct and repeat

- Run all 2–6 seat counts at 320×568, 375×667, 390×844, 568×320, 667×375, 844×390 and 1280×800 in Chromium and WebKit. Include tablet 768×1024 and 1440×900 desktop, mouse-only, touch and keyboard. Use available Firefox and physical devices where possible. Label emulation accurately.
- Check safe areas, short landscape, rotation during transfer, virtual keyboard, 200% text zoom, grayscale, long names and heavy penalty accumulation. No unintended horizontal page scrolling, clipped actions, pile collisions, overlapping targets or seat shifts. Aim for 44×44 CSS px. Document compact exceptions and never regress below the existing 28 px floor. Check centers and inset corners. Scrolling through slot 53 must send zero commands.
- Exercise a full live multiplayer match and rematch in isolated sessions. Run delayed-grant, latency, visibility, stale-click, scroll, timeout, transfer, reconnection and privacy regressions with normal and reduced effects. No unauthorized information, duplicate commands or animation delays.
- Expand existing axe scans across meaningful states. Resolve applicable WCAG 2.2 A/AA findings and triage incomplete results. Verify keyboard-only completion, visible focus, meaningful labels, non-color cues and restrained announcements. Check 4.5:1 normal text, 3:1 large text and essential UI contrast. Avoid announcing each clock tick.
- Add deterministic Playwright screenshot assertions for key public states, with per-engine references, stable fonts and fixture-only time controls. Review actual images and diffs before proposing baselines. Do not weaken existing tests, hide failures with masks or refresh references blindly. Keep live timing tests independent.
- Compare production bytes, rendering, input feedback and frame pacing against baseline using M7_TOOLING_RESEARCH.md section 13. Fix regressions and record methodology. Do not claim measurements, human testing, screen-reader coverage or physical-device passes that were not performed.
- Run npm run typecheck, npm test, npm run build and npm run e2e. Inspect failures and fix M7 regressions. Re-run after the final changes. Review git diff for scope and unrelated edits.

## Completion and handoff

Make a final visual pass from a new guest's perspective, then a returning player's perspective. Check whether a player can instantly tell whose turn it is, what they can do and what just changed. Fix remaining issues you can reproduce. Keep the plan current. Write M7_COMPLETION_REPORT.md with changed files, before/after evidence links, tested states and devices, command results, accessibility findings, performance deltas, unresolved risks and exact manual checks still required. Separate verified passes, failures, blocked checks and untested items. Do not mark M7 fully approved while required checks remain outstanding. Give me a concise summary and paths to the best desktop and mobile screenshots.
