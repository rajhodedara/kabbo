import { test, expect } from '@playwright/test';

test('power inspection is visible only to actor and unmounted on dismissal across all contexts', async ({
  browser,
}) => {
  test.setTimeout(60000);
  const actorCtx = await browser.newContext();
  const targetCtx = await browser.newContext();
  const bystanderCtx = await browser.newContext();
  const actor = await actorCtx.newPage();
  const target = await targetCtx.newPage();
  const bystander = await bystanderCtx.newPage();
  let testErr: unknown;

  try {
    await actor.goto('/');
    await actor.getByLabel('Nickname').fill('Alice');
    await actor.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await actor.getByTestId('room-code').textContent())!.trim();

    for (const [page, name] of [
      [target, 'Bob'],
      [bystander, 'Cara'],
    ] as const) {
      await page.goto('/');
      await page.getByLabel('Nickname').fill(name);
      await page.getByLabel('Room code').fill(roomCode);
      await page.getByRole('button', { name: 'Join room' }).click();
      await expect(page.getByTestId('room-code')).toHaveText(roomCode);
    }

    await actor.getByRole('button', { name: 'Ready' }).click();
    await target.getByRole('button', { name: 'Ready' }).click();
    await bystander.getByRole('button', { name: 'Ready' }).click();
    await actor.getByRole('button', { name: 'Start match' }).click();

    await actor.getByRole('button', { name: 'Peek done' }).click();
    await target.getByRole('button', { name: 'Peek done' }).click();
    await bystander.getByRole('button', { name: 'Peek done' }).click();
    await expect(actor.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

    // Play turns until one player draws a power card (J, Q, or K) and activates it
    const pages = [
      { page: actor, name: 'Alice', others: [target, bystander] },
      { page: target, name: 'Bob', others: [actor, bystander] },
      { page: bystander, name: 'Cara', others: [actor, target] },
    ];

    let powerVerified = false;
    for (let step = 0; step < 24 && !powerVerified; step++) {
      const turnText = (await actor.getByTestId('turn-player').textContent()) ?? '';
      const active = pages.find((p) => turnText.includes(p.name))!;
      await expect(active.page.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await active.page.getByRole('button', { name: 'Draw' }).click();
      await expect(active.page.getByTestId('pending-draw')).toBeVisible();

      const usePowerBtn = active.page.getByRole('button', { name: 'Use power' });
      if ((await usePowerBtn.count()) > 0) {
        await usePowerBtn.click();
        const status = (await active.page.getByTestId('power-status').textContent()) ?? '';
        if (status.startsWith('JACK')) {
          await active.page.locator('[data-testid$="-0"]').first().click();
        } else {
          // Queen or King: click opponent slot (last hand's slot 0)
          await active.page.locator('[data-testid$="-0"]').last().click();
        }

        await expect(active.page.getByTestId('inspection-face')).toHaveCount(1);
        for (const other of active.others) {
          await expect(other.getByTestId('inspection-face')).toHaveCount(0);
        }

        await active.page.getByRole('button', { name: 'Dismiss inspection' }).click();
        for (const p of [actor, target, bystander]) {
          await expect(p.getByTestId('inspection-face')).toHaveCount(0);
        }
        powerVerified = true;
        break;
      }

      await active.page.getByRole('button', { name: 'Discard drawn' }).click();
      await active.page.getByRole('button', { name: 'End turn' }).click();
      await expect(actor.getByTestId('turn-player')).not.toContainText(active.name, { timeout: 5000 });
    }

    expect(powerVerified).toBe(true);
  } catch (err) {
    testErr = err;
  } finally {
    await actor.goto('about:blank').catch(() => {});
    await target.goto('about:blank').catch(() => {});
    await bystander.goto('about:blank').catch(() => {});
    await actor.close().catch(() => {});
    await target.close().catch(() => {});
    await bystander.close().catch(() => {});
    await Promise.race([actorCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([targetCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([bystanderCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  if (testErr) throw testErr;
});
