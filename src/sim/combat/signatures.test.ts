import { expect, it } from 'vitest';
import { SETS, type ItemTier, type SetId } from '../../contracts';
import { gunWeapon } from '../../data/items';
import { PATTERN } from '../../data/signatures';
import { createBattle } from '../core/battle';
import { addEnemy, config, stub } from '../core/fixtures';
import { signature } from './signatures';

function rig(robot: SetId, tier: ItemTier, build: 0 | 1 | 2 = 0) {
  const run = createBattle({ ...config, robot, gunTier: tier, gunBuild: build, loadout: [gunWeapon(robot, build)] }, stub);
  for (const x of [270, 310, 350, 370, 395, 415, 425]) addEnemy(run, x, 350, 1e6);
  run.grid.rebuild();
  return run;
}

for (const set of SETS) it(set + ' gains a pattern at SS and a second beat at SSS for every build', () => {
  for (const build of [0, 1, 2] as const) for (const tier of [5, 6, 7, 8, 9] as const) {
    const run = rig(set, tier, build);
    const fire = (tick: number) => {
      run.state.tick = tick;
      run.events.length = 0;
      signature(run);
      const hits = run.events.filter(e => e.kind === 'hit');
      expect(hits.length).toBeLessThanOrEqual(PATTERN.cap);
      return run.events.filter(e => e.kind === 'signature').map(e => e.finish);
    };
    expect(fire(0).includes(false)).toBe(tier >= 6);
    if (tier >= 6) expect(run.state.enemies.hp[0]).toBeLessThan(1e6);
    expect(fire(PATTERN.delay - 1)).toEqual([]);
    expect(fire(PATTERN.delay).includes(true)).toBe(tier >= 7);
    expect(fire(PATTERN.every - 1)).toEqual([]);
    expect(fire(PATTERN.every).includes(false)).toBe(tier >= 6);
  }
});

it('does not spend a volley on an empty field, a jam or a previous wave', () => {
  const run = rig('rook', 7);
  run.bossClock.jamSlot = 0;
  run.bossClock.jamUntil = 10;
  signature(run);
  run.state.tick = 10;
  const { enemies: e } = run.state;
  e.y.fill(-20);
  signature(run);
  expect(run.events).toEqual([]);
  e.y[0] = 300;
  signature(run);
  expect(run.events.some(e => e.kind === 'signature')).toBe(true);
  run.events.length = 0;
  run.state.wave++;
  run.state.tick += PATTERN.delay;
  signature(run);
  expect(run.events).toEqual([]);
});

it('uses the same target once at a double blast intersection and keeps the other effects distinct', () => {
  const rook = rig('rook', 7);
  signature(rook);
  rook.state.tick += PATTERN.delay;
  const e = rook.state.enemies;
  const before = e.hp[0]!, damage = 1e6 - before;
  signature(rook);
  expect(before - e.hp[0]!).toBeCloseTo(damage * PATTERN.seconds[1] / PATTERN.seconds[0]);
  const ice = rig('isla', 6), cosmo = rig('cosmo', 6), bram = rig('bram', 7);
  for (const run of [ice, cosmo, bram]) signature(run);
  expect(ice.state.enemies.frozenUntil[0]).toBe(PATTERN.freeze);
  expect(cosmo.state.enemies.x[1]).toBeLessThan(310);
  bram.state.tick += PATTERN.delay;
  signature(bram);
  expect(bram.state.barrier?.hp).toBe(PATTERN.mend);
});

it('gives each S build its own tracer count and only Mythic fires back', () => {
  for (const build of [0, 1, 2] as const) for (const gunTier of [4, 5, 6, 7, 8, 9] as const) {
    const run = createBattle({ ...config, gunBuild: build, gunTier }, stub);
    for (const x of [230, 270, 310]) addEnemy(run, x, 380, 1e6);
    run.grid.rebuild();
    run.state.tick = PATTERN.markDelay;
    signature(run);
    expect(run.events.filter(e => e.kind === 'tracer' && !e.back)).toHaveLength(gunTier >= 5 ? build + 1 : 0);
    run.state.tick += PATTERN.travel;
    signature(run);
    expect(run.events.filter(e => e.kind === 'tracer' && e.back)).toHaveLength(gunTier === 9 ? build + 1 : 0);
  }
});

it('shortens the next pattern and tracer cooldowns without changing follow-up timing', () => {
  const run = rig('rook', 7);
  run.build.quickCycle = true;
  run.state.tick = PATTERN.markDelay;
  signature(run);
  const c = run.combat.progress.clocks;
  expect(c.echoAt).toBe(PATTERN.markDelay + PATTERN.delay);
  expect(c.patternAt).toBe(PATTERN.markDelay + PATTERN.quickCycle);
  expect(c.markAt).toBe(c.patternAt);
});
