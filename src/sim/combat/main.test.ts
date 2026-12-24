import { expect, it } from 'vitest';
import { PROJECTILE_KINDS } from '../../contracts';
import { TUNING } from '../../data';
import { applyEffect } from '../build';
import { addEnemy, arena } from '../core/fixtures';
import { step } from '../core/step';
import { flyProjectiles } from './projectiles';
import { statsOf } from './state';
import { fireWeapons } from './weapons';

const { gun } = TUNING;

it('trades one strong opening shot for two simultaneous shots', () => {
  for (const rank of [1, 2]) {
    const run = arena('popgun', rank);
    fireWeapons(run);
    const p = run.state.projectiles;
    expect([...p.damage.slice(0, p.count)]).toEqual(rank === 1 ? [20] : [14, 14]);
  }
});

it('sweeps slugs through a grazing dart between endpoints, even at top speed', () => {
  const run = arena('popgun', 4);
  const { enemies: e, projectiles: p } = run.state;
  fireWeapons(run);
  const speed = statsOf(run, 0).speed!;
  expect(p.count).toBe(2);
  expect(PROJECTILE_KINDS[p.kind[0]!]).toBe('slug');
  expect(p.x[1]! - p.x[0]!).toBeCloseTo(9);
  // Both ends of the swept segment are outside the dart's radius.
  addEnemy(run, p.x[0]! - 7, gun.y - speed / 2, 100, 'dart');
  flyProjectiles(run);
  expect(e.hp[0]).toBe(100 - statsOf(run, 0).damage!);
  expect(p.count).toBe(1);
  expect(p.y[0]).toBe(gun.y - speed);
  for (let n = 0; n < Math.ceil(gun.y / speed); n++) flyProjectiles(run);
  expect(p.count).toBe(0);
});

it('hits the first body by contact time and applies slug upgrades down the original line', () => {
  const run = arena('popgun');
  applyEffect(run.build, { kind: 'weapon', weapon: 'popgun', add: { speed: 500, pierce: 1, splash: 34, jumps: 1 } });
  const e = run.state.enemies;
  addEnemy(run, gun.x, 650 - TUNING.slugCarry + 20);
  addEnemy(run, gun.x, 650);
  addEnemy(run, gun.x + 25, 650);
  const far = addEnemy(run, gun.x, 300);
  run.grid.rebuild();
  fireWeapons(run);
  flyProjectiles(run);
  expect(run.events.find(event => event.kind === 'hit')).toMatchObject({ target: e.id[1] });
  expect(e.hp[0]).toBe(e.hp[1]);
  expect(e.hp[2]).toBeLessThan(e.hp[1]!);
  expect(e.hp[far]).toBe(100);
  expect(run.state.projectiles.count).toBe(0);
});

it('holds seekers under an empty sky, then fans them out at the only enemy', () => {
  const run = arena('seeker-missiles');
  const { enemies: e, projectiles: p } = run.state;
  step(run);
  expect(p.count).toBe(0);
  const only = addEnemy(run, gun.x, 300, 1e6);
  for (let i = 0; i < 6; i++) step(run);
  expect(p.count).toBe(3);
  expect(Math.sign(p.vx[0]!)).toBe(-Math.sign(p.vx[1]!));
  expect([...p.target.slice(0, p.count)]).toEqual(Array(p.count).fill(e.id[only]));
});

it('extends an empty beam to the boundary and pierces along aim even on a grazing hit', () => {
  const run = arena('lance-laser');
  const { enemies: e, weapons } = run.state;
  const w = weapons[0]!;
  expect(w.end).toEqual({ x: gun.x, y: 0 });
  applyEffect(run.build, { kind: 'weapon', weapon: w.weapon, add: { pierce: 1 } });
  for (const y of [120, 300, 600]) addEnemy(run, gun.x + (y === 600 ? 20 : 0), y);
  step(run);
  expect(w.targets).toEqual([3, 2]);
  expect(w.end!.y).toBeCloseTo(321);
  expect(e.hp[0]).toBe(100);
  expect(e.hp[1]).toBeLessThan(100);
  run.state.aim.x = 0;
  step(run);
  expect(w.targets).toEqual([]);
  expect(w.end).toEqual({ x: 0, y: 0 });
  expect(w.ramp).toBe(0);
});

it('fires rail lines on empty sky while a side laser picks Locked first, then lowest', () => {
  const run = arena('rail-driver', 4);
  const { weapons, aim } = run.state;
  weapons.push({ weapon: 'lance-laser', rank: 1, cooldown: 0, ramp: 0, targets: [], end: null });
  step(run);
  const arcs = run.events.filter(event => event.kind === 'arc');
  expect(arcs).toHaveLength(2);
  expect(arcs[0]!.to.x).toBe(gun.x);
  expect(arcs[1]!.to.x).not.toBe(gun.x);
  const low = addEnemy(run, 120, 520);
  const high = addEnemy(run, gun.x, 200);
  step(run);
  expect(weapons[1]!.targets).toEqual([run.state.enemies.id[high]]);
  aim.x = 530;
  step(run);
  expect(weapons[1]!.targets).toEqual([run.state.enemies.id[low]]);
  expect(weapons[1]!.end).toBeNull();
});
