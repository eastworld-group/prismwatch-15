import { expect, test, type Page } from '@playwright/test';
import type { RunResult } from '../../src/contracts';
import type { Session } from '../../src/game/session';
import { at, kit, listen, lost, open, outside, over, own, paid, ready, saved, settled, shot, state, tap, twice, passStory } from './help';

const toDraft = async (page: Page) => {
  await page.evaluate(() => { window.session.actions.setSpeed(4); });
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('draft');
};

test('the battle starts at once and the page cannot scroll', async ({ page }, info) => {
  const errors = await open(page);
  await expect.poll(async () => (await state(page)).enemies, { timeout: 8000 }).toBeGreaterThan(0);
  expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
  await page.waitForTimeout(3500);
  await page.screenshot(shot(info, 'battle'));
  expect(errors).toEqual([]);
});

test('the robot fights by itself, and a finger on the sky turns the gun for a moment', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send real touches from a test.');
  const errors = await open(page);
  const box = (await page.locator('#stage').boundingBox())!, cdp = await page.context().newCDPSession(page);
  const at = (fx: number, fy: number) => [{ x: box.x + box.width * fx, y: box.y + box.height * fy }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0.4, 0.6) });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(0.4 + i * 0.08, 0.6) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.evaluate(() => window.session.actions.setSpeed(2));
  // Its first Power Shot comes without any help.
  await expect.poll(() => page.evaluate(() => window.session.state.power.shots), { timeout: 15_000 }).toBeGreaterThan(0);
  await page.screenshot(shot(info, 'power-shot'));
  expect(await page.evaluate(() => window.session.replay().commands.some((c) => c.kind === 'aim'))).toBe(true);
  // The robot goes on by itself: automatic aim was never switched off.
  expect(await page.evaluate(() => window.session.replay().commands.some((c) => c.kind === 'auto-aim' && !c.enabled))).toBe(false);
  expect(errors).toEqual([]);
});

test('the gun fires without being touched', async ({ page }) => {
  await open(page);
  await expect.poll(() => page.evaluate(() => window.session.state.projectiles.count), { timeout: 8000 }).toBeGreaterThan(0);
});

test('a wave ends in a card choice, and a picked card counts', async ({ page, browserName }, info) => {
  const errors = await open(page);
  await toDraft(page);
  await page.waitForTimeout(700);
  await page.screenshot(shot(info, 'cards'));
  const before = await state(page);
  // Every card shows its rendered picture, not the flat stand-in.
  await expect.poll(() => page.locator('.pw-art img').evaluateAll((all) => all.length > 0 && all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  const card = page.locator('.pw-card').first();
  // Playwright's WebKit misplaces the mouse on this Mac. Taps land correctly.
  await (browserName === 'webkit' ? card.tap() : card.click());
  await expect.poll(async () => (await state(page)).cards).toBe(before.cards + 1);
  expect(errors).toEqual([]);
});

test('a finger held through the end of a wave cannot pick a card', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send real touches from a test.');
  await open(page);
  const box = (await page.locator('#stage').boundingBox())!;
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => { window.session.actions.setSpeed(4); });
  await expect.poll(async () => (await state(page)).tick, { timeout: 25_000 }).toBeGreaterThan(1000);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height * 0.45 }] });
  await expect.poll(async () => (await state(page)).phase, { timeout: 25_000 }).toBe('draft');
  await page.waitForTimeout(700);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(200);
  expect(await state(page)).toMatchObject({ phase: 'draft', cards: 0 });
});

const press = (page: Page, name: string | RegExp) => page.getByRole('button', { name }).first().tap();
/** Pays out made-up runs, so the later screens have something to show. Two losses open the rack, then one win for each stage. */
const winStages = (page: Page, count: number) => page.evaluate((n) => {
  const { meta } = window, common = { bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByTurret: {} };
  for (let i = 0; i < 2; i++) {
    const config = meta.runConfig({ stage: 1, endless: false, seed: i });
    meta.finish({ ...common, won: false, wavesCleared: 14, ticks: 9000, level: 5, kills: 90, hp: 0, maxHp: 85, damageByWeapon: {}, fusions: [], cards: [], elites: 1, bosses: [], blocked: 0, coins: 20, config });
  }
  if (!meta.act({ kind: 'first-gun', gun: 'rook-0' })) throw new Error('no weapon after two runs');
  for (let stage = 1; stage <= n; stage++) {
    const config = meta.runConfig({ stage, endless: false, seed: stage });
    const result: RunResult = { ...common, won: true, wavesCleared: 15, ticks: 20000, level: 12, kills: 300, hp: 60, maxHp: 85, damageByWeapon: { 'seeker-missiles': 9000 }, fusions: ['yellow'], cards: ['power'], elites: 2, bosses: ['rivetmaw'], blocked: 3, coins: 45, config };
    meta.finish(result);
    meta.act({ kind: 'merge-all' });
    meta.act({ kind: 'wear-best' });
    meta.act({ kind: 'level-slot', slot: 'gun' });
  }
}, count);

