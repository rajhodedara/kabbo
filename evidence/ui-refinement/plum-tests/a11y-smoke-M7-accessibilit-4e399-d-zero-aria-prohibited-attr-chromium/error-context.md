# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y-smoke.spec.ts >> M7 accessibility audit >> scans Fixture table (/?fixture=1) with zero violations and zero aria-prohibited-attr
- Location: tests\e2e\a11y-smoke.spec.ts:31:3

# Error details

```
Error: === Accessibility Scan: Fixture Table (/?fixture=1, 390x844) ===
URL: http://127.0.0.1:5173/?fixture=1
Engine: axe-core 4.14.1
Passes: 20, Inapplicable: 43
Violations: 2
  - [serious] color-contrast (wcag2aa, wcag143): Elements must meet minimum color contrast ratio thresholds
    Help: https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright
    Target: .kabbo-hero__label
    Summary: Fix any of the following: Element has insufficient color contrast of 3.84 (foreground color: #ad6353, background color: #f6ece3, font size: 7.5pt (10px), font weight: bold). Expected contrast ratio of 4.5:1
  - [serious] label-content-name-mismatch (wcag21a, wcag253): Elements must have their visible text as part of their accessible name
    Help: https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch?application=playwright
    Target: .kabbo-pile--draw
    Summary: Fix any of the following: Text inside the element is not included in the accessible name
Incomplete (needs manual review): 2
  - [serious] aria-prohibited-attr (wcag2a, wcag412): Elements must only use permitted ARIA attributes
    Help: https://dequeuniversity.com/rules/axe/4.14/aria-prohibited-attr?application=playwright
    Target: .kabbo-opponents
    Summary: Fix all of the following: aria-label attribute is not well supported on "div" elements with no valid role attribute.
  - [serious] color-contrast (wcag2aa, wcag143): Elements must meet minimum color contrast ratio thresholds
    Help: https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright
    Target: .kabbo-seat__header--hero > .kabbo-seat__status[aria-hidden="true"]
    Summary: Fix any of the following: Element content contains only non-text characters
    Target: span[title="Player 2"]
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: span[title="Player 3"]
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: span[title="Player 4"]
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: span[title="Player 5"]
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: span[title="Player 6"]
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .table-message__turn
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .table-message > strong
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .table-message > span:nth-child(3)
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .table-deck:nth-child(1) > .pile-caption
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .kabbo-card__index--tl > b
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .kabbo-card__index--br > b
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient
    Target: .table-deck:nth-child(2) > .pile-caption
    Summary: Fix any of the following: Element's background color could not be determined due to a background gradient

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 96

- Array []
+ Array [
+   Object {
+     "description": "Ensure the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds",
+     "help": "Elements must meet minimum color contrast ratio thresholds",
+     "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright",
+     "id": "color-contrast",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "all": Array [],
+         "any": Array [
+           Object {
+             "data": Object {
+               "bgColor": "#f6ece3",
+               "contrastRatio": 3.84,
+               "expectedContrastRatio": "4.5:1",
+               "fgColor": "#ad6353",
+               "fontSize": "7.5pt (10px)",
+               "fontWeight": "bold",
+               "messageKey": null,
+             },
+             "id": "color-contrast",
+             "impact": "serious",
+             "message": "Element has insufficient color contrast of 3.84 (foreground color: #ad6353, background color: #f6ece3, font size: 7.5pt (10px), font weight: bold). Expected contrast ratio of 4.5:1",
+             "relatedNodes": Array [
+               Object {
+                 "html": "<div id=\"root\">",
+                 "target": Array [
+                   "#root",
+                 ],
+               },
+             ],
+           },
+         ],
+         "failureSummary": "Fix any of the following:
+   Element has insufficient color contrast of 3.84 (foreground color: #ad6353, background color: #f6ece3, font size: 7.5pt (10px), font weight: bold). Expected contrast ratio of 4.5:1",
+         "html": "<span class=\"kabbo-hero__label\">Your hand</span>",
+         "impact": "serious",
+         "none": Array [],
+         "target": Array [
+           ".kabbo-hero__label",
+         ],
+       },
+     ],
+     "tags": Array [
+       "cat.color",
+       "wcag2aa",
+       "wcag143",
+       "TTv5",
+       "TT13.c",
+       "EN-301-549",
+       "EN-9.1.4.3",
+       "ACT",
+       "RGAAv4",
+       "RGAA-3.2.1",
+     ],
+   },
+   Object {
+     "description": "Ensure that elements labelled through their content must have their visible text as part of their accessible name",
+     "help": "Elements must have their visible text as part of their accessible name",
+     "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/label-content-name-mismatch?application=playwright",
+     "id": "label-content-name-mismatch",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "all": Array [],
+         "any": Array [
+           Object {
+             "data": null,
+             "id": "label-content-name-mismatch",
+             "impact": "serious",
+             "message": "Text inside the element is not included in the accessible name",
+             "relatedNodes": Array [],
+           },
+         ],
+         "failureSummary": "Fix any of the following:
+   Text inside the element is not included in the accessible name",
+         "html": "<button type=\"button\" aria-label=\"Draw\" disabled=\"\" class=\"kabbo-pile kabbo-pile--draw\" data-testid=\"table-draw-pile\"><span class=\"kabbo-card kabbo-card--back\" aria-hidden=\"true\"><span class=\"kabbo-card__back-star\"></span></span><span class=\"pile-count kabbo-tabular\">32</span></button>",
+         "impact": "serious",
+         "none": Array [],
+         "target": Array [
+           ".kabbo-pile--draw",
+         ],
+       },
+     ],
+     "tags": Array [
+       "cat.semantics",
+       "wcag21a",
+       "wcag253",
+       "EN-301-549",
+       "EN-9.2.5.3",
+       "RGAAv4",
+       "RGAA-6.1.5",
+     ],
+   },
+ ]
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]:
      - text: Seats
      - combobox "Seat count" [ref=e6]:
        - option "2"
        - option "3"
        - option "4"
        - option "5"
        - option "6" [selected]
    - button "Long names" [ref=e7] [cursor=pointer]
    - button "Remove slot 1" [ref=e8] [cursor=pointer]
    - button "Forfeit seat" [ref=e9] [cursor=pointer]
    - button "Append penalty" [ref=e10] [cursor=pointer]
    - button "Overflow" [ref=e11] [cursor=pointer]
    - button "Reset" [ref=e12] [cursor=pointer]
    - generic [ref=e13]:
      - generic [ref=e14]:
        - text: "Selected:"
        - strong [ref=e15]: none
      - generic [ref=e16]:
        - text: "Commands:"
        - strong [ref=e17]: "0"
  - region "Kabbo game table" [ref=e18]:
    - region "You (P1) (Online, active turn)" [ref=e20]:
      - generic [ref=e21]:
        - generic [aria-hidden] [ref=e22]: YP
        - generic [ref=e23]:
          - generic "You (P1)" [ref=e24]
          - generic [ref=e25]: Your hand
        - generic [ref=e26]: 24s
        - generic [aria-hidden] [ref=e27]: ●
      - generic [ref=e30]:
        - button "You (P1), card 1, face down" [ref=e31] [cursor=pointer]
        - button "You (P1), card 2, face down" [ref=e32] [cursor=pointer]
        - button "You (P1), card 3, face down" [ref=e33] [cursor=pointer]
        - button "You (P1), card 4, face down" [ref=e34] [cursor=pointer]
    - generic [ref=e35]:
      - generic "Other players" [ref=e36]:
        - generic [ref=e37]:
          - region "Player 2 (Online)" [ref=e38]:
            - generic "Player 2" [ref=e40]
            - generic [ref=e42]:
              - button "Player 2, card 1, face down" [ref=e43] [cursor=pointer]
              - button "Player 2, card 2, face down" [ref=e44] [cursor=pointer]
              - button "Player 2, card 3, face down" [ref=e45] [cursor=pointer]
              - button "Player 2, card 4, face down" [ref=e46] [cursor=pointer]
          - region "Player 3 (Offline)" [ref=e47]:
            - generic "Player 3" [ref=e49]
            - generic [ref=e51]:
              - button "Player 3, card 1, face down" [ref=e52] [cursor=pointer]
              - button "Player 3, card 2, face down" [ref=e53] [cursor=pointer]
              - button "Player 3, card 3, face down" [ref=e54] [cursor=pointer]
              - button "Player 3, card 4, face down" [ref=e55] [cursor=pointer]
          - region "Player 4 (Online)" [ref=e56]:
            - generic "Player 4" [ref=e58]
            - generic [ref=e60]:
              - button "Player 4, card 1, face down" [ref=e61] [cursor=pointer]
              - button "Player 4, card 2, face down" [ref=e62] [cursor=pointer]
              - button "Player 4, card 3, face down" [ref=e63] [cursor=pointer]
              - button "Player 4, card 4, face down" [ref=e64] [cursor=pointer]
        - generic [ref=e65]:
          - region "Player 5 (Online)" [ref=e66]:
            - generic "Player 5" [ref=e68]
            - generic [ref=e70]:
              - button "Player 5, card 1, face down" [ref=e71] [cursor=pointer]
              - button "Player 5, card 2, face down" [ref=e72] [cursor=pointer]
              - button "Player 5, card 3, face down" [ref=e73] [cursor=pointer]
              - button "Player 5, card 4, face down" [ref=e74] [cursor=pointer]
          - region "Player 6 (Online)" [ref=e75]:
            - generic "Player 6" [ref=e77]
            - generic [ref=e79]:
              - button "Player 6, card 1, face down" [ref=e80] [cursor=pointer]
              - button "Player 6, card 2, face down" [ref=e81] [cursor=pointer]
              - button "Player 6, card 3, face down" [ref=e82] [cursor=pointer]
              - button "Player 6, card 4, face down" [ref=e83] [cursor=pointer]
      - generic [ref=e84]:
        - generic [ref=e86]:
          - generic [ref=e87]: Your turn
          - strong [ref=e88]: Draw a card.
          - generic [ref=e89]: The deck is ready.
        - group "Center piles" [ref=e90]:
          - generic [ref=e91]:
            - button "Draw" [disabled] [ref=e92]:
              - generic [ref=e93]: "32"
            - generic [ref=e94]: Deck
          - generic [ref=e95]:
            - generic [ref=e96]:
              - generic [aria-hidden]:
                - generic:
                  - generic: "10"
                  - generic: ♥
                - generic:
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                - generic:
                  - generic: "10"
                  - generic: ♥
            - generic [ref=e97]: Discard
```

