import { expect, it } from 'vitest';
import { ELITE, ENEMIES, TUNING } from '../../data';
import { addEnemy, arena, hook } from '../core/fixtures';
import { step } from '../core/step';
import { damage } from './damage';
import { baseHits, resolveDeaths } from './deaths';

it('subtracts armour per hit, respects the minimum share, and strips armour only under lock', () => {
  const run = arena();
  const e = run.state.enemies;
  addEnemy(run, 100, 100, 100, 'hulk');
  damage(run, 0, 0, 1, false);
  expect(e.hp[0]).toBeCloseTo(100 - TUNING.minHitShare);
  e.elite[0] = 1;
  hook(run, 'armour-break');
  damage(run, 0, 0, 10, false);
  expect(e.hp[0]).toBeCloseTo(99.8 - 10 + 2 * ELITE.armour);
  e.lit[0] = 1;
  damage(run, 0, 0, 10, false);
  expect(e.hp[0]).toBeCloseTo(92.8 - 10 * (1 + TUNING.lock.bonus));
  expect(run.events.at(-1)).toMatchObject({ armoured: false, focused: true });
});

it('combines colour, global damage, manual lock, stacked shatter and last stand before armour', () => {
  const run = arena();
  const e = run.state.enemies;
  addEnemy(run, 300, 300, 1000, 'hulk');
  run.build.stats.damage = 1.15;
  run.build.stats['damage-red'] = 1.3;
  run.build.stats['lock-bonus'] = 1.3;
  hook(run, 'shatter', 2);
  hook(run, 'last-stand');
  run.state.hp = 0.3 * run.state.maxHp;
  damage(run, 0, 0, 10, false);
  expect(run.damage['lance-laser']).toBeCloseTo(10 * 1.15 * 1.3 - 2);
  run.state.hp--;
  e.lit[0] = 1;
  e.slow[0] = 0.5;
  const before = e.hp[0]!;
  damage(run, 0, 0, 10, false);
  expect(before - e.hp[0]!).toBeCloseTo(10 * 1.15 * 1.3 * (1 + TUNING.lock.bonus * 1.3) * 1.7 * 2 - 2);
});

it('executes strictly below threshold and awards energy once for a kill, never for elite contact', () => {
  const run = arena();
  hook(run, 'execute');
  const e = run.state.enemies;
  addEnemy(run, 100, 100);
  addEnemy(run, 200, TUNING.baseLine, 100, 'hulk');
  e.elite[1] = 1;
  e.points[1] = 12;
  damage(run, 0, 0, 85, false);
  expect(e.hp[0]).toBe(15);
  damage(run, 0, 0, 1, false);
  damage(run, 0, 0, 5, false);
  resolveDeaths(run);
  baseHits(run);
  expect(e.count).toBe(0);
  expect(run.damage['lance-laser']).toBe(100);
  expect(run.state.kills).toBe(1);
  expect(run.state.light).toBe(2);
  const hulk = ENEMIES.find(d => d.id === 'hulk')!;
  expect(run.state.hp).toBe(TUNING.baseHp - hulk.contactDamage * ELITE.contactDamage);
});

it('repulses all survivors on first contact, then observes the cooldown', () => {
  const run = arena();
  hook(run, 'repulse');
  const e = run.state.enemies;
  addEnemy(run, 300, TUNING.baseLine);
  addEnemy(run, 180, TUNING.baseLine);
  addEnemy(run, 260, 500);
  baseHits(run);
  expect(e.count).toBe(2);
  const { distance, cooldown } = run.build.hooks.get('repulse')!.params;
  expect(e.y[0]).toBe(500 - distance!);
  expect(e.y[1]).toBe(TUNING.baseLine - distance!);
  e.y[1] = TUNING.baseLine;
  baseHits(run);
  expect(e.y[0]).toBe(500 - distance!);
  run.state.tick = cooldown!;
  addEnemy(run, 100, TUNING.baseLine);
  baseHits(run);
  expect(e.y[0]).toBe(500 - 2 * distance!);
});

it('repairs for each copy at wave end without overhealing or resurrecting', () => {
  const run = arena();
  hook(run, 'repair', 2);
  run.state.hp = run.state.maxHp - 15;
  run.state.waveTick = TUNING.waveTicks - 1;
  step(run);
  expect(run.state.hp).toBe(run.state.maxHp - 7);
  run.state.waveTick = TUNING.waveTicks - 1;
  step(run);
  expect(run.state.hp).toBe(run.state.maxHp);
  run.state.waveTick = TUNING.waveTicks - 1;
  run.state.hp = 1;
  addEnemy(run, 270, TUNING.baseLine);
  step(run);
  expect(run.state.phase).toBe('lost');
});