test('losing pays out, upgrades can be bought, and all of it is still there after a reload', async ({ page }, info) => {
  const errors = await open(page, 'seed=11&test');
  await page.evaluate(() => { (window.session.state as { hp: number }).hp = 1; window.session.actions.setSpeed(4); });
  // Nobody shoots back: the first thing that lands ends the run.
  await expect.poll(async () => {
    const s = await state(page);
    if (s.phase === 'draft') await page.evaluate(() => window.session.actions.send({ kind: 'skip' }));
    if (s.phase === 'combat') await page.evaluate(() => { (window.session.state as { hp: number }).hp = 1; });
    return s.phase;
  }, { timeout: 40_000, intervals: [50] }).toBe('lost');
  await expect(page.locator('.pm-results')).toBeVisible({ timeout: 8000 });
  await page.waitForTimeout(3500);
  await page.screenshot(shot(info, 'results'));
  const before = await page.evaluate(() => ({ coins: window.meta.save.coins, power: window.meta.info.power, cost: window.meta.info.slots.gun.cost! }));
  expect(before.coins).toBeGreaterThanOrEqual(before.cost);
  await press(page, 'Home');
  await settled(page);
  await tap(page, 'tab-rusty');
  await page.screenshot(shot(info, 'upgrade'));
  // Bought with a finger, on the sheet of the weapon.
  await tap(page, 'slot-gun');
  await tap(page, 'level-gun');
  await page.goto('./?seed=11');
  await ready(page);
  await expect(at(page, 'play')).toHaveText('Play');
  await page.waitForTimeout(500);
  await page.screenshot(shot(info, 'home'));
  await page.goto('./?test&seed=11');
  await ready(page);
  const after = await saved(page);
  expect([after.runs, after.levels.gun, after.coins]).toEqual([1, 2, before.coins - before.cost]);
  expect(await page.evaluate(() => window.meta.info.power)).toBeGreaterThan(before.power);
  expect(errors).toEqual([]);
});

