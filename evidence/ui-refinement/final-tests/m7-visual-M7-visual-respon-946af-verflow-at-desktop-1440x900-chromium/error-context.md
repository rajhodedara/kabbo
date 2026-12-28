# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: m7-visual.spec.ts >> M7 visual, responsive, keyboard, and motion checks >> 2-6 seats render cleanly without horizontal overflow at desktop-1440x900
- Location: tests\e2e\m7-visual.spec.ts:10:5

# Error details

```
Error: expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 44
Received:    40
```

# Page snapshot

```yaml
- generic [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]:
      - text: Seats
      - combobox "Seat count" [ref=e6]:
        - option "2"
        - option "3"
        - option "4" [selected]
        - option "5"
        - option "6"
    - button "Long names" [ref=e7] [cursor=pointer]
    - button "Remove slot 1" [ref=e8] [cursor=pointer]
    - button "Forfeit seat" [ref=e9] [cursor=pointer]
    - button "Append penalty" [ref=e10] [cursor=pointer]
    - button "Overflow" [ref=e11] [cursor=pointer]
    - button "Reset" [ref=e12] [cursor=pointer]
    - generic [ref=e13]:
      - generic [ref=e14]:
        - text: "Selected:"
        - strong [ref=e15]: none
      - generic [ref=e16]:
        - text: "Commands:"
        - strong [ref=e17]: "0"
  - region "Kabbo game table" [ref=e18]:
    - region "You (P1) (Online, active turn)" [ref=e20]:
      - generic [ref=e21]:
        - generic [aria-hidden] [ref=e22]: YP
        - generic [ref=e23]:
          - generic "You (P1)" [ref=e24]
          - generic [ref=e25]: Your hand
        - generic [ref=e26]: 24s
        - generic [aria-hidden] [ref=e27]: ●
      - generic [ref=e30]:
        - button "You (P1), card 1, face down" [ref=e31] [cursor=pointer]
        - button "You (P1), card 2, face down" [ref=e32] [cursor=pointer]
        - button "You (P1), card 3, face down" [ref=e33] [cursor=pointer]
        - button "You (P1), card 4, face down" [ref=e34] [cursor=pointer]
    - generic [ref=e35]:
      - group "Other players" [ref=e36]:
        - generic [ref=e37]:
          - region "Player 2 (Online)" [ref=e38]:
            - generic [ref=e39]:
              - generic [aria-hidden] [ref=e40]: P2
              - generic "Player 2" [ref=e41]
              - generic [aria-hidden] [ref=e42]: ●
            - generic [ref=e44]:
              - button "Player 2, card 1, face down" [ref=e45] [cursor=pointer]
              - button "Player 2, card 2, face down" [ref=e46] [cursor=pointer]
              - button "Player 2, card 3, face down" [ref=e47] [cursor=pointer]
              - button "Player 2, card 4, face down" [ref=e48] [cursor=pointer]
          - region "Player 3 (Offline)" [ref=e49]:
            - generic [ref=e50]:
              - generic [aria-hidden] [ref=e51]: P3
              - generic "Player 3" [ref=e52]
              - generic [aria-hidden] [ref=e53]: ○
            - generic [ref=e55]:
              - button "Player 3, card 1, face down" [ref=e56] [cursor=pointer]
              - button "Player 3, card 2, face down" [ref=e57] [cursor=pointer]
              - button "Player 3, card 3, face down" [ref=e58] [cursor=pointer]
              - button "Player 3, card 4, face down" [ref=e59] [cursor=pointer]
        - region "Player 4 (Online)" [ref=e61]:
          - generic [ref=e62]:
            - generic [aria-hidden] [ref=e63]: P4
            - generic "Player 4" [ref=e64]
            - generic [aria-hidden] [ref=e65]: ●
          - generic [ref=e67]:
            - button "Player 4, card 1, face down" [ref=e68] [cursor=pointer]
            - button "Player 4, card 2, face down" [ref=e69] [cursor=pointer]
            - button "Player 4, card 3, face down" [ref=e70] [cursor=pointer]
            - button "Player 4, card 4, face down" [ref=e71] [cursor=pointer]
      - generic [ref=e72]:
        - generic [ref=e74]:
          - generic [ref=e75]: Your turn
          - strong [ref=e76]: Draw a card.
          - generic [ref=e77]: The deck is ready.
        - group "Center piles" [ref=e78]:
          - generic [ref=e79]:
            - button "Draw" [disabled] [ref=e80]
            - generic: "32"
            - generic [ref=e81]: Deck
          - generic [ref=e82]:
            - generic [ref=e83]:
              - generic [aria-hidden]:
                - generic:
                  - generic: "10"
                  - generic: ♥
                - generic:
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                  - generic: ♥
                - generic:
                  - generic: "10"
                  - generic: ♥
            - generic [ref=e84]: Discard
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | const EXTRA_VIEWPORTS = [
  4  |   { name: 'tablet-768x1024', width: 768, height: 1024 },
  5  |   { name: 'desktop-1440x900', width: 1440, height: 900 },
  6  | ] as const;
  7  | 
  8  | test.describe('M7 visual, responsive, keyboard, and motion checks', () => {
  9  |   for (const vp of EXTRA_VIEWPORTS) {
  10 |     test(`2-6 seats render cleanly without horizontal overflow at ${vp.name}`, async ({ page }) => {
  11 |       await page.setViewportSize({ width: vp.width, height: vp.height });
  12 |       await page.goto('/?fixture=1');
  13 | 
  14 |       for (const count of [2, 3, 4, 5, 6]) {
  15 |         await page.getByLabel('Seat count').selectOption(String(count));
  16 |         const hasOverflow = await page.evaluate(
  17 |           () => document.documentElement.scrollWidth > window.innerWidth,
  18 |         );
  19 |         expect(hasOverflow, `horizontal overflow at ${vp.name} seats=${count}`).toBe(false);
  20 | 
  21 |         const slotResults = await page.locator('.kabbo-slot--base').evaluateAll((els) =>
  22 |           els.map((el) => {
  23 |             const r = el.getBoundingClientRect();
  24 |             const cx = r.left + r.width / 2;
  25 |             const cy = r.top + r.height / 2;
  26 |             const hit = document.elementFromPoint(cx, cy);
  27 |             return {
  28 |               id: el.getAttribute('data-testid'),
  29 |               width: r.width,
  30 |               height: r.height,
  31 |               hitMatches: hit === el || el.contains(hit),
  32 |             };
  33 |           }),
  34 |         );
  35 |         expect(slotResults.length).toBe(count * 4);
  36 |         for (const b of slotResults) {
> 37 |           expect(b.width).toBeGreaterThanOrEqual(44);
     |                           ^ Error: expect(received).toBeGreaterThanOrEqual(expected)
  38 |           expect(b.height).toBeGreaterThanOrEqual(44);
  39 |           expect(b.hitMatches, `hit test failed for ${b.id}`).toBe(true);
  40 |         }
  41 |       }
  42 |     });
  43 |   }
  44 | 
  45 |   test('keyboard navigation and focus restoration on Home and How to Play modal', async ({
  46 |     page,
  47 |   }) => {
  48 |     await page.setViewportSize({ width: 390, height: 844 });
  49 |     await page.goto('/');
  50 | 
  51 |     const howToBtn = page.getByRole('button', { name: 'How to play' });
  52 |     await howToBtn.focus();
  53 |     await page.keyboard.press('Enter');
  54 |     await expect(page.getByTestId('how-to-play-dialog')).toBeVisible();
  55 | 
  56 |     await page.keyboard.press('Escape');
  57 |     await expect(page.getByTestId('how-to-play-dialog')).toHaveCount(0);
  58 |     await expect(howToBtn).toBeFocused();
  59 |   });
  60 | 
  61 |   test('reduced motion preference persists across reload and toggles root attribute', async ({
  62 |     page,
  63 |   }) => {
  64 |     await page.goto('/');
  65 |     const motionBtn = page.getByRole('button', { name: /Motion:/ });
  66 |     await expect(motionBtn).toHaveText('Motion: Standard');
  67 | 
  68 |     await motionBtn.click();
  69 |     await expect(motionBtn).toHaveText('Motion: Reduced');
  70 |     await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  71 | 
  72 |     await page.reload();
  73 |     await expect(page.getByRole('button', { name: 'Motion: Reduced' })).toBeVisible();
  74 |     await expect(page.locator('html')).toHaveAttribute('data-reduced-motion', 'true');
  75 |   });
  76 | 
  77 |   test('deterministic visual snapshots for Home and Fixture 6-seat table', async ({ page }) => {
  78 |     await page.setViewportSize({ width: 390, height: 844 });
  79 |     await page.goto('/');
  80 |     await page.evaluate(() => document.fonts.ready);
  81 |     await expect(page).toHaveScreenshot('home-390x844.png', { animations: 'disabled' });
  82 | 
  83 |     await page.goto('/?fixture=1');
  84 |     await page.evaluate(() => document.fonts.ready);
  85 |     await expect(page).toHaveScreenshot('fixture-6seat-390x844.png', { animations: 'disabled' });
  86 | 
  87 |     await page.setViewportSize({ width: 1280, height: 800 });
  88 |     await expect(page).toHaveScreenshot('fixture-6seat-1280x800.png', { animations: 'disabled' });
  89 |   });
  90 | });
  91 | 
```