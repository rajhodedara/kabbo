# Kabbo — M7 Environment Setup (`M7_ENVIRONMENT_SETUP.md`)

- **Date:** 2026-12-20
- **Repository:** `D:\Kabbo`
- **Branch:** `m6-remediation`
- **Base Git Commit SHA:** `20080b3480c28c0bd7a09b6289bf2920d0cacc77`
- **Runtime:** Node `v26.13.0`, npm `11.20.0`, Python `3.13.7`

---

## 1. Installed Skills & Repositories

| Role | Skill Name | Repository / Source | Maintenance & Verification |
| --- | --- | --- | --- |
| Design research & design-system reference | `ui-ux-pro-max` | `https://github.com/nextlevelbuilder/ui-ux-pro-max-skill` | Pre-installed; verified `scripts/search.py` runs under Python `3.13.7` (`"accessible button" --domain ux -n 2`). |
| Creative implementation guidance | `frontend-design` | `https://github.com/anthropics/skills` (`skills/frontend-design`) | Pre-installed with `LICENSE.txt` and `SKILL.md`. |
| Frontend quality auditing | `web-design-guidelines` | `https://github.com/vercel-labs/agent-skills` (`skills/web-design-guidelines`) | Pre-installed (`version: "1.0.0"`, `author: vercel`). |
| Motion principles, animation review & interruption | `emil-design-eng`, `review-animations`, `interrupt-ui` | `https://github.com/emilkowalski/skills` (`skills/{emil-design-eng,review-animations,interrupt-ui}`) | Installed fresh from official GitHub repo at commit `82d613b20ae1ef6e8c1951232d8f8edabf784f95` (2026-12-17). |
| Accessibility review | `wcag-audit-patterns`, `screen-reader-testing` | Existing global skills in `~/.gemini/config/skills/` | Pre-installed with `resources/implementation-playbook.md`. |

**Precedence Rule:** Kabbo's approved visual direction (`M7_TOOLING_RESEARCH.md` and `UI_UX_SPEC.md`, subject to locked palette superseding provisional dark-first colors) and game rules (`REQUIREMENTS.md`, `ARCHITECTURE.md`) always override generic skill recommendations.

---

## 2. Skill Versions / Commit Identifiers

- `emil-design-eng`, `review-animations`, `interrupt-ui`: `emilkowalski/skills` @ `82d613b20ae1ef6e8c1951232d8f8edabf784f95` (2026-12-17T15:15:43Z, MIT).
- `web-design-guidelines`: `version: "1.0.0"` (`SKILL.md` frontmatter).
- `ui-ux-pro-max`, `frontend-design`, `wcag-audit-patterns`, `screen-reader-testing`: Local pre-installed copies (no embedded git commit metadata).

---

## 3. Installation Locations