test('a first visit starts at home with a weak robot and nothing owned', async ({ page }, info) => {
  const errors = listen(page);
  await page.goto('./');
  await ready(page);
  await expect(at(page, 'play')).toHaveText('Play');
  await expect(page.locator('.pm-head h1')).toHaveText('Scrap Rusty');
  await page.waitForTimeout(700);
  await page.screenshot(shot(info, 'first-home'));
  await tap(page, 'tab-rusty');
  await expect(page.locator('.pm-rack .pm-vacant')).toHaveCount(6);
  await expect(page.locator('.pm-bag .pm-tile')).toHaveCount(0);
  // Chests, robots, the wall and missions stay out of the way until they open.
  await expect(at(page, 'tab-rewards')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('every menu opens once the campaign has gone far enough, nothing sticks out of the screen, and a new robot can fight', async ({ page }, info) => {
  test.setTimeout(90_000);
  const errors = await open(page);
  await winStages(page, 6);
  // Robots open after 15 runs.
  await own(page, { runs: 20 });
  const look = async (name: string) => { expect.soft(await outside(page), name).toEqual([]); await page.screenshot(shot(info, `menu-${name}`)); };
  const size = page.viewportSize()!;
  for (const [suffix, view, textSize] of [['', size, 'normal'], ['-small', { width: 320, height: 568 }, 'large']] as const) {
    await page.setViewportSize(view);
    await page.evaluate((text) => { window.meta.act({ kind: 'settings', settings: { textSize: text } }); window.menu.showHome(); }, textSize);
    await settled(page);
    for (const [tab, pages] of [['tab-rewards', ['crates', 'goals']], ['tab-rusty', ['items', 'robots', 'wall']]] as const) {
      await tap(page, tab);
      for (const name of pages) {
        await tap(page, `page-${name}`);
        await expect(page.locator('.pm-frame')).toHaveAttribute('data-place', name);
        await look(name + suffix);
      }
    }
    await tap(page, 'page-items');
    for (const [key, name] of [['slot-gun', 'rack'], ['slot-core', 'item']] as const) {
      await tap(page, key);
      await expect(at(page, 'sheet')).toBeVisible();
      await look(name + suffix);
      await page.locator('.pm-sheet .pm-close').tap();
      await settled(page);
    }
    await tap(page, 'tab-home');
    await look(`home${suffix}`);
    await tap(page, 'map');
    await look(`map${suffix}`);
    await page.locator('.pm-sheet .pm-close').tap();
    await settled(page);
    await tap(page, 'settings');
    await look(`settings${suffix}`);
    await tap(page, 'guide');
    await look(`guide${suffix}`);
    await tap(page, 'done');
    await expect(page.locator('.pm-frame')).toHaveAttribute('data-place', 'home');
  }
  await page.setViewportSize(size);
  await tap(page, 'play');
  await expect.poll(() => page.evaluate(() => window.session.replay().config.robot), { timeout: 12_000 }).toBe('rook');
  await expect.poll(async () => (await state(page)).enemies, { timeout: 12_000 }).toBeGreaterThan(0);
  await page.screenshot(shot(info, 'rook'));
  expect(errors).toEqual([]);
});

test('touching the red marks of a boss builds a combo', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'Only Chromium can send real touches from a test.');
  test.setTimeout(60_000);
  const errors = await open(page);
  // Straight to the boss, who has to last until the test is over.
  await page.evaluate(() => {
    const run = window.session as unknown as { sim: { state: { wave: number; waveTick: number; hp: number; maxHp: number } } };
    Object.assign(run.sim.state, { wave: 15, waveTick: 0, maxHp: 1e6, hp: 1e6 });
  });
  await page.waitForFunction(() => window.session.state.boss, null, { timeout: 20_000 });
  await page.evaluate(() => { const { boss, enemies } = window.session.state; for (let i = 0; i < enemies.count; i++) if (enemies.id[i] === boss!.id) enemies.hp[i]! *= 40; });
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator('#stage > canvas').boundingBox())!, k = box.width / 540;
  let best = 0;
  for (const end = Date.now() + 30_000; Date.now() < end && best < 3;) {
    const now = await page.evaluate(() => {
      const boss = window.session.state.boss;
      const mark = boss?.spots[0] ?? boss?.attack?.marks.find((m) => m.open && m.lit < m.need);
      return { combo: boss?.combo.best ?? 0, at: mark && [mark.x, mark.y] as const };
    });
    best = Math.max(best, now.combo);
    if (!now.at) continue;
    const touchPoints = [{ x: box.x + now.at[0] * k, y: box.y + box.height - (960 - now.at[1]) * k }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await page.screenshot(shot(info, 'combo'));
  expect(best).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});

for (const [stage, boss] of [[1, 'rivetmaw'], [6, 'siege-parliament'], [7, 'shuttlewight'], [10, 'hollow-crown']] as const) test(`a full stage ${stage} run reaches ${boss} and ends`, async ({ page }, info) => {
  test.setTimeout(110_000);
  const errors = await open(page);
  if (stage > 1) {
    await winStages(page, stage - 1);
    await page.evaluate(() => { window.session.actions.setPaused(true); window.menu.showHome(); });
    await press(page, 'Play');
    await settled(page);
    await passStory(page);
    await expect.poll(async () => page.evaluate(() => window.session.replay().config.stage), { timeout: 10_000 }).toBe(stage);
  }
  // A tireless player: takes the first card and cannot lose. Everything before the boss is run through without drawing.
  await page.evaluate(() => {
    const run = window.session as unknown as { state: { phase: string; hp: number; maxHp: number; tick: number; boss: { mini: boolean } | null; draft: { offers: string[] } | null }; stepOnce(): void; actions: Session['actions'] };
    const help = () => {
      const s = run.state;
      if (s.phase === 'draft') run.actions.send({ kind: 'pick', card: s.draft!.offers[0]! });
      else if (s.phase === 'combat') { s.hp = s.maxHp; if (s.tick % 60 === 0) run.actions.send({ kind: 'skill' }); }
    };
    for (let n = 0; n < 60_000 && (!run.state.boss || run.state.boss.mini); n++) { help(); if (run.state.phase === 'combat') run.stepOnce(); }
    window.setInterval(help, 60);
  });
  expect(await page.evaluate(() => window.session.state.boss?.boss)).toBe(boss);
  for (let i = 1; i <= 3; i++) {
    await page.waitForFunction(() => window.session.state.boss?.attack || window.session.state.phase !== 'combat', null, { timeout: 30_000 });
    await page.waitForTimeout(500);
    await page.screenshot(shot(info, `${boss}-${i}`));
    await page.waitForTimeout(1500);
  }
  // Its last bit of health, so the end comes from a real shot. Then the rewards must show.
  await page.evaluate(() => {
    const s = window.session.state, e = s.enemies as { count: number; id: ArrayLike<number>; hp: Float64Array; shield: Float64Array };
    for (let i = 0; i < e.count; i++) if (e.id[i] === s.boss?.id) { e.hp[i] = 1; e.shield[i] = 0; }
    window.session.actions.setSpeed(4);
  });
  // The last boss of a world is followed by its ending and the map, then the results.
  await expect.poll(async () => { await passStory(page); return page.locator('.pm-results').isVisible(); }, { timeout: 60_000 }).toBe(true);
  await page.waitForTimeout(2500);
  await page.screenshot(shot(info, `${boss}-won`));
  expect(await page.evaluate(() => [window.session.state.phase, window.meta.save.stagesWon.at(-1)])).toEqual(['won', stage]);
  expect(errors).toEqual([]);
});

test('once opened it plays without a connection', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright cannot cut the connection for a WebKit service worker.');
  await open(page);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await ready(page);
  await context.setOffline(true);
  await page.reload();
  await ready(page);
  await expect.poll(async () => (await state(page)).enemies, { timeout: 8000 }).toBeGreaterThan(0);
});

test('says so when the browser refuses to store progress', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new Error('refused'); }; });
  await open(page);
  await page.evaluate(() => window.meta.act({ kind: 'seen', id: 'x' }));
  await expect(page.locator('#notice')).toContainText('not saving');
});

