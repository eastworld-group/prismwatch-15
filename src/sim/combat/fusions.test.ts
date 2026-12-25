import { expect, it } from 'vitest';
import { TUNING } from '../../data';
import { applyEffect } from '../build';
import { addEnemy, arena, hook } from '../core/fixtures';
import { resolveDeaths } from './deaths';
import { directHit } from './fusions';
import { flyProjectiles } from './projectiles';
import { refreshSlow } from './statuses';

it('yellow explodes once and credits secondary kills without cascading into the next group', () => {
  const run = arena();
  run.state.fusions.push('yellow');
  addEnemy(run, 100, 400);
  addEnemy(run, 150, 400, 100 * TUNING.fusion.yellow.damageShare);
  addEnemy(run, 200, 400);
  run.grid.rebuild();
  directHit(run, 0, 0, 150);
  resolveDeaths(run);
  expect(run.state.kills).toBe(2);
  expect(run.state.enemies.hp[0]).toBe(100);
  expect(run.damage['lance-laser']).toBe(100 + 100 * TUNING.fusion.yellow.damageShare);
  expect(run.events.filter(e => e.kind === 'splash')).toHaveLength(1);
});

it('cyan slows both targets and continues through just the first enemy in line', () => {
  const run = arena();
  run.state.fusions.push('cyan');
  const e = run.state.enemies;
  for (const y of [500, 300, 400, 600]) addEnemy(run, TUNING.gun.x, y);
  addEnemy(run, 150, 480);
  directHit(run, 0, 0, 10);
  expect([...e.hp.slice(0, 5)]).toEqual([90, 100, 94, 100, 100]);
  expect([...e.slow.slice(0, 5)]).toEqual([0.7, 1, 0.7, 1, 1]);
  run.state.tick = TUNING.fusion.cyan.slowTicks;
  refreshSlow(run, 2);
  expect(e.slow[2]).toBe(1);
});

it('magenta jumps twice to distinct neighbours, choosing the lower id at equal distance', () => {
  const run = arena();
  run.state.fusions.push('magenta');
  for (const x of [250, 150, 350, 50]) addEnemy(run, x, 300);
  run.grid.rebuild();
  directHit(run, 0, 0, 20);
  expect([...run.state.enemies.hp.slice(0, 4)]).toEqual([80, 90, 100, 90]);
  expect(run.damage['lance-laser']).toBe(40);
});

it('chains to the edge of its range, skipping a dead neighbour still in the grid', () => {
  const run = arena(), { enemies: e } = run.state;
  run.state.fusions.push('magenta');
  const range = TUNING.fusion.magenta.range;
  for (const x of [50, 55, 50 + range, 51 + 2 * range]) addEnemy(run, x, 300);
  run.grid.rebuild();
  e.hp[1] = 0;
  directHit(run, 0, 0, 20);
  expect([...e.hp.slice(0, 4)]).toEqual([80, 0, 90, 100]);
});

it('lock-blast requires a lit kill and scales with copies and blast radius', () => {
  const run = arena();
  hook(run, 'lock-blast', 2);
  run.build.stats['splash-radius'] = 1.25;
  for (const x of [100, 110, 190]) addEnemy(run, x, 200, 200);
  run.grid.rebuild();
  directHit(run, 0, 0, 200);
  run.state.enemies.lit[1] = 1;
  directHit(run, 0, 1, 200);
  resolveDeaths(run);
  expect(run.state.kills).toBe(3);
  expect(run.events.filter(e => e.kind === 'splash')).toMatchObject([{ x: 110, radius: 87.5 }]);
});

it('the free missile credits its source and cannot generate another free missile or blast', () => {
  const run = arena();
  hook(run, 'free-missile');
  addEnemy(run, 300, 400);
  addEnemy(run, TUNING.racks[0].x, TUNING.racks[0].y, 5);
  addEnemy(run, 210, 710);
  directHit(run, 0, 0, 100);
  resolveDeaths(run);
  expect(run.state.projectiles.count).toBe(1);
  run.state.fusions.push('yellow');
  run.grid.rebuild();
  flyProjectiles(run);
  resolveDeaths(run);
  expect(run.state.kills).toBe(2);
  expect(run.state.projectiles.count).toBe(0);
  expect(run.damage).toEqual({ 'lance-laser': 105 });
  expect(run.events.some(e => e.kind === 'splash')).toBe(false);
});

it('an exploding machine deals its share of health, whatever strengthens Rusty', () => {
  const run = arena();
  run.state.fusions.push('yellow');
  applyEffect(run.build, { kind: 'stat', stat: 'damage', amount: 3 });
  applyEffect(run.build, { kind: 'behaviour', hook: 'last-stand', params: { below: 1.1, multiplier: 2 } });
  addEnemy(run, 100, 400);
  addEnemy(run, 150, 400);
  run.grid.rebuild();
  directHit(run, 0, 0, 1500);
  resolveDeaths(run);
  expect(run.state.enemies.hp[0]).toBeCloseTo(100 - 100 * TUNING.fusion.yellow.damageShare);
});
