import { test, expect, type BrowserContext, type Page } from '@playwright/test';

async function closeSafely(pages: Page[], contexts: BrowserContext[]): Promise<void> {
  for (const p of pages) {
    await p.goto('about:blank').catch(() => {});
    await p.close().catch(() => {});
  }
  for (const ctx of contexts) {
    await Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
}

function extractActionType(msg: unknown): string | null {
  if (typeof msg !== 'string') return null;
  const actionMatch = /^42\d*\["action",(\{.*\})\]/.exec(msg);
  if (!actionMatch) return null;
  try {
    const payload = JSON.parse(actionMatch[1]!) as { action?: { type?: string }; type?: string };
    if (typeof payload.action?.type === 'string') return payload.action.type;
    if (typeof payload.type === 'string') return payload.type;
  } catch {
    // ignore non-JSON payload
  }
  return null;
}

test.describe('R3 browser fault recovery', () => {
  test('1. clock sync null/exhaustion shows Retry sync, hides private cards, and recovers on retry', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let failClockSync = true;
    const outgoingActions: string[] = [];

    await host.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        const actionType = extractActionType(msg);
        if (actionType) outgoingActions.push(actionType);
        if (failClockSync && typeof msg === 'string') {
          const match = /^42(\d+)\["(clock_sync|resync)"/.exec(msg);
          if (match) {
            // Immediately return null ack to trigger bounded 0.5s/1s/2s backoff -> exhausted
            ws.send(`43${match[1]}[null]`);
            return;
          }
        }
        server.send(msg);
      });
      server.onMessage((msg) => ws.send(msg));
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

      // Force a fresh post-bind sync cycle over the upgraded WebSocket via visibility return
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });

      // Exhaustion occurs after 0.5s + 1s + 2s backoff
      await expect(host.getByRole('button', { name: 'Retry sync' })).toBeVisible({
        timeout: 12_000,
      });
      await expect(host.getByTestId('hud')).toContainText('Clock out of sync');

      // Private inspection must remain hidden AND no INSPECT_INITIAL command may be emitted while clock is uncertain
      const beforeBlockedClick = outgoingActions.length;
      await host.locator('[data-testid$="-0"]').first().click({ force: true });
      await new Promise((r) => setTimeout(r, 150));
      await expect(host.getByTestId('inspection-face')).toHaveCount(0);
      expect(outgoingActions.slice(beforeBlockedClick)).not.toContain('INSPECT_INITIAL');

      // Restore healthy clock_sync and trigger manual retry
      failClockSync = false;
      await host.getByRole('button', { name: 'Retry sync' }).click();
      await expect(host.getByTestId('hud')).toContainText('Connected', { timeout: 10_000 });
      await expect(host.getByRole('button', { name: 'Retry sync' })).toHaveCount(0);

      // Prove interception sees permitted INSPECT_INITIAL after recovery and UI shows inspection
      const beforeRecoveredClick = outgoingActions.length;
      await host.locator('[data-testid$="-0"]').first().click();
      await expect.poll(() => outgoingActions.slice(beforeRecoveredClick), { timeout: 5000 }).toContain(
        'INSPECT_INITIAL',
      );
      await expect(host.getByTestId('inspection-face')).toHaveCount(1);
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('2. socket interruption during active play recovers automatically and stays playable', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let dropOnceSocket: { close: () => Promise<void> } | null = null;

    await guest.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      if (!dropOnceSocket) {
        dropOnceSocket = ws;
      }
      ws.onMessage((msg) => server.send(msg));
      server.onMessage((msg) => ws.send(msg));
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
      await host.getByRole('button', { name: 'Peek done' }).click();
      await guest.getByRole('button', { name: 'Peek done' }).click();
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
      await expect(guest.getByTestId('hud')).toContainText('Connected', { timeout: 8000 });

      // Forcibly close the guest's first WebSocket to simulate a network drop
      await dropOnceSocket!.close();
      await expect(guest.getByTestId('hud')).toContainText('Connected', { timeout: 12_000 });
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING');
      await expect(guest.getByTestId('turn-player')).toContainText('Alice');

      // Verify room remains live and guest can act when host passes turn
      // (auto-pass after 3s post-action timer avoids racing WebKit click detachment)
      await expect(host.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await host.getByRole('button', { name: 'Draw' }).click();
      await host.getByRole('button', { name: 'Discard drawn' }).click();
      await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 10_000 });
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('3. visibility hide unmounts private inspection and expired card never flashes on return', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;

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

      await host.locator('[data-testid$="-0"]').first().click();
      await expect(host.getByTestId('inspection-face')).toHaveCount(1);

      // Hide tab and arm a MutationObserver to catch any flash on return
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(host.getByTestId('inspection-face')).toHaveCount(0);

      await host.evaluate(() => {
        document.body.dataset.inspectionFlashed = 'false';
        new MutationObserver((records) => {
          for (const record of records) {
            for (const node of record.addedNodes) {
              if (
                node instanceof Element &&
                (node.matches('[data-testid=inspection-face]') ||
                  node.querySelector('[data-testid=inspection-face]'))
              ) {
                document.body.dataset.inspectionFlashed = 'true';
              }
            }
          }
        }).observe(document.body, { childList: true, subtree: true });
      });

      // Wait beyond the 3s inspection window while hidden
      await new Promise((r) => setTimeout(r, 3400));

      // Return to visible tab -> must re-sync and never flash expired inspection
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(host.getByTestId('hud')).toContainText('Connected', { timeout: 10_000 });
      await new Promise((r) => setTimeout(r, 300));
      await expect(host.locator('body')).toHaveAttribute('data-inspection-flashed', 'false');
      await expect(host.getByTestId('inspection-face')).toHaveCount(0);
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('4. obsolete late HTTP room-create response does not overwrite newer room', async ({
    browser,
  }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    let testErr: unknown;
    let createCallCount = 0;
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstRoomCode = '';

    await page.route('**/api/rooms', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue();
        return;
      }
      createCallCount++;
      const res = await route.fetch();
      const body = await res.text();
      if (createCallCount === 1) {
        firstRoomCode = (JSON.parse(body) as { roomCode: string }).roomCode;
        await firstGate;
      }
      await route.fulfill({ response: res, body }).catch(() => {});
    });

    try {
      await page.goto('/');
      await page.getByLabel('Nickname').fill('Alice');
      await page.getByRole('button', { name: 'Create room' }).click();

      // Cancel pending first request and immediately start a second one
      await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible({ timeout: 5000 });
      await page.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('button', { name: 'Create room' }).click();

      const secondRoomCode = (await page.getByTestId('room-code').textContent())!.trim();
      expect(secondRoomCode).toBeTruthy();

      // Now release the obsolete first POST response; UI must stay on secondRoomCode
      releaseFirst();
      await new Promise((r) => setTimeout(r, 400));
      await expect(page.getByTestId('room-code')).toHaveText(secondRoomCode);
      if (firstRoomCode) {
        expect(secondRoomCode).not.toBe(firstRoomCode);
      }
    } catch (err) {
      testErr = err;
    } finally {
      releaseFirst();
      await closeSafely([page], [ctx]);
    }
    if (testErr) throw testErr;
  });

  test('5. dropped START_MATCH ack reconciles cleanly via authoritative state broadcast', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let startAckId: string | null = null;
    let ackDropped = false;

    await host.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        if (typeof msg === 'string' && msg.includes('"START_MATCH"')) {
          const match = /^42(\d+)\["action"/.exec(msg);
          if (match) startAckId = match[1]!;
        }
        server.send(msg);
      });
      server.onMessage((msg) => {
        if (startAckId && typeof msg === 'string' && msg.startsWith(`43${startAckId}[`)) {
          ackDropped = true;
          startAckId = null;
          return;
        }
        ws.send(msg);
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

      // Host must still enter INITIAL_PEEK via authoritative broadcast despite dropped ack
      await expect(host.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', {
        timeout: 8000,
      });
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: INITIAL_PEEK', {
        timeout: 8000,
      });
      await expect.poll(() => ackDropped, { timeout: 5000 }).toBe(true);
      await expect(host.getByTestId('hud')).not.toContainText('failed');
      await expect(host.getByTestId('hud')).not.toContainText('STALE_MATCH');
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('6. delayed restoration timeout preserves credential and Retry resumes same seat without duplicate POST', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let blockBind = false;
    let postCountAfterStart = 0;
    let trackingPosts = false;

    await guest.route('**/api/rooms**', async (route) => {
      if (trackingPosts && route.request().method() === 'POST') {
        postCountAfterStart++;
      }
      await route.continue();
    });

    await guest.route('**/socket.io/**', async (route) => {
      if (blockBind) {
        const res = await route.fetch();
        const text = await res.text();
        if (text.includes('"bind"')) {
          // Hold the initial polling bind response past the 10s restore timeout
          await new Promise((r) => setTimeout(r, 12_000));
          await route.abort().catch(() => {});
          return;
        }
        await route.fulfill({ response: res, body: text }).catch(() => {});
        return;
      }
      await route.continue();
    });

    await guest.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => server.send(msg));
      server.onMessage((msg) => {
        if (blockBind && typeof msg === 'string' && /^42\d*\["bind",/.test(msg)) {
          // Drop incoming WS bind event to force the 10s restore timeout
          return;
        }
        ws.send(msg);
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
      await host.getByRole('button', { name: 'Peek done' }).click();
      await guest.getByRole('button', { name: 'Peek done' }).click();
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

      const playerIdBefore = await guest.evaluate((code) => {
        const raw = sessionStorage.getItem(`kabbo:session:${code}`);
        return raw ? (JSON.parse(raw) as { playerId: string }).playerId : null;
      }, roomCode);
      expect(playerIdBefore).toBeTruthy();

      // Reload while blocking session_bind to trigger the 10s restore timeout
      trackingPosts = true;
      blockBind = true;
      await guest.reload();

      const retryBtn = guest.getByTestId('retry-restore-btn');
      await expect(retryBtn).toBeVisible({ timeout: 20_000 });

      // Credential MUST still be preserved in sessionStorage (never log token)
      const playerIdWhileWaiting = await guest.evaluate((code) => {
        const raw = sessionStorage.getItem(`kabbo:session:${code}`);
        return raw ? (JSON.parse(raw) as { playerId: string }).playerId : null;
      }, roomCode);
      expect(playerIdWhileWaiting).toBe(playerIdBefore);

      // Release block and click Retry -> resumes same room, player, and match with 0 duplicate POSTs
      blockBind = false;
      await retryBtn.click();
      await expect(guest.getByTestId('phase-label')).toHaveText('Phase: PLAYING', { timeout: 12_000 });
      await expect(guest.getByTestId('hud')).toContainText(roomCode);
      expect(postCountAfterStart).toBe(0);

      const playerIdAfter = await guest.evaluate((code) => {
        const raw = sessionStorage.getItem(`kabbo:session:${code}`);
        return raw ? (JSON.parse(raw) as { playerId: string }).playerId : null;
      }, roomCode);
      expect(playerIdAfter).toBe(playerIdBefore);
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('7. unsynced private draw blocks keyboard/touch commands and permits discard after recovery', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let failClockSync = false;
    const outgoingActions: string[] = [];

    await host.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        const actionType = extractActionType(msg);
        if (actionType) outgoingActions.push(actionType);
        if (failClockSync && typeof msg === 'string') {
          const match = /^42(\d+)\["(clock_sync|resync)"/.exec(msg);
          if (match) {
            ws.send(`43${match[1]}[null]`);
            return;
          }
        }
        server.send(msg);
      });
      server.onMessage((msg) => ws.send(msg));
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
      await host.getByRole('button', { name: 'Peek done' }).click();
      await guest.getByRole('button', { name: 'Peek done' }).click();
      await expect(host.getByTestId('phase-label')).toHaveText('Phase: PLAYING');

      // Draw a card so host holds a private pending draw
      await expect(host.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 5000 });
      await host.getByRole('button', { name: 'Draw' }).click();
      await expect(host.getByTestId('pending-draw')).toBeVisible();

      // Break clock sync and trigger resync via visibility return
      failClockSync = true;
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await expect(host.getByRole('button', { name: 'Retry sync' })).toBeVisible({ timeout: 12_000 });

      // Private pending draw face and Discard drawn control must remain hidden while unsynced
      await expect(host.getByTestId('pending-draw')).toHaveCount(0);
      await expect(host.getByRole('button', { name: 'Discard drawn' })).toHaveCount(0);

      // Attempt both keyboard and touch input on own slot 0 -> NO EXCHANGE_DRAWN / DISCARD_DRAWN emitted
      const beforeBlocked = outgoingActions.length;
      const slot0 = host.locator('[data-testid$="-0"]').first();
      await slot0.focus().catch(() => {});
      await host.keyboard.press('Enter');
      await host.keyboard.press('Space');
      await slot0.tap({ force: true }).catch(() => {});
      await new Promise((r) => setTimeout(r, 200));
      const blockedSlice = outgoingActions.slice(beforeBlocked);
      expect(blockedSlice).not.toContain('EXCHANGE_DRAWN');
      expect(blockedSlice).not.toContain('DISCARD_DRAWN');

      // Restore healthy clock sync and retry -> pending draw reappears and Discard drawn works
      failClockSync = false;
      await host.getByRole('button', { name: 'Retry sync' }).click();
      await expect(host.getByTestId('hud')).toContainText('Connected', { timeout: 10_000 });
      await expect(host.getByTestId('pending-draw')).toBeVisible();
      await expect(host.getByRole('button', { name: 'Discard drawn' })).toBeEnabled();

      // Prove WS interception sees permitted DISCARD_DRAWN and authoritative turn passes to Bob
      const beforeRecovered = outgoingActions.length;
      await host.getByRole('button', { name: 'Discard drawn' }).click();
      await expect.poll(() => outgoingActions.slice(beforeRecovered), { timeout: 5000 }).toContain(
        'DISCARD_DRAWN',
      );
      await expect(guest.getByRole('button', { name: 'Draw' })).toBeEnabled({ timeout: 10_000 });
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });

  test('8. malformed clock_sync replies exhaust cleanly to Retry sync and recover on valid sample', async ({
    browser,
  }) => {
    const hostCtx = await browser.newContext();
    const guestCtx = await browser.newContext();
    const host = await hostCtx.newPage();
    const guest = await guestCtx.newPage();
    let testErr: unknown;
    let corruptClockSync = true;
    let corruptCount = 0;

    await host.routeWebSocket(/socket\.io/, (ws) => {
      const server = ws.connectToServer();
      ws.onMessage((msg) => {
        if (corruptClockSync && typeof msg === 'string') {
          const match = /^42(\d+)\["(clock_sync|resync)"/.exec(msg);
          if (match) {
            corruptCount++;
            // Alternate invalid payload shapes (missing/null/string serverNowMs)
            const bad =
              corruptCount % 3 === 1
                ? '{}'
                : corruptCount % 3 === 2
                  ? '{"serverNowMs":null}'
                  : '{"serverNowMs":"invalid"}';
            ws.send(`43${match[1]}[${bad}]`);
            return;
          }
        }
        server.send(msg);
      });
      server.onMessage((msg) => ws.send(msg));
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

      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await host.evaluate(() => {
        Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await expect(host.getByRole('button', { name: 'Retry sync' })).toBeVisible({ timeout: 12_000 });
      expect(corruptCount).toBeGreaterThanOrEqual(1);

      corruptClockSync = false;
      await host.getByRole('button', { name: 'Retry sync' }).click();
      await expect(host.getByTestId('hud')).toContainText('Connected', { timeout: 10_000 });
      await expect(host.getByRole('button', { name: 'Retry sync' })).toHaveCount(0);
    } catch (err) {
      testErr = err;
    } finally {
      await closeSafely([host, guest], [hostCtx, guestCtx]);
    }
    if (testErr) throw testErr;
  });
});
