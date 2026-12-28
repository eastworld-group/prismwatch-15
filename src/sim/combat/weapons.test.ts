import { expect, it } from 'vitest';
import { COMBAT, SWARM, TUNING, WEAPONS } from '../../data';
import { applyEffect } from '../build';
import { addEnemy, arena, hook } from '../core/fixtures';
import { step } from '../core/step';
import { flyProjectiles } from './projectiles';
import { launch } from './launch';
import { fireWeapons } from './weapons';
import { statsOf } from './state';
import { legends } from './legends';
import { damage } from './damage';
import { resolveDeaths } from './deaths';
import { burn } from './ground';

it('empties the launcher one by one, stacks extra launchers and empowers every tenth shot', () => {
  const run = arena('seeker-missiles', 2);
  hook(run, 'extra-missiles', 3);
  hook(run, 'tenth-shot');
  addEnemy(run, 200, 180, 1e6);
  const p = run.state.projectiles, damage: number[] = [];
  fireWeapons(run);
  expect(p.count).toBe(1);
  for (let i = 0; i < 40; i++) {
    for (let j = damage.length; j < p.count; j++) damage.push(p.damage[j]!);
    fireWeapons(run);
  }
  expect(p.count).toBe(10);
  // The tenth is also the giant at the end.
  expect(damage.slice(7)).toEqual([3.5, 3.5, 3.5 * 8 * SWARM.queen.damage]);
});

it('carries fractional cooldown between volleys', () => {
  const run = arena('seeker-missiles');
  run.build.stats['fire-rate'] = 1.18;
  addEnemy(run, 260, 200);
  for (let i = 0; i < 600; i++) {
    run.state.tick = i;
    fireWeapons(run);
  }
  const shots = run.events.filter(e => e.kind === 'fire');
  expect(shots[30]!.tick).toBe(Math.ceil(10 * 66 / 1.18));
});

it('laser stops at the first body, retains half ramp on a switch at rank two and ticks every six frames', () => {
  const run = arena('lance-laser', 2);
  addEnemy(run, 300, 300);
  addEnemy(run, TUNING.gun.x, 450, 500);
  const w = run.state.weapons[0]!;
  for (let i = 0; i < 70; i++) step(run);
  expect(w.targets).toEqual([2]);
  expect(w.end!.y).toBeCloseTo(run.state.enemies.prevY[1]! + 13 + 8);
  expect(run.state.enemies.hp[0]).toBe(100);
  expect(w.ramp).toBeCloseTo(0.5);
  expect(run.events.filter(e => e.kind === 'hit').map(e => e.tick)).toEqual(Array.from({ length: 12 }, (_, i) => i * 6));
  run.removeEnemy(1);
  step(run);
  expect(w.ramp).toBeCloseTo(0.25 + 1 / 140);
});

it('pierces the full line and reserves splitter lenses for other targets', () => {
  const run = arena('lance-laser', 4);
  for (let i = 0; i < 5; i++) addEnemy(run, TUNING.gun.x, 600 - i * 100);
  addEnemy(run, 100, 400);
  addEnemy(run, 450, 300);
  fireWeapons(run);
  const w = run.state.weapons[0]!;
  expect(w.targets).toEqual([1, 2, 3, 4, 5]);
  expect(w.end!.y).toBeCloseTo(0);
  expect(run.state.enemies.hp.slice(0, 5).every(n => n < 100)).toBe(true);
  expect(run.state.enemies.hp[5]).toBe(100);
  hook(run, 'laser-split', 2);
  fireWeapons(run);
  expect(w.targets).toHaveLength(7);
});

it('cuts both sides of a locked shoulder target and retains pierce upgrades', () => {
  const run = arena('shield-pylon');
  run.state.weapons.push({ weapon: 'lance-laser', rank: 4, cooldown: 0, ramp: 0, targets: [], end: null });
  applyEffect(run.build, { kind: 'weapon', weapon: 'lance-laser', add: { pierce: 1 } });
  for (const y of [600, 400, 200]) addEnemy(run, TUNING.gun.x, y);
  const e = run.state.enemies;
  e.lit[1] = 1;
  fireWeapons(run);
  expect(run.state.weapons[1]!.targets).toEqual([2]);
  expect(e.hp[0]).toBeLessThan(e.hp[2]!);
  expect(e.hp[2]).toBeLessThan(100);
});

