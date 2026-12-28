# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: r3-multiplayer.spec.ts >> R3 client & multiplayer completion >> two consecutive matches with rematch roster change and host migration
- Location: tests\e2e\r3-multiplayer.spec.ts:63:3

# Error details

```
Error: expect(locator).toBeDisabled() failed

Locator: getByRole('button', { name: 'Start rematch' })
Expected: disabled
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeDisabled" getByRole('button', { name: 'Start rematch' }) with timeout 5000ms
  - waiting for getByRole('button', { name: 'Start rematch' })

```

```yaml
- main:
  - heading "Match Results" [level=2]
  - paragraph:
    - text: "Winner(s):"
    - strong: Charlie
  - list:
    - listitem:
      - strong: Charlie
      - text: ": 16 pts [3♠ 10♦ A♣ 4♦]"
    - listitem:
      - strong: Alice
      - text: ": 19 pts (Kabbo caller) [8♣ 2♥ 7♦ 2♠]"
    - listitem:
      - strong: Bob
      - text: ": 34 pts [Q♣ 10♣ 5♥ 9♠]"
  - region "Rematch controls":
    - heading "Rematch" [level=3]
    - list:
      - listitem: Alice (Host) Online Not opted in Not ready
      - listitem: Bob Online Opted in Not ready
      - listitem: Charlie Online Opted in Not ready
    - button "Withdraw rematch"
    - button "Ready"
    - button "Leave room"
```

# Test source

