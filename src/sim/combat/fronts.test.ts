import { expect, it } from 'vitest';
import { ITEM_TIERS, PROJECTILE_KINDS, type WeaponId } from '../../contracts';
import { COMBAT, ENEMIES, ITEMS, SET_DEFS, TUNING } from '../../data';
import { applyEffect } from '../build';
import { addEnemy, arena } from '../core/fixtures';
import { startBoss } from '../foes/boss';
import { gripOn } from '../foes/fall';
import { damage } from './damage';
import { lift } from './fronts';
import { flyProjectiles } from './projectiles';
import { statsOf } from './state';
import { fireWeapons } from './weapons';

const { gun } = TUNING, cosmo = SET_DEFS.find(s => s.id === 'cosmo')!;

function shoot(weapon: WeaponId, tier = 7, foes: readonly (readonly [number, number])[] = [[gun.x, 500], [gun.x, 400], [gun.x + 25, 300]]) {
  const run = arena(weapon);
  applyEffect(run.build, cosmo.builds[weapon === 'ray-gun' ? 0 : 1].steps[tier - 1]!.effect);
  for (const [x, y] of foes) addEnemy(run, x, y, 1e6);
  run.state.aim.x = gun.x;
  run.state.aim.y = 0;
  run.grid.rebuild();
  fireWeapons(run);
  return run;
}

it.each([['ray-gun', 'ring', COMBAT.ringDelay], ['sonic-horn', 'wave', COMBAT.waveDelay]] as const)('%s sends its fronts one after the other, more with each tier', (weapon, kind, delay) => {
  let before = 0;
  for (const tier of [1, 4, 6, 7, 8, 9]) {
    const { projectiles: p } = shoot(weapon, tier).state;
    expect(p.count).toBeGreaterThanOrEqual(before);
    before = p.count;
    for (let i = 0; i < p.count; i++) {
      expect(PROJECTILE_KINDS[p.kind[i]!]).toBe(kind);
      expect(p.age[i]).toBe(i * delay);
    }
  }
  expect(before).toBeGreaterThan(4);
});

it.each(['ray-gun', 'sonic-horn'] as const)('%s grows on its way, passes through and hits each machine once', weapon => {
  const run = shoot(weapon, 1), { enemies: e, projectiles: p } = run.state, sizes: number[] = [];
  let hits = 0;
  while (p.count) {
    const hp = Array.from(e.hp.subarray(0, 3));
    run.grid.rebuild();
    flyProjectiles(run);
    if (p.count) sizes.push(p.size[0]!);
    for (let i = 0; i < 3; i++) if (e.hp[i]! < hp[i]!) hits++;
  }
  expect(hits).toBe(3);
  expect(sizes.at(-1)).toBeGreaterThan(sizes[0]! * 1.5);
});

it('pushes machines back with sound, less each time, and never a boss', () => {
  const run = shoot('sonic-horn', 1, [[gun.x, 500]]), { enemies: e, projectiles: p } = run.state;
  while (p.count) { run.grid.rebuild(); flyProjectiles(run); }
  const pushed = 500 - e.y[0]!;
  expect(pushed).toBeGreaterThan(0);
  expect(e.held[0]).toBeCloseTo(pushed);
  e.held[0] = 2000;
  expect(gripOn(run, 0)).toBeLessThan(1);
  const boss = arena('sonic-horn');
  startBoss(boss);
  const y = boss.state.enemies.y[0]!;
  lift(boss, 0, 100);
  expect(boss.state.enemies.y[0]).toBe(y);
});

it('shakes armour loose', () => {
  const run = shoot('sonic-horn', 7, [[gun.x, 500]]), { enemies: e, projectiles: p } = run.state;
  e.kind[0] = ENEMIES.findIndex(d => d.id === 'hulk');
  const hit = () => { const hp = e.hp[0]!; damage(run, 0, 0, 100, false); return hp - e.hp[0]!; };
  const before = hit();
  while (p.count) { run.grid.rebuild(); flyProjectiles(run); }
  expect(e.shaken[0]).toBeGreaterThan(0);
  expect(hit()).toBeGreaterThan(before);
});

it('fires rings and waves together in Big Bang', () => {
  const run = arena('ray-gun');
  applyEffect(run.build, cosmo.builds[2].steps[8].effect);
  expect(statsOf(run, 0).count).toBeGreaterThan(5);
  expect(cosmo.builds[2].steps[8].text).toMatch(/ringed planets.*sound waves/);
});

it('tells on the item how wide a ring and a wave really are at the top', () => {
  for (const [weapon, build] of [['ray-gun', 0], ['sonic-horn', 1]] as const) for (const tier of ITEM_TIERS) {
    const item = ITEMS.find(d => d.kind === `cosmo-${build}`)!, run = shoot(weapon, tier, []), { projectiles: p } = run.state;
    applyEffect(run.build, item.focus.effect[tier - 1]!);
    const id = p.id[0]!;
    let wide = 0;
    while (p.count && p.id[0] === id && p.y[0]! > 0) { flyProjectiles(run); wide = 2 * p.size[0]!; }
    const said = Number(/(\d+) wide/.exec(cosmo.builds[build].steps[tier - 1]!.text)![1]);
    expect(Math.abs(said - wide) / wide, `${weapon} ${tier}: ${said} and ${wide}`).toBeLessThan(0.03);
  }
});
