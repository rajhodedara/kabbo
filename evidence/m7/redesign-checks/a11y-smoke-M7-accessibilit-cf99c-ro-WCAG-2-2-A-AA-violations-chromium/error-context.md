# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y-smoke.spec.ts >> M7 accessibility audit >> scans Home screen and How to Play modal with zero WCAG 2.2 A/AA violations
- Location: tests\e2e\a11y-smoke.spec.ts:5:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Kabbo' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Kabbo' }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Kabbo' })

```

```yaml
- banner:
  - strong: kabbo
  - button "How to play"
  - 'button "Motion: Standard"'
- main:
  - paragraph: Good company. Questionable memory.
  - heading "Keep your friends close. Your cards closer." [level=1]
  - paragraph: A game of memory, mischief, and knowing when to call it. Bring your people to the table.
  - text: 2–6 friends ·One deck ·Plenty to remember
  - region "Enter room":
    - heading "Pull up a chair." [level=2]
    - paragraph: Start a private table or join your friends.
    - text: Nickname
    - textbox "Nickname":
      - /placeholder: What should we call you?
    - button "Create room" [disabled]
    - text: Already have an invitation? Room code
    - textbox "Room code":
      - /placeholder: ABC123
    - button "Join room" [disabled]
    - text: Choose a nickname to take your seat.
    - paragraph: No account needed. Just a good poker face.
- contentinfo: A little memory. A little mischief.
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
> 10  |     await expect(page.getByRole('heading', { name: 'Kabbo' })).toBeVisible();
      |                                                                ^ Error: expect(locator).toBeVisible() failed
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
  110 |       expect(resultsScan.violations).toEqual([]);
```