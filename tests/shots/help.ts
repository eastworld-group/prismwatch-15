import { expect, type Locator, type Page, type TestInfo } from '@playwright/test';
import { SETS, SLOTS, type GunBuild, type ItemKey, type ItemSlot, type ItemTier, type Menu, type Meta, type RunResult, type Save, type SetId } from '../../src/contracts';
import { SET_DEFS, STAGES, TIER_OPENS, gunId, itemKey } from '../../src/data';
import { GOAL_KEY, setSeen } from '../../src/data/goal';
import type { Session } from '../../src/game/session';
import { toText } from '../../src/meta/save';

declare global { interface Window { session: Session; meta: Meta; menu: Menu } }

const HARMLESS = 'Ignored attempt to cancel a touchcancel event';

/** Collects everything that goes wrong on the page from now on. */
export function listen(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith(HARMLESS)) errors.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
  return errors;
}
/** Waits for the game. The opening film of a new player is skipped, unless a test wants to see it. */
export const ready = async (page: Page, film = false) => {
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true', { timeout: 20_000 });
  const skip = page.locator('.pm-intro:visible [data-key="skip"]');
  if (!film && await skip.count()) { await skip.tap({ force: true }); await expect(page.locator('.pm-intro')).toBeHidden(); }
};
export async function open(page: Page, query = 'test&seed=11'): Promise<string[]> {
  const errors = listen(page);
  await page.goto(`./?${query}`);
  await ready(page);
  return errors;
}
export const shot = (info: TestInfo, name: string) => ({ path: `shots/${info.project.name}-${name}.png` });
export const state = (page: Page) => page.evaluate(() => {
  const s = window.session.state;
  return { phase: s.phase, tick: s.tick, wave: s.wave, hp: s.hp, kills: s.kills, x: s.aim.x, cards: s.cards.length, weapons: s.weapons.length, enemies: s.enemies.count };
});
/** Lets the robot fight until it has hurt or destroyed something. Cards that are offered before are left. */
export const fights = (page: Page) => expect.poll(() => page.evaluate(() => {
  const { state, actions } = window.session, { enemies } = state;
  if (state.phase === 'draft') actions.send({ kind: 'skip' });
  let hurt = state.kills;
  for (let i = 0; i < enemies.count; i++) if (enemies.hp[i]! < enemies.maxHp[i]!) hurt++;
  return hurt;
}), { timeout: 20_000, intervals: [100] }).toBeGreaterThan(0);
export const saved = (page: Page) => page.evaluate(() => window.meta.save);

/** The control with this `data-key` on the layer that can be reached. See docs/BROWSER-KEYS.md. */
export const at = (page: Page, key: string): Locator => page.locator(`.pm-ui [data-key="${key}"]:not([inert], [inert] *):visible`);
/** The menu swallows taps for up to 450 ms after a new layer opens, so none lands on what it was not meant for. */
export const settled = (page: Page) => page.waitForTimeout(500);
/** A new chapter shows its picture before the first battle. */
export const passStory = async (page: Page) => {
  const go = page.locator('.pm-chat:visible [data-key="skip"]');
  if (await go.count()) { await go.tap(); await page.waitForTimeout(100); }
  // Between two worlds the map comes after the talk.
  const map = page.locator('.pm-chat.mapping:visible [data-key="continue"]');
  if (await map.count()) { await map.tap(); await page.waitForTimeout(100); }
};
export const tap = async (page: Page, key: string) => { await at(page, key).tap(); await settled(page); if (key === 'play') await passStory(page); };
/** Two quick taps on the same spot of the screen, whatever lies there the second time. */
export const twice = async (page: Page, target: Locator) => {
  const box = (await target.boundingBox())!, spot = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await page.touchscreen.tap(...spot);
  await page.touchscreen.tap(...spot);
};

/** Presses a merge button, and says yes if the game asks first: it does on the first merge, and when something he wears or a last copy is used up. */
export const merge = async (page: Page, key = 'merge') => {
  await tap(page, key);
  if (await at(page, 'confirm').isVisible()) await tap(page, 'confirm');
};

