import { expect, test, type Page } from '@playwright/test';
import { at, kit, open, own, ready, settled, shot, state, tap, passStory } from './help';

test('Home works before battle code arrives, with a visible wait on early Play', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CPU throttling needs Chromium.');
  const devtools = await page.context().newCDPSession(page);
  await devtools.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.pm-ui:not([hidden]) [data-key="play"]')) return;
      observer.disconnect();
      requestAnimationFrame(() => performance.mark('home'));
    });
    observer.observe(document, { attributes: true, childList: true, subtree: true });
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/assets\/game-[^/]+\.js$|\/src\/render\/game\/index\.ts/, async route => {
    await gate;
    await route.continue();
  });
  await page.goto('./', { waitUntil: 'domcontentloaded' });
  await ready(page);
  await settled(page);
  const ms = await page.evaluate(() => performance.getEntriesByName('home')[0]!.startTime);
  console.log('Home at 4x CPU slowdown (ms)', ms);
  await at(page, 'play').tap();
  await settled(page);
  await passStory(page);
  await expect(page.getByRole('status').filter({ hasText: 'Preparing the battle' })).toBeVisible();
  release();
  await expect(page.locator('.pw-pause')).toBeVisible({ timeout: 20000 });
});

test('WebGL failure leaves Settings and save export available', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(fn, canvas, args) { return String(args[0]).includes('webgl') ? null : Reflect.apply(fn, canvas, args); },
    });
  });
  await page.goto('./');
  await ready(page);
  await settled(page);
  await tap(page, 'play');
  await expect(page.locator('#notice')).toContainText('graphics');
  await tap(page, 'settings');
  await page.getByRole('button', { name: 'Copy', exact: true }).tap();
  await expect(at(page, 'save-text')).not.toHaveValue('');
});

// Count indexed quads in Phaser's batch. A rendered screen frame has at least one batch.
async function sample(page: Page, name: string, drawing: boolean) {
  const counts = await page.evaluate(async () => {
    const gl = document.querySelector<HTMLCanvasElement>('#stage > canvas')!.getContext('webgl')!;
    const draw = gl.drawElements;
    let quads = 0, frames = 0, last = 0;
    gl.drawElements = function (mode, count, type, offset) {
      quads += count / 6;
      draw.call(this, mode, count, type, offset);
    };
    const start = performance.now();
    await new Promise<void>(resolve => {
      const read = () => {
        if (last !== quads) frames++;
        last = quads;
        if (performance.now() - start < 1000) requestAnimationFrame(read);
        else resolve();
      };
      requestAnimationFrame(read);
    });
    gl.drawElements = draw;
    return { frames, quads };
  });
  console.log(name, counts);
  if (drawing) expect(counts.frames).toBeGreaterThan(0);
  else expect(counts).toEqual({ frames: 0, quads: 0 });
}

for (const [width, height] of [[390, 844], [320, 568]] as const) test(`sleep and return at ${width}x${height}`, async ({ page }, info) => {
  test.setTimeout(80000);
  await page.setViewportSize({ width, height });
  const errors = await open(page, 'test&keep&seed=11');
  const picture = (name: string) => page.screenshot(shot(info, `${width}-${name}`));
  await page.evaluate(() => window.session.actions.setSpeed(4));
  await sample(page, 'battle', true);
  await picture('battle');
  await page.evaluate(() => window.session.actions.setPaused(true));
  await expect(page.locator('.pw-menu')).toBeVisible();
  await sample(page, 'pause', false);
  await picture('pause');
  await page.evaluate(() => window.session.actions.leave());
  await sample(page, 'Home', false);
  await page.getByRole('button', { name: /^Continue/ }).tap();
  await expect(page.locator('.pw-menu')).toBeVisible();
  await page.evaluate(() => window.session.actions.setPaused(false));
  await page.waitForFunction(() => window.session.state.phase === 'draft');
  await sample(page, 'choice', false);
  await page.setViewportSize({ width: height, height: width });
  await settled(page);
  await page.setViewportSize({ width, height });
  await settled(page);
  await picture('choice');
  await page.locator('.pw-card').first().tap();
  await expect.poll(async () => (await state(page)).cards).toBe(2); // Every run starts with one.
  await page.evaluate(() => {
    const { actions } = window.session;
    actions.setPaused(true);
    actions.restart();
    actions.setSpeed(4);
  });
  await sample(page, 'restart', true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.locator('.pw-menu')).toBeVisible();
  await page.evaluate(() => {
    const run = window.session;
    run.actions.setPaused(false);
    const step = () => (run as unknown as { stepOnce(): void }).stepOnce();
    for (let n = 0; n < 60000 && (!run.state.boss || run.state.boss.mini); n++) {
      if (run.state.phase === 'draft') run.actions.send({ kind: 'pick', card: run.state.draft!.offers[0]! });
      else { Object.assign(run.state, { hp: run.state.maxHp }); step(); }
    }
  });
  await page.waitForTimeout(400);
  await picture('boss-warning');
  await page.waitForFunction(() => window.session.state.boss?.attack);
  await page.waitForTimeout(300);
  await picture('warning');
  await page.evaluate(() => { Object.assign(window.session.state, { hp: 0 }); });
  await expect(page.locator('.pm-results')).toBeVisible({ timeout: 10000 });
  await sample(page, 'Results', false);
  await picture('results');
  // After his first battle a new player chooses a weapon. This one is past that.
  await own(page, { runs: 3, ...kit('rook', 1) });
  await settled(page);
  await page.locator('.pm-ui [data-key="play"]').tap();
  await settled(page);
  await passStory(page);
  await expect(page.locator('.pm-ui')).toBeHidden({ timeout: 12_000 });
  await expect(page.locator('.pw-pause')).toBeVisible();
  await sample(page, 'return', true);
  await picture('return');
  expect(errors).toEqual([]);
});
