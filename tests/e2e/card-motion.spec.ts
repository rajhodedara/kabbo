import { expect, test } from '@playwright/test';

for (const reduced of [false, true]) {
  test('six-player card motion and fast discard, reduced ' + reduced, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    // Log animation starts rather than racing a 168ms flight in a slow test runner.
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      const starts: string[] = [];
      Object.assign(window, { starts });
      Element.prototype.animate = function (...args) {
        const animation = animate.apply(this, args);
        if (animation.id) starts.push(animation.id);
        return animation;
      };
      document.addEventListener('animationstart', event => starts.push(event.animationName));
    });
    const starts = () => page.evaluate(() => (window as Window & { starts?: string[] }).starts ?? []);
    await page.goto('/');
    await page.getByLabel('Nickname').fill('Rei');
    await page.getByLabel('Bot opponents').selectOption('5');
    await page.getByRole('button', { name: 'Play vs bots' }).click();
    const first = page.locator('.kabbo-seat--local [data-slot="0"]');
    await first.waitFor();
    await expect.poll(async () => (await starts()).filter(id => id === 'deal')).toHaveLength(reduced ? 0 : 24);
    await first.tap();
    await expect(page.getByTestId('inspection-face')).toHaveCount(1);
    if (!reduced) await expect.poll(starts).toContain('turn-face');
    await page.getByRole('button', { name: 'Peek done' }).tap();
    await expect(page.getByTestId('inspection-face')).toHaveCount(0);
    await page.getByRole('button', { name: 'Draw', exact: true }).tap();
    await page.getByRole('button', { name: 'Discard drawn' }).tap();
    await expect(page.getByTestId('pending-draw')).toHaveCount(0);
    await expect(page.locator('.kabbo-pile--discard .kabbo-card--face')).toBeVisible();
    await expect(page.locator('.kabbo-flight-card, .discard-flight')).toHaveCount(0);
    const log = await starts();
    expect(log.filter(id => id === 'deal')).toHaveLength(reduced ? 0 : 24);
    for (const name of ['lift-corner', 'turn-face', 'peek-close', 'draw-face', 'discard-flight']) {
      expect(log.includes(name), name).toBe(!reduced);
    }
  });
}

test('the cast follows the room, keeps painted eyes intact and responds to a public call', async ({ page }) => {
  await page.setViewportSize({width:390, height:844});
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const animation = animate.apply(this, args);
      if (animation.id === 'blink' || animation.id === 'cast-reaction') {
        this.closest('.cast-member')?.setAttribute('data-' + animation.id, 'seen');
      }
      return animation;
    };
  });
  await page.goto('/');
  const heads = page.locator('.cast-head');
  await expect(heads).toHaveCount(5);
  const rain = page.locator('.rain-run');
  await expect(rain.first()).toHaveCSS('animation-name', 'run-down-glass');
  await expect(page.locator('.harbor-reflection')).toHaveCSS('animation-name', 'harbor-glint');
  await expect(page.locator('.lamp-spill').first()).toHaveCSS('animation-name', 'lamp-light');
  await expect(page.locator('.cast-breath').first()).toHaveCSS('animation-name', 'inhale');
  await expect(heads.locator('svg')).toHaveCount(0);
  await page.getByRole('button',{name:'Motion: Standard'}).click();
  await expect(heads).toHaveCount(0);
  await expect(rain).toHaveCount(0);
  await page.getByRole('button',{name:'Motion: Reduced'}).click();
  await page.getByLabel('Nickname').fill('Rei');
  await page.getByLabel('Bot opponents').selectOption('2');
  await page.getByRole('button',{name:'Play vs bots'}).click();
  await expect(heads).toHaveCount(2);
  await page.setViewportSize({width:844,height:390});
  await expect(page.locator('.cast-breath').first()).toHaveCSS('background-image', /salon-wide-3/);
  await expect(rain.first()).toHaveCSS('pointer-events', 'none');
  await page.setViewportSize({width:390,height:844});
  await expect(page.locator('.cast-breath').first()).toHaveCSS('background-image', /salon-3/);
  await page.locator('.kabbo-seat--local [data-slot="0"]').tap();
  await expect(page.getByTestId('inspection-face')).toHaveCount(1);
  await expect(page.locator('[data-blink]')).toHaveCount(0);
  await expect(page.locator('[data-cast-reaction]')).toHaveCount(0);
  await page.getByRole('button',{name:'Peek done'}).tap();
  await page.getByRole('button',{name:'Call Kabbo'}).tap();
  await expect(page.locator('[data-cast-reaction]')).toHaveCount(2);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(heads).toHaveCount(0);
  await expect(page.locator('.rain-run,.lamp-spill,.harbor-reflection,.tower-reflection')).toHaveCount(0);
});
