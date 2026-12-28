import { test, expect, type BrowserContext, type Page } from '@playwright/test';

interface StepRecord {
  step: string;
  startedMs: number;
  completedMs: number;
  elapsedMs: number;
  syntheticDelayMs: number;
  outcome: 'Pass' | 'Observed-NA' | 'Fail';
  note: string;
}

async function closeSafely(pages: Page[], contexts: BrowserContext[]): Promise<void> {
  for (const p of pages) {
    await p.goto('about:blank').catch(() => {});
    await p.close().catch(() => {});
  }
  for (const ctx of contexts) {
    await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
}

test('M10 automated playtest dry-run (docs/playtest.md) — NOT human usability data', async ({
  browser,
  browserName,
}) => {
  test.setTimeout(browserName === 'webkit' ? 120_000 : 90_000);
  const p1Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const p2Ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p1 = await p1Ctx.newPage();
  const p2 = await p2Ctx.newPage();
  const t0 = performance.now();
  const now = () => Math.round(performance.now() - t0);
  const records: StepRecord[] = [];
  const record = (
    step: string,
    startedMs: number,
    completedMs: number,
    syntheticDelayMs: number,
    outcome: StepRecord['outcome'],
    note: string,
  ) => {
    records.push({
      step,
      startedMs,
      completedMs,
      elapsedMs: completedMs - startedMs,
      syntheticDelayMs,
      outcome,
      note,
    });
  };
  let testErr: unknown;

  try {
    // 1. Create room (P1 desktop)
    let s = now();
    await p1.goto('/');
    await p1.getByLabel('Nickname').fill('P1');
    await p1.getByRole('button', { name: 'Create room' }).click();
    const roomCode = (await p1.getByTestId('room-code').textContent())!.trim();
    expect(roomCode).toMatch(/^[A-Z0-9]{6}$/);
    record('1. create', s, now(), 0, 'Pass', 'Desktop P1 created private room');

    // 2. Join room (P2 touch)
    s = now();
    await p2.goto('/');
    await p2.getByLabel('Nickname').fill('P2');
    await p2.getByLabel('Room code').fill(roomCode);
    await p2.getByRole('button', { name: 'Join room' }).click();
    await expect(p2.getByTestId('room-code')).toHaveText(roomCode);
    record('2. join', s, now(), 0, 'Pass', 'Touch P2 joined room via code');

    // 3. Readiness
    s = now();
    await p1.getByRole('button', { name: 'Ready' }).click();
    await p2.getByRole('button', { name: 'Ready' }).click();
    await expect(p1.getByRole('button', { name: 'Start match' })).toBeEnabled();
    record('3. readiness', s, now(), 0, 'Pass', 'Both players marked Ready');

    // 4. First playable state
    s = now();
    await p1.getByRole('button', { name: 'Start match' }).click();
    await expect(p1.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
    await expect(p2.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK');
    record('4. first_playable_state', s, now(), 0, 'Pass', 'Both reached INITIAL_PEEK');

    // 5. Initial peeks (P1 peeks 1 card, both complete Done)
    s = now();
    await p1.locator('[data-testid$="-0"]').first().click();
    await expect(p1.getByTestId('inspection-face')).toHaveCount(1);
    await expect(p2.getByTestId('inspection-face')).toHaveCount(0);
    await p1.getByRole('button', { name: 'Peek done' }).click();
    await p2.getByRole('button', { name: 'Peek done' }).click();
    await expect(p1.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10_000 });
    await expect(p2.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10_000 });
    record('5. peeks', s, now(), 0, 'Pass', 'P1 inspected 1 card; both completed Peek done');

    // 6. First normal move (P1 draw + exchange)
    s = now();
    await expect(p1.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
    await p1.getByRole('button', { name: 'Draw' }).click();
    await expect(p1.getByTestId('pending-draw')).toBeVisible();
    await expect(p2.getByTestId('pending-draw')).toHaveCount(0);
    await p1.locator('[data-testid$="-0"]').first().click();
    await expect(p1.getByTestId('pending-draw')).toHaveCount(0);
    record('6. first_normal_move', s, now(), 0, 'Pass', 'P1 drew and exchanged slot 0');

    // 7. Burst attempt (opportunistic on P2 after P1 discard puts a card on top)
    s = now();
    await expect(p2.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
    // A self-burst either empties the selected slot or produces a mismatch.
    await p2.getByRole('button', { name: 'P2, card 1, face down', exact: true }).tap();
    const emptied = p2.getByRole('button', { name: 'P2, card 1, empty', exact: true });
    const mismatch = p2.getByTestId('ack-feedback').filter({ hasText: 'Burst mismatch' });
    await expect(emptied.or(mismatch)).toBeVisible();
    record('7. burst_attempt', s, now(), 0, 'Pass',
      await emptied.isVisible() ? 'Self-burst cleared slot 0' : 'Server confirmed mismatch');

    // 8. Normal turn / power or transfer check (P2 draw + discard)
    s = now();
    await p2.getByRole('button', { name: 'Draw' }).click();
    await expect(p2.getByTestId('pending-draw')).toBeVisible();
    const powerBtn = p2.getByRole('button', { name: 'Use power' });
    if (await powerBtn.isVisible()) {
      await powerBtn.click();
      await expect(p2.getByTestId('pending-draw')).toHaveCount(0);
      await p2.locator('button.kabbo-slot--targetable').first().tap();
      await expect(p2.getByTestId('inspection-face')).toHaveCount(1);
      await expect(p1.getByTestId('inspection-face')).toHaveCount(0);
      const skip = p2.getByRole('button', { name: 'Skip swap' });
      if (await skip.isVisible()) await skip.click();
      record('8. transfer_or_power', s, now(), 0, 'Pass', 'Power produced a private inspection');
    } else {
      await p2.getByRole('button', { name: 'Discard drawn' }).click();
      await expect(p2.getByTestId('pending-draw')).toHaveCount(0);
      record(
        '8. transfer_or_power',
        s,
        now(),
        0,
        'Observed-NA',
        'Random deal did not produce active power/transfer choice during P2 turn',
      );
    }

    // 9. App switch (synthetic 1000ms hidden pause)
    const syntheticHideMs = 1000;
    s = now();
    await p2.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(p2.getByTestId('inspection-face')).toHaveCount(0);
    await new Promise((r) => setTimeout(r, syntheticHideMs));
    record('9. app_switch_hidden', s, now(), syntheticHideMs, 'Pass', 'Synthetic tab hide kept private faces unmounted');

    // 10. Restored usable state
    s = now();
    await p2.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(p2.getByTestId('hud')).toContainText('Connected', { timeout: 10_000 });
    await expect(p2.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
    record('10. restored_usable_state', s, now(), 0, 'Pass', 'P2 resynced cleanly to Connected PLAYING');

    // 11. Finish match (Call Kabbo + final round -> results)
    s = now();
    await expect(p1.getByRole('button', { name: 'Call Kabbo' })).toBeEnabled({ timeout: 8000 });
    await p1.getByRole('button', { name: 'Call Kabbo' }).click();
    await expect(p1.getByTestId('kabbo-badge')).toBeVisible();
    await expect(p2.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 8000 });
    await p2.getByRole('button', { name: 'Draw' }).click();
    await p2.getByRole('button', { name: 'Discard drawn' }).click();
    await expect(p1.getByTestId('results')).toBeVisible({ timeout: 10_000 });
    await expect(p2.getByTestId('results')).toBeVisible({ timeout: 10_000 });
    const p1Outcome = await p1.getByTestId('results-outcome').textContent();
    const p2Outcome = await p2.getByTestId('results-outcome').textContent();
    expect(p1Outcome).toEqual(p2Outcome);
    record('11. results', s, now(), 0, 'Pass', 'Both reached ENDED with matching outcome');

    // 12. Rematch opt-in, ready, and start match 2
    s = now();
    await p1.getByRole('button', { name: 'Opt in to rematch' }).click();
    await p2.getByRole('button', { name: 'Opt in to rematch' }).click();
    await p1.getByRole('button', { name: 'Ready', exact: true }).click();
    await p2.getByRole('button', { name: 'Ready', exact: true }).click();
    await expect(p1.getByRole('button', { name: 'Start rematch' })).toBeEnabled({ timeout: 8000 });
    await p1.getByRole('button', { name: 'Start rematch' }).click();
    await expect(p1.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 8000 });
    await expect(p2.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 8000 });
    record('12. rematch', s, now(), 0, 'Pass', 'Both opted in, readied, and started match 2');

    // Emit structured summary table without any sensitive data
    console.log(
      `M10_DRY_RUN_JSON:${JSON.stringify({ browser: browserName, totalMs: now(), note: 'AUTOMATED_DRY_RUN_NOT_HUMAN_USABILITY', records })}`,
    );
  } catch (err) {
    testErr = err;
    console.log(
      `M10_DRY_RUN_PARTIAL_JSON:${JSON.stringify({ browser: browserName, totalMs: now(), records })}`,
    );
  } finally {
    await closeSafely([p1, p2], [p1Ctx, p2Ctx]);
  }
  if (testErr) throw testErr;
});
