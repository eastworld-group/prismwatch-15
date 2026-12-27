import { expect, it } from 'vitest';
import { GUN_AT, TUNING, restingBoss, restingTrait } from '../../data';
import { createBattle } from '../core/battle';
import { addEnemy, arena, config, stub } from '../core/fixtures';
import { send, step } from '../core/step';
import { damage } from './damage';
import { updateAim } from './aim';

const { gun, lock } = TUNING;

it('starts straight up, counts the body margin and clamps hand aim until moved again', () => {
  const run = arena('popgun');
  const { aim, enemies: e } = run.state;
  expect(aim).toMatchObject({ x: gun.x, y: 0 });
  const edge = gun.x + lock.halfWidth * 400 + 13;
  for (const x of [edge, edge + 1]) addEnemy(run, x, gun.y - 400);
  addEnemy(run, gun.x, -1);
  updateAim(run);
  expect([...e.lit.slice(0, 3)]).toEqual([1, 0, 0]);
  run.build.stats['lock-width'] = 2;
  updateAim(run);
  expect(e.lit[1]).toBe(1);
  send(run, { kind: 'aim', tick: 0, seq: 0, x: 130, y: gun.y });
  for (let n = 0; n <= lock.handTicks; n++) step(run);
  expect(aim).toMatchObject({ x: 130, y: gun.y - 60, handUntil: lock.handTicks });
});

it('Auto-aim yields to the hand then turns at a bounded rate with a reduced bonus', () => {
  const run = arena('shield-pylon');
  const { aim, enemies: e } = run.state;
  addEnemy(run, 220, 220, 1000);
  addEnemy(run, 380, 360);
  send(run, { kind: 'auto-aim', enabled: true, tick: 0, seq: 0 });
  send(run, { kind: 'aim', tick: 0, seq: 1, x: 220, y: 300 });
  step(run);
  damage(run, 0, 0, 10, true);
  expect(e.hp[0]).toBeCloseTo(1000 - 10 * (1 + lock.bonus));
  for (let n = 1; n < lock.handTicks; n++) step(run);
  expect(e.lit[0]).toBe(1);
  const ax = aim.x - gun.x, ay = aim.y - gun.y;
  step(run);
  const dx = aim.x - gun.x, dy = aim.y - gun.y;
  expect((ax * dy - ay * dx) / (ax * dx + ay * dy)).toBeCloseTo(lock.autoTurn);
  for (let n = 0; n < 60; n++) step(run);
  damage(run, 0, 1, 10, true);
  expect(e.hp[1]).toBeCloseTo(100 - 10 * (1 + lock.bonus));
});

it('aims by itself at once when automatic aim is switched on after a touch', () => {
  const run = arena('shield-pylon'), { aim } = run.state;
  addEnemy(run, 420, 220, 1000);
  send(run, { kind: 'aim', tick: 0, seq: 0, x: 120, y: 300 });
  step(run);
  send(run, { kind: 'auto-aim', enabled: true, tick: 1, seq: 1 });
  step(run); step(run);
  expect(aim.x).toBeGreaterThan(120);
});

it('ignores skill commands for Rusty and for a weapon without one', () => {
  for (const robot of ['rusty', 'rook'] as const) {
    const run = createBattle({ ...config, robot, gunTier: 0 }, stub);
    send(run, { kind: 'skill', tick: 0, seq: 0 });
    step(run);
    expect(run.state.skill).toBeNull();
    expect(run.skill).toBeNull();
    expect(run.events.some(e => e.kind === 'skill')).toBe(false);
  }
  expect(createBattle({ ...config, gunTier: GUN_AT.skill }, stub).skill?.id).toBe('barrage');
});

it('Auto-aim turns to a low enemy it can reach and leaves one it cannot', () => {
  const run = arena('popgun');
  const { aim, enemies: e } = run.state;
  addEnemy(run, 120, 790, 1000);
  const low = addEnemy(run, 420, 780, 1000);
  aim.auto = true;
  for (let n = 0; n < 100; n++) updateAim(run);
  expect([...e.lit.slice(0, 2)]).toEqual([0, 1]);
  run.removeEnemy(low);
  // Level with the gun and right on it: there is no direction to turn to.
  addEnemy(run, gun.x, gun.y, 1000);
  updateAim(run);
  expect([aim.x, aim.y].every(Number.isFinite)).toBe(true);
  const high = addEnemy(run, 300, 200);
  for (let n = 0; n < 100; n++) updateAim(run);
  expect(e.lit[high]).toBe(1);
});

it('leads a crossing dart far enough for the first slug to hit', () => {
  const run = arena('popgun');
  const { aim, enemies: e, projectiles: p } = run.state;
  const dart = addEnemy(run, gun.x, 260, 100, 'dart');
  e.landingX[dart] = gun.x + 205;
  aim.auto = true;
  run.state.weapons[0]!.cooldown = 12;
  for (let n = 0; n < 12; n++) step(run);
  expect(p.count).toBe(1);
  expect(p.vx[0]).toBeGreaterThan(0);
  const first = p.id[0];
  for (let n = 0; n < 50 && p.id[0] === first && p.count; n++) step(run);
  expect(e.x[dart]).toBeGreaterThan(gun.x + 16);
  expect(e.hp[dart]).toBeLessThan(100);
});

