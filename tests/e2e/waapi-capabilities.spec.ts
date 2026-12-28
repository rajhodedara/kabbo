import { test, expect } from '@playwright/test';

test.describe('M7 WAAPI and reduced-motion capability verification', () => {
  test('supports starting, cancelling, interrupting, and reduced-motion detection', async ({
    page,
  }) => {
    await page.goto('/');

    // Verify reduced-motion media query emulation
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const reducedMatches = await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    expect(reducedMatches).toBe(true);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const normalMatches = await page.evaluate(
      () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    expect(normalMatches).toBe(false);

    // Non-production WAAPI demonstration on a temporary isolated element
    const outcome = await page.evaluate(async () => {
      const el = document.createElement('div');
      el.style.position = 'fixed';
      el.style.left = '0px';
      el.style.top = '0px';
      el.style.width = '40px';
      el.style.height = '40px';
      el.style.pointerEvents = 'none';
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);

      try {
        // 1. Start animation
        const first = el.animate(
          [
            { transform: 'translate3d(0px, 0px, 0px)', opacity: 1 },
            { transform: 'translate3d(120px, 0px, 0px)', opacity: 0.4 },
          ],
          { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
        );
        const initialState = first.playState;

        // Wait ~60ms mid-flight to test interruption
        await new Promise((r) => setTimeout(r, 60));
        const midTransform = getComputedStyle(el).transform;
        const midOpacity = getComputedStyle(el).opacity;

        // 2. Interrupt: cancel first and start retargeted animation from current computed style
        first.cancel();
        const cancelledState = first.playState;

        const second = el.animate(
          [
            { transform: midTransform === 'none' ? 'translate3d(0px, 0px, 0px)' : midTransform, opacity: Number(midOpacity) },
            { transform: 'translate3d(0px, 0px, 0px)', opacity: 1 },
          ],
          { duration: 160, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' },
        );

        await second.finished;
        const finishedState = second.playState;
        second.cancel();

        return {
          supported: typeof el.animate === 'function',
          initialState,
          cancelledState,
          finishedState,
          midTransform,
        };
      } finally {
        el.remove();
      }
    });

    expect(outcome.supported).toBe(true);
    expect(outcome.initialState).toBe('running');
    expect(outcome.cancelledState).toBe('idle');
    expect(outcome.finishedState).toBe('finished');
  });
});