it('cryo picks targets closest to base, splits, freezes and returns to its normal slow', () => {
  const run = arena('cryo-beam', 2);
  for (const y of [100, 200, 300, 400]) addEnemy(run, 230, y);
  const w = run.state.weapons[0]!;
  fireWeapons(run);
  expect(w.targets).toEqual([4, 3]);
  expect(run.state.enemies.slow[3]).toBe(0.55);
  w.rank = 4;
  step(run);
  expect(w.targets).toEqual([4, 3, 2]);
  for (let i = 1; i < 45; i++) step(run);
  expect(run.state.enemies.y[3]).toBe(400);
  step(run);
  expect(run.state.enemies.slow[3]).toBe(0.4);
  expect(run.state.enemies.y[3]).toBeGreaterThan(400);
});

it('shatters each frozen victim just once, stopping at thawed enemies', () => {
  for (const rank of [3, 4]) {
    const run = arena('cryo-beam', rank);
    for (const x of [100, 170, 240, 310]) addEnemy(run, x, 300, 1);
    run.state.enemies.frozenUntil.fill(30, 0, 2);
    damage(run, 0, 0, 5, true);
    resolveDeaths(run);
    expect(run.state.kills).toBe(rank === 4 ? 3 : 1);
    expect(run.events.filter(e => e.kind === 'splash')).toHaveLength(rank === 4 ? 2 : 0);
  }
});

it('Inferno burns newcomers after the flame moves and expires on time', () => {
  const run = arena('scorch-jet', 4);
  addEnemy(run, 270, 650);
  fireWeapons(run);
  run.removeEnemy(0);
  addEnemy(run, 300, 650);
  run.grid.rebuild();
  for (let tick = 0; tick < 120; tick++) {
    run.state.tick = tick;
    burn(run);
  }
  expect(run.fires.count).toBe(0);
  expect(run.state.enemies.hp[0]).toBeCloseTo(68);
});

it('Thunderstorm stays put, strikes only nearby targets and expires after six pulses', () => {
  const run = arena('arc-coil', 4);
  addEnemy(run, 100, 400);
  fireWeapons(run);
  run.removeEnemy(0);
  addEnemy(run, 120, 360, 500);
  addEnemy(run, 490, 400, 500);
  run.events.length = 0;
  for (let i = 0; i < 240; i++) {
    run.state.tick++;
    legends(run);
  }
  expect(run.events.filter(e => e.kind === 'arc')).toHaveLength(6);
  expect(run.state.enemies.hp[0]).toBeLessThan(500);
  expect(run.state.enemies.hp[1]).toBe(500);
  expect(run.state.marvels).toHaveLength(0);
});

it('bounds simultaneous storms even with ten bolts at once', () => {
  const run = arena('arc-coil', 4);
  for (let i = 0; i < 10; i++) addEnemy(run, 100 + i, 400, 1e6);
  applyEffect(run.build, { kind: 'weapon', weapon: 'arc-coil', add: { count: 9 } });
  fireWeapons(run);
  expect(run.state.marvels).toHaveLength(6);
  for (let i = 0; i < 180; i++) legends(run);
  expect(run.state.marvels).toHaveLength(0);
});

it('seekers of every rank reacquire after swap removal', () => {
  const run = arena('seeker-missiles');
  addEnemy(run, 150, 120);
  addEnemy(run, 240, 130);
  launch(run, 0, 'missile', 0, 5, 1, 170, 710);
  launch(run, 0, 'missile', 0, 5, 2, 170, 710);
  launch(run, 0, 'missile', 1, 5, 1, 170, 710);
  run.removeEnemy(0);
  flyProjectiles(run);
  const p = run.state.projectiles;
  expect(p.count).toBe(3);
  for (let i = 0; i < p.count; i++) {
    expect(p.target[i]).toBe(2);
    expect(p.prevY[i]).toBe(710);
    expect(p.y[i]).toBeLessThan(710);
  }
});

it('shares a volley across tough enemies before reusing a target', () => {
  for (const rank of [3, 4]) {
    const run = arena('seeker-missiles', rank);
    for (let i = 0; i < 3; i++) addEnemy(run, 200, 200 + i, 1e6);
    for (let i = 0; i < 5 * SWARM.every; i++) fireWeapons(run);
    const ids = run.state.projectiles.target.slice(0, 5);
    expect(new Set(ids.slice(0, 3)).size).toBe(rank === 4 ? 3 : 1);
    expect(ids[3]).toBe(ids[0]);
  }
});

