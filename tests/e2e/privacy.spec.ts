import { test, expect } from '@playwright/test';

test('power inspection is visible only to actor and unmounted on expiry across all contexts', async ({
  browser,
}) => {
  // WebKit can spend several seconds on each action while tracing three
  // contexts. Keep the production per-turn and inspection deadlines intact.
  test.setTimeout(browser.browserType().name() === 'webkit' ? 300000 : 90000);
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

    await Promise.all([actor, target, bystander].map(page =>
      page.getByRole('button', { name: 'Ready' }).click()));
    await actor.getByRole('button', { name: 'Start match' }).click();

    // The initial peek expires naturally. This keeps the inspection check
    // independent of three browser clicks racing a shared setup deadline.
    await expect(actor.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 25_000 });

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
        await Promise.all(pages.map(({ page }) =>
          expect(page.getByTestId('power-cue')).toHaveText(
            new RegExp('^' + active.name + ' used (Jack|Queen|King)$'), { timeout: 3000 },
          )));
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

        for (const p of [actor, target, bystander]) {
          await expect(p.getByTestId('inspection-face')).toHaveCount(0, { timeout: 7000 });
        }
        await Promise.all(pages.map(({ page }) => expect(page.getByTestId('power-cue')).toHaveCount(0)));
        powerVerified = true;
        break;
      }

      await active.page.getByRole('button', { name: 'Discard drawn' }).click();
      await expect(actor.getByTestId('turn-player')).not.toContainText(active.name, { timeout: 8000 });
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

test('delayed WebSocket snapshot (3600ms) never mounts an expired private inspection in the DOM', async ({
  browser,
}) => {
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext();
  const host = await hostCtx.newPage();
  const guest = await guestCtx.newPage();
  let testErr: unknown;
  let delayStateFrames = false;
  let forwardedGrant = false;

  await host.routeWebSocket(/socket\.io/, (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((msg) => server.send(msg));
    server.onMessage((msg) => {
      if (delayStateFrames && typeof msg === 'string' && msg.includes('"activeInspections"')) {
        const hasGrant = /"activeInspections":\[\{/.test(msg);
        setTimeout(() => {
          ws.send(msg);
          if (hasGrant) forwardedGrant = true;
        }, 3600);
      } else {
        ws.send(msg);
      }
    });
  });

  try {
    await host.goto('/');
    await host.getByLabel('Nickname').fill('Alice');
    await host.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await host.getByTestId('room-code').textContent())!.trim();

    await guest.goto('/');
    await guest.getByLabel('Nickname').fill('Bob');
    await guest.getByLabel('Room code').fill(roomCode);
    await guest.getByRole('button', { name: 'Join room' }).click();

    await host.getByRole('button', { name: 'Ready' }).click();
    await guest.getByRole('button', { name: 'Ready' }).click();
    await host.getByRole('button', { name: 'Start match' }).click();
    await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');

    // Enable 3600ms delay on state frames carrying activeInspections
    await host.evaluate(() => {
      document.body.dataset.inspectionMounted = 'false';
      new MutationObserver((records) => {
        for (const record of records) {
          for (const node of record.addedNodes) {
            if (node instanceof Element && (
              node.matches('[data-testid=inspection-face]') ||
              node.querySelector('[data-testid=inspection-face]')
            )) document.body.dataset.inspectionMounted = 'true';
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    delayStateFrames = true;
    await host.locator('[data-testid$="-0"]').first().click();

    await expect.poll(() => forwardedGrant, { timeout: 8000 }).toBe(true);
    await new Promise((r) => setTimeout(r, 500));
    await expect(host.locator('body')).toHaveAttribute('data-inspection-mounted', 'false');
    await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  } catch (err) {
    testErr = err;
  } finally {
    await host.goto('about:blank').catch(() => {});
    await guest.goto('about:blank').catch(() => {});
    await host.close().catch(() => {});
    await guest.close().catch(() => {});
    await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
    await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  if (testErr) throw testErr;
});