test('pictures that fail to load never keep anybody from the battle, and settings made in the menu count', async ({ page }) => {
  await open(page);
  await winStages(page, 2);
  await page.evaluate(() => {
    window.session.actions.setPaused(true);
    window.menu.showHome();
    const copy = window.meta.info.guns.find(g => g.gun === 'hive-0')?.best;
    if (!copy || !window.meta.act({ kind: 'wear', slot: 'gun', item: copy })) throw new Error('no other weapon');
    window.meta.act({ kind: 'settings', settings: { speed: 4 } });
    Image.prototype.decode = () => Promise.reject(new Error('broken'));
  });
  await press(page, 'Play');
  await settled(page);
  await passStory(page);
  // An older drawing stands in for what is missing.
  await expect(page.locator('#notice')).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByRole('button', { name: 'Speed x4' })).toBeVisible();
  expect(await page.evaluate(() => window.session.replay().commands.slice(0, 2).map((c) => c.kind))).toEqual(['speed', 'auto-aim']);
});

test('choosing a weapon and merging in a hurry leaves the menu usable', async ({ page }, info) => {
  const errors = await open(page);
  await own(page, { runs: 3, stagesWon: [1], coins: 5000, bag: { 'rook-core:1': 3 } });
  await settled(page);
  // As fast as nobody can tap: each press before the last one has been drawn.
  const hurry = (keys: string[]) => page.evaluate((all) => {
    const hit = (key: string) => {
      const el = [...document.querySelectorAll<HTMLElement & { onPress?: () => void }>(`.pm-ui [data-key="${key}"]`)].find((b) => b.offsetParent && !b.closest('[inert]'));
      if (!el?.onPress || (el as unknown as HTMLButtonElement).disabled) throw new Error(key);
      el.onPress();
    };
    for (const key of all) hit(key);
  }, keys);
  await hurry(['tab-rusty', 'first-gun', 'first-rook-0', 'take']);
  // The new weapon shows itself before the page takes presses again.
  await expect(page.locator('.pm-moment')).toBeHidden();
  await hurry(['merge-all']);
  await expect(page.locator('.pm-choices')).toBeHidden();
  await settled(page);
  // The very first merge asks.
  await tap(page, 'confirm');
  await tap(page, 'continue');
  await expect(page.locator('.pm-moment')).toBeHidden();
  expect(await saved(page)).toMatchObject({ form: 1, worn: { gun: 'rook-0:1', core: 'rook-core:2' } });
  // Both choices were free.
  expect((await saved(page)).coins).toBeGreaterThanOrEqual(5000);
  await tap(page, 'tab-home');
  await tap(page, 'tab-rusty');
  await expect(page.locator('.pm-frame')).toHaveAttribute('data-place', 'items');
  await page.screenshot(shot(info, 'after-first-weapon'));
  expect(errors).toEqual([]);
});

