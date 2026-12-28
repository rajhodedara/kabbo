# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: reconnect.spec.ts >> player reloads active match in same tab and reclaims original seat via sessionStorage
- Location: tests\e2e\reconnect.spec.ts:3:1

# Error details

```
Error: browserContext.newPage: Target page, context or browser has been closed
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | test('player reloads active match in same tab and reclaims original seat via sessionStorage', async ({
  4  |   browser,
  5  | }) => {
  6  |   const hostCtx = await browser.newContext();
  7  |   const guestCtx = await browser.newContext();
  8  |   const host = await hostCtx.newPage();
> 9  |   const guest = await guestCtx.newPage();
     |                                ^ Error: browserContext.newPage: Target page, context or browser has been closed
  10 |   let testErr: unknown;
  11 | 
  12 |   try {
  13 |     await host.goto('/');
  14 |     await host.getByLabel('Nickname').fill('Alice');
  15 |     await host.getByRole('button', { name: 'Create room' }).click();
  16 |     const roomCode = (await host.getByTestId('room-code').textContent())!.trim();
  17 |     expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);
  18 | 
  19 |     await guest.goto('/');
  20 |     await guest.getByLabel('Nickname').fill('Bob');
  21 |     await guest.getByLabel('Room code').fill(roomCode);
  22 |     await guest.getByRole('button', { name: 'Join room' }).click();
  23 |     await expect(guest.getByTestId('room-code')).toHaveText(roomCode);
  24 | 
  25 |     await host.getByRole('button', { name: 'Ready' }).click();
  26 |     await guest.getByRole('button', { name: 'Ready' }).click();
  27 |     await host.getByRole('button', { name: 'Start match' }).click();
  28 | 
  29 |     await host.getByRole('button', { name: 'Peek done' }).click();
  30 |     await guest.getByRole('button', { name: 'Peek done' }).click();
  31 |     await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  32 | 
  33 |     const storedBefore = await guest.evaluate((code) => {
  34 |       return sessionStorage.getItem(`kabbo:session:${code}`);
  35 |     }, roomCode);
  36 |     expect(storedBefore).not.toBeNull();
  37 |     const parsedBefore = JSON.parse(storedBefore!) as { playerId: string };
  38 | 
  39 |     // Reload guest page in the same tab -> must reclaim original seat in PLAYING
  40 |     await guest.reload();
  41 |     await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10000 });
  42 |     await expect(guest.getByTestId('turn-player')).toContainText('Alice');
  43 | 
  44 |     const storedAfter = await guest.evaluate((code) => {
  45 |       return sessionStorage.getItem(`kabbo:session:${code}`);
  46 |     }, roomCode);
  47 |     expect(JSON.parse(storedAfter!).playerId).toBe(parsedBefore.playerId);
  48 |   } catch (err) {
  49 |     testErr = err;
  50 |   } finally {
  51 |     await host.goto('about:blank').catch(() => {});
  52 |     await guest.goto('about:blank').catch(() => {});
  53 |     await hostCtx.close().catch(() => {});
  54 |     await guestCtx.close().catch(() => {});
  55 |   }
  56 |   if (testErr) throw testErr;
  57 | });
  58 | 
```