it('cluster splashes once and a rank-four burst creates two minis for the next tick only', () => {
  const run = arena('seeker-missiles', 4);
  hook(run, 'cluster-warheads');
  addEnemy(run, 300, 300);
  addEnemy(run, 330, 300);
  addEnemy(run, 360, 300);
  run.grid.rebuild();
  launch(run, 0, 'missile', 0, 10, 4, 300, 300);
  const p = run.state.projectiles;
  p.age[0] = SWARM.coast;
  flyProjectiles(run);
  expect([...run.state.enemies.hp.slice(0, 3)]).toEqual([90, 94, 100]);
  expect(p.count).toBe(2);
  expect([...p.kind.slice(0, 2)]).toEqual([1, 1]);
  flyProjectiles(run);
  expect(p.count).toBe(0);
  expect([...run.state.enemies.hp.slice(0, 3)]).toEqual([86.6, 94, 100]);
});

it('sends one Volt Bomb through the rack and blasts a wide circle without fire', () => {
  const run = arena('siege-rocket', 4), { damage } = WEAPONS.find(w => w.id === 'siege-rocket')!.ranks[3]!.stats as { damage: number };
  const left = 500 - damage;
  for (const x of [0, 160, 290, 420]) addEnemy(run, x, 350, 500);
  run.grid.rebuild();
  fireWeapons(run);
  const p = run.state.projectiles;
  expect(p.count).toBe(1);
  expect(p.target[0]).toBe(3);
  p.target.fill(3);
  p.targetSlot.fill(2);
  p.aimX.fill(290);
  p.x.fill(290);
  p.y.fill(350);
  flyProjectiles(run);
  expect([...run.state.enemies.hp.slice(0, 4)]).toEqual([500, left, left, left]);
  expect(run.events.filter(e => e.kind === 'splash')).toHaveLength(1);
  expect(run.fires.count).toBe(0);
});

it('packs extra rockets into one bomb while rolling rocks keep their own volley', () => {
  const run = arena('siege-rocket', 4);
  applyEffect(run.build, { kind: 'weapon', weapon: 'siege-rocket', add: { count: 1 }, mul: { damage: 0.9 } });
  addEnemy(run, 270, 400);
  fireWeapons(run);
  const p = run.state.projectiles;
  expect(p.count).toBe(1);
  expect(p.damage[0]).toBe(477);
  applyEffect(run.build, { kind: 'weapon', weapon: 'siege-rocket', add: { roll: 90 } });
  expect(statsOf(run, 0)).toMatchObject({ count: 3, damage: 126 * 0.9, burnDps: 42 });
});

it('still leaves burning ground at rocket rank three', () => {
  const run = arena('siege-rocket', 3);
  addEnemy(run, 290, 350, 500);
  run.grid.rebuild();
  launch(run, 0, 'rocket', 0, 126, 3, 290, 350);
  flyProjectiles(run);
  expect(run.fires.count).toBe(1);
  for (let tick = 0; tick < 130; tick++) {
    run.state.tick = tick;
    burn(run);
  }
  expect(run.fires.count).toBe(0);
  expect(run.state.enemies.hp[0]).toBeCloseTo(500 - 126 - 36 * 130 / 60);
});

it('merges overflow into the newest living shot even if that shot moved slots', () => {
  const run = arena('seeker-missiles');
  addEnemy(run, 100, 100);
  const p = run.state.projectiles;
  for (let i = 0; i < TUNING.maxProjectiles; i++) launch(run, 0, 'missile', 0, 5, 1, 150, 710);
  // Keep the highest id at the front to exercise the cap independently of storage order.
  const id = p.id[0]!;
  p.id[0] = p.id[p.count - 1]!;
  p.id[p.count - 1] = id;
  launch(run, 0, 'missile', 0, 7, 1, 150, 710);
  expect(p.count).toBe(TUNING.maxProjectiles);
  expect(p.damage[0]).toBe(12);
});

it('the giant beam of a full Laser set hits everything it covers, wider at every level', () => {
  const reach = [1, 2, 3, 4].map(rank => {
    const run = arena('lance-laser', rank);
    applyEffect(run.build, { kind: 'weapon', weapon: 'lance-laser', add: { wide: COMBAT.giant.wide } });
    for (let x = 0; x <= 130; x += 10) addEnemy(run, TUNING.gun.x + x, 300, 1e6);
    run.state.aim.x = TUNING.gun.x;
    run.state.aim.y = 0;
    fireWeapons(run);
    return run.state.weapons[0]!.targets.length;
  });
  for (let i = 1; i < 4; i++) expect(reach[i]).toBeGreaterThan(reach[i - 1]!);
  // At the last level it covers more than a quarter of the field.
  expect(2 * COMBAT.giant.wide).toBeGreaterThan(540 / 4);
});
