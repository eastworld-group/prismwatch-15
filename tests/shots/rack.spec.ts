import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_SETTINGS, type RunResult } from '../../src/contracts';
import { RACK } from '../../src/meta/guns';
import { at, kit, open, outside, own, ready, saved, settled, tap, twice, merge } from './help';

const base = { runs: 10, coins: 500, form: 1 } as const;
const close = async (page: Page) => { await page.locator('.pm-sheet .pm-close').tap(); await settled(page); };
const picture = async (page: Page, name: string) => {
  await page.screenshot({ path: `shots/v10-rack-${page.viewportSize()!.width}-${name}.png` });
  expect(await outside(page)).toEqual([]);
};

async function win(page: Page) {
  await page.evaluate(() => {
    const config = window.meta.runConfig({ stage: 1, endless: false, seed: 1 });
    const result: RunResult = {
      config, won: true, wavesCleared: 15, ticks: 20000, level: 12, kills: 300, hp: 60, maxHp: 85,
      bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByTurret: {},
      damageByWeapon: { 'seeker-missiles': 9000 }, fusions: [], cards: [], elites: 2, bosses: ['rivetmaw'], blocked: 3, coins: 45,
    };
    window.menu.showResult(result, window.meta.finish(result));
  });
  await expect(page.locator('.pm-results .revealed')).toBeVisible({ timeout: 10_000 });
}

