import { expect, test, type Page } from '@playwright/test';
import { at, kit, open, outside, own, passStory, settled, shot, tap } from './help';
import { TUNING } from '../../src/data/tuning';
import type { RunResult } from '../../src/contracts';

async function report(page: Page, boss: boolean) {
  await page.evaluate(final => {
    const { meta, menu, session } = window;
    session.actions.setPaused(true);
    const config = meta.runConfig({ stage: 5, endless: false, seed: 27 });
    const result: RunResult = {
      config, won: false, wavesCleared: final ? 14 : 7, ticks: 20000, level: 9, kills: 126, hp: 0, maxHp: 85,
      bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByTurret: {},
      damageByWeapon: { 'siege-rocket': 9000 }, cards: [], fusions: [], elites: 1, bosses: [], blocked: 2, coins: 45,
      steps: { fire: 4, ice: 0, blast: 1, force: 0, shock: 0, swarm: 0, city: 0 },
      bossLeft: final ? .2 : null, hurtBy: { dart: 44 },
    };
    menu.showResult(result, meta.finish(result));
  }, boss);
  await settled(page);
}

test('rematch preserves boss damage and gives campaign weapon medals', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const errors = await open(page);
  await own(page, { ...kit('rook', 2), runs: 8, stagesWon: [1, 2, 3, 4] });
  await report(page, true);
  await expect(page.locator('.pm-earned')).toContainText('Bronze');
  await expect(page.locator('.pm-boss-bar')).toContainText('72%');
  await page.screenshot(shot(info,'boss-rematch'));
  expect(await outside(page)).toEqual([]);
  await page.locator('.pm-ways .pw-side').tap();
  await settled(page);
  await expect(at(page,'play')).toContainText('Boss starts at 72%');
  await page.screenshot(shot(info,'rematch-home'));
  await tap(page,'tab-rusty');
  await tap(page,'page-items');
  await tap(page,'slot-gun');
  await expect(at(page,'gun-rook-0')).toContainText('Win a stage');
  await page.screenshot(shot(info,'medals'));
  expect(await outside(page)).toEqual([]);
  expect(errors).toEqual([]);
});

test('voluntary retry offers the chosen build and lights the wave record', async ({ page }, info) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 360, height: 740 });
  const errors = await open(page);
  await own(page, { ...kit('rook', 2), runs: 8, stagesWon: [1, 2, 3, 4] });
  await report(page, false);
  await tap(page,'repeat-build');
  await expect(at(page,'repeat-build')).toHaveAttribute('aria-pressed','true');
  await page.screenshot(shot(info,'wave-goal'));
  await page.locator('.pm-ways .pw-main').tap();
  await settled(page);
  await passStory(page);
  await page.waitForFunction(() => window.session.state.config.stage === 5);
  expect(await page.evaluate(() => window.session.state.config.wish)).toBe('fire');
  await expect(page.locator('.pw-best')).toHaveText('Best 7');
  await page.evaluate(waveTicks => {
    const s = window.session.state;
    if (s.wave === 1 && s.phase === 'combat') Object.assign(s, { waveTick: waveTicks - 1 });
  }, TUNING.waveTicks);
  await page.waitForFunction(() => window.session.state.draft?.visitor === 'planner');
  await expect(page.locator('[data-card="plan-fire"]')).toBeVisible();
  await settled(page);
  await page.locator('[data-card="plan-fire"]').tap();
  await page.waitForFunction(() => window.session.state.plan === 'fire');
  await page.evaluate(() => {
    const state = window.session.state;
    Object.assign(state, {wave: 9, waveTick: 5});
    state.steps!.fire = 6;
    state.cards.push('burn-rounds');
  });
  await expect(page.locator('.pw-best.lit')).toHaveText('New best 8');
  await expect(page.locator('.pw-unlock.build')).toContainText('Inferno');
  await page.screenshot(shot(info,'new-best'));
  expect(errors).toEqual([]);
});

test('patrol return opens a claim and weapon preview without spending coins', async ({ page }, info) => {
  const errors = await open(page);
  await own(page, { ...kit('rook', 2), levels: { ...(await page.evaluate(() => window.meta.save.levels)), gun: 14 }, runs: 12, stagesWon: [1,2,3,4], coins: 0, patrolSince: Date.now() - 8 * 3600000 });
  await settled(page);
  await expect(at(page,'offer')).toContainText('Patrol');
  await page.screenshot(shot(info,'patrol-home'));
  await tap(page,'offer');
  await expect(page.locator('.pm-funding')).toBeVisible();
  await page.screenshot(shot(info,'patrol-claim'));
  await tap(page,'claim');
  const earned = await page.evaluate(() => window.meta.save.coins);
  expect(earned).toBeGreaterThan(0);
  await tap(page,'patrol-upgrade');
  expect(await page.evaluate(() => window.meta.save.coins)).toEqual(earned);
  expect(await outside(page)).toEqual([]);
  expect(errors).toEqual([]);
});