test('home shows one suggestion, one place and Play, and never scrolls', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page);
  const always = ['settings', 'robot', 'map', 'play', 'tab-rusty', 'tab-home', 'tab-rewards'];
  const cases = [
    ['a first weapon', { runs: 4, coins: 60 }, 'Choose your first weapon'],
    ['a chest', { ...kit('hive', 1), seen: ['gun-hive-0'], crates: { salvage: 1, prime: 0 } }, 'Open a'],
    ['a special weapon', { crates: { salvage: 0, prime: 0 }, ...kit('hive', 5), bag: { ...kit('hive', 5).bag, 'hive-1:5': 1 }, seen: ['gun-hive-0', 'gun-hive-1'] }, 'Merge two weapons into Stormcaller'],
    ['nothing to press', { ...kit('hive', 1), seen: ['gun-hive-0'], coins: 0, crates: { salvage: 0, prime: 0 }, partner: 'rook', heroes: { rook: 1 }, runs: 30 }, null],
  ] as const;
  for (const [name, change, offer] of cases) {
    await own(page, change);
    // Goals this save has reached pay coins at once. Then it is as poor as it should be.
    if (!offer) { await paid(page); await own(page, change); }
    const keys = await page.locator('.pm-frame .pw-btn:visible').evaluateAll((all) => all.map((b) => (b as HTMLElement).dataset['key']));
    expect(keys.sort(), name).toEqual([...always, ...(offer ? ['offer'] : []), ...('partner' in change ? ['helper'] : [])].sort());
    await expect(page.locator('.pm-frame :is(.pm-offer, .pm-goal):visible'), name).toHaveCount(1);
    if (offer) await expect(at(page, 'offer')).toContainText(offer);
    await expect(at(page, 'map')).toContainText('Stage 1');
    await expect(at(page, 'play')).toHaveText('Play');
    for (const [width, height, textSize] of [[375, 548, 'normal'], [390, 664, 'large'], [320, 568, 'large']] as const) {
      await page.setViewportSize({ width, height });
      await page.evaluate((size) => { window.meta.act({ kind: 'settings', settings: { textSize: size } }); window.menu.showHome(); }, textSize);
      // The page slides in when it opens, and counts as taller until it has landed.
      await page.evaluate(() => Promise.all([...document.querySelectorAll('.pm-frame > .pm-scroll > *')].flatMap((el) => el.getAnimations()).map((a) => a.finished)));
      const where = `${name}, ${width}x${height} ${textSize}`;
      expect.soft(await page.locator('.pm-frame > .pm-scroll').evaluate((el) => el.scrollHeight - el.clientHeight), where).toBeLessThanOrEqual(1);
      expect.soft(await outside(page), where).toEqual([]);
    }
  }
});

test('a double tap on the results wears one item', async ({ page }) => {
  await open(page);
  // Two better drops: after the first is worn, the button for the second lies under the same finger.
  const { worn, bag } = kit('rook', 1);
  await own(page, { runs: 3, worn, bag: { ...bag, 'rook-helmet:3': 1, 'rook-armour:3': 1 } });
  await lost(page, ['rook-helmet:3', 'rook-armour:3']);
  await page.waitForTimeout(3500);
  const better = async () => Object.values((await saved(page)).worn).filter((key) => key?.endsWith(':3')).length;
  expect(await better()).toBe(0);
  await twice(page, at(page, 'wear-it'));
  expect(await better()).toBe(1);
  await expect(at(page, 'wear-it')).toBeVisible();
});

test('a double tap merges once', async ({ page }) => {
  await open(page);
  const { worn, bag } = kit('rook', 1);
  await own(page, { runs: 3, stagesWon: [1], worn, bag: { ...bag, 'rook-core:1': 7 } });
  await settled(page);
  await tap(page, 'tab-rusty');
  await tap(page, 'slot-core');
  await twice(page, at(page, 'merge'));
  // The very first merge asks.
  await settled(page);
  await twice(page, at(page, 'confirm'));
  expect((await saved(page)).bag).toMatchObject({ 'rook-core:1': 4, 'rook-core:2': 1 });
  // A small step shows on the item itself, without a screen of its own.
  await expect(at(page, 'slot-core')).toHaveAccessibleName(/tier C/);
});

