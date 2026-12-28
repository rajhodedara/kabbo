# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-match.spec.ts >> hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn
- Location: tests\e2e\first-match.spec.ts:98:1

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator: getByTestId('turn-player')
Expected: "Turn: Bob"
Timeout: 35000ms
Error: element(s) not found

Call log:
  - Expect "toHaveText" getByTestId('turn-player') with timeout 35000ms
  - waiting for getByTestId('turn-player')
    46 × locator resolved to <span data-testid="turn-player">Turn: Alice</span>
       - unexpected value "Turn: Alice"

```

# Test source

```ts
  30  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  31  |     await expect(guest.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  32  | 
  33  |     // Host inspects own slot 0, dismisses, and finishes peek
  34  |     await host.locator('[data-testid$="-0"]').first().click();
  35  |     await expect(host.getByTestId('inspection-face')).toHaveCount(1);
  36  |     await expect(guest.getByTestId('inspection-face')).toHaveCount(0);
  37  |     await host.getByRole('button', { name: 'Dismiss inspection' }).click();
  38  |     await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  39  |     await host.getByRole('button', { name: 'Peek done' }).click();
  40  |     await guest.getByRole('button', { name: 'Peek done' }).click();
  41  | 
  42  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  43  |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 44');
  44  | 
  45  |     // Host draws and exchanges slot 0
  46  |     await host.getByRole('button', { name: 'Draw' }).click();
  47  |     await expect(host.getByTestId('pending-draw')).toBeVisible();
  48  |     await expect(guest.getByTestId('pending-draw')).toHaveCount(0);
  49  | 
  50  |     await host.screenshot({ path: 'docs/m3/first-match-playing.png' });
  51  | 
  52  |     await host.locator('[data-testid$="-0"]').first().click();
  53  |     await expect(host.getByTestId('pending-draw')).toHaveCount(0);
  54  |     await host.getByRole('button', { name: 'End turn' }).click();
  55  | 
  56  |     // Guest draws, discards, and ends turn
  57  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  58  |     await guest.getByRole('button', { name: 'Draw' }).click();
  59  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  60  |     await guest.getByRole('button', { name: 'End turn' }).click();
  61  | 
  62  |     // Host calls Kabbo pre-draw (after 1.5s lock, ends turn immediately)
  63  |     await expect(host.getByRole('button', { name: 'Call Kabbo' })).toBeEnabled({ timeout: 5000 });
  64  |     await host.getByRole('button', { name: 'Call Kabbo' }).click();
  65  |     await expect(host.getByTestId('kabbo-badge')).toBeVisible();
  66  | 
  67  |     // Guest waits for 1.5s pre-draw lock, draws, discards, and ends turn
  68  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  69  |     await guest.getByRole('button', { name: 'Draw' }).click();
  70  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  71  |     await guest.getByRole('button', { name: 'End turn' }).click();
  72  | 
  73  |     // After 3s FINAL_BURST_WAIT, both reach ENDED with identical results
  74  |     await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
  75  |     await expect(guest.getByTestId('results')).toBeVisible({ timeout: 8000 });
  76  | 
  77  |     const hostOutcome = await host.getByTestId('results-outcome').textContent();
  78  |     const guestOutcome = await guest.getByTestId('results-outcome').textContent();
  79  |     expect(hostOutcome).toEqual(guestOutcome);
  80  |     const hostScores = await host.getByTestId('results').locator('ol').textContent();
  81  |     const guestScores = await guest.getByTestId('results').locator('ol').textContent();
  82  |     expect(hostScores).toEqual(guestScores);
  83  | 
  84  |     await host.screenshot({ path: 'docs/m3/first-match-results.png' });
  85  |   } catch (err) {
  86  |     testErr = err;
  87  |   } finally {
  88  |     await host.goto('about:blank').catch(() => {});
  89  |     await guest.goto('about:blank').catch(() => {});
  90  |     await host.close().catch(() => {});
  91  |     await guest.close().catch(() => {});
  92  |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  93  |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  94  |   }
  95  |   if (testErr) throw testErr;
  96  | });
  97  | 
  98  | test('hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn', async ({
  99  |   browser,
  100 | }) => {
  101 |   test.setTimeout(90000);
  102 |   const hostCtx = await browser.newContext();
  103 |   const guestCtx = await browser.newContext();
  104 |   const host = await hostCtx.newPage();
  105 |   const guest = await guestCtx.newPage();
  106 |   let testErr: unknown;
  107 | 
  108 |   try {
  109 |     await host.goto('/');
  110 |     await host.getByLabel('Nickname').fill('Alice');
  111 |     await host.getByRole('button', { name: 'Create room' }).click();
  112 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  113 | 
  114 |     await guest.goto('/');
  115 |     await guest.getByLabel('Nickname').fill('Bob');
  116 |     await guest.getByLabel('Room code').fill(roomCode);
  117 |     await guest.getByRole('button', { name: 'Join room' }).click();
  118 | 
  119 |     await host.getByRole('button', { name: 'Ready' }).click();
  120 |     await guest.getByRole('button', { name: 'Ready' }).click();
  121 |     await host.getByRole('button', { name: 'Start match' }).click();
  122 | 
  123 |     await host.getByRole('button', { name: 'Peek done' }).click();
  124 |     await guest.getByRole('button', { name: 'Peek done' }).click();
  125 | 
  126 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Alice');
  127 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Alice');
  128 | 
  129 |     // Take no action: 30s turn timeout auto-draws, auto-discards, and advances to Bob
> 130 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
      |                                                   ^ Error: expect(locator).toHaveText(expected) failed
  131 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
  132 |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 43');
  133 |     await expect(guest.getByTestId('top-discard')).not.toHaveText('Top: None');
  134 |   } catch (err) {
  135 |     testErr = err;
  136 |   } finally {
  137 |     await host.goto('about:blank').catch(() => {});
  138 |     await guest.goto('about:blank').catch(() => {});
  139 |     await host.close().catch(() => {});
  140 |     await guest.close().catch(() => {});
  141 |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  142 |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  143 |   }
  144 |   if (testErr) throw testErr;
  145 | });
  146 | 
```