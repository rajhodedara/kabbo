import { expect, test } from '@playwright/test';
import type { ProjectedGameState } from '@kabbo/shared';

test('six seats keep their cards on the felt and the local hand anchored through a draw', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await page.getByLabel('Bot opponents').selectOption('5');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await expect(page.locator('.bot-seat')).toHaveCount(5);
  await expect(page.locator('.bot-seat .avatar-cast:visible')).toHaveCount(5);
  await page.getByRole('button', { name: 'Peek done' }).click();
  const draw = page.getByRole('button', { name: 'Draw', exact: true });
  await expect(draw).toBeEnabled({ timeout: 8000 });
  await page.evaluate(() => document.fonts.ready);
  const hand = page.locator('.kabbo-seat--local .kabbo-hand__base-grid');
  const before = await hand.boundingBox();
  await draw.click();
  await expect(page.getByTestId('pending-draw')).toBeVisible();
  await expect(page.locator('.kabbo-flight-card')).toHaveCount(0);
  expect(await hand.boundingBox()).toEqual(before);

  for (const [width, height] of [[390, 844], [320, 568], [375, 667], [844, 390], [568, 320], [1024, 730], [1280, 800]] as const) {
    await page.setViewportSize({ width, height });
    const problems = await page.locator('.kabbo-tray').evaluate(tray => {
      const bounds = tray.getBoundingClientRect();
      const errors: string[] = [];
      for (const el of tray.querySelectorAll('.kabbo-slot--base, .kabbo-pile, .table-message')) {
        const r = el.getBoundingClientRect();
        if (r.left < bounds.left || r.top < bounds.top || r.right > bounds.right || r.bottom > bounds.bottom) {
          errors.push(el.className + ' crosses the rail');
        }
        if (el.matches('button')) {
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (!el.contains(hit)) errors.push(el.className + ' covered');
        }
      }
      return errors;
    });
    expect(problems, width + 'x' + height).toEqual([]);
    if (width === 390 || width === 1280) {
      await page.screenshot({ path: info.outputPath('draw-' + width + '.png') });
    }
  }
  await page.getByRole('button', { name: 'Discard drawn' }).click();
  const call = page.getByRole('button', { name: 'Call Kabbo', exact: true });
  await expect(call.locator('.call-time')).toHaveText(/^[1-3]s$/);
  await expect(call).toBeEnabled();
  await expect(page.locator('.kabbo-pile--discard .kabbo-card--face')).toHaveCSS('opacity', '1');
  await expect(page.getByTestId('pending-draw')).toHaveCount(0);
});

