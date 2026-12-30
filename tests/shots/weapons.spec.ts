import { expect, test, type Page } from '@playwright/test';
import type { Save } from '../../src/contracts';
import { STAGES } from '../../src/data';
import { SETS } from '../../src/contracts';
import { setSeen } from '../../src/data/goal';
import { pack, unpack, newSave } from '../../src/meta/save';
import { at, fights, kit, listen, lost, open, outside, over, own, ready, saved, settled, shot, tap, twice, merge } from './help';

/** The newest copy that is really on the device. */
const stored = async (page: Page): Promise<Save> => {
  const copies = await page.evaluate(() => ['prismwatch.v6.a', 'prismwatch.v6.b'].map((key) => localStorage.getItem(key)));
  return copies.map(unpack).filter((s) => s !== null).sort((a, b) => b.revision - a.revision)[0]!;
};

test('after one run a new player chooses a weapon, wears the first weapon and fights with it', async ({ page }, info) => {
  const errors = await open(page);
  await lost(page);
  await expect(page.locator('.pm-results')).toBeVisible();
  await settled(page);
  await tap(page, 'first-gun');
  await expect(page.locator('.pm-choices .pm-first-card')).toHaveCount(3);
  await expect(at(page, 'take')).toBeDisabled();
  await tap(page, 'first-juno-0');
  await expect(at(page, 'first-juno-0')).toHaveAttribute('aria-pressed', 'true');
  expect((await saved(page)).guns).toEqual([]);
  await tap(page, 'take');
  await expect(page.locator('.pm-choices')).toBeHidden();
  expect(await stored(page)).toMatchObject({ runs: 1, guns: ['juno-0'], form: 1, worn: { gun: 'juno-0:1' }, bag: { 'juno-0:1': 1 } });
  await expect(page.locator('.pm-head h1')).toHaveText('Scrap Laser Rusty');
  await page.screenshot(shot(info, 'first-weapon'));
  // The weapon shows itself for a moment. A tap then only closes that.
  await expect(page.locator('.pm-moment')).toBeHidden();
  await settled(page);
  await tap(page, 'play');
  await expect(page.locator('.pm-ui')).toBeHidden({ timeout: 12_000 });
  expect(await page.evaluate(() => window.session.replay().config)).toMatchObject({ robot: 'juno', loadout: ['lance-laser'] });
  await fights(page);
  expect(errors).toEqual([]);
});