type Kit = Pick<Save, 'worn' | 'bag' | 'guns' | 'form'>;
/** Six items at one tier. The armour can be from another set. */
export function kit(own: SetId, tier: ItemTier, gear: SetId = own, build: GunBuild = 0): Kit {
  const gun = gunId(own, build);
  const worn = Object.fromEntries(SLOTS.map((slot): [ItemSlot, ItemKey] =>
    [slot, itemKey(slot === 'gun' ? gun : `${slot === 'pack' ? own : gear}-${slot}`, tier)])) as Record<ItemSlot, ItemKey>;
  return { worn, bag: Object.fromEntries(Object.values(worn).map((key) => [key, 1])), guns: [gun], form: tier };
}
export const setDef = (set: SetId) => SET_DEFS.find((d) => d.id === set)!;

/** As many stages as it takes until everything in the bag works. */
function campaign({ bag = {} }: Partial<Save>): Save['stagesWon'] {
  const best = Math.max(0, ...Object.keys(bag).map((key) => Number(key.split(':')[1])));
  return best > 1 ? STAGES.slice(0, TIER_OPENS[Math.min(7, best + 1) - 1]).map((s) => s.id) : [];
}

/** Moves the player to another point in the campaign, then shows home. Stages are won to match the gear, unless the change says which. */
export const own = async (page: Page, change: Partial<Save>) => {
  const save = await saved(page), won = campaign(change);
  if (won.length && !change.stagesWon) change = { ...change, stagesWon: won };
  // A full set is celebrated once, over everything else. These saves have seen that long ago, and have a goal.
  change = { ...change, seen: [...(change.seen ?? save.seen), ...SETS.map(setSeen)], counts: { ...(change.counts ?? save.counts), [GOAL_KEY]: SETS.indexOf((change.worn ?? save.worn).gun?.split('-')[0] as SetId) + 1 } };
  expect(await page.evaluate((text) => {
    window.session.actions.setPaused(true);
    const done = window.meta.importText(text);
    window.menu.showHome();
    return done;
  }, toText({ ...save, ...change }))).toBe(true);
};
/** Any change pays the goals that a made-up save has already reached. Do it first where coins are counted. */
export const paid = (page: Page) => page.evaluate(() => window.meta.act({ kind: 'seen', id: 'paid' }));
/** Pays out a made-up lost run and shows its report. `finds` are shown as its drops, and must be in the bag already. */
export const lost = (page: Page, finds?: readonly ItemKey[]) => page.evaluate((items) => {
  const config = window.meta.runConfig({ stage: 1, endless: false, seed: 5 });
  const result: RunResult = { won: false, wavesCleared: 3, ticks: 5000, level: 3, kills: 60, hp: 0, maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {}, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, coins: 0, config };
  window.session.actions.setPaused(true);
  const rewards = window.meta.finish(result);
  window.menu.showResult(result, items ? { ...rewards, items } : rewards);
}, finds);

/** Everything readable or pressable on the top layer that is cut off at the left or right edge. Lists scroll down, never sideways. */
export const outside = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.pm-ui :is(button, .pw-btn, h1, h2, h3, strong, p, input, textarea)')]
  .filter((el) => el.offsetParent && !el.closest('[inert]'))
  .flatMap((el) => {
    const { left, right, width } = el.getBoundingClientRect();
    return width && (left < -1 || right > innerWidth + 1) ? [`${el.className || el.tagName}: ${el.textContent!.slice(0, 40)} (${Math.round(left)} to ${Math.round(right)})`] : [];
  }));
/** How far each match reaches over any edge of the screen, in pixels. Drawings count part by part, without their glow. */
export const over = (page: Page, selector: string) => page.locator(selector).evaluateAll((all) => all.map((el) => {
  const parts = [...el.querySelectorAll('g[data-part]:not([data-part=glow])')];
  return Math.round(Math.max(0, ...(parts.length ? parts : [el]).map((p) => p.getBoundingClientRect())
    .flatMap((b) => [-b.left, -b.top, b.right - innerWidth, b.bottom - innerHeight])));
}));
