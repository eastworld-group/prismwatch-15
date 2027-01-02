import { expect, test } from '@playwright/test';
import { fights, kit, open, own, settled, shot, tap } from './help';

test('mixed Rocket equipment follows the player from Home into battle', async ({ page }, info) => {
  const errors = await open(page);
  const worn = { ...kit('rook', 2).worn, helmet: 'juno-helmet:2', armour: 'nix-armour:2',
    glove: 'isla-glove:2', pack: 'hive-pack:2', core: 'bram-core:2' } as const;
  const bag = Object.fromEntries(Object.values(worn).map(k => [k, 1]));
  await own(page, { ...kit('rook', 2), runs: 30, worn, bag });
  const robot = page.locator('.pm-hero .pm-robot [data-ready=true]');
  await expect(robot).toHaveAttribute('data-look', 'rusty/plain-rook-rocket');
  await settled(page);
  await page.screenshot(shot(info, 'mixed-rocket-home'));
  await tap(page, 'play');
  await expect(page.locator('.pm-ui')).toBeHidden({ timeout: 12_000 });
  await fights(page);
  const config = await page.evaluate(() => window.session.state.config);
  expect(config.robot).toBe('rook');
  expect(config.gunTier).toBe(2);
  await page.screenshot(shot(info, 'mixed-rocket-battle'));
  expect(errors).toEqual([]);
});