test('preview is free, a missing weapon stays locked and a double tap wears the best copy once', async ({ page }) => {
  const errors = await open(page), gear = kit('rook', 5);
  await own(page, { ...base, ...gear, bag: { ...gear.bag, 'isla-1:2': 1, 'isla-1:4': 1 }, guns: ['rook-0', 'isla-1'], seen: ['gun-rook-0'] });
  await settled(page);
  await expect(at(page, 'offer')).toContainText('Frost Lamp');
  await tap(page, 'tab-rusty');
  await expect(at(page, 'slot-gun').locator('.pm-dot')).toBeVisible();
  await tap(page, 'slot-gun');
  expect((await saved(page)).seen).not.toContain('gun-isla-1');
  await expect(at(page, 'family-isla').locator('.pm-dot')).toBeVisible();
  await expect(at(page, 'gun-rook-0')).toContainText('In use');
  await tap(page, 'gun-rook-1');
  await expect(at(page, 'sheet')).toContainText('Boss of stage 12');
  await expect(at(page, 'wear')).toHaveCount(0);
  await twice(page, at(page, 'back-rack'));
  await settled(page);
  await tap(page, 'family-isla');
  const before = await saved(page);
  expect(before.seen).toContain('gun-isla-1');
  await tap(page, 'gun-isla-1');
  await expect(page.locator('.pm-sheet h2')).toHaveText('Frost Lamp');
  await expect(page.locator('.pm-sheet-head .pm-item')).toHaveAttribute('data-tier', '4');
  await expect(at(page, 'wear')).toHaveText('Wear');
  expect(await saved(page)).toEqual(before);
  await twice(page, at(page, 'wear'));
  await expect(page.locator('.pm-sheet')).toBeHidden();
  await expect(at(page, 'slot-gun')).toHaveAccessibleName(/Frost Lamp/);
  await expect(at(page, 'slot-gun').locator('.pm-dot')).toHaveCount(0);
  expect(await saved(page)).toMatchObject({
    revision: before.revision + 1, coins: before.coins, levels: before.levels, bag: before.bag,
    form: 5, worn: { gun: 'isla-1:4', pack: 'rook-pack:5' },
  });
  await settled(page);
  await tap(page, 'tab-home');
  await expect(page.locator('.pm-offer', { hasText: 'New weapon' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a boss prize appears once, can be tried and stays equipped after reload', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const errors = await open(page);
  await own(page, { ...base, ...kit('rook', 1) });
  await win(page);
  await expect(page.locator('.pm-new-weapon')).toHaveCount(1);
  await expect(page.locator('.pm-new-weapon h2')).toHaveText('Firework Box');
  await expect(page.locator('.pm-new-weapon')).toContainText('Swarm');
  await expect(page.locator('.pm-new-weapon')).toContainText('POWER SHOT');
  await expect(page.locator('.pm-find').filter({ hasText: 'Firework Box' })).toHaveCount(0);
  await expect(at(page, 'use-it')).toHaveText('Try it');
  await expect(at(page, 'use-it')).toBeInViewport({ ratio: 1 });
  if (browserName === 'webkit') await picture(page, 'results');
  await twice(page, at(page, 'use-it'));
  await expect(at(page, 'use-it')).toHaveText('In use');
  await expect(at(page, 'use-it')).toBeDisabled();
  await page.reload();
  await ready(page);
  expect(await saved(page)).toMatchObject({ guns: expect.arrayContaining(['hive-0']), worn: { gun: 'hive-0:1' } });
  expect(await page.evaluate(() => window.meta.info.guns.find(g => g.held)?.gun)).toBe('hive-0');
  expect(errors).toEqual([]);
});

test('a stronger spare leaves the worn weapon available for a hand merge', async ({ page }) => {
  const errors = await open(page), gear = kit('rook', 1);
  await own(page, { ...base, ...gear, bag: { ...gear.bag, 'rook-0:1': 3, 'rook-0:2': 1 } });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'slot-gun');
  await expect(at(page, 'gun-rook-0')).toHaveAccessibleName(/Tier C, Using tier D/);
  await tap(page, 'gun-rook-0');
  await expect(page.locator('.pm-sheet-head .pm-item')).toHaveAttribute('data-tier', '2');
  await expect(at(page, 'wear')).toBeEnabled();
  await tap(page, 'back-rack');
  await tap(page, 'held-copy');
  await expect(page.locator('.pm-sheet-head .pm-item')).toHaveAttribute('data-tier', '1');
  await expect(at(page, 'wear')).toHaveCount(0);
  await merge(page);
  expect(await saved(page)).toMatchObject({ worn: { gun: 'rook-0:2' }, bag: { 'rook-0:2': 2 } });
  expect(errors).toEqual([]);
});

test('each copy keeps its own name, tier and merge after a swap', async ({ page }) => {
  const errors = await open(page), gear = kit('rook', 4);
  await own(page, { ...base, ...gear, bag: { ...gear.bag, 'rook-0:2': 3, 'rook-1:4': 1 }, guns: ['rook-0', 'rook-1', 'isla-1'] });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'slot-gun');
  await tap(page, 'family-isla');
  await expect(at(page, 'gun-isla-1')).toContainText('Find it again in chests.');
  await tap(page, 'family-rook');
  await tap(page, 'gun-rook-1');
  await tap(page, 'wear');
  for (const [tier, name] of [[2, 'Tin Rocket'], [4, 'Boom Rocket']] as const) {
    const key = `item-rook-0:${tier}`;
    await expect(at(page, key)).toHaveAccessibleName(new RegExp(name));
    await tap(page, key);
    await expect(page.locator('.pm-sheet h2')).toHaveText(name);
    await expect(at(page, 'wear')).toHaveText('Wear');
    if (tier === 2) await expect(page.locator('.pm-recipe')).toHaveAccessibleName(/make B Tin Rocket/);
    else await expect(page.locator('.pm-recipe')).toHaveAccessibleName('2 of 3. Weapon · Tier A');
    await close(page);
  }
  await expect(at(page, 'slot-gun')).toHaveAccessibleName(/Boulder Thrower/);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[390, 844], [320, 568]] as const) {
  const settings = { ...DEFAULT_SETTINGS, textSize: width === 320 ? 'large' : 'normal' } as const;
  test(`the rack fits ${width}x${height} with ${settings.textSize} text`, async ({ page, browserName }) => {
    const errors = await open(page);
    await page.setViewportSize({ width, height });
    for (const [count, tier] of [[1, 1], [5, 3], [12, 5], [21, 7]] as const) {
      const guns = (count === 21 ? RACK : RACK.filter(g => !g.endsWith('-2'))).slice(0, count);
      const gear = kit('rook', tier);
      const bag = { ...gear.bag, ...Object.fromEntries(guns.map(g => [`${g}:${tier}`, 1])) };
      await own(page, { ...base, ...gear, settings, guns, bag });
      await settled(page);
      await tap(page, 'tab-rusty');
      await tap(page, 'slot-gun');
      await expect(page.locator('.pm-gun-row')).toHaveCount(1);
      await expect(page.locator('.pm-gun-tile')).toHaveCount(3);
      await expect(page.locator('.pm-attack')).toHaveCount(3);
      await tap(page, 'family-all');
      await expect(page.locator('.pm-gun-row')).toHaveCount(7);
      await expect(page.locator('.pm-gun-tile')).toHaveCount(21);
      await expect(page.locator('.pm-gun-tile:not(.missing)')).toHaveCount(count);
      if (browserName === 'webkit') await picture(page, `${count}-found`);
      const scroll = page.locator('.pm-weapon-sheet .pm-scroll');
      expect(await scroll.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      expect(await page.locator('.pm-weapon-sheet button').evaluateAll(all =>
        all.filter(b => b.clientWidth < 44 || b.clientHeight < 44).map(b => b.outerHTML.slice(0, 80)))).toEqual([]);
      if (count === 5) {
        await tap(page, 'gun-isla-1');
        await expect(at(page, 'sheet')).toContainText('Boss of stage 5');
        await expect(at(page, 'wear')).toHaveCount(0);
        if (browserName === 'webkit') await picture(page, 'missing');
        await tap(page, 'back-rack');
      }
      const gun = guns.at(-1)!;
      await tap(page, `gun-${gun}`);
      await expect(at(page, 'perks')).toHaveAttribute('aria-expanded', 'false');
      await tap(page, 'perks');
      await expect(at(page, 'perks')).toHaveAttribute('aria-expanded', 'true');
      const perks = page.locator('.pm-sheet .pm-perks');
      await perks.scrollIntoViewIfNeeded();
      await expect(perks).toBeInViewport();
      const preview = await page.evaluate(id => window.meta.info.guns.find(g => g.gun === id)!.text, gun);
      await expect(perks.locator('li').first()).toContainText(preview);
      expect(await outside(page)).toEqual([]);
      if (count === 21 && browserName === 'webkit') await picture(page, 'perks');
    }
    expect(errors).toEqual([]);
  });

  test(`map and weapon choices at ${width}x${height}`, async ({ page, browserName }) => {
    const errors = await open(page);
    await page.setViewportSize({ width, height });
    const snap = async (name: string) => { if (browserName === 'webkit') await picture(page, name); };
    await own(page, { runs: 3, settings });
    await settled(page);
    await tap(page, 'offer');
    await expect(at(page, 'first-rook-0')).toContainText('Rocket');
    await expect(at(page, 'first-rook-0')).toContainText('BLAST');
    await snap('pick');
    await tap(page, 'first-rook-0');
    await tap(page, 'take');
    await tap(page, 'map');
    await expect(at(page, 'stage-5')).toContainText('Boss has: Icebox Lamp');
    await snap('map');
    await close(page);
    await win(page);
    await snap('results');
    await page.getByRole('button', { name: 'Home', exact: true }).tap();
    await settled(page);
    await tap(page, 'map');
    await expect(at(page, 'stage-1')).toContainText('Drops Rocket gear');
    await close(page);
    // The chest he has just won comes first. The new weapon waits at its place.
    await expect(at(page, 'offer')).toContainText('Open');
    await tap(page, 'tab-rusty');
    await tap(page, 'slot-gun');
    await tap(page, 'family-hive');
    await expect(at(page, 'gun-hive-0')).toBeInViewport({ ratio: 1 });
    await tap(page, 'gun-hive-0');
    await expect(at(page, 'wear')).toBeEnabled();
    await tap(page, 'wear');
    await expect(at(page, 'slot-gun')).toHaveAccessibleName(/Firework Box/);
    expect(errors).toEqual([]);
  });
}
