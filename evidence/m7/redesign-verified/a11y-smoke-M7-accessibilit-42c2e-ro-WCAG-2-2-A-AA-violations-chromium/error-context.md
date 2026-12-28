# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y-smoke.spec.ts >> M7 accessibility audit >> scans live Lobby, Playing table, and Results with zero WCAG 2.2 A/AA violations
- Location: tests\e2e\a11y-smoke.spec.ts:52:3

# Error details

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  -   1
+ Received  + 236

- Array []
+ Array [
+   Object {
+     "description": "Ensure ARIA attributes are not prohibited for an element's role",
+     "help": "Elements must only use permitted ARIA attributes",
+     "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/aria-prohibited-attr?application=playwright",
+     "id": "aria-prohibited-attr",
+     "impact": "serious",
+     "nodes": Array [
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"K♠\"><span class=\"kabbo-card kabbo-card--face\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">K</span><span class=\"kabbo-card__suit\">♠</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"K♠\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"8♠\"><span class=\"kabbo-card kabbo-card--face\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">8</span><span class=\"kabbo-card__suit\">♠</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"8♠\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"10♦\"><span class=\"kabbo-card kabbo-card--face kabbo-card--red\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">10</span><span class=\"kabbo-card__suit\">♦</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"10♦\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"6♥\"><span class=\"kabbo-card kabbo-card--face kabbo-card--red\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">6</span><span class=\"kabbo-card__suit\">♥</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"6♥\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"Q♣\"><span class=\"kabbo-card kabbo-card--face\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">Q</span><span class=\"kabbo-card__suit\">♣</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"Q♣\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"8♣\"><span class=\"kabbo-card kabbo-card--face\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">8</span><span class=\"kabbo-card__suit\">♣</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"8♣\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"8♦\"><span class=\"kabbo-card kabbo-card--face kabbo-card--red\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">8</span><span class=\"kabbo-card__suit\">♦</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"8♦\"]",
+         ],
+       },
+       Object {
+         "all": Array [],
+         "any": Array [],
+         "failureSummary": "Fix all of the following:
+   aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+         "html": "<span class=\"result-mini-card\" aria-label=\"10♠\"><span class=\"kabbo-card kabbo-card--face\" aria-hidden=\"true\"><span class=\"kabbo-card__rank\">10</span><span class=\"kabbo-card__suit\">♠</span></span></span>",
+         "impact": "serious",
+         "none": Array [
+           Object {
+             "data": Object {
+               "messageKey": "noRoleSingular",
+               "nodeName": "span",
+               "prohibited": Array [
+                 "aria-label",
+               ],
+               "role": null,
+             },
+             "id": "aria-prohibited-attr",
+             "impact": "serious",
+             "message": "aria-label attribute cannot be used on \"span\" elements with no valid role attribute.",
+             "relatedNodes": Array [],
+           },
+         ],
+         "target": Array [
+           "span[aria-label=\"10♠\"]",
+         ],
+       },
+     ],
+     "tags": Array [
+       "cat.aria",
+       "wcag2a",
+       "wcag412",
+       "EN-301-549",
+       "EN-9.4.1.2",
+       "RGAAv4",
+       "RGAA-7.1.1",
+     ],
+   },
+ ]
```

# Test source

```ts
  10  |     await expect(page.getByRole('heading', { name: 'Keep your friends close. Your cards closer.' })).toBeVisible();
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
> 110 |       expect(resultsScan.violations).toEqual([]);
      |                                      ^ Error: expect(received).toEqual(expected) // deep equality
  111 |     } finally {
  112 |       await hostCtx.close().catch(() => {});
  113 |       await guestCtx.close().catch(() => {});
  114 |     }
  115 |   });
  116 | });
  117 | 
```