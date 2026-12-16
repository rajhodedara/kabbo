import { test, expect } from '@playwright/test';

test('private inspection is visible only to actor and unmounted on dismissal across all contexts', async ({
  browser,
}) => {
  const actorCtx = await browser.newContext();
  const targetCtx = await browser.newContext();
  const bystanderCtx = await browser.newContext();
  const actor = await actorCtx.newPage();
  const target = await targetCtx.newPage();
  const bystander = await bystanderCtx.newPage();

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

    await expect(actor.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
    await actor.locator('[data-testid$="-0"]').first().click();

    await expect(actor.getByTestId('inspection-face')).toHaveCount(1);
    await expect(target.getByTestId('inspection-face')).toHaveCount(0);
    await expect(bystander.getByTestId('inspection-face')).toHaveCount(0);

    await actor.getByRole('button', { name: 'Dismiss inspection' }).click();
    for (const page of [actor, target, bystander]) {
      await expect(page.getByTestId('inspection-face')).toHaveCount(0);
    }
  } finally {
    await actor.goto('about:blank').catch(() => {});
    await target.goto('about:blank').catch(() => {});
    await bystander.goto('about:blank').catch(() => {});
    await actorCtx.close();
    await targetCtx.close();
    await bystanderCtx.close();
  }
});