# Test source

```ts
  1   | import { test, expect } from '@playwright/test';
  2   | import { runA11yScan, formatAxeReport } from './helpers/a11y.js';
  3   | 
  4   | test.describe('M7 accessibility audit', () => {
  5   |   test('scans Home screen and How to Play modal with zero WCAG 2.2 A/AA violations', async ({
  6   |     page,
  7   |   }, testInfo) => {
  8   |     await page.setViewportSize({ width: 390, height: 844 });
  9   |     await page.goto('/');
  10  |     await expect(page.getByRole('heading', { name: 'A card game of memory and nerve.' })).toBeVisible();
  11  | 
  12  |     const homeResults = await runA11yScan(page);
  13  |     expect(homeResults.testEngine.name).toBe('axe-core');
  14  |     expect(homeResults.passes.length).toBeGreaterThan(0);
  15  |     await testInfo.attach('a11y-home-report.txt', {
  16  |       body: formatAxeReport('Home (390x844)', homeResults),
  17  |       contentType: 'text/plain',
  18  |     });
  19  |     expect(homeResults.violations, formatAxeReport('Home violations', homeResults)).toEqual([]);
  20  | 
  21  |     await page.getByRole('button', { name: 'How to play' }).click();
  22  |     await expect(page.getByTestId('how-to-play-dialog')).toBeVisible();
  23  |     const modalResults = await runA11yScan(page);
  24  |     await testInfo.attach('a11y-how-to-play-report.txt', {
  25  |       body: formatAxeReport('How to Play (390x844)', modalResults),
  26  |       contentType: 'text/plain',
  27  |     });
  28  |     expect(modalResults.violations, formatAxeReport('Modal violations', modalResults)).toEqual([]);
  29  |   });
  30  | 
  31  |   test('scans Fixture table (/?fixture=1) with zero violations and zero aria-prohibited-attr', async ({
  32  |     page,
  33  |   }, testInfo) => {
  34  |     await page.setViewportSize({ width: 390, height: 844 });
  35  |     await page.goto('/?fixture=1');
  36  |     await expect(page.getByTestId('game-table')).toBeVisible();
  37  | 
  38  |     const results = await runA11yScan(page);
  39  |     expect(results.testEngine.name).toBe('axe-core');
  40  |     expect(results.passes.length).toBeGreaterThan(0);
  41  | 
  42  |     const report = formatAxeReport('Fixture Table (/?fixture=1, 390x844)', results);
  43  |     await testInfo.attach('a11y-fixture-report.txt', {
  44  |       body: report,
  45  |       contentType: 'text/plain',
  46  |     });
> 47  |     expect(results.violations, report).toEqual([]);
      |                                        ^ Error: === Accessibility Scan: Fixture Table (/?fixture=1, 390x844) ===
  48  |     const prohibitedAttr = results.incomplete.filter((i) => i.id === 'aria-prohibited-attr');
  49  |     expect(prohibitedAttr).toEqual([]);
  50  |   });
  51  | 
  52  |   test('scans live Lobby, Playing table, and Results with zero WCAG 2.2 A/AA violations', async ({
  53  |     browser,
  54  |   }, testInfo) => {
  55  |     const hostCtx = await browser.newContext();
  56  |     const guestCtx = await browser.newContext();
  57  |     const host = await hostCtx.newPage();
  58  |     const guest = await guestCtx.newPage();
  59  | 
  60  |     try {
  61  |       await host.setViewportSize({ width: 1280, height: 800 });
  62  |       await host.goto('/');
  63  |       await host.getByLabel('Nickname').fill('Alice');
  64  |       await host.getByRole('button', { name: 'Create room' }).click();
  65  |       const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  66  | 
  67  |       const lobbyScan = await runA11yScan(host);
  68  |       await testInfo.attach('a11y-lobby-report.txt', {
  69  |         body: formatAxeReport('Lobby (1280x800)', lobbyScan),
  70  |         contentType: 'text/plain',
  71  |       });
  72  |       expect(lobbyScan.violations).toEqual([]);
  73  | 
  74  |       await guest.goto('/');
  75  |       await guest.getByLabel('Nickname').fill('Bob');
  76  |       await guest.getByLabel('Room code').fill(roomCode);
  77  |       await guest.getByRole('button', { name: 'Join room' }).click();
  78  |       await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  79  | 
  80  |       await host.getByRole('button', { name: 'Ready' }).click();
  81  |       await guest.getByRole('button', { name: 'Ready' }).click();
  82  |       await host.getByRole('button', { name: 'Start match' }).click();
  83  | 
  84  |       await host.getByRole('button', { name: 'Peek done' }).click();
  85  |       await guest.getByRole('button', { name: 'Peek done' }).click();
  86  |       await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  87  | 
  88  |       const playingScan = await runA11yScan(host);
  89  |       await testInfo.attach('a11y-playing-report.txt', {
  90  |         body: formatAxeReport('Playing (1280x800)', playingScan),
  91  |         contentType: 'text/plain',
  92  |       });
  93  |       expect(playingScan.violations).toEqual([]);
  94  | 
  95  |       await host.getByRole('button', { name: 'Call Kabbo' }).click();
  96  |       await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  97  |       await guest.getByRole('button', { name: 'Draw' }).click();
  98  |       await guest.getByRole('button', { name: 'Discard drawn' }).click();
  99  | 
  100 |       await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
  101 |       const skipBtn = host.getByRole('button', { name: 'Skip reveal' });
  102 |       if ((await skipBtn.count()) > 0) {
  103 |         await skipBtn.click();
  104 |       }
  105 |       const resultsScan = await runA11yScan(host);
  106 |       await testInfo.attach('a11y-results-report.txt', {
  107 |         body: formatAxeReport('Results (1280x800)', resultsScan),
  108 |         contentType: 'text/plain',
  109 |       });
  110 |       expect(resultsScan.violations).toEqual([]);
  111 |     } finally {
  112 |       await hostCtx.close().catch(() => {});
  113 |       await guestCtx.close().catch(() => {});
  114 |     }
  115 |   });
  116 | });
  117 | 
```