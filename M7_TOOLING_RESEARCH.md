# Kabbo M7 tooling research

20 December 2026 · D:\Kabbo · working tree at commit `20080b3` · decision proposal only

## 1. Executive recommendation

Keep React, TypeScript, Vite, Socket.IO, the independent engine and Playwright. Invest first in the **accuracy of what players see and the reliability of what they can tap**. The central discard currently says K♠ even when the live toolbar says otherwise. The six-seat compact layout can shrink to 28 px. A polished flip over either problem would make the interface more convincing without making play more reliable.

Approve one development dependency, **@axe-core/playwright 4.14.1**, and zero new production packages initially. Use semantic React controls, the existing CSS variables and native Web Animations API (WAAPI) for cancellable flights. Make the existing development fixture the component workbench. Combine a constrained design pass, specialist motion review and independent accessibility checks with Playwright image assertions and real-device play. Reserve Motion for a measured choreography problem and Radix for a proven modal need.

Two scope decisions matter. The new locked palette supersedes the provisional dark-first colors in [UI_UX_SPEC.md](UI_UX_SPEC.md). Retain its circular seating, hidden-information and interaction requirements. The brief includes public casual matchmaking, while [REQUIREMENTS.md](REQUIREMENTS.md) defers it and this checkout exposes private create/join. Verify the target branch and contract before scheduling queue polish. Never ship a dead queue button or invent matchmaking in M7.

## 2. Existing project assessment

**Observed in the working tree.** [Root](package.json) requires Node ≥26 and npm ≥11. Local versions are 26.13.0 and 11.20.0. Direct resolutions from `npm ls --depth=0` follow. Manifest ranges are distinct from installed versions.

|Scope|Installed and relevant constraints|
|---|---|
|Root|TypeScript 5.9.3, Vitest 3.2.7, @playwright/test 1.66.0 (^1.52.0), @types/node 22.20.8, socket.io-client 4.8.4. [Strict ES2022 configuration](tsconfig.base.json) includes exact optional properties and unchecked index checks.|
|[Client](client/package.json)|React and React DOM 19.3.1 (^19.1.0), corresponding types 19.3.4 and 19.3.0, socket.io-client 4.8.4, Vite 6.4.6 (^6.3.5), React plugin 4.7.0. No component, animation or utility CSS runtime.|
|[Server](server/package.json) and [shared](packages/shared/package.json)|Socket.IO 4.8.4, Zod 4.6.7, tsx 4.23.16. Shared exports TS directly with no package dependencies. [Spike](spikes/package.json) comparisons sit outside the three workspaces. No engine or transport change needed.|

[main.tsx](client/src/main.tsx) uses createRoot and a single global stylesheet. A DEV-only dynamic import loads [the table fixture](tests/fixtures/table.ts) for `?fixture=1`. [Vite](client/vite.config.ts) proxies /api and /socket.io including WebSocket. [App](client/src/App.tsx) owns session coordination, projected state, action routing and screen selection. Keep [session](client/src/net/session.ts) and [view helpers](client/src/state/view.ts) separate from presentation. Preserve the upper/lower server time estimates, expiry timeout, visibility handling and gesture scope. The 250 ms clock update makes repeated render work worth profiling.

|Surface|Keep|M7 finding and consequence|
|---|---|---|
|[Home](client/src/components/HomeScreen.tsx)|Guest nickname, trimming, busy guard, uppercase six-character code, alert|Inline layout, placeholder-led code input and a fixed-width join row. Add persistent visible label, clear focus/error association and narrow keyboard layout. [Page title](client/index.html) still says Table Prototype.|
|[Lobby](client/src/components/LobbyScreen.tsx)|Explicit host, online, ready and all-ready gate|Inline flex rows compete with 24-character nicknames. Reserve room for state, wrap actions and keep the host's reason for waiting readable.|
|[GameTable](client/src/components/GameTable.tsx)|Local seat at bottom, clockwise elliptical offsets, player keys, status glyphs, compact mode at five seats|Lines 63–70 hard-code 32 and K♠. App lines 450 onward already read drawCount and topDiscard. Pass those public fields into the same table, including empty states. Keep one legal Draw action. Test agreement after every update.|
|[PlayerHand](client/src/components/PlayerHand.tsx)|Four permanent base positions, sorted slots ≥4, claimed vacancy exception, native buttons, scoped pointer-down, 8 px movement guard, scroll/cancel suppression and keyboard click path|Index and square/dot placeholders, ID-based labels. Introduce card artwork inside existing hit boxes. Name owner and position understandably. Occupancy alone does not establish legality. Preserve App's mode routing.|
|Live interactions|Open, claimed with late risk, expired, transfer, Jack/Queen/King stages, pending draw and dismissible private inspection|Fixture toolbar doubles as live HUD. Give the active instruction priority, reserve stable space for timers and private content, and avoid a permanent event history.|
|[Results](client/src/components/ResultsScreen.tsx)|Projected cards/scores, caller, opt-in, readiness, eligible host fallback, withdrawal and leave|Text list in supplied order with dense rematch rows. Check ascending display, ties, negative and empty hands, forfeits and no winner against actual result payloads before adding reveal polish.|