- `C:\Users\odeda\.gemini\config\skills\ui-ux-pro-max\`
- `C:\Users\odeda\.gemini\config\skills\frontend-design\`
- `C:\Users\odeda\.gemini\config\skills\emil-design-eng\` *(newly installed into active global config root)*
- `C:\Users\odeda\.gemini\config\skills\review-animations\` *(newly installed into active global config root)*
- `C:\Users\odeda\.gemini\config\skills\interrupt-ui\` *(newly installed into active global config root)*
- `C:\Users\odeda\.gemini\config\skills\wcag-audit-patterns\`
- `C:\Users\odeda\.gemini\config\skills\screen-reader-testing\`
- `C:\Users\odeda\.agents\skills\web-design-guidelines\`
- Project-local `.agent/` / `.agents/`: None created (keeps repository free of machine-local skill copies).

---

## 4. Antigravity Discovery Verification

- Per Antigravity customization discovery rules (`agy-customizations`), active discovery roots are `~/.gemini/config/skills/`, `~/.agents/skills/`, and project `.agents/skills/`.
- Prior to setup, `emil-design-eng` and `review-animations` existed only in `C:\Users\odeda\.gemini\antigravity\skills\`, which is **not** an active Antigravity discovery root, and `interrupt-ui` was absent.
- All three Emil Kowalski skills (`emil-design-eng`, `review-animations`, `interrupt-ui`) were installed into `C:\Users\odeda\.gemini\config\skills\` with valid YAML frontmatter (`name`, `description`) and companion `STANDARDS.md`.
- `ui-ux-pro-max`, `frontend-design`, `web-design-guidelines`, `wcag-audit-patterns`, and `screen-reader-testing` were verified present in active discovery roots (`~/.gemini/config/skills/` and `~/.agents/skills/`) and listed in Antigravity's discovered skills index. *(Note: newly added `config/skills/` entries take effect on next session/context initialization.)*

---

## 5. Installed npm Dependencies

- **Added (root `devDependencies` only):** `@axe-core/playwright@4.14.1` (pinned exact).
- **Transitive added:** `axe-core@4.14.1`.
- **Peer check:** `@axe-core/playwright@4.14.1` requires `playwright-core >= 1.0.0`; resolved cleanly against installed `playwright-core@1.66.0` (`@playwright/test@1.66.0`).
- **Security audit (`npm audit`):** 0 vulnerabilities in `@axe-core/playwright` or `axe-core`. Pre-existing 3 advisories remain in `vitest` transitive devDependencies (`@vitest/mocker`, `tinypool`); left untouched per boundary rules.
- **Production bundle check:** `Select-String` against `client/dist/assets/*.js` confirmed `0` matches for `axe-core`, `axe.run`, or `AxeBuilder`.

---

## 6. Dependency Changes

`package.json` (`devDependencies` only):
```diff
   "devDependencies": {
+    "@axe-core/playwright": "4.14.1",
     "@playwright/test": "^1.52.0",
```

`package-lock.json`: Updated solely for `@axe-core/playwright@4.14.1` and `axe-core@4.14.1`. No workspace (`client`, `server`, `packages/shared`) dependencies added or upgraded.

---

## 7. Accessibility Integration Details

- **Helper:** [tests/e2e/helpers/a11y.ts](file:///d:/Kabbo/tests/e2e/helpers/a11y.ts)
  - Exports `DEFAULT_WCAG_TAGS` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22a`, `wcag22aa`), `runA11yScan(page, options?)`, `formatAxeItems`, and `formatAxeReport`.
  - Runs `AxeBuilder` with zero suppressed rules by default.
- **Smoke test:** [tests/e2e/a11y-smoke.spec.ts](file:///d:/Kabbo/tests/e2e/a11y-smoke.spec.ts)
  - Scans `/` (Home, `390x844`) and `/?fixture=1` (Fixture Table, `390x844`), attaches readable text reports to Playwright test info, and logs violations/incomplete findings without modifying app components.

---

## 8. WAAPI Verification

- **Verification test:** [tests/e2e/waapi-capabilities.spec.ts](file:///d:/Kabbo/tests/e2e/waapi-capabilities.spec.ts)
- Executed in both **Chromium** and **WebKit** against a temporary isolated DOM element (no production components modified):
  - Verified `Element.prototype.animate` availability (`supported === true`).
  - Verified starting an animation (`playState === 'running'`).
  - Verified mid-flight interruption at ~60 ms: captured computed `transform` and `opacity`, called `first.cancel()` (`playState === 'idle'`), and started a retargeted `second` animation (`playState === 'finished'`).
  - Verified `page.emulateMedia({ reducedMotion: 'reduce' | 'no-preference' })` toggles `window.matchMedia('(prefers-reduced-motion: reduce)').matches` accurately in both engines.

---

## 9. Browser Testing Verification

- **Playwright Config:** [playwright.config.ts](file:///d:/Kabbo/playwright.config.ts) (`chromium` Desktop Chrome + `webkit` Desktop Safari, `hasTouch: true`, `fullyParallel: true`, `retries: 0`, `trace: 'retain-on-failure'`, proxy + test server on `127.0.0.1:3001` and Vite on `127.0.0.1:5173`).
- **Chromium:**
  - Passed `a11y-smoke.spec.ts`, `waapi-capabilities.spec.ts`, all `layout.spec.ts` viewports (`320x568` through `1280x800`) and screenshot captures, `first-match.spec.ts`, `taps.spec.ts` (including 150ms simulated RTT), `reconnect.spec.ts`, `privacy.spec.ts` (delayed 3600ms snapshot), and `r3-multiplayer.spec.ts` (two consecutive matches).
- **WebKit:**
  - Passed `waapi-capabilities.spec.ts`, `a11y-smoke.spec.ts` (when run with `--workers=1`), and `layout.spec.ts` M1 screenshot capture.
  - **Windows concurrency note:** Running the full suite with default `6 workers` triggered Windows virtual memory exhaustion (`RangeError: Failed to allocate memory` / `VirtualAlloc failed` / `ERR_INSUFFICIENT_RESOURCES`), causing WebKit context launches and 2 parallel Chromium multi-context tests (`privacy.spec.ts:3`, `r3-multiplayer.spec.ts:4`) to fail under resource contention. A `--workers=2` re-run was cancelled at user request before completion.
- **Recommended visual regression workflow:**
  1. Use `/?fixture=1` as the deterministic workbench for static states across `chromium` and `webkit`.
  2. Run `npx playwright test --workers=1` (or `--workers=2`) on Windows to avoid browser-process virtual memory exhaustion.
  3. Use `toHaveScreenshot` with pinned viewport, `animations: 'disabled'` for static captures, font-load wait, and zero-masking on cards.

---

## 10. Typecheck, Build, and Test Results

| Check | Command | Result |
| --- | --- | --- |
| Typecheck | `npm run typecheck` | **Passed** (`tsc -b`, exit 0) |
| Production build | `npm run build` | **Passed** (`dist/index.html` 0.41 kB / gzip 0.28 kB; `index.css` 4.36 kB / gzip 1.45 kB; `index.js` 288.81 kB / gzip 89.74 kB) |
| Unit & integration | `npm test` | **Passed** (20 test files, 92/92 tests passed in 13.50s) |
| A11y + WAAPI (WebKit `--workers=1`) | `npx playwright test a11y-smoke.spec.ts --project=webkit --workers=1` | **Passed** (2/2) |
| WAAPI capabilities | `npx playwright test waapi-capabilities.spec.ts` | **Passed** (Chromium & WebKit) |
| Full E2E (`6 workers` default) | `npm run e2e` | **22 passed, 22 failed** (Windows `VirtualAlloc` / `ERR_INSUFFICIENT_RESOURCES` under 6 parallel workers; `--workers=2` re-run cancelled by user) |

---

## 11. Existing Accessibility Findings (Unmodified App)

Scanned via `axe-core 4.14.1` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22a`, `wcag22aa`):

- **Home (`/` at `390x844`):**
  - Passes: 17, Violations: **0**, Incomplete: **0**.
- **Fixture Table (`/?fixture=1` at `390x844`, identical on Chromium and WebKit):**
  - Passes: 22, Violations: **0**, Incomplete (needs manual review): **2**:
    1. **`aria-prohibited-attr` (serious, `wcag2a` / `wcag412`):** `aria-label` used on `div` / `span` elements with no valid ARIA role:
       - `.kabbo-pile--draw`, `.kabbo-pile--discard`
       - `.kabbo-seat__status[aria-label="Status: Online"]` and `span[aria-label="Status: Offline"]` across seats `p1`–`p6`.
    2. **`color-contrast` (serious, `wcag2aa` / `wcag143`):**
       - Seat name `span[title="You (P1)"]` through `Player 6`: background color could not be determined due to CSS background gradient (requires manual contrast verification).
       - `.kabbo-seat__status` and `button[data-testid="p*-*"] > .kabbo-slot__state[aria-hidden="true"]`: flagged for manual review due to non-text characters.

---

## 12. Failed or Skipped Installations

- **None** for approved M7 tooling: all approved skills (`ui-ux-pro-max`, `frontend-design`, `web-design-guidelines`, `emil-design-eng`, `review-animations`, `interrupt-ui`, `wcag-audit-patterns`, `screen-reader-testing`) and `@axe-core/playwright@4.14.1` are installed and verified.
- **Intentionally skipped (per boundary rules):** Motion for React, GSAP, shadcn/ui, Storybook, Figma MCP.

---

## 13. Remaining Setup Requirements

1. **Re-run full E2E with bounded workers** (`npx playwright test --workers=2` or `--workers=1`) when ready to obtain a clean full-suite baseline on Windows without `VirtualAlloc` contention.
2. **Start a fresh Antigravity session** (or reload) if needed so the newly installed `emil-design-eng`, `review-animations`, and `interrupt-ui` skills in `~/.gemini/config/skills/` are indexed into the session prompt.
3. **No production code was modified.** Ready for explicit authorization to begin **M7 Phase 1**.
