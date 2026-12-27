import { expect, it } from 'vitest';
import { PROJECTILE_KINDS, type HookId } from '../../contracts';
import { TUNING } from '../../data';
import { applyEffect } from '../build';
import type { Battle } from '../core/battle';
import { addEnemy, arena } from '../core/fixtures';
import { send, step } from '../core/step';
import { damage } from './damage';
import { baseHits, resolveDeaths } from './deaths';
import { directHit } from './fusions';
import { aftermath, burn } from './ground';
import { onWaveStart, openingSalvo } from './skills';
import { statsOf } from './state';
import { expireSlows, freeze } from './statuses';
import { fireWeapons } from './weapons';

function equip(run: Battle, hook: HookId, params: Record<string, number>) {
  applyEffect(run.build, { kind: 'behaviour', hook, params });
}

it('keeps only previously Locked enemies lit for the echo duration', () => {
  const run = arena();
  equip(run, 'lock-echo', { ticks: 3 });
  addEnemy(run, TUNING.gun.x, 240);
  addEnemy(run, 110, 240);
  send(run, { kind: 'aim', tick: 1, seq: 1, x: 510, y: 240 });
  for (let n = 0; n < 5; n++) {
    step(run);
    expect([...run.state.enemies.lit.slice(0, 2)]).toEqual([Number(n < 4), 0]);
  }
});

it('sends every reserve missile to Locked enemies only, once per cooldown', () => {
  const run = arena();
  equip(run, 'reserve-rack', { missiles: 6, damage: 5, cooldown: 3 });
  addEnemy(run, 100, 400);
  for (let n = 0; n < 3; n++) step(run);
  expect(run.state.projectiles.count).toBe(0);
  // It waited for this one.
  addEnemy(run, TUNING.gun.x, 240);
  for (let n = 0; n < 3; n++) step(run);
  const p = run.state.projectiles;
  expect(p.count).toBe(6);
  expect([...p.target.slice(0, p.count)]).toEqual(Array(6).fill(2));
  step(run);
  expect(p.count).toBe(12);
});

it('pulses on schedule with and without a lock', () => {
  const run = arena('shield-pylon');
  equip(run, 'pressure-valve', { every: 2, damage: 12 });
  addEnemy(run, 100, 400);
  step(run);
  expect(run.state.enemies.hp[0]).toBe(100);
  step(run);
  expect(run.state.enemies.hp[0]).toBe(88);
  send(run, { kind: 'aim', tick: 2, seq: 1, x: 100, y: 400 });
  step(run);
  step(run);
  expect(run.state.enemies.hp[0]).toBe(88 - 12 * (1 + TUNING.lock.bonus));
});

it('opening-salvo fires each wave, emergency-weld repairs its first breach and counterweight waits', () => {
  const run = arena();
  equip(run, 'opening-salvo', { missiles: 4, damage: 8 });
  equip(run, 'emergency-weld', { heal: 5 });
  equip(run, 'counterweight', { missiles: 3, damage: 6, cooldown: 10 });
  const s = run.state;
  s.hp = 50;
  for (const wave of [1, 2]) {
    s.wave = wave;
    onWaveStart(run);
    // It waits until there is something to hit, and goes once.
    openingSalvo(run);
    expect(s.projectiles.count).toBe((wave - 1) * 7);
    addEnemy(run, 100, 200);
    for (let i = 0; i < 3; i++) openingSalvo(run);
    expect(s.projectiles.count).toBe((wave - 1) * 7 + 4);
    run.removeEnemy(0);
    for (let i = 0; i < 2; i++) addEnemy(run, 300, TUNING.baseLine);
    baseHits(run);
    expect(s.hp).toBe(50 - wave * 7);
    expect(s.projectiles.count).toBe(wave * 7);
    s.tick += TUNING.waveTicks;
  }
});

it('spare-heart saves the base only once, even over a wave break', () => {
  const run = arena();
  equip(run, 'spare-heart', { hp: 20 });
  for (const expected of [20, 0]) {
    run.state.hp = 1;
    addEnemy(run, 300, TUNING.baseLine);
    baseHits(run);
    expect(run.state.hp).toBe(expected);
    run.state.wave++;
  }
});