it('prefers an earlier landing, holds through near ties and changes for a clear lead', () => {
  const run = arena('rail-driver');
  const { aim, enemies: e } = run.state;
  aim.auto = true;
  addEnemy(run, 120, 560, 100, 'hulk');
  const fast = addEnemy(run, 400, 400, 100, 'swarmer');
  for (let n = 0; n < 20; n++) updateAim(run);
  expect(aim.x).toBe(e.x[fast]);
  const rival = addEnemy(run, 200, 400, 100, 'swarmer');
  for (let n = 0; n < 30; n++) {
    e.y[rival] = n % 2 ? 409 : 391;
    updateAim(run);
    expect(aim.x).toBe(e.x[fast]);
  }
  e.slow[fast] = 0.5;
  for (let n = 0; n < 20; n++) updateAim(run);
  expect(aim.x).toBe(e.x[rival]);
  e.hp[rival] = 0;
  updateAim(run);
  expect(aim.x).toBeLessThan(200); // The hulk now lands before the slowed swarmer.
});

it('keeps assistance near the requested ray, tracks at rest and releases on a slide', () => {
  const run = arena('shield-pylon');
  const { aim, enemies: e } = run.state;
  addEnemy(run, gun.x + 32, gun.y - 500);
  send(run, { kind: 'aim', tick: 0, seq: 0, x: gun.x, y: 0 });
  step(run);
  expect(aim.x).toBe(gun.x); // Outside the x1 cone.
  send(run, { kind: 'speed', tick: 1, seq: 1, speed: 2 });
  for (let n = 0; n < 5; n++) step(run);
  const followed = aim.x;
  expect(followed).toBeGreaterThan(gun.x);
  e.x[0]! += 5;
  step(run);
  expect(aim.x).toBeGreaterThan(followed);
  send(run, { kind: 'aim', tick: run.state.tick, seq: 2, x: 150, y: 100 });
  step(run);
  expect(aim).toMatchObject({ x: 150, y: 100 });
});

it('extends capture at x4 but cannot drift away from the requested direction', () => {
  const run = arena('shield-pylon');
  const { aim, enemies: e } = run.state;
  const i = addEnemy(run, gun.x + 62, gun.y - 500);
  send(run, { kind: 'speed', speed: 2, tick: 0, seq: 0 });
  send(run, { kind: 'aim', x: gun.x, y: 0, tick: 0, seq: 1 });
  step(run);
  expect(aim.x).toBe(gun.x);
  send(run, { kind: 'speed', speed: 4, tick: 1, seq: 2 });
  for (let n = 0; n < 6; n++) step(run);
  expect(aim.x).toBeGreaterThan(gun.x);
  for (let n = 0; n < 24; n++) {
    e.x[i]!++;
    step(run);
    expect(aim.x - gun.x).toBeLessThan((gun.y - aim.y) * lock.assistWidth[4]);
  }
  expect(aim).toMatchObject({ x: gun.x, y: 0 });
});

it('returns to the hand after a kill, even when another enemy replaces the slot', () => {
  const run = arena('rail-driver');
  const { aim } = run.state;
  addEnemy(run, gun.x + 12, gun.y - 500, 1);
  addEnemy(run, gun.x + 200, gun.y - 500);
  send(run, { kind: 'aim', tick: 0, seq: 0, x: gun.x, y: 100 });
  step(run);
  expect(aim.x).toBeGreaterThan(gun.x);
  expect(run.state.kills).toBe(1);
  step(run);
  expect(aim).toMatchObject({ x: gun.x, y: 100 });
});

it('assists an unfinished boss mark and rescales remaining hand time through a warning', () => {
  const run = arena();
  const { aim } = run.state;
  send(run, { kind: 'speed', tick: 0, seq: 0, speed: 2 });
  send(run, { kind: 'aim', tick: 0, seq: 1, x: gun.x, y: 0 });
  step(run);
  expect(aim.handUntil).toBe(2 * lock.handTicks);
  send(run, { kind: 'speed', tick: 1, seq: 2, speed: 4 });
  step(run);
  expect(aim.handUntil).toBe(1 + (2 * lock.handTicks - 1) * 2);
  const mark = { x: gun.x + 20, y: gun.y - 500, radius: 10, need: 12, lit: 0, gesture: 'tap' as const, path: null, open: true };
  run.state.boss = { boss: 'rivetmaw', mini: false, ...restingBoss(), trait: restingTrait(), id: 1, second: false, stunned: 0,
    attack: { id: 'cannon', rule: 'all', real: 0, tick: 0, warnTicks: 120, marks: [mark] } };
  updateAim(run);
  expect(aim.handUntil).toBe(2 + lock.handTicks - 0.75);
  expect(aim.x).toBeGreaterThan(gun.x);
  expect(mark.lit).toBe(1);
});

it('lets Auto take over soon after a stray tap from revision 25 on, but not from a player who aims by hand', () => {
  for (const [revision25, auto, ticks] of [[true, true, lock.autoHandTicks], [true, false, lock.handTicks], [undefined, true, lock.handTicks]] as const) {
    const run = arena();
    Object.assign(run.state, { config: { ...run.state.config, revision25 } });
    send(run, { kind: 'auto-aim', enabled: auto, tick: 0, seq: 0 });
    send(run, { kind: 'aim', x: 130, y: 240, tick: 0, seq: 1 });
    step(run);
    expect(run.state.aim.handUntil - run.state.tick).toBeGreaterThanOrEqual(ticks - 1);
    expect(run.state.aim.handUntil - run.state.tick).toBeLessThanOrEqual(ticks);
  }
});
