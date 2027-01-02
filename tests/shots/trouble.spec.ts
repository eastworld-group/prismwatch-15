import { expect, test } from '@playwright/test';
import { at, listen, open, ready, settled, tap } from './help';

test('Play tries again after the battle could not be downloaded', async ({ page }) => {
  let broken = true, asked = 0;
  await page.route(/assets\/game-.*\.js/, (route) => { asked++; return broken ? route.abort() : route.continue(); });
  await page.goto('./');
  await ready(page);
  await settled(page);
  await tap(page, 'play');
  await expect(page.locator('#notice button')).toContainText('tap here to reload');
  expect(asked).toBeGreaterThan(0);
  broken = false;
  await page.locator('#notice button').tap();
  await ready(page);
  const errors = listen(page);
  await tap(page, 'play');
  await expect(page.locator('#notice')).toHaveCount(0);
  await expect(page.locator('.pm-ui')).toBeHidden();
  expect(errors).toEqual([]);
});

test('A run goes on after Leave, even without room to store it', async ({ page }) => {
  await page.addInitScript(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function set(key: string, value: string) {
      if (/^prismwatch\.run(?:\.v15)?$/.test(key) && value) throw new DOMException('full', 'QuotaExceededError');
      put.call(this, key, value);
    };
  });
  const errors = await open(page, 'test&keep&seed=11');
  await expect.poll(() => page.evaluate(() => window.session.state.tick)).toBeGreaterThan(60);
  await page.evaluate(() => { window.session.actions.leave(); });
  await settled(page);
  await expect(at(page, 'play')).toContainText('Continue');
  const tick = await page.evaluate(() => window.session.state.tick);
  await tap(page, 'play');
  await expect(page.locator('.pm-ui')).toBeHidden();
  expect(await page.evaluate(() => window.session.state.tick)).toBeGreaterThanOrEqual(tick);
  expect(errors).toEqual([]);
});

test('a narrow phone keeps the 4× controls clear and saves on pagehide without session storage', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.addInitScript(() => Object.defineProperty(window, 'sessionStorage', {
    get() { throw new DOMException('Blocked', 'SecurityError'); },
  }));
  const errors = await open(page, 'test&keep&seed=11');
  await page.addStyleTag({ content: ':root { --safe-top: 47px; --safe-bottom: 34px; --safe-left: 12px; --safe-right: 12px; }' });
  await page.evaluate(() => {
    window.dispatchEvent(new Event('resize'));
    window.session.actions.setSpeed(4);
  });
  const speed = page.getByRole('button', { name: 'Speed x4' });
  await expect(speed).toBeVisible();
  const box = (await speed.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(48);
  expect(box.x + box.width).toBeLessThanOrEqual(308);
  expect(box.y + box.height).toBeLessThanOrEqual(606);
  expect((await page.locator('.pw-pause').boundingBox())!.y).toBeGreaterThanOrEqual(47);
  const tick = await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
    return window.session.state.tick;
  });
  await expect(page.locator('.pw-menu')).toBeVisible();
  expect(await page.evaluate(() => window.session.state.tick)).toBe(tick);
  expect(await page.evaluate(() => localStorage.getItem('prismwatch.run') ?? localStorage.getItem('prismwatch.run.v15'))).toContain(`"tick":${tick},`);
  expect(errors).toEqual([]);
});

test('Prismwatch V3 shows the correct counter and free speed on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('./');
  await ready(page);
  await settled(page);
  await expect(page).toHaveTitle(/Prismwatch V3/);
  const title = page.locator('.pm-wordmark:visible');
  await expect(title).toHaveAccessibleName('Prismwatch V3');
  expect(await title.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight < parseFloat(getComputedStyle(el).lineHeight) * 1.5)).toBe(true);
  await tap(page, 'settings');
  await expect(at(page, 'set-Speed-4')).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 'set-Speed-2');
  await page.reload();
  await ready(page);
  await settled(page);
  await tap(page, 'settings');
  await expect(at(page, 'set-Speed-2')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await ready(page);
  await settled(page);
  await tap(page, 'map');
  const hint = page.getByText(/Break it to stop the slam/);
  if (!await hint.isVisible()) await tap(page, 'stage-1');
  await expect(hint).toBeVisible();
  await expect(page.getByText(/Fill the rings/)).toHaveCount(0);
});

for (const legacy of [false, true]) {
  test(`first battle starts at ×4 with a ${legacy ? 'legacy' : 'fresh'} save`, async ({ page }) => {
    if (legacy) {
      const { pack, newSave } = await import('../../src/meta/save');
      await page.addInitScript(value => localStorage.setItem('prismwatch.v6.a', value),
        pack({ ...newSave(), revision: 2, earnSpeed: true }));
    }
    const errors = await open(page);
    await expect(page.getByRole('button', { name: 'Speed x4' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.session.state.aim.speed)).toBe(4);
    expect(errors).toEqual([]);
  });
}