[table.css](client/src/styles/table.css) has ten dark/indigo color variables, named component classes, focus-visible outlines, 100dvh shell, hidden overflow and a horizontal penalty strip. Base buttons are 44 square, compact 36, compact short landscape 28 and compact large screen 48. No coordinated motion or reduced-motion rules there. [Existing portrait capture](docs/m1/webkit-portrait-390x844.png) shows a six-seat fixture with little distinction between card backs and controls. It is historical, locally modified evidence. It cannot certify today's live HUD.

## 3. Research methodology and sources

Inspected current source, manifests, dependency tree, test assertions, spec, skill directories and existing visual evidence before comparing upstream documentation. No builds, browser runs, benchmarks, installs or skill execution. Findings above are static observations. Scores, budgets and proposed timings below are engineering judgments. No claim of measured performance or WCAG conformance.

Checked npm registry `latest` metadata, peer ranges and publication times on the research date. Links below point to living documentation and registry records. For skills, sampled the ten most recent default-branch commits per repository through the [GitHub commits API](https://docs.github.com/en/rest/commits/commits). Dates below describe repository activity, including automation, not guaranteed skill updates. Short hashes identify inspected revisions. Recheck before adoption.

## 4. Design skill comparison

[Antigravity skills](https://antigravity.google/docs/skills/) inventory found 1,841 directories under `~/.gemini/antigravity/skills`, no project .agent or .agents directory, and a separate ~/.agents/skills collection. Python 3.13 path and Pro Max search scripts are present. Antigravity MCP configuration names include Stitch and Chrome DevTools, no Figma entry. Presence does not establish enablement, successful invocation or upstream parity. Local frontend-design and Emil files have community metadata. Do not silently overwrite them.

|Candidate and role|Instruction quality, use and limits|Adoption and maintenance evidence in 2026|
|---|---|---|
|[Anthropic frontend-design](https://github.com/anthropics/skills/blob/main/skills/frontend-design/SKILL.md) — direction and implementation|Strong type, composition and specificity guidance. Useful for rank hierarchy, ivory forms and avoiding generic panels. Open-ended taste prompts give few deterministic tests. Constrain to the approved palette and existing components.|Compare installed frontend-design to upstream including license. Use one reviewed copy. [History](https://github.com/anthropics/skills/commits/main/) c82f95bc9, Sep 29–Dec 4.|
|[UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — reference generator|Searchable type, UX and stack data with concrete Python queries. Useful for comparing numeral clarity or touch guidance. Automatic palette and design-system generation would compete with the spec.|Existing ui-ux-pro-max has scripts and data. Use search only, no persistence or CLI initialization. [Release](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/releases) v2.15.0 upstream, 80fd422b1, Dec 16–19.|
|[Vercel Web Design Guidelines](https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines) — code audit|Specific file/line feedback for focus, forms, overflow and motion. Fetches [external rules](https://github.com/vercel-labs/web-interface-guidelines/blob/main/command.md). Cannot verify hit geometry or authorization. React best practices useful only after profiling rerenders.|Installed web-design-guidelines. Record fetched rules revision per review for repeatability. [Agent history](https://github.com/vercel-labs/agent-skills/commits/main/) 18e8440f8 Oct 27–Dec 11, rules 434b7f913 Jan 21–Oct 5.|
|[Emil Kowalski](https://github.com/emilkowalski/skills) — implementation and motion audit|emil-design-eng advises easing and restraint. review-animations includes standards for critique. [interrupt-ui](https://github.com/emilkowalski/skills/blob/main/skills/interrupt-ui/SKILL.md) supplies the most useful extra exercise, interrupt at halfway and check clicks, reversal and cleanup. Apply to transfer during flight. No game authority knowledge.|First two installed, request explicitly. Use interruption exercise manually. [History](https://github.com/emilkowalski/skills/commits/main/) 82d613b20 Dec 16–17. Check companion files and host-specific invocation flags.|
|Local wcag-audit-patterns and screen-reader-testing — audit|Structured remediation and assistive technology walkthroughs. Use one checklist with [WCAG 2.2](https://www.w3.org/TR/WCAG22/) as arbiter. Add two-viewer hidden-card tests since generic examples lack this.|Already present with resources. Community provenance and update cadence unverified. No new pack.|
|[Addy Osmani Web Quality Skills](https://github.com/addyosmani/web-quality-skills/tree/main/skills/accessibility) — audit|WCAG examples and separate performance diagnostics connect code review to measurements. Useful second opinion for live status and keyboard focus. Overlaps local audits. Unofficial project.|Read accessibility folder selectively, no extension needed. [History](https://github.com/addyosmani/web-quality-skills/commits/main/) afa8da942 May 9–Aug 24. Slower recent activity.|
|[Impeccable](https://github.com/pbakaus/impeccable) — visual critique|Critique, simplify and harden offer stronger structured review of crowded states than free design generation. Broad redesign and setup commands risk competing context and writes.|Optional read-only critique using [agent distribution](https://github.com/pbakaus/impeccable/tree/main/.agent/skills/impeccable). [History](https://github.com/pbakaus/impeccable/commits/main/) 46fe6de8d Dec 18–19. ext-v1.5.6 is an extension tag.|

All are development instructions with zero shipped bytes. Markdown is portable, referenced scripts, slash commands and tool permissions need local validation. Use one named role per pass. Give it the same six-seat screenshot, state description and invariant list. Require findings tied to selectors, evidence and a retest. No agent may approve its own visual baseline.

## 5. Frontend library comparison

Versions link to npm metadata. Dates are publication dates in 2026. Costs are incremental and qualitative pending matched production builds.

|Choice|Kabbo application and trade-off|
|---|---|
|[CSS](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion) + [WAAPI](https://developer.mozilla.org/en-US/docs/Web/API/Animation/cancel) · browser supplied|CSS for press, focus, flip, selected elevation and turn ring. WAAPI for measured deck-to-hand and two-way swap paths, stagger and cancellation. No package bytes. Own cleanup, coordinates, timing and reduced effects. Works on native React refs.|
|[Motion for React](https://motion.dev/docs/react-reduce-bundle-size) [15.0.3](https://registry.npmjs.org/motion/15.0.3) Dec 15|React 18/19. Declarative springs, layout and gesture support can simplify interruptible results reordering and multi-step sequences. LazyMotion limits startup features, richer layout/drag costs more. Never retain an expired face via exit presence. Shared layout across live slots can move tap targets.|
|[GSAP](https://gsap.com/resources/React/) [3.15.1](https://registry.npmjs.org/gsap/3.15.1) Nov 4|Excellent coordinated deal, impact and seekable reveal timelines. [@gsap/react 2.1.2](https://registry.npmjs.org/@gsap/react/2.1.2) supports React ≥17 and context cleanup. Additional imperative lifecycle, core and plugin cost for effects that must be disposable. Drag conflicts with direct taps.|
|[Native controls](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/button) + existing CSS|Buttons already handle keyboard activation. Keep these, labels, regions and status text. Full art direction, zero vendor increment. Team owns focus restoration, disabled reasons and dynamic announcements.|
|[Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) [1.3.6](https://registry.npmjs.org/@radix-ui/react-dialog/1.3.6) Dec 17|React 19 peer supported. Unstyled focus management, Escape and portal for a future settings dialog. Costs portal/focus dependencies and z-index testing. Never trap focus for a burst, transfer or private peek.|
|[React Aria Components](https://react-spectrum.adobe.com/react-aria/) [1.23.0](https://registry.npmjs.org/react-aria-components/1.23.0) Dec 2|Unstyled, rich keyboard, press and modality support, React 19-compatible range. Strong for complex settings widgets. Imported interaction utilities and a second press abstraction need integration tests against scoped clicks. Avoid replacing PlayerHand.|
|[shadcn/ui](https://ui.shadcn.com/docs/installation/vite) [CLI 4.24.1](https://registry.npmjs.org/shadcn/4.24.1) Dec 4|Editable source and accessible primitives possible. Standard Vite path adds Tailwind setup and conventions. CLI stays out of production, copied components and their dependencies ship and need manual upkeep. Little value for custom stable card art.|
|[Magic UI confetti](https://magicui.design/docs/components/confetti) and [Aceternity 3D Card](https://ui.aceternity.com/components/3d-card-effect)|Source recipes, no common stable runtime version. A brief bounded winner accent is worth studying. Canvas particle cost and motion dependencies need review per snippet. Hover tilt gives touch users no equivalent cue and distorts rank reading. Neither defines accessible game semantics.|
|[Storybook React Vite](https://storybook.js.org/docs/get-started/frameworks/react-vite) [11.0.7](https://registry.npmjs.org/@storybook/react-vite/11.0.7) Dec 16|Peers include Vite ^6.3, React 19 and TS ^5.9. Strong isolated controls, stories and interaction review. Separate config, builds, mocks and upgrades, zero client runtime if isolated. Revisit when independent component consumers require a catalog.|
|[Figma MCP](https://developers.figma.com/docs/figma-mcp-server/) and [setup](https://developers.figma.com/docs/figma-mcp-server/installation/)|Optional Figma frames for rank/suit optics and 320 vs 1280 composition. Remote endpoint or desktop integration can supply selected context and screenshots. Verify authentication, plan, client transport and permissions. SaaS, no game bundle. Static frames cannot test timing.|
|[Existing fixture](tests/fixtures/table.ts) + DevTools|Best live prototype for actual fonts, penalty scrolling, focus and fractional geometry. Reuse the same components with deterministic projected examples. No separate package. Keep fixture and scenario data out of production.|

### Presentation contract

- Commit the received projection immediately. Send legal input through the current handlers without awaiting any effect. Start effects only for confirmed transitions. If causality is ambiguous, render the destination without a flight. No new wire events required.
- Keep an unmoving button keyed by player and slot. Transform its inner artwork only. Batch rectangle reads before writes. Animate inert, aria-hidden, pointer-transparent generic backs between measured anchors. Do not clone DOM containing names, IDs or private data. Cancel on superseding state, resize, orientation, scroll invalidation, tab hide, disconnect, rematch or unmount. Never replay the deal on reconnect.
- Prototype 80–120 ms press, 160–240 ms travel, short overlapping deal and paired King backs. A flip must never consume the inspection window. Show the authorized value immediately and animate only surrounding decoration. Remove the face synchronously with loss of permission, including from accessible names. No pre-rendered hidden reverse face.
- Uniform cues on every legally targetable burst slot. Show claimed risk explicitly. Distinguish transfer selection from exchange. Confirmed success may travel to discard, incorrect attempts get text plus restrained coral feedback, penalties land face-down in appended positions. Ripple or bounded particles must not obscure input. Reduced motion shows final states immediately. No drag recognizer.

## 6. Accessibility and visual QA comparison

[Playwright config](playwright.config.ts) runs touch-enabled Desktop Chrome and Desktop Safari profiles using Chromium and WebKit, fully parallel, zero retries, failure traces, Vite and a test server. [Layout](tests/e2e/layout.spec.ts) loops 2–6 seats across 320×568, 375×667, 390×844, 568×320, 667×375, 844×390 and 1280×800. It checks bounds, minimum 28 px, hit centers, stable coordinates and strip scrolling including slot 53. [First match](tests/e2e/first-match.spec.ts), [taps](tests/e2e/taps.spec.ts), [privacy](tests/e2e/privacy.spec.ts), [reconnection](tests/e2e/reconnect.spec.ts) and [multiplayer](tests/e2e/r3-multiplayer.spec.ts) cover two clients, timeout, delayed grants, burst arbitration, refresh and rematch. Existing screenshot files are captures without pixel assertions.

|Method|Decision and evidence required|
|---|---|
|[Playwright screenshot assertions](https://playwright.dev/docs/test-snapshots)|Use toHaveScreenshot for board, complete screens and tight card crops. Pin OS image, browser binaries, DPR, fonts, timezone and locale per project. Wait for fonts and explicit state. Use fixed synthetic time only in fixtures. Disable animations for static comparisons. Start with zero differing pixels on identical runners, calibrate only documented raster noise after ten repeated captures. Never mask cards or accept blanket percentages.|
|[Emulation](https://playwright.dev/docs/emulation) and [browser projects](https://playwright.dev/docs/browsers)|Keep both engines. Add non-touch desktop and Firefox smoke, actual mobile profiles, tablet 768×1024 and desktop 1440×900. Compare each engine to its own reference. Inspect diffs manually for optical weight, whitespace and readability. Real Safari and Android Chrome still required.|
|[axe with Playwright](https://playwright.dev/docs/accessibility-testing) · [4.14.1](https://registry.npmjs.org/@axe-core/playwright/4.14.1) Nov 24|Test-only scans on each settled state including errors, claimed burst, transfer, results and disconnected. Include WCAG 2.0, 2.1 and 2.2 A/AA tags supported by the installed rules. Review incomplete findings. Scans cannot determine fairness, sensible focus order or whether a name reveals a secret.|
|Manual assistive testing and interaction assertions|Keyboard, VoiceOver/Safari, TalkBack/Chrome and NVDA with desktop browser. Verify turn and mode announcements once per transition, no ticking live region, visible focus after removal, no private value in persistent announcements. Exercise rapid tap, pointer cancel, strip swipe, keyboard activation and late click during motion.|
|[DevTools Performance](https://developer.chrome.com/docs/devtools/performance/) and [React Profiler](https://react.dev/reference/react/Profiler)|Compare matched builds and device traces. Inspect long tasks, layout, paint and commits during burst, penalties, timer and reconnect. Playwright traces explain action sequences, not physical frame pacing. No separate visual SaaS or second E2E runner needed.|

Use synthetic rooms only. Failure traces can contain authorized secrets and session material. Restrict artifacts and retention, disable traces and screenshots on sensitive paths unless sanitized. Check unauthorized DOM, attributes and accessibility tree directly in separate contexts. Pixel masking alone provides no privacy protection.

## 7. Quantitative evaluation matrix

Subjective incremental value within each role. 5 = directly strong, 4 = good with small caveat, 3 = partial or neutral, 2 = substantial gap, 1 = conflicts. Each cell gives score and reason. V visual potential 20%, K Kabbo fit 20%, Q design/implementation quality 15%, A accessibility 10%, M mobile 10%, P performance/bundle 10%, G Antigravity usability 10%, H maintenance 5%. Total = 4V + 4K + 3Q + 2A + 2M + 2P + 2G + H. Audit tools earn V for defects they can expose. P includes development overhead. Scores compare substitutes within a role. Privacy, authority and input failures veto any total.

|Candidate|V|K|Q|A|M|P|G|H|/100|
|---|---|---|---|---|---|---|---|---|---|
|Anthropic|5 composition|4 needs constraints|4 craft|3 sparse tests|4 responsive|5 prose|4 local differs|4 active|**84**|
|Pro Max|4 type options|3 palette drift|4 searchable|4 checks|4 patterns|4 Python|5 present|5 frequent|**79**|
|Vercel guidelines|4 polish|4 forms|5 line findings|4 focus|4 touch|5 text|4 fetch|4 rule drift|**85**|
|Emil|5 timing|5 interruptions|5 standards|4 motion|4 gestures|5 paint advice|4 variant|5 frequent|**94**|
|Local WCAG pair|3 legibility|4 dynamic checks|4 walkthroughs|5 AT|4 touch|5 text|5 present|2 uncertain|**80**|
|Web Quality|3 contrast|4 profiling|4 examples|5 WCAG|4 metrics|5 diagnostics|4 portable|3 slower|**79**|
|Impeccable|5 critique|4 density|5 structured|4 audit|4 adapt|4 setup|4 agent build|5 frequent|**88**|
|CSS + WAAPI|5 precise|5 stable|4 cleanup owned|4 explicit opt-out|5 native|5 no vendor|5 direct|5 platform|**95**|
|Motion|5 springs|4 exit risk|5 declarative|4 reduction|4 gesture overlap|3 features|5 npm|5 current|**88**|
|GSAP|5 sequences|3 excess timeline|4 cleanup|3 manual|4 transforms|3 core|5 npm|4 current|**78**|
|Native React|5 free art|5 existing buttons|4 focus owned|4 semantics|5 click path|5 existing|5 direct|5 platform|**95**|
|Radix Dialog|5 unstyled|3 rare modal|5 focus handling|5 keyboard|4 portal|4 scoped|5 npm|5 current|**88**|
|React Aria|5 unstyled|3 press overlap|5 modality|5 keyboard|5 touch|3 utilities|5 npm|5 current|**88**|
|shadcn|4 editable|2 conventions|4 examples|4 primitives|4 patterns|3 imports|3 setup|3 copied|**67**|
|Magic UI|3 accent|2 celebratory only|3 snippet|2 manual|3 canvas|2 particles|3 registry|3 copied|**52**|
|Aceternity|3 depth|1 distorts ranks|3 recipe|2 hover|1 pointer|2 effects|3 setup|3 copied|**44**|
|Vite fixture|5 real pixels|5 slots|4 expand states|4 real DOM|5 devices|5 dev only|5 present|4 owned|**94**|
|Storybook|5 isolation|3 mocks|5 controls|4 addons|4 previews|3 build|4 config|5 current|**82**|
|Figma MCP|5 optics|3 static|4 handoff|3 annotations|3 frames|5 offsite|3 auth|4 hosted|**76**|
|Playwright pixels + actions|5 diffs|5 multiuser|5 assertions|4 roles|4 emulation|4 CI|5 present|5 current|**94**|
|axe adapter|3 contrast|4 state scans|5 rules|4 partial|4 viewport|5 test only|5 npm|5 current|**84**|
|Device and AT review|5 optics|5 real taps|4 human variance|5 speech|5 hardware|5 real timing|2 manual|3 device upkeep|**89**|
|DevTools + Profiler|4 jank|5 clock|5 traces|3 indirect|4 throttle|5 attribution|4 local|5 maintained|**88**|


The most useful combination is complementary. Native motion wins on input stability and cost, Emil supplies motion judgment, and actual devices catch failures automation misses. React Aria scores well for widgets but no current screen needs its full interaction model.

## 8. Recommended toolkit

1. **Essential design skills** — one reviewed frontend-design for art direction, Emil for motion, Vercel for file review and the installed WCAG checklist for accessibility. Assign separate review passes.
2. **Optional specialists** — Pro Max for type comparisons, Impeccable for a crowded-screen critique, Web Quality for a measured performance problem. Use the installed screen-reader guide during manual testing.
3. **Essential libraries** — existing React/DOM, CSS and WAAPI. Keep Socket.IO and shared projections behind current handlers. No new application dependency.
4. **Optional visual resources** — consult the Magic UI celebration example only after results are readable. Prefer a short native gold accent with the same event boundaries.
5. **Design and prototypes** — actual Vite fixture first. Figma only for collaborative optical review with approved access. CSS remains the source of truth. Stitch adds little when the direction is fixed.
6. **Automated QA** — existing Playwright 1.66.0 plus axe, screenshots, hit tests, accessibility tree and separate real-time tests. Keep Vitest rules and integration checks.
7. **Deferred** — one motion package or a single dialog primitive only if a specific acceptance test exposes a remaining gap.

## 9. Rejected alternatives and reconsideration triggers

- Avoid GSAP plus Motion, drag libraries and automatic shared layout on the table. If a representative overlapping deal, swap and skip remains difficult to cancel, compare Motion alone against the native version on the same fixtures. Require fewer lifecycle failure cases or clearly better judged motion and the same input, privacy and frame gates. GSAP only merits a separate evaluation for a future timeline-heavy presentation.
- Skip shadcn setup, blanket React Aria migration and cloned animated cards. Radix becomes reasonable only if an approved modal needs focus containment and restoration that native controls fail in target browsers. Reassess React Aria if several complex accessible widgets become necessary.
- Defer Storybook until the fixture cannot support independent component review. Keep one source of scenarios even then. Avoid additional screenshot services until local review volume or baseline distribution is demonstrably limiting.
- A new public queue, new authoritative animation events, changes to projection or timer semantics and any change to legal targeting require separate architecture review. None is part of this plan.

## 10. Compatibility and performance

There is no explicit minimum browser version in the reviewed manifests, Vite config or requirements. ES2022 TypeScript settings do not establish browser support. Confirm a browser floor before release. Test current and previous supported iOS Safari and Android Chrome, desktop Chrome, Safari and Firefox. WebKit automation is a proxy. Verify dynamic viewport height, 3D backface rendering, keyboard resizing, pointer cancellation and focus scrolling. Use [safe-area insets](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/Values/env) with fallbacks. Keep a usable static state if animation APIs are unavailable.

Reserve the HUD and penalty strip footprint before the first penalty. At 320 px, two 2×2 side hands with 44 px buttons plus two 44 px piles already consume 264 px before gaps, seat padding and margins. Only 56 px remain on the tight horizontal slice. Test actual seat intersections and short-height clearance before choosing compact spacing. Never expand invisible hit regions over neighbors. Prioritize touch area over decorative borders.

Profile a production build against the same pre-M7 build, device, warmed server and network profile. Record compressed route bytes, cold load, CPU and frame traces. Keep React's clock out of per-frame animation. Investigate repeated seat commits before memoizing. Prefer transform/opacity on a few short-lived surfaces, no persistent layer per card, animated blur or continuous idle effects. Compare one locally licensed, subset font against the system stack for 10, J, Q, K, A, suit glyphs and tabular timers. Verify fallback metrics before preloading anything.

## 11. Installation recommendations after explicit approval

**No commands below were run.** From the repository root, only the first command adds a recommended package.

~~~sh
npm install --save-dev --save-exact @axe-core/playwright@4.14.1
npm ls @axe-core/playwright axe-core playwright-core @playwright/test
npm run typecheck
npm test
npm run build
npm run e2e
~~~

[Adapter peer](https://registry.npmjs.org/@axe-core/playwright/4.14.1) accepts playwright-core ≥1.0.0. Verify a compatible resolved tree and review lockfile changes. [Playwright 1.66.1](https://registry.npmjs.org/@playwright/test/1.66.1) was latest Dec 17. Keep installed 1.66.0 for first comparisons. Upgrade runner and matched browser binaries separately and review baseline changes. If Firefox binaries are missing, use `npx playwright install firefox` after approval. No production imports of axe.

For an independently approved trial, `npm install -w client --save-exact motion@15.0.3` (motion/react) or `npm install -w client --save-exact @radix-ui/react-dialog@1.3.6` for its specific need. Measure incremental chunks and remove unsuccessful trials. No blanket initializer.

Use existing skills by exact name. Before first use compare local instructions and support files against the cited revision, inspect licenses and external fetches, and verify discovery with a read-only prompt. If missing, after approval copy only the reviewed skill folder with SKILL.md and resources into the host's recognized skills location. Avoid duplicate global names. For Figma use approved read-only design files and the official remote MCP setup with authorization if supported, otherwise use exported frames. Never send live sessions to design services.

## 12. Proposed M7 workflow

Each stage is independently reviewable. Run affected behavior tests at every stage. Capture deterministic references from stage 1 onward and approve them only after visual review.

|Stage|Work and exit condition|
|---|---|
|1 Audit|Record current screen captures, state and size inventory, production bytes and device traces. Reproduce central pile mismatch. Inventory every legal action before changing visuals.|
|2 Tokens|Extend table.css in place. Define ivory canvas, forest table, sage secondary emphasis, gold detail, coral warnings/events, readable foreground pairs, space, radius, elevation, focus and motion. All touched screens reference the same roles. No competing theme.|
|3 Typography|Compare heading, body, action, rank and timer samples at 320 and desktop. All suits and double digits remain distinct, countdown digits do not move neighboring controls, 24-character names do not hide status.|
|4 Cards|One visual vocabulary for back, authorized face, empty, claimed vacancy, selected, penalty and disabled. Identical concealed backs. Snapshot all ranks and suits using synthetic public data. No identity props on concealed artwork.|
|5 Circular table|Bind center to public state. Check empty deck/discard and update after exchange and burst. Local bottom, clockwise order, stable base coordinates and unobscured center across all 35 original combinations per engine.|
|6 Players|Initial avatars, clear active label, ring with numeric time where projected, distinct offline and forfeited states. Verify no seat migration on disconnect or appended penalty.|
|7 Home and lobby|Test guest create, invalid code, join, busy, error, all-ready, host transition and leave. Keyboard never hides focused field or prevents reaching submit. Only test public queue states against an existing confirmed contract.|
|8 Gameplay|Separate draw, exchange, discard, end turn, call, final round, open/claimed/expired burst and mandatory transfer instructions. Test paused turn and transfer countdown against server state. Late risk remains visible. Exactly one command per valid activation.|
|9 Powers|Initial two inspections, Jack own, Queen opponent, King opponent then own swap or skip, including K♥. Test expiry, dismiss, hide, delayed grant and reconnect. King decision survives face expiry when allowed. No unauthorized value in other contexts.|
|10 Results|After scoring only, verify ascending scores, equal winners, negative, empty, caller, forfeited and no-winner cases. Compare skip, reduced and completed reveal. Same room, opt-in, withdrawal, host eligibility and two matches pass.|
|11 Motion|Add press and travel first, then flip, burst, penalty, swap, call and optional 3–5 s skippable reveal. Interrupt at 0%, 50% and near completion. No orphan layers, input locks, stale action or changed outcome.|
|12 Responsive|Run original matrix plus tablet and wide desktop. Rotate during transfer, stress all strips, long names, browser bars, safe areas, virtual keyboard and low-end device. Meet section 13 geometry and frame gates.|
|13 Accessibility|Scan every meaningful state. Complete keyboard and assistive playthroughs including fast actions and private inspection. Record findings, fixes and retests.|
|14 Regression|Repeat clean captures, review old/new/diff and normal-speed video of interactions. Pass typecheck, unit, integration, build and full E2E. Record independent visual and gameplay sign-off.|

## 13. Measurable acceptance criteria

Proposed release gates, subject to baseline calibration for device performance. No relaxation of gameplay correctness.

- **Geometry** — zero unintended page-wide horizontal overflow, clipped actions, overlapping competitive targets or pile collisions. Same viewport and state change preserve base button rectangles. Hit-test centers and four inset corners. Append, empty, forfeit and scroll through slot 53. Zero commands from scroll, pointer cancel or stale scope.
- **Touch** — aim for 44×44 CSS px throughout. Any compact exception requires explicit usability review, at least the existing 28 px floor and WCAG 2.2 AA target-size compliance (24×24 or applicable spacing/exception). Test at least five users with 20 randomized dense taps each per orientation. Require ≥98% intended hits and zero accidental competitive commands. Revise spacing on failure.
- **Visual quality** — two reviewers independently identify active player, mode and discard in every sampled state, in grayscale as well as color. Test 10, court ranks and all suits at minimum size. Record misreads. Zero ambiguous ranks, concealed hints or inconsistent pile values. No unreviewed pixel changes. Never approve updates solely because tests changed.
- **Accessibility** — WCAG 2.2 AA target, normal text ≥4.5:1, large text ≥3:1, essential non-text states ≥3:1. Visible unobscured focus, keyboard access for every action, 200% text zoom, reflow surrounding UI at 320 CSS px. Evaluate spatial game exceptions individually. Zero unresolved applicable A/AA violations, all automated incomplete items triaged. Test whether timed play qualifies for applicable timing exceptions. Do not change deadlines in the UI.
- **Integrity** — zero unauthorized faces, labels, tooltips or retained exit nodes, zero replay after reconnect, zero animation-dependent sends. Repeat delayed 3600 ms inspection and 150 ms RTT scenarios with effects on/off. Check actor and opponent on the same transition. Skip and interruption yield identical final projections and eligible actions.
- **Performance** — proposed initial JS growth ≤10 KiB gzip, CSS growth ≤8 KiB gzip, fonts accounted separately. Median of five cold runs on a documented budget Android device and fixed network should stay within 10% of baseline LCP. During 30 repeated flights on a 60 Hz device target p95 frame interval ≤20 ms, zero effect-attributable main-thread tasks over 50 ms and p95 activation-to-local-feedback ≤100 ms. Measure network acknowledgement separately. Investigate regressions before adding libraries.
- **Field targets** — when sufficient real-user data exists, [Core Web Vitals](https://web.dev/articles/vitals) p75 by mobile/desktop LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1. Lab traces are provisional. No new telemetry implied.

## 14. Risks and unresolved questions

|Decision needed|What would resolve it|
|---|---|
|Public casual availability and projected timer fields|Confirm target revision, source of queue states and which paused/remaining times are already public. If absent, separate scope. Do not infer from local time.|
|Six-player short landscape|Test physical tap accuracy with penalties and the full live HUD before finalizing compact exceptions. Preserve circular topology and slot identity.|
|Browser floor and performance budget|Name oldest supported devices and OS versions, baseline hardware and a pinned screenshot runner. Establish CI ownership and retention before accepting references.|
|Private speech and timed play|Validate with assistive technology users. Screen-reader history and a viewer's memory cannot be erased. Document residual limitations and any rule-level questions for separate review.|
|Design governance|Confirm typeface rights, art approval owner, optional sound/effect scope and whether Figma access is valuable. Reconcile the old spec palette in a later approved documentation pass.|

**Decision boundary** — research complete. No dependency, skill, configuration, design file, game code or baseline change is authorized by this report.