it('salvage, blackout and hunter pay on the kill threshold', () => {
  const run = arena();
  const needed = TUNING.energyFirstLevel + TUNING.energyPerLevel;
  equip(run, 'salvage', { every: 2, energy: needed });
  equip(run, 'blackout', { every: 2, ticks: 20 });
  equip(run, 'hunter', { every: 2, damage: 8 });
  for (const y of [120, 300, 500]) addEnemy(run, 200, y);
  damage(run, 0, 0, 100, false);
  resolveDeaths(run);
  expect(run.state.enemies.slow[0]).toBe(1);
  expect(run.state.projectiles.count).toBe(0);
  damage(run, 0, 0, 100, false);
  resolveDeaths(run);
  // The two kills brought 4, and the next level took its share.
  expect(run.state).toMatchObject({ light: 4, level: 2 });
  expect(run.state.enemies.frozenUntil[0]).toBe(20);
  expect(PROJECTILE_KINDS[run.state.projectiles.kind[0]!]).toBe('drone');
});

it('ice-shards fire on frozen death while thermal-debt hits survivors only once on thaw', () => {
  const run = arena();
  equip(run, 'ice-shards', { count: 3, damage: 5 });
  equip(run, 'thermal-debt', { damage: 15 });
  for (const x of [100, 300]) freeze(run, 0, addEnemy(run, x, 200), 10);
  directHit(run, 0, 0, 100);
  resolveDeaths(run);
  expect(run.state.projectiles.count).toBe(3);
  run.state.tick = 10;
  expireSlows(run);
  run.state.tick++;
  expireSlows(run);
  expect(run.state.enemies.hp[0]).toBe(85);
});

it('undertow pulls on impact, conductive jumps and deep-crater repeats once 45 ticks later', () => {
  const run = arena('siege-rocket');
  equip(run, 'undertow', { pull: 35 });
  equip(run, 'conductive', { share: 0.25, targets: 1 });
  equip(run, 'deep-crater', { share: 0.5 });
  for (const x of [200, 260]) addEnemy(run, x, 300);
  run.grid.rebuild();
  aftermath(run, 0, 200, 300, 0, 20, statsOf(run, 0));
  expect(run.state.enemies.x[1]).toBe(225);
  expect(run.state.enemies.hp[1]).toBe(75);
  for (let tick = 0; tick <= 100; tick++) {
    run.state.tick = tick;
    burn(run);
  }
  expect(run.state.enemies.hp[1]).toBe(65);
  expect(run.events.filter(e => e.kind === 'splash').map(e => e.tick)).toEqual([0, 45]);
  expect(run.events.filter(e => e.kind === 'arc')).toHaveLength(1);
});

it('hot-swap preserves laser heat through a kill and a short gap', () => {
  const run = arena();
  equip(run, 'hot-swap', { ticks: 12 });
  addEnemy(run, 300, 300, 1);
  const w = run.state.weapons[0]!;
  w.targets.push(1);
  run.combat.progress.heated[0] = 1;
  w.ramp = 0.8;
  step(run);
  step(run);
  addEnemy(run, 320, 300);
  fireWeapons(run);
  expect(w.ramp).toBeGreaterThan(0.8);
});

it('makes the two aim cards worth taking with auto aim, from revision 25 on', () => {
  const hit = (revision25: boolean, card?: 'wide' | 'echo') => {
    const run = arena();
    Object.assign(run.state, { config: { ...run.state.config, revision25 } });
    if (card === 'wide') applyEffect(run.build, { kind: 'stat', stat: 'lock-width', amount: 1 });
    if (card === 'echo') equip(run, 'lock-echo', { ticks: 60 });
    addEnemy(run, TUNING.gun.x, 240);
    run.state.enemies.hp[0] = run.state.enemies.maxHp[0] = 1e6;
    run.state.enemies.lit[0] = 1;
    damage(run, 0, 0, 1000, false);
    return 1e6 - run.state.enemies.hp[0]!;
  };
  const { bonus, wideBonus, echoBonus } = TUNING.lock;
  expect(hit(true, 'wide') / hit(true)).toBeCloseTo((1 + bonus + wideBonus) / (1 + bonus), 1);
  expect(hit(true, 'echo') / hit(true)).toBeCloseTo((1 + bonus + echoBonus) / (1 + bonus), 1);
  expect(hit(false, 'wide')).toBe(hit(false));
  expect(hit(false, 'echo')).toBe(hit(false));
});
