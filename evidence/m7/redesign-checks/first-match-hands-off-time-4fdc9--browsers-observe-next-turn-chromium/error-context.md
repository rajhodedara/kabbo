# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: first-match.spec.ts >> hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn
- Location: tests\e2e\first-match.spec.ts:94:1

# Error details

```
Error: expect(locator).toHaveText(expected) failed

Locator:  getByTestId('turn-player')
Expected: "Turn: Alice"
Received: "Your turn"
Timeout:  5000ms

Call log:
  - Expect "toHaveText" getByTestId('turn-player') with timeout 5000ms
  - waiting for getByTestId('turn-player')
    14 × locator resolved to <span data-testid="turn-player" class="table-message__turn">Your turn</span>
       - unexpected value "Your turn"

```

```yaml
- text: Your turn
```

# Test source

```ts
  22  |     await guest.getByLabel('Room code').fill(roomCode);
  23  |     await guest.getByRole('button', { name: 'Join room' }).click();
  24  |     await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  25  | 
  26  |     await host.getByRole('button', { name: 'Ready' }).click();
  27  |     await guest.getByRole('button', { name: 'Ready' }).click();
  28  |     await host.getByRole('button', { name: 'Start match' }).click();
  29  | 
  30  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  31  |     await expect(guest.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
  32  | 
  33  |     // Host inspects own slot 0 and sees the face expire before finishing peek.
  34  |     await host.locator('[data-testid$="-0"]').first().click();
  35  |     await expect(host.getByTestId('inspection-face')).toHaveCount(1);
  36  |     await expect(guest.getByTestId('inspection-face')).toHaveCount(0);
  37  |     await expect(host.getByTestId('inspection-face')).toHaveCount(0, { timeout: 7000 });
  38  |     await host.getByRole('button', { name: 'Peek done' }).click();
  39  |     await guest.getByRole('button', { name: 'Peek done' }).click();
  40  | 
  41  |     await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  42  |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 44');
  43  | 
  44  |     // Host draws and exchanges slot 0
  45  |     await host.getByRole('button', { name: 'Draw' }).click();
  46  |     await expect(host.getByTestId('pending-draw')).toBeVisible();
  47  |     await expect(guest.getByTestId('pending-draw')).toHaveCount(0);
  48  | 
  49  |     await host.screenshot({ path: testInfo.outputPath('first-match-playing.png') });
  50  | 
  51  |     await host.locator('[data-testid$="-0"]').first().click();
  52  |     await expect(host.getByTestId('pending-draw')).toHaveCount(0);
  53  | 
  54  |     // Guest draws, discards, and ends turn
  55  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  56  |     await guest.getByRole('button', { name: 'Draw' }).click();
  57  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  58  | 
  59  |     // Host calls Kabbo pre-draw (after 1.5s lock, ends turn immediately)
  60  |     await expect(host.getByRole('button', { name: 'Call Kabbo' })).toBeEnabled({ timeout: 5000 });
  61  |     await host.getByRole('button', { name: 'Call Kabbo' }).click();
  62  |     await expect(host.getByTestId('kabbo-badge')).toBeVisible();
  63  | 
  64  |     // Guest waits for 1.5s pre-draw lock, draws, discards, and ends turn
  65  |     await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  66  |     await guest.getByRole('button', { name: 'Draw' }).click();
  67  |     await guest.getByRole('button', { name: 'Discard drawn' }).click();
  68  | 
  69  |     // After 3s FINAL_BURST_WAIT, both reach ENDED with identical results
  70  |     await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
  71  |     await expect(guest.getByTestId('results')).toBeVisible({ timeout: 8000 });
  72  | 
  73  |     const hostOutcome = await host.getByTestId('results-outcome').textContent();
  74  |     const guestOutcome = await guest.getByTestId('results-outcome').textContent();
  75  |     expect(hostOutcome).toEqual(guestOutcome);
  76  |     const hostScores = await host.getByTestId('results').locator('ol').textContent();
  77  |     const guestScores = await guest.getByTestId('results').locator('ol').textContent();
  78  |     expect(hostScores).toEqual(guestScores);
  79  | 
  80  |     await host.screenshot({ path: testInfo.outputPath('first-match-results.png') });
  81  |   } catch (err) {
  82  |     testErr = err;
  83  |   } finally {
  84  |     await host.goto('about:blank').catch(() => {});
  85  |     await guest.goto('about:blank').catch(() => {});
  86  |     await host.close().catch(() => {});
  87  |     await guest.close().catch(() => {});
  88  |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  89  |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  90  |   }
  91  |   if (testErr) throw testErr;
  92  | });
  93  | 
  94  | test('hands-off timeout: server auto-draws and discards on turn expiry and both browsers observe next turn', async ({
  95  |   browser,
  96  | }) => {
  97  |   test.setTimeout(90000);
  98  |   const hostCtx = await browser.newContext();
  99  |   const guestCtx = await browser.newContext();
  100 |   const host = await hostCtx.newPage();
  101 |   const guest = await guestCtx.newPage();
  102 |   let testErr: unknown;
  103 | 
  104 |   try {
  105 |     await host.goto('/');
  106 |     await host.getByLabel('Nickname').fill('Alice');
  107 |     await host.getByRole('button', { name: 'Create room' }).click();
  108 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  109 | 
  110 |     await guest.goto('/');
  111 |     await guest.getByLabel('Nickname').fill('Bob');
  112 |     await guest.getByLabel('Room code').fill(roomCode);
  113 |     await guest.getByRole('button', { name: 'Join room' }).click();
  114 | 
  115 |     await host.getByRole('button', { name: 'Ready' }).click();
  116 |     await guest.getByRole('button', { name: 'Ready' }).click();
  117 |     await host.getByRole('button', { name: 'Start match' }).click();
  118 | 
  119 |     await host.getByRole('button', { name: 'Peek done' }).click();
  120 |     await guest.getByRole('button', { name: 'Peek done' }).click();
  121 | 
> 122 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Alice');
      |                                                   ^ Error: expect(locator).toHaveText(expected) failed
  123 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Alice');
  124 | 
  125 |     // Take no action: 30s turn timeout auto-draws, auto-discards, and advances to Bob
  126 |     await expect(host.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
  127 |     await expect(guest.getByTestId('turn-player')).toHaveText('Turn: Bob', { timeout: 35000 });
  128 |     await expect(host.getByTestId('draw-count')).toHaveText('Deck: 43');
  129 |     await expect(guest.getByTestId('top-discard')).not.toHaveText('Top: None');
  130 |   } catch (err) {
  131 |     testErr = err;
  132 |   } finally {
  133 |     await host.goto('about:blank').catch(() => {});
  134 |     await guest.goto('about:blank').catch(() => {});
  135 |     await host.close().catch(() => {});
  136 |     await guest.close().catch(() => {});
  137 |     await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  138 |     await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  139 |   }
  140 |   if (testErr) throw testErr;
  141 | });
  142 | 
```