for (const [width, height] of [[390, 664], [320, 568]] as const) for (const [tier, name] of [[1, 'Tin'], [2, 'Iron'], [4, 'Golden']] as const) {
  test(`a weapon merge shows ${name} Rusty inside ${width}x${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const errors = await open(page), before = kit('rook', tier);
    const bag = { ...before.bag, [before.worn.gun!]: 3 };
    await own(page, { runs: 40, stagesWon: STAGES.slice(0, 11).map(s => s.id), ...before, bag });
    await settled(page);
    const from = await page.evaluate(() => window.meta.info.form.name);
    await tap(page, 'tab-rusty');
    await tap(page, 'page-items');
    await tap(page, 'slot-gun');
    await tap(page, 'gun-rook-0');
    await expect(page.locator('.pm-recipe .pm-item')).toHaveCount(4);
    expect((await saved(page)).form).toBe(tier);
    await tap(page, 'merge');
    await twice(page, at(page, 'confirm'));
    const scene = page.locator('.pm-moment[data-size=growth]');
    if (tier < 3) {
      // The first small steps pass by themselves, and quickly.
      await expect(scene).toBeHidden({ timeout: 2000 });
      await expect(page.locator('.pm-form-name')).toHaveText(`${name} Rocket Rusty`);
      expect(await stored(page)).toMatchObject({ form: tier + 1, worn: { gun: `rook-0:${tier + 1}` } });
      return;
    }
    await expect(scene).toBeVisible();
    await expect(scene.locator('.pm-incoming .pm-item')).toHaveCount(3);
    await expect(scene.locator('.pm-merged .pm-item')).toHaveAttribute('data-tier', String(tier + 1));
    await expect(scene.locator('.pm-growth strong')).toHaveText([from, `${name} Rocket Rusty`]);
    await expect(scene.locator('h2')).toHaveText(`${name} Rocket Rusty`);
    await expect(scene.locator('.pm-moment-text')).toContainText('to all damage');
    await page.waitForTimeout(1900);
    await page.screenshot(shot(info, `growth-${name}-${width}`));
    expect(await over(page, '.pm-growth .pm-living')).toEqual([0, 0]);
    expect(await over(page, '.pm-moment :is(.pm-growth strong, h2, .pm-moment-text, [data-key=continue])')).toEqual([0, 0, 0, 0, 0]);
    const tops = await scene.evaluate(el => ['.pm-growth strong', 'h2', '.pm-moment-text', '[data-key=continue]']
      .map(s => el.querySelector(s)!.getBoundingClientRect()).map(b => [Math.round(b.top), Math.round(b.bottom)]));
    for (let i = 1; i < tops.length; i++) expect(tops[i]![0]).toBeGreaterThanOrEqual(tops[i - 1]![1]! - 1);
    await tap(page, 'continue');
    await expect(scene).toBeHidden();
    await expect(page.locator('.pm-form-name')).toHaveText(`${name} Rocket Rusty`);
    expect(await stored(page)).toMatchObject({ form: tier + 1, worn: { gun: `rook-0:${tier + 1}` }, counts: { merges: 1 } });
    expect(errors).toEqual([]);
  });
}

test('a special uses both parents once and only after confirmation', async ({ page }, info) => {
  const errors = await open(page), gear = kit('rook', 4);
  await own(page, { runs: 8, ...gear, coins: 1000, bag: { ...gear.bag, 'rook-1:4': 1 } });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'special');
  await expect(at(page, 'fuse-rook')).toBeInViewport({ ratio: 1 });
  const before = await saved(page);
  await tap(page, 'fuse-rook');
  await expect(page.locator('.pm-ask')).toContainText('Uses up both weapons at tier A');
  await page.screenshot(shot(info, 'special-confirm'));
  expect(await outside(page)).toEqual([]);
  await tap(page, 'cancel');
  // It only remembers that he keeps both, so the main button moves on.
  const { revision, seen, ...kept } = await saved(page);
  expect(seen).toContain('kept-rook-4');
  expect(before).toMatchObject({ ...kept, revision: revision - 1 });
  await tap(page, 'fuse-rook');
  await twice(page, at(page, 'confirm'));
  await expect(page.locator('.pm-moment[data-size=special] .pm-incoming .pm-item')).toHaveCount(2);
  await expect(page.locator('.pm-fused .pm-living canvas')).toBeVisible();
  const after = await stored(page);
  expect(after).toMatchObject({ worn: { gun: 'rook-2:4' }, counts: { merges: 1 }, coins: before.coins + 10 }); // The goal "Merge items once" pays 10.
  expect(after.bag['rook-0:4']).toBeUndefined();
  expect(after.bag['rook-1:4']).toBeUndefined();
  await settled(page);
  await page.touchscreen.tap(160, 200);
  await expect(page.locator('.pm-moment')).toBeHidden();
  expect(errors).toEqual([]);
});

test('a higher unmatched parent cannot be spent by mistake', async ({ page }) => {
  await open(page);
  const gear = kit('rook', 5);
  await own(page, { runs: 4, ...gear, bag: { ...gear.bag, 'rook-1:4': 1 } });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'slot-gun');
  await expect(at(page, 'fuse-rook')).toHaveCount(0);
  await expect(page.locator('[data-set=rook] .pm-special-recipe')).toContainText('Rocket S + Boulder A');
  await expect(page.locator('[data-set=rook] .pm-special-recipe')).toContainText('Match their tiers');
});

test('the newest copy wins and a helper from the weapon set can fly', async ({ page }) => {
  const current = { ...newSave(), ...kit('rook', 3), revision: 5, runs: 20, stagesWon: STAGES.slice(0, 11).map(s => s.id), heroes: { rook: 1 }, partner: 'rook', seen: SETS.map(setSeen) } as const;
  await page.addInitScript(([a, b]) => {
    localStorage.setItem('prismwatch.v6.a', a);
    localStorage.setItem('prismwatch.v6.b', b);
  }, [pack({ ...current, revision: 4, partner: null }), pack(current)] as const);
  const errors = listen(page);
  await page.goto('./');
  await ready(page);
  await settled(page);
  await tap(page, 'helper');
  await expect(at(page, 'partner')).toHaveText('Leave at home');
  await tap(page, 'partner');
  expect((await stored(page)).partner).toBeNull();
  await tap(page, 'partner');
  expect((await stored(page)).partner).toBe('rook');
  expect(errors).toEqual([]);
});

/** A save as the version before the six items wrote it. */
const V3 = {
  version: 3, revision: 41, coins: 310, runs: 24, stagesWon: [1, 2, 3], bestWave: { 1: 15, 2: 15, 3: 15, 4: 9 }, losses: { 4: 2 }, bestEndless: 0, stars: { 1: [0, 2], 2: [0], 3: [0] },
  path: 'blade', rusty: 5, paths: { blade: 12, missile: 6 }, forks: { blade: [1] }, sides: { blade: ['seeker-missiles'] },
  weapons: { 'buzz-blade': { level: 6, traits: [0, 1] }, 'seeker-missiles': { level: 2, traits: [] } },
  turrets: { 'cold-lamp': 4 }, pads: ['cold-lamp', null, null, null],
  parts: { barrel: { level: 9, gear: 'thumper:2' }, loader: { level: 7, gear: 'belt-feed:1' }, plating: { level: 8, gear: 'bank-door:3' }, generator: { level: 5, gear: 'boiler:2' }, optics: { level: 4, gear: null }, toolkit: { level: 3, gear: 'weld-kit:1' } },
  gear: { 'thumper:2': 1, 'belt-feed:1': 2, 'bank-door:3': 1, 'boiler:2': 1, 'weld-kit:1': 3 },
  crates: { salvage: 1, prime: 0 }, opened: 12, sinceEpic: 2, milestones: ['1:3'], patrolSince: 0, orders: [{ id: 'kills-150', progress: 10 }], ordersDone: 4,
  achievements: [], counts: { kills: 4000 }, colour: null, ascension: 0, ascensionBest: 0, seen: ['feature-crates'],
  settings: { speed: 2, sound: 0.5, music: 0, track: 'neon', vibration: false, shake: true, flashes: true, effects: 1, textSize: 'normal', leftHanded: false },
};

test('a save from the version before the items opens without errors and can play', async ({ page }, info) => {
  await page.addInitScript((text) => { localStorage.setItem('prismwatch.v2.b', localStorage.getItem('prismwatch.v2.b') ?? text); }, pack(V3 as unknown as Save));
  const errors = listen(page);
  // First as the player opens it, without any help from the test page.
  await page.goto('./');
  await ready(page);
  await expect(at(page, 'play')).toHaveText('Play');
  await expect(at(page, 'map')).toContainText('Stage 4');
  await page.screenshot(shot(info, 'old-save'));
  await expect(page.locator('#notice')).toHaveCount(0);
  await tap(page, 'tab-rusty');
  await tap(page, 'page-items');
  await expect(page.locator('.pm-rack .pm-slot .pm-item')).toHaveCount(5);
  await page.goto('./?test&seed=11');
  await ready(page);
  const save = await saved(page);
  // What was earned is still there: stages, levels, the robot, its weapon and the wall. Weapon levels came back as coins.
  expect(save).toMatchObject({
    version: 6, runs: 24, stagesWon: [1, 2, 3], guns: ['bram-0', 'hive-0', 'nix-0', 'juno-1'], turrets: { 'cold-lamp': 4 }, crates: { salvage: 1 },
    levels: { gun: 9, pack: 7, armour: 8, core: 5, helmet: 4, glove: 3 }, worn: { gun: 'bram-0:4', armour: 'rook-armour:3', helmet: null }, settings: { track: 'neon', music: 0 },
  });
  expect(save.coins).toBeGreaterThan(V3.coins);
  await page.evaluate(() => { window.session.actions.setPaused(true); window.menu.showHome(); });
  await settled(page);
  await tap(page, 'play');
  await expect(page.locator('.pm-ui')).toBeHidden({ timeout: 12_000 });
  expect(await page.evaluate(() => window.session.replay().config)).toMatchObject({ stage: 4, robot: 'bram' });
  await fights(page);
  expect(errors).toEqual([]);
});

test('375 × 667 weapon workshop from first pick to the special recipe', async ({ page }, info) => {
  await page.setViewportSize({ width: 375, height: 667 });
  const errors = await open(page);
  const capture = async (name: string) => {
    expect(await outside(page), name).toEqual([]);
    const cut = await page.locator('.pm-ui :is(button, h2, h3, p, .pm-scroll, .pm-bag, .pm-first-copy, .pm-gun-label, .pm-focus)').evaluateAll(elements =>
      elements.filter(el => (el as HTMLElement).offsetParent && !el.closest('[inert]') && el.scrollWidth > el.clientWidth + 1)
        .map(el => [el.className, el.textContent?.slice(0, 60)]));
    expect(cut, name).toEqual([]);
    await page.screenshot({ ...shot(info, `375x667-${name}`), scale: 'css' });
  };
  await own(page, { runs: 2 });
  await settled(page);
  await tap(page, 'offer');
  await tap(page, 'first-rook-0');
  await expect(at(page, 'take')).toBeInViewport({ ratio: 1 });
  await capture('first-weapon');
  await tap(page, 'take');
  for (const [tier, letter] of [[1, 'D'], [5, 'S']] as const) {
    const gear = kit('rook', tier);
    await own(page, { ...gear, runs: 18, coins: 640, seen: ['gun-rook-0'],
      bag: { ...gear.bag, 'bram-pack:1': 1, 'isla-helmet:2': 1, 'juno-0:2': 1,
        'nix-glove:2': 1, 'hive-core:1': 1, 'rook-0:2': 1, 'rook-1:2': 1 } });
    await settled(page);
    await tap(page, 'tab-rusty');
    await tap(page, 'page-items');
    await expect(page.locator('.pm-form-name')).toHaveText(tier === 1 ? 'Scrap Rocket Rusty' : 'Golden Rocket Rusty');
    await expect(page.locator('.pm-identity p')).toHaveText(/^Power \d/);
    await expect(page.locator('.pm-bag .pm-can-merge')).toHaveCount(3);
    await expect(page.locator('.pm-bag')).toBeInViewport({ ratio: 1 });
    await capture(`items-${letter}`);
  }
  await tap(page, 'item-rook-0:2');
  await expect(page.locator('.pm-focus')).toHaveCount(0);
  await tap(page, 'perks');
  await expect(page.locator('.pm-focus')).toContainText('At B: Blasts are 15% wider');
  await tap(page, 'perks');
  await expect(page.locator('.pm-recipe .pm-item canvas')).toHaveCount(4);
  await expect(page.locator('.pm-combine .pm-warning')).toContainText('last copy');
  await expect(at(page, 'merge')).toBeInViewport({ ratio: 1 });
  await capture('merge');
  await merge(page);
  await expect(page.locator('.pm-moment[data-size=merge] h2')).toHaveText('Tin Rocket');
  await tap(page, 'continue');
  await tap(page, 'slot-gun');
  await expect(at(page, 'gun-rook-1')).toContainText('Find it again in chests.');
  await capture('rack');

  const gear = kit('rook', 4);
  await own(page, { ...gear, bag: { ...gear.bag, 'rook-1:4': 1 }, runs: 8 });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'special');
  await expect(at(page, 'fuse-rook')).toBeInViewport({ ratio: 1 });
  await capture('recipe-ready');
  await own(page, { ...kit('rook', 1), runs: 3, opened: 47, crates: { prime: 1, salvage: 0 }, seen: ['feature-crates'] });
  await settled(page);
  await tap(page, 'tab-rewards');
  await expect(at(page, 'crate-prime')).toContainText('One weapon inside');
  await expect(page.locator('.pm-weapon-odds')).toContainText('35%');
  for (const id of ['salvage', 'prime']) {
    // Usual tiers in one line. Legendary and Mythic have a line of their own.
    const lines = await at(page, `crate-${id}`).locator('.pm-odds').evaluateAll(all => all.map(list =>
      new Set([...list.children].map(el => el.getBoundingClientRect().top)).size));
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every(n => n === 1)).toBe(true);
  }
  await capture('chests');
  await tap(page, 'open-prime');
  await page.locator('.pm-opening .pw-main').tap();
  await expect(page.locator('.pm-opening .pm-foot-row:not(.wait)')).toBeVisible();
  await settled(page);
  const prize = page.locator('.pm-loot > li:last-child');
  await expect(prize).toContainText('Boulder');
  await expect(prize).toContainText('BOSSES');
  await expect(prize.locator('.pm-new')).toHaveText('NEW');
  await capture('box-opening');
  await page.getByRole('button', { name: 'Done', exact: true }).tap();
  await settled(page);
  await tap(page, 'tab-home');
  await tap(page, 'settings');
  await tap(page, 'guide');
  await expect(at(page, 'chapter-items')).toHaveText('Weapons');
  await expect(page.locator('.pm-tier-scale li')).toHaveText(['D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Legendary', 'Mythic']);
  // The page scrolls. Its end can be reached.
  await expect(page.locator('.pm-weapon-guide')).toBeInViewport({ ratio: 0.5 });
  await capture('guide');
  await page.locator('.pm-weapon-guide > :last-child').scrollIntoViewIfNeeded();
  await expect(page.locator('.pm-weapon-guide > :last-child')).toBeInViewport({ ratio: 1 });
  expect(errors).toEqual([]);
});
