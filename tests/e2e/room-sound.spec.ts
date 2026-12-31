import { expect, test } from '@playwright/test';

test('room sound waits for interaction, respects mute and stays silent between actions', async ({ page }) => {
  let downloads = 0;
  page.on('request', request => { if (request.url().endsWith('/salon.mp3')) downloads++; });
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    let contacts = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      if (this.loop) document.documentElement.dataset.loop = 'true';
      document.documentElement.dataset.contacts = String(++contacts);
    };
  });
  await page.setViewportSize({width:320,height:568});
  await page.goto('/');
  const sound = page.getByRole('button', {name:'Sound effects'});
  const root = page.locator('html');
  await sound.tap();
  await expect(sound).toHaveAttribute('aria-pressed','false');
  await page.reload();
  await page.getByLabel('Nickname').tap();
  await expect(sound).toHaveAttribute('aria-pressed','false');
  expect(downloads).toBe(0);
  await sound.tap();
  await expect(sound).toHaveAttribute('aria-pressed','true');
  if (!await page.evaluate(() => typeof AudioContext === 'function')) {
    // The Windows WebKit runner lacks Web Audio. Check silent gameplay here.
    await page.locator('.fan-peek-card').first().tap();
    await expect(page.locator('.fan-peek-card').first()).toHaveAttribute('aria-pressed','true');
    expect(downloads).toBe(0);
    return;
  }
  await expect.poll(() => downloads).toBe(1);
  await expect(root).not.toHaveAttribute('data-contacts', /.+/);
  await expect(async () => {
    await page.locator('.fan-peek-card').first().tap();
    await expect(root).toHaveAttribute('data-contacts', '1', {timeout:500});
  }).toPass({timeout:4000});
  await page.evaluate(() => {
    Object.defineProperty(document,'hidden',{configurable:true, value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(root).toHaveAttribute('data-contacts','1');
  await page.evaluate(() => {
    Reflect.deleteProperty(document,'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(root).toHaveAttribute('data-contacts','1');
  await sound.tap();
  await expect(root).toHaveAttribute('data-contacts','1');
  await sound.tap();
  await expect(root).toHaveAttribute('data-contacts','1');
  await expect(root).not.toHaveAttribute('data-loop','true');
  expect(downloads).toBe(1);
});