```ts
  27  |       // Inspect slot 0 -> visible, then hide tab -> private face disappears
  28  |       await host.locator('[data-testid$="-0"]').first().click();
  29  |       await expect(host.getByTestId('inspection-face')).toHaveCount(1);
  30  |       await host.evaluate(() => {
  31  |         Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  32  |         document.dispatchEvent(new Event('visibilitychange'));
  33  |       });
  34  |       await expect(host.getByTestId('inspection-face')).toHaveCount(0);
  35  | 
  36  |       // Finish peek and enter PLAYING
  37  |       await host.getByRole('button', { name: 'Peek done' }).click();
  38  |       await guest.getByRole('button', { name: 'Peek done' }).click();
  39  |       await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  40  | 
  41  |       // Reload guest browser in the same tab -> must reclaim Bob's seat in PLAYING
  42  |       await guest.reload();
  43  |       await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 10000 });
  44  |       await expect(guest.getByTestId('turn-player')).toContainText('Alice');
  45  | 
  46  |       // Explicit Leave room forfeits 2-player match -> host sees FORFEIT results
  47  |       await guest.getByRole('button', { name: 'Leave room' }).click();
  48  |       await expect(guest.getByLabel('Nickname')).toBeVisible();
  49  |       await expect(host.getByTestId('results-outcome')).toContainText('Forfeit win');
  50  |     } catch (err) {
  51  |       testErr = err;
  52  |     } finally {
  53  |       await host.goto('about:blank').catch(() => {});
  54  |       await guest.goto('about:blank').catch(() => {});
  55  |       await host.close().catch(() => {});
  56  |       await guest.close().catch(() => {});
  57  |       await Promise.race([hostCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  58  |       await Promise.race([guestCtx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  59  |     }
  60  |     if (testErr) throw testErr;
  61  |   });
  62  | 
  63  |   test('two consecutive matches with rematch roster change and host migration', async ({ browser }) => {
  64  |     test.setTimeout(90000);
  65  |     const ctx1 = await browser.newContext();
  66  |     const ctx2 = await browser.newContext();
  67  |     const ctx3 = await browser.newContext();
  68  |     const p1 = await ctx1.newPage();
  69  |     const p2 = await ctx2.newPage();
  70  |     const p3 = await ctx3.newPage();
  71  |     let testErr: unknown;
  72  | 
  73  |     try {
  74  |       await p1.goto('/');
  75  |       await p1.getByLabel('Nickname').fill('Alice');
  76  |       await p1.getByRole('button', { name: 'Create room' }).click();
  77  |       const roomCode = (await p1.getByTestId('room-code').textContent())!.trim();
  78  | 
  79  |       for (const [page, name] of [
  80  |         [p2, 'Bob'],
  81  |         [p3, 'Charlie'],
  82  |       ] as const) {
  83  |         await page.goto('/');
  84  |         await page.getByLabel('Nickname').fill(name);
  85  |         await page.getByLabel('Room code').fill(roomCode);
  86  |         await page.getByRole('button', { name: 'Join room' }).click();
  87  |         await expect(page.getByTestId('room-code')).toHaveText(roomCode);
  88  |       }
  89  | 
  90  |       await p1.getByRole('button', { name: 'Ready' }).click();
  91  |       await p2.getByRole('button', { name: 'Ready' }).click();
  92  |       await p3.getByRole('button', { name: 'Ready' }).click();
  93  |       await p1.getByRole('button', { name: 'Start match' }).click();
  94  | 
  95  |       await p1.getByRole('button', { name: 'Peek done' }).click();
  96  |       await p2.getByRole('button', { name: 'Peek done' }).click();
  97  |       await p3.getByRole('button', { name: 'Peek done' }).click();
  98  |       await expect(p1.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  99  | 
  100 |       // Match 1: Alice draws, discards, calls Kabbo, ends turn; Bob & Charlie complete final turns
  101 |       await p1.getByRole('button', { name: 'Draw' }).click();
  102 |       await p1.getByRole('button', { name: 'Discard drawn' }).click();
  103 |       await p1.getByRole('button', { name: 'Call Kabbo' }).click();
  104 |       await p1.getByRole('button', { name: 'End turn' }).click();
  105 | 
  106 |       await expect(p2.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  107 |       await p2.getByRole('button', { name: 'Draw' }).click();
  108 |       await p2.getByRole('button', { name: 'Discard drawn' }).click();
  109 |       await p2.getByRole('button', { name: 'End turn' }).click();
  110 | 
  111 |       await expect(p3.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  112 |       await p3.getByRole('button', { name: 'Draw' }).click();
  113 |       await p3.getByRole('button', { name: 'Discard drawn' }).click();
  114 |       await p3.getByRole('button', { name: 'End turn' }).click();
  115 | 
  116 |       await expect(p1.getByTestId('results')).toBeVisible({ timeout: 8000 });
  117 |       await expect(p2.getByTestId('results')).toBeVisible({ timeout: 8000 });
  118 |       await expect(p3.getByTestId('results')).toBeVisible({ timeout: 8000 });
  119 | 
  120 |       // Rematch: Alice (former host) opts in then withdraws; Bob and Charlie opt in and freshly mark Ready
  121 |       await p1.getByRole('button', { name: 'Opt in to rematch' }).click();
  122 |       await p1.getByRole('button', { name: 'Withdraw rematch' }).click();
  123 | 
  124 |       await p2.getByRole('button', { name: 'Opt in to rematch' }).click();
  125 |       await p3.getByRole('button', { name: 'Opt in to rematch' }).click();
  126 |       // Opt-in alone must not enable Start rematch without fresh readiness
> 127 |       await expect(p2.getByRole('button', { name: 'Start rematch' })).toBeDisabled();
      |                                                                       ^ Error: expect(locator).toBeDisabled() failed
  128 |       await p2.getByRole('button', { name: 'Ready' }).click();
  129 |       await p3.getByRole('button', { name: 'Ready' }).click();
  130 | 
  131 |       // Bob is now earliest eligible participant -> Start rematch button becomes enabled for Bob
  132 |       await expect(p2.getByRole('button', { name: 'Start rematch' })).toBeEnabled({ timeout: 5000 });
  133 |       await p2.getByRole('button', { name: 'Start rematch' }).click();
  134 | 
  135 |       // Alice is excluded & returned to Home; Bob and Charlie start Match 2
  136 |       await expect(p1.getByLabel('Nickname')).toBeVisible({ timeout: 5000 });
  137 |       await expect(p2.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 5000 });
  138 |       await expect(p3.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', { timeout: 5000 });
  139 | 
  140 |       await p2.getByRole('button', { name: 'Peek done' }).click();
  141 |       await p3.getByRole('button', { name: 'Peek done' }).click();
  142 |       await expect(p2.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
  143 |       await expect(p2.getByTestId('draw-count')).toHaveText('Deck: 44');
  144 | 
  145 |       // Complete Match 2
  146 |       await p2.getByRole('button', { name: 'Draw' }).click();
  147 |       await p2.getByRole('button', { name: 'Discard drawn' }).click();
  148 |       await p2.getByRole('button', { name: 'Call Kabbo' }).click();
  149 |       await p2.getByRole('button', { name: 'End turn' }).click();
  150 | 
  151 |       await expect(p3.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
  152 |       await p3.getByRole('button', { name: 'Draw' }).click();
  153 |       await p3.getByRole('button', { name: 'Discard drawn' }).click();
  154 |       await p3.getByRole('button', { name: 'End turn' }).click();
  155 | 
  156 |       await expect(p2.getByTestId('results')).toBeVisible({ timeout: 8000 });
  157 |       await expect(p3.getByTestId('results')).toBeVisible({ timeout: 8000 });
  158 |     } catch (err) {
  159 |       testErr = err;
  160 |     } finally {
  161 |       await p1.goto('about:blank').catch(() => {});
  162 |       await p2.goto('about:blank').catch(() => {});
  163 |       await p3.goto('about:blank').catch(() => {});
  164 |       await p1.close().catch(() => {});
  165 |       await p2.close().catch(() => {});
  166 |       await p3.close().catch(() => {});
  167 |       await Promise.race([ctx1.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  168 |       await Promise.race([ctx2.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  169 |       await Promise.race([ctx3.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  170 |     }
  171 |     if (testErr) throw testErr;
  172 |   });
  173 | });
  174 | 
```