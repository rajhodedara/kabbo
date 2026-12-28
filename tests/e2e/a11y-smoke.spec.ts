import { test, expect } from '@playwright/test';
import { runA11yScan, formatAxeReport } from './helpers/a11y.js';

test.describe('M7 accessibility audit', () => {
  test('scans Home screen and How to Play modal with zero WCAG 2.2 A/AA violations', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'A card game of memory and nerve.' })).toBeVisible();

    const homeResults = await runA11yScan(page);
    expect(homeResults.testEngine.name).toBe('axe-core');
    expect(homeResults.passes.length).toBeGreaterThan(0);
    await testInfo.attach('a11y-home-report.txt', {
      body: formatAxeReport('Home (390x844)', homeResults),
      contentType: 'text/plain',
    });
    expect(homeResults.violations, formatAxeReport('Home violations', homeResults)).toEqual([]);

    await page.getByRole('button', { name: 'How to play' }).click();
    const dialog = page.getByTestId('how-to-play-dialog');
    await expect(dialog).toBeVisible();
    await page.waitForFunction(() => {
      const dlg = document.querySelector('[data-testid="how-to-play-dialog"]');
      const backdrop = document.querySelector('.kabbo-modal-backdrop');
      if (!dlg) return false;
      const dlgOpacity = Number.parseFloat(getComputedStyle(dlg).opacity);
      const backdropOpacity = backdrop ? Number.parseFloat(getComputedStyle(backdrop).opacity) : 1;
      return dlgOpacity === 1 && backdropOpacity === 1;
    });
    const modalResults = await runA11yScan(page);
    await testInfo.attach('a11y-how-to-play-report.txt', {
      body: formatAxeReport('How to Play (390x844)', modalResults),
      contentType: 'text/plain',
    });
    expect(modalResults.violations, formatAxeReport('Modal violations', modalResults)).toEqual([]);
  });

  test('scans Fixture table (/?fixture=1) with zero violations and zero aria-prohibited-attr', async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?fixture=1');
    await expect(page.getByTestId('game-table')).toBeVisible();

    const results = await runA11yScan(page);
    expect(results.testEngine.name).toBe('axe-core');
    expect(results.passes.length).toBeGreaterThan(0);

    const report = formatAxeReport('Fixture Table (/?fixture=1, 390x844)', results);
    await testInfo.attach('a11y-fixture-report.txt', {
      body: report,
      contentType: 'text/plain',
    });
    expect(results.violations, report).toEqual([]);
    const prohibitedAttr = results.incomplete.filter((i) => i.id === 'aria-prohibited-attr');
    expect(prohibitedAttr).toEqual([]);
  });

  test('scans live Lobby, Playing table, and Results with zero WCAG 2.2 A/AA violations', async ({
    browser,
  }, testInfo) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();

    try {
      await host.setViewportSize({ width: 1280, height: 800 });
      await host.goto('/');
      await host.getByLabel('Nickname').fill('Alice');
      await host.getByRole('button', { name: 'Create room' }).click();
      const roomCode = (await host.getByTestId('room-code').textContent())!.trim();

      const lobbyScan = await runA11yScan(host);
      await testInfo.attach('a11y-lobby-report.txt', {
        body: formatAxeReport('Lobby (1280x800)', lobbyScan),
        contentType: 'text/plain',
      });
      expect(lobbyScan.violations).toEqual([]);

      await guest.goto('/');
      await guest.getByLabel('Nickname').fill('Bob');
      await guest.getByLabel('Room code').fill(roomCode);
      await guest.getByRole('button', { name: 'Join room' }).click();
      await expect(guest.getByTestId('room-code')).toHaveText(roomCode);

      await host.getByRole('button', { name: 'Ready' }).click();
      await guest.getByRole('button', { name: 'Ready' }).click();
      await host.getByRole('button', { name: 'Start match' }).click();

      await host.getByRole('button', { name: 'Peek done' }).click();
      await guest.getByRole('button', { name: 'Peek done' }).click();
      await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

      const playingScan = await runA11yScan(host);
      await testInfo.attach('a11y-playing-report.txt', {
        body: formatAxeReport('Playing (1280x800)', playingScan),
        contentType: 'text/plain',
      });
      expect(playingScan.violations).toEqual([]);

      await host.getByRole('button', { name: 'Call Kabbo' }).click();
      await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await guest.getByRole('button', { name: 'Draw' }).click();
      await guest.getByRole('button', { name: 'Discard drawn' }).click();

      await expect(host.getByTestId('results')).toBeVisible({ timeout: 8000 });
      await expect(host.getByRole('button', { name: 'Skip reveal' })).toBeHidden();
      const resultsScan = await runA11yScan(host);
      await testInfo.attach('a11y-results-report.txt', {
        body: formatAxeReport('Results (1280x800)', resultsScan),
        contentType: 'text/plain',
      });
      expect(resultsScan.violations).toEqual([]);
    } finally {
      await hostCtx.close().catch(() => {});
      await guestCtx.close().catch(() => {});
    }
  });
});
