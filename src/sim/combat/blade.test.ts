import { expect, it } from 'vitest';
import { PROJECTILE_KINDS } from '../../contracts';
import { TUNING } from '../../data';
import { addEnemy, arena } from '../core/fixtures';
import { flyProjectiles } from './projectiles';
import { statsOf } from './state';
import { fireWeapons } from './weapons';

const { gun } = TUNING;

it('sweeps the whole line once each way, slows at the tip and returns even after the aim moves', () => {
  const run = arena('buzz-blade');
  const { enemies: e, projectiles: p, aim } = run.state;
  const stats = statsOf(run, 0);
  for (let y = gun.y; y >= 15; y -= 10) addEnemy(run, gun.x, y);
  const outside = addEnemy(run, gun.x + 40, 600);
  fireWeapons(run);
  expect(p.count).toBe(1);
  expect(PROJECTILE_KINDS[p.kind[0]!]).toBe('blade');
  expect(run.state.weapons[0]!.cooldown).toBe(72);
  aim.x = 20;
  const turn = Math.ceil(2 * stats.reach! / stats.speed!);
  let speed = Infinity;
  for (let i = 0; i < turn; i++) {
    flyProjectiles(run);
    expect(p.x[0]).toBe(gun.x);
    expect(-p.vy[0]!).toBeLessThan(speed);
    speed = -p.vy[0]!;
    expect(speed).toBeGreaterThan(0);
  }
  expect(p.y[0]).toBe(gun.y - stats.reach!);
  expect(new Set(e.hp.slice(0, outside))).toEqual(new Set([100 - stats.damage!]));
  for (let i = 0; i < turn; i++) {
    flyProjectiles(run);
    expect(p.vy[0]).toBeGreaterThan(0);
  }
  expect(p.count).toBe(0);
  expect(p.y[0]).toBe(gun.y);
  expect(new Set(e.hp.slice(0, outside))).toEqual(new Set([100 - 2 * stats.damage!]));
  expect(e.hp[outside]).toBe(100);
  expect(run.combat.progress.blades).toEqual({});
});

it('remembers hits by enemy id when slots move, and catches new enemies in the same place', () => {
  const run = arena('buzz-blade', 2);
  const e = run.state.enemies;
  addEnemy(run, 0, 700);
  addEnemy(run, gun.x, 755);
  fireWeapons(run);
  flyProjectiles(run);
  expect(e.slow[1]).toBeLessThan(1);
  const hp = e.hp[1];
  run.removeEnemy(0);
  addEnemy(run, gun.x, 755);
  flyProjectiles(run);
  expect(e.hp[0]).toBe(hp);
  expect(e.hp[1]).toBe(hp);
});

it('Star Blade cuts two off-axis targets then comes home without a third jump', () => {
  const run = arena('buzz-blade', 4);
  const { enemies: e, projectiles: p } = run.state;
  addEnemy(run, gun.x, 610);
  fireWeapons(run);
  expect(p.count).toBe(1);
  addEnemy(run, 150, 160);
  addEnemy(run, 90, 340);
  addEnemy(run, 490, 390);
  for (let tick = 0; tick < 110; tick++) flyProjectiles(run);
  expect([...e.hp.slice(0, 4)]).toEqual([75, 75, 50, 100]);
  expect(p.count).toBe(0);
  expect(p.y[0]).toBe(gun.y);
  expect(run.combat.progress.blades).toEqual({});
});

it('as a side weapon waits for its own target and prefers a lock', () => {
  const run = arena('shield-pylon');
  const { weapons, enemies: e, projectiles: p } = run.state;
  weapons.push({ weapon: 'buzz-blade', rank: 1, cooldown: 0, ramp: 0, targets: [], end: null });
  fireWeapons(run);
  expect(p.count).toBe(0);
  addEnemy(run, gun.x, 600);
  e.lit[addEnemy(run, 130, 440)] = 1;
  fireWeapons(run);
  expect(p.target[0]).toBe(e.id[1]);
  expect(p.vx[0]).toBeLessThan(0);
  for (let i = 0; i < 90; i++) flyProjectiles(run);
  expect(e.hp[0]).toBe(100);
  expect(e.hp[1]).toBeLessThan(100);
  expect(run.damage['buzz-blade']).toBeCloseTo(100 - e.hp[1]!);
});

it('keeps multiple flights independent and throws again after 72 ticks at the base rate', () => {
  const run = arena('buzz-blade');
  addEnemy(run, gun.x, 500);
  for (let tick = 0; tick < 151; tick++) {
    run.state.tick = tick;
    fireWeapons(run);
    if (tick === 72) expect(run.state.projectiles.count).toBe(2);
    flyProjectiles(run);
  }
  expect(run.events.filter(e => e.kind === 'fire').map(e => e.tick)).toEqual([0, 72, 144]);
  expect(run.state.enemies.hp[0]).toBe(100 - 4 * statsOf(run, 0).damage!);
});
