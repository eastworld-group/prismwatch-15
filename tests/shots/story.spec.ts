import { expect, test } from '@playwright/test';
import { at, listen, own, ready, settled, shot } from './help';

test('a chapter tells its story once, before its first battle, and again on the map', async ({ page }, info) => {
  const errors = listen(page), story = page.locator('.pm-chat'), film = page.locator('.pm-intro');
  await page.goto('./');
  await ready(page, true);
  await expect(film).toContainText('There is a wire above the Last City');
  await expect(at(page, 'continue')).toHaveText('Start', { timeout: 30_000 });
  await at(page, 'continue').tap();
  await expect(story).toContainText('He has never mended a war');
  await expect(story).toContainText('Rook', { timeout: 12_000 });
  await page.screenshot(shot(info, 'story'));
  await expect(at(page, 'continue')).toHaveText('Go', { timeout: 20_000 });
  await at(page, 'skip').tap();
  await expect(page.locator('.pw-pause')).toBeVisible({ timeout: 20_000 });
  await expect(story).toBeHidden();
  await page.reload();
  await ready(page);
  await settled(page);
  await page.locator('.pm-ui [data-key="map"]:visible, .pm-where:visible').first().tap();
  await settled(page);
  await at(page, 'story-0').tap();
  await settled(page);
  await at(page, 'skip').tap();
  await expect(story).toContainText('The Slums');
  await settled(page);
  await at(page, 'skip').tap();
  await expect(story).toBeHidden();
  expect(errors).toEqual([]);
});

test('the first win on the last stage shows the film and the credits before the report', async ({ page }) => {
  await page.goto('./?test&seed=11');
  await ready(page);
  await own(page, { stagesWon: Array.from({ length: 49 }, (_, i) => i + 1) as never });
  await page.evaluate(() => {
    const config = window.meta.runConfig({ stage: 50, endless: false, seed: 5 });
    const result = { won: true, wavesCleared: 15, ticks: 5000, level: 9, kills: 60, hp: 85, maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {}, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, coins: 0, config };
    window.menu.showResult(result, window.meta.finish(result)!);
  });
  for (const line of ['one minute early', 'All the way down', 'So is the lamp', 'Just once', 'Thank you for playing']) {
    await expect(page.locator('.pm-ending')).toContainText(line);
    await settled(page);
    await at(page, 'continue').tap();
  }
  await expect(page.locator('.pm-results')).toContainText('Ascension is open');
});

test('the first win over the last boss of a chapter ends it: he falls, and the map shows the way', async ({ page }, info) => {
  const errors = listen(page), story = page.locator('.pm-chat');
  await page.goto('./?test&seed=11');
  await ready(page);
  await own(page, { stagesWon: [1, 2, 3, 4] as never });
  const win = () => page.evaluate(() => {
    const config = window.meta.runConfig({ stage: 5, endless: false, seed: 5 });
    const result = { won: true, wavesCleared: 15, ticks: 5000, level: 9, kills: 60, hp: 85, maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {}, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, coins: 0, config };
    window.menu.showResult(result, window.meta.finish(result)!);
  });
  await win();
  await expect(story).toContainText('Chapter 1 complete');
  await expect(story).toContainText('The Hail Cabinet rattles once', { timeout: 12_000 });
  await expect(story).toContainText('1 of 10 worlds free', { timeout: 40_000 });
  await expect(story).toContainText('Next: The Town');
  await page.waitForTimeout(3000);
  await page.screenshot(shot(info, 'way'));
  await at(page, 'continue').tap();
  await expect(page.locator('.pm-results')).toBeVisible();
  await win();
  await expect(page.locator('.pm-results')).toBeVisible();
  await expect(story).toBeHidden();
  expect(errors).toEqual([]);
});