test('the illustrated six-seat table keeps a King draw and a crowded transfer playable', async ({ page }, info) => {
  // Supply deterministic projections only to this viewer. The real server still
  // handles the deal, draw and discard, regardless of the rank it dealt.
  let sawDiscard = false;
  await page.routeWebSocket(/socket\.io/, socket => {
    const server = socket.connectToServer();
    socket.onMessage(msg => {
      if (typeof msg === 'string' && msg.includes('DISCARD_DRAWN')) sawDiscard = true;
      server.send(msg);
    });
    server.onMessage(msg => {
      if (typeof msg !== 'string' || !msg.startsWith('42["state",')) return socket.send(msg);
      const packet = JSON.parse(msg.slice(2));
      const state: ProjectedGameState = packet[1].state;
      if (state.players.length !== 6) return socket.send(msg);
      const names = ['Sage', 'Saitō', 'Mori', 'Kawashima', 'Akiyama', 'Fujita'];
      state.players.forEach((player, i) => { player.nickname = names[i]!; });
      if (state.myPendingDraw) {
        state.myPendingDraw = { rank: 13, suit: 'spades' };
        state.topDiscard = { rank: 7, suit: 'hearts' };
      } else if (sawDiscard || state.moveCue?.kind === 'discard') {
        const receiver = state.players[1]!;
        receiver.nickname = 'Alexandriano77';
        receiver.slots[3]!.occupied = false;
        for (const i of [0, 2, 3]) {
          if (!state.players[i]!.slots.some(s => s.slotIndex === 4)) {
            state.players[i]!.slots.push({ slotIndex: 4, occupied: true });
          }
        }
        state.topDiscard = state.topDiscard ?? { rank: 7, suit: 'hearts' };
        state.opportunity = { discardId: 'sample', card: state.topDiscard, status: 'CLAIMED_OPEN' };
        state.pendingTransfer = {
          transferId: 'sample', giverId: state.players[4]!.id, receiverId: receiver.id,
          targetSlotIndex: 3, deadlineMs: state.serverNowMs + 10000,
        };
      }
      socket.send('42' + JSON.stringify(packet));
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await page.getByLabel('Bot opponents').selectOption('5');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await page.getByRole('button', { name: 'Peek done' }).tap();
  await page.getByRole('button', { name: 'Draw', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Use power' })).toBeEnabled();
  await expect(page.getByTestId('pending-draw').locator('[data-rank="13"]')).toBeVisible();
  await expect(page.locator('.kabbo-flight-card')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('king.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.getByRole('button', { name: 'Discard drawn' }).tap();
  await expect(page.locator('.kabbo-slot--claimed-vacancy')).toHaveCount(1);
  await expect(page.locator('.kabbo-slot--penalty')).toHaveCount(3);
  for (const [w, h] of [[320, 568], [390, 844], [568, 320], [1280, 800]] as const) {
    await page.setViewportSize({ width: w, height: h });
    const problems = await page.locator('.salon-table').evaluate((table, { w: vw, h: vh }) => {
      const errs: string[] = [];
      const bounds = table.getBoundingClientRect();
      const piles = table.querySelector('.kabbo-center-piles')?.getBoundingClientRect();
      const deckBadge = table.querySelector('.pile-count')?.getBoundingClientRect();
      const overlaps = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      for (const slot of table.querySelectorAll<HTMLElement>('.kabbo-slot')) {
        const r = slot.getBoundingClientRect();
        if (vw < vh && slot.classList.contains('kabbo-slot--base') && (r.width < 43.5 || r.height < 43.5)) {
          errs.push(`${slot.dataset.testid} small target ${r.width.toFixed(1)}x${r.height.toFixed(1)}`);
        }
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        if (!slot.contains(hit)) {
          errs.push(`${slot.dataset.testid} covered by ${hit?.tagName}.${hit?.className ?? 'none'} @(${Math.round(r.x + r.width / 2)},${Math.round(r.y + r.height / 2)})`);
        }
        if (piles && overlaps(r, piles)) errs.push(`${slot.dataset.testid} overlaps piles`);
        if (deckBadge && overlaps(r, deckBadge)) errs.push(`${slot.dataset.testid} overlaps deck badge`);
      }
      for (const msg of table.querySelectorAll<HTMLElement>('.table-center__copy')) {
        const r = msg.getBoundingClientRect();
        if (r.bottom > bounds.bottom + 1 || r.left < bounds.left - 1) errs.push('copy out of bounds');
      }
      return errs;
    }, { w, h });
    expect(problems, `crowded 6-seat layout ${w}x${h}`).toEqual([]);
  }
  await page.setViewportSize({ width: 320, height: 568 });
  await page.screenshot({ path: info.outputPath('claimed.png'), animations: 'disabled' });
});

test('six-seat King power keeps slot hit boxes stable and magnifies opponent inspection cleanly', async ({ page }, info) => {
  let lastState: ProjectedGameState | null = null;
  let kingDecisionActive = false;
  await page.routeWebSocket(/socket\.io/, socket => {
    const server = socket.connectToServer();
    socket.onMessage(msg => {
      if (typeof msg === 'string' && msg.includes('"USE_POWER"')) {
        const match = /^42(\d+)\["action",/.exec(msg);
        if (match && lastState) {
          kingDecisionActive = true;
          socket.send(`43${match[1]}[{"accepted":true}]`);
          const next: ProjectedGameState = structuredClone(lastState);
          next.stateRevision += 1;
          next.myPendingDraw = null;
          next.myPendingPower = {
            stage: 'KING_DECISION',
            powerType: 'KING',
            targetPlayerId: next.players[2]!.id,
            targetSlotIndex: 1,
          };
          next.activeInspections = [{
            inspectionId: 'insp-1',
            card: { suit: 'spades', rank: 10 },
            source: 'KING',
            targetPlayerId: next.players[2]!.id,
            slotIndex: 1,
            expiresAtMs: next.serverNowMs + 5000,
          }];
          socket.send('42' + JSON.stringify(['state', { state: next, events: [] }]));
          return;
        }
      }
      server.send(msg);
    });
    server.onMessage(msg => {
      if (typeof msg !== 'string' || !msg.startsWith('42["state",')) return socket.send(msg);
      const packet = JSON.parse(msg.slice(2));
      const state: ProjectedGameState = packet[1].state;
      if (state.players.length === 6) {
        if (kingDecisionActive) return;
        if (state.myPendingDraw) state.myPendingDraw = { rank: 13, suit: 'hearts' };
        lastState = structuredClone(state);
      }
      socket.send('42' + JSON.stringify(packet));
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await page.getByLabel('Bot opponents').selectOption('5');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await page.getByRole('button', { name: 'Peek done' }).tap();
  await page.getByRole('button', { name: 'Draw', exact: true }).tap();
  await expect(page.getByRole('button', { name: 'Use power' })).toBeEnabled();
  const oppSlot = page.locator('.kabbo-seat--opponent').nth(1).locator('[data-slot="1"]');
  const before = await oppSlot.boundingBox();
  await page.getByRole('button', { name: 'Use power' }).tap();
  await expect(page.getByTestId('inspection-face')).toHaveText('10♠');
  expect(await oppSlot.boundingBox()).toEqual(before);
  await expect.poll(async () => {
    const box = await oppSlot.locator('.kabbo-card--face').boundingBox();
    return box ? Math.round(box.width) : 0;
  }).toBeGreaterThanOrEqual(43);
  const faceBox = await oppSlot.locator('.kabbo-card--face').boundingBox();
  expect(faceBox!.height).toBeGreaterThan(faceBox!.width);
  await page.screenshot({ path: info.outputPath('king-inspect.png'), animations: 'disabled' });
});

test('six-seat final round keeps the countdown visible and settles cleanly in results', async ({ page }, info) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByLabel('Nickname').fill('Sage');
  await page.getByLabel('Bot opponents').selectOption('5');
  await page.getByRole('button', { name: 'Play vs bots' }).click();
  await expect(page.locator('.bot-seat')).toHaveCount(5);
  await page.getByRole('button', { name: 'Peek done' }).click();
  const kabboBtn = page.getByRole('button', { name: 'Call Kabbo' });
  await expect(kabboBtn).toBeEnabled({ timeout: 8000 });
  await kabboBtn.click();
  await expect(page.getByText('Final round')).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.table-countdown')).toBeVisible();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 45_000 });
  const skip = page.getByRole('button', { name: 'Skip reveal' });
  if (await skip.isVisible()) await skip.click();
  await expect(page.locator('.results-row')).toHaveCount(6);
  const overflowX = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflowX).toBe(false);
  await page.screenshot({ path: info.outputPath('results-390.png'), fullPage: true, animations: 'disabled' });
});
