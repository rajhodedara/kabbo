# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y-smoke.spec.ts >> M7 accessibility audit >> scans Home screen and How to Play modal with zero WCAG 2.2 A/AA violations
- Location: tests\e2e\a11y-smoke.spec.ts:5:3

# Error details

```
Error: === Accessibility Scan: Modal violations ===
URL: http://127.0.0.1:5173/
Engine: axe-core 4.14.1
Passes: 24, Inapplicable: 39
Violations: 1
  - [serious] scrollable-region-focusable (wcag2a, wcag211, wcag213): Scrollable region must have keyboard access
    Help: https://dequeuniversity.com/rules/axe/4.14/scrollable-region-focusable?application=playwright
    Target: .kabbo-rules-list
    Summary: Fix any of the following: Element should have focusable content Element should be focusable
Incomplete (needs manual review): 1
  - [serious] color-contrast (wcag2aa, wcag143): Elements must meet minimum color contrast ratio thresholds
    Help: https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=playwright
    Target: .kabbo-card__index--tl > b
    Summary: Fix any of the following: Element content is too short to determine if it is actual text content
    Target: .kabbo-card__court-frame > b
    Summary: Fix any of the following: Element content is too short to determine if it is actual text content
    Target: .kabbo-card__index--br > b
    Summary: Fix any of the following: Element content is too short to determine if it is actual text content
    Target: .welcome-details > span:nth-child(1)
    Summary: Fix any of the following: Element's background color could not be determined because it is overlapped by another element
    Target: .welcome-details > span:nth-child(2)
    Summary: Fix any of the following: Element's background color could not be determined because it is overlapped by another element

expect(received).toEqual(expected) // deep equality

- Expected  -  1
+ Received  + 52

- Array []
+ Array [
+   Object {
+     "description": "Ensure elements that have scrollable content are accessible by keyboard in Safari",
+     "help": "Scrollable region must have keyboard access",
+     "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/scrollable-region-focusable?application=playwright",
+     "id": "scrollable-region-focusable",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "all": Array [],
+         "any": Array [
+           Object {
+             "data": null,
+             "id": "focusable-content",
+             "impact": "serious",
+             "message": "Element should have focusable content",
+             "relatedNodes": Array [],
+           },
+           Object {
+             "data": null,
+             "id": "focusable-element",
+             "impact": "serious",
+             "message": "Element should be focusable",
+             "relatedNodes": Array [],
+           },
+         ],
+         "failureSummary": "Fix any of the following:
+   Element should have focusable content
+   Element should be focusable",
+         "html": "<div class=\"kabbo-rules-list\">",
+         "impact": "serious",
+         "none": Array [],
+         "target": Array [
+           ".kabbo-rules-list",
+         ],
+       },
+     ],
+     "tags": Array [
+       "cat.keyboard",
+       "wcag2a",
+       "wcag211",
+       "wcag213",
+       "TTv5",
+       "TT4.a",
+       "EN-301-549",
+       "EN-9.2.1.1",
+       "EN-9.2.1.3",
+       "RGAAv4",
+       "RGAA-7.3.2",
+     ],
+   },
+ ]
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - banner [ref=e4]:
    - generic [ref=e5]:
      - generic [aria-hidden] [ref=e6]: k.
      - strong [ref=e8]: kabbo
    - generic [ref=e9]:
      - button "How to play" [ref=e10] [cursor=pointer]
      - 'button "Motion: Standard" [ref=e11] [cursor=pointer]'
  - main [ref=e12]:
    - generic [ref=e13]:
      - heading "A card game of memory and nerve." [level=1] [ref=e14]: A card gameof memoryand nerve.
      - paragraph [ref=e15]: Peek, swap and call Kabbo before your friends do. Lowest score wins.
      - generic [ref=e18]:
        - generic [aria-hidden]:
          - generic:
            - generic: K
            - generic: ♥
          - generic:
            - generic:
              - generic: K
              - generic: ♥
          - generic:
            - generic: K
            - generic: ♥
      - generic [ref=e20]:
        - generic [ref=e21]: 2–6 players
        - generic [ref=e22]: Private rooms
    - region "Enter room" [ref=e23]:
      - generic [aria-hidden] [ref=e24]: ♣
      - heading "Play Kabbo" [level=2] [ref=e25]
      - paragraph [ref=e26]: Start a private table or join your friends.
      - generic [ref=e27]:
        - generic [ref=e28]: Nickname
        - textbox "Nickname" [ref=e29]:
          - /placeholder: What should we call you?
      - button "Create room" [disabled] [ref=e30]:
        - text: Create room
        - generic [aria-hidden] [ref=e31]: ＋
      - generic [ref=e32]: Already have an invitation?
      - generic [ref=e33]:
        - generic [ref=e34]: Room code
        - generic [ref=e35]:
          - textbox "Room code" [ref=e36]:
            - /placeholder: ABC123
          - button "Join room" [disabled] [ref=e37]
        - generic [ref=e38]: Choose a nickname to take your seat.
  - dialog "How to Play Kabbo" [ref=e39]:
    - generic [ref=e40]:
      - heading "How to Play Kabbo" [level=2] [ref=e41]
      - button "Close" [active] [ref=e42] [cursor=pointer]
    - generic [ref=e43]:
      - generic [ref=e44]:
        - heading "Goal & Scoring" [level=3] [ref=e45]
        - paragraph [ref=e46]:
          - text: Finish with the lowest total card value across your hand. Ace is
          - strong [ref=e47]: "-1"
          - text: ", 2–10 are face value, Jack/Queen/King (♠ ♦ ♣) are"
          - strong [ref=e48]: "10"
          - text: ", and the"
          - strong [ref=e49]: King of Hearts (K♥) is 0
          - text: . Ties share the win.
      - generic [ref=e50]:
        - heading "Setup & Initial Peek" [level=3] [ref=e51]
        - paragraph [ref=e52]:
          - text: Each player starts with 4 face-down cards. Before play begins, tap up to
          - strong [ref=e53]: 2 of your own cards
          - text: to privately inspect each for 3 seconds, then select
          - strong [ref=e54]: Peek done
          - text: .
      - generic [ref=e55]:
        - heading "On Your Turn" [level=3] [ref=e56]
        - paragraph [ref=e57]:
          - text: After the 1.5s pre-draw lock, tap
          - strong [ref=e58]: Draw
          - text: to see one card privately. Choose to
          - strong [ref=e59]: Exchange
          - text: it with one of your face-down cards,
          - strong [ref=e60]: Discard drawn
          - text: ", or"
          - strong [ref=e61]: Use power
          - text: ":"
        - list [ref=e62]:
          - listitem [ref=e63]:
            - strong [ref=e64]: "Jack (J):"
            - text: Privately inspect 1 of your own cards.
          - listitem [ref=e65]:
            - strong [ref=e66]: "Queen (Q):"
            - text: Privately inspect 1 opponent's card.
          - listitem [ref=e67]:
            - strong [ref=e68]: "King (K):"
            - text: Privately inspect 1 opponent's card, then optionally swap it face-down with one of yours or skip.
      - generic [ref=e69]:
        - heading "Real-Time Bursting" [level=3] [ref=e70]
        - paragraph [ref=e71]: When a normal discard is open, any player with cards may directly tap a face-down card matching the top discard's rank. A match removes the card (opponent-card bursts require transferring one of your own cards into that slot). A mismatch or late tap after it is claimed adds a penalty card.
      - generic [ref=e72]:
        - heading "Calling Kabbo" [level=3] [ref=e73]
        - paragraph [ref=e74]:
          - text: Once per match on your turn (pre-draw after the 1.5s lock, or after your turn action), select
          - strong [ref=e75]: Call Kabbo
          - text: . Every other active player gets one final turn before remaining hands are revealed and scored.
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
> 28  |     expect(modalResults.violations, formatAxeReport('Modal violations', modalResults)).toEqual([]);
      |                                                                                        ^ Error: === Accessibility Scan: Modal violations ===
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
  47  |     expect(results.violations, report).toEqual([]);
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