test('a double tap buys one level', async ({ page }) => {
  await open(page);
  await own(page, { runs: 3, coins: 500, ...kit('rook', 1) });
  await settled(page);
  await tap(page, 'tab-rusty');
  await twice(page, page.locator('.pm-frame [data-key^="raise-"]:not([data-key="raise-all"])'));
  // Every place was at level 1. The second tap may not buy what the first one brought under the finger.
  expect(Object.entries((await saved(page)).levels).filter(([, level]) => level > 1)).toHaveLength(1);
  expect(Object.values((await saved(page)).levels).reduce((sum, n) => sum + n, 0)).toBe(7);
});

test('a double tap buys one chest', async ({ page }) => {
  await open(page);
  await own(page, { runs: 3, coins: 5000, ...kit('rook', 1) });
  await settled(page);
  await tap(page, 'tab-rewards');
  await twice(page, at(page, 'buy-salvage'));
  expect((await saved(page)).crates.salvage).toBe(1);
});

test('results open only the crates of this run, and one at a time is fine', async ({ page }, info) => {
  const errors = await open(page);
  await own(page, { runs: 1, crates: { salvage: 2, prime: 1 } });
  await lost(page);
  await page.waitForTimeout(3500);
  const crates = () => page.evaluate(() => ({ ...window.meta.save.crates })), had = await crates();
  expect(had.salvage).toBeGreaterThan(2);
  const opening = page.locator('.pm-opening'), inside = (name: string) => opening.getByRole('button', { name, exact: true }).tap();
  await page.locator('.pm-found-list').getByRole('button', { name: /^Open / }).tap();
  await page.waitForTimeout(500);
  await page.screenshot(shot(info, 'crate'));
  await inside('Open');
  expect(await opening.locator('.pm-foot-row').evaluate((el: HTMLElement) => el.inert)).toBe(true);
  await page.waitForTimeout(2600);
  await page.screenshot(shot(info, 'loot'));
  await inside('Done');
  await expect(page.locator('.pm-found-list .crates')).toHaveCount(0);
  expect(await crates()).toEqual({ ...had, salvage: 2 });
  await page.waitForTimeout(500);
  await press(page, 'Home');
  await page.waitForTimeout(500);
  await tap(page, 'tab-rewards');
  await tap(page, 'open-salvage');
  await inside('Open');
  await page.waitForTimeout(2600);
  await inside('Done');
  expect((await crates()).salvage).toBe(1);
  expect(errors).toEqual([]);
});

test('the three weapon cards fit, also with large text on a short phone', async ({ page }, info) => {
  await open(page);
  await own(page, { runs: 3, coins: 200 });
  await settled(page);
  const cards = page.locator('.pm-choices .pm-first-card');
  const fits = async () => {
    await expect(cards).toHaveCount(3);
    expect(await cards.evaluateAll((all) => all.map((c) => c.scrollHeight - c.clientHeight <= 1))).toEqual([true, true, true]);
    expect(await outside(page)).toEqual([]);
    expect(await over(page, '.pm-choices .pm-first-card')).toEqual([0, 0, 0]);
  };
  await tap(page, 'offer');
  await page.screenshot(shot(info, 'choice'));
  await fits();
  await page.evaluate(() => { window.meta.act({ kind: 'settings', settings: { textSize: 'large' } }); window.menu.showHome(); });
  await page.setViewportSize({ width: 375, height: 640 });
  await settled(page);
  await tap(page, 'offer');
  await page.screenshot(shot(info, 'choice-large'));
  await fits();
});

test('a run left in the middle goes on after the page was closed', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('./?test&keep&seed=11');
  await ready(page);
  await expect.poll(async () => (await state(page)).tick, { timeout: 20_000 }).toBeGreaterThan(200);
  await page.evaluate(() => window.session.actions.setPaused(true));
  const left = await state(page);
  await page.goto('./?keep');
  await ready(page);
  await page.waitForTimeout(500);
  await page.screenshot(shot(info, 'continue'));
  await press(page, /^Continue/);
  await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.pw-menu')).toContainText(`Wave ${left.wave}`);
  await page.screenshot(shot(info, 'continued'));
  expect(errors).toEqual([]);
});
