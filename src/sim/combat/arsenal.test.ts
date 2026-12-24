import { expect, it } from 'vitest';
import { GROUND_KINDS, PROJECTILE_KINDS, type CardEffect, type WeaponId } from '../../contracts';
import { COMBAT, FOES, TRAITS, TUNING, WEAPONS, restingBoss, restingTrait } from '../../data';
import { applyEffect } from '../build';
import { addEnemy, arena } from '../core/fixtures';
import { hash } from '../core/hash';
import { step } from '../core/step';
import { resolveDeaths } from './deaths';
import { directHit } from './fusions';
import { advanceEnemies } from '../foes/fall';
import { moveFoes } from '../foes/enemies';
import { burn, gravity } from './ground';
import { expireSlows } from './statuses';
import { flyProjectiles } from './projectiles';
import { absorb, fireWeapons } from './weapons';

const { gun } = TUNING;

it('Scorch Jet aims at the nearest target, covers only its cone and keeps burning after separation', () => {
  const run = arena('scorch-jet');
  const e = run.state.enemies;
  for (const [x, y] of [[316, 670], [356, 600], [130, 620], [316, 450]] as const) addEnemy(run, x, y);
  step(run);
  expect(run.state.weapons[0]!.targets).toEqual([1, 2]);
  const before = e.hp[1]!;
  e.x[1] = 10;
  for (let i = 0; i < 6; i++) step(run);
  expect(e.hp[1]).toBeLessThan(before);
  expect([...e.hp.slice(2, 4)]).toEqual([100, 100]);
});

it('Rail Driver hits the whole line once and draws to the edge, then waits 100 ticks', () => {
  const run = arena('rail-driver');
  for (const y of [600, 300, 100]) addEnemy(run, gun.x, y, 1000);
  addEnemy(run, gun.x + 40, 300);
  for (let i = 0; i < 100; i++) step(run);
  const hp = 1000 - WEAPONS.find(w => w.id === 'rail-driver')!.ranks[0]!.stats.damage! * (1 + TUNING.lock.bonus);
  expect([...run.state.enemies.hp.slice(0, 4)]).toEqual([hp, hp, hp, 100]);
  expect(run.events.filter(e => e.kind === 'arc')).toMatchObject([{ rail: true, from: gun, to: { x: gun.x, y: 0 } }]);
  step(run);
  expect(run.state.enemies.hp[0]).toBe(2 * hp - 1000);
});

it('Arc Coil draws the first strike, each jump and the separate magenta chain', () => {
  const run = arena('arc-coil');
  run.state.fusions.push('magenta');
  for (const y of [600, 490, 380, 270]) addEnemy(run, gun.x, y);
  step(run);
  const arcs = run.events.filter(e => e.kind === 'arc');
  expect(arcs.map(a => a.colour)).toEqual(['green', 'green', 'green', 'magenta', 'magenta']);
  expect(arcs[0]!.from).toEqual(gun);
  expect(arcs[1]!.to).toEqual(arcs[2]!.from);
  expect(run.state.enemies.hp[3]).toBe(100);
});

it('Gravity Staff picks a crowd, lifts it and deals damage only on landing', () => {
  const run = arena('gravity-charge');
  const { enemies: e, projectiles: p, ground } = run.state;
  for (const x of [20, 305, 230, 380]) addEnemy(run, x, 450);
  run.grid.rebuild();
  fireWeapons(run);
  expect(PROJECTILE_KINDS[p.kind[0]!]).toBe('charge');
  expect(p.target[0]).toBe(2);
  p.x[0] = 305;
  p.y[0] = 450;
  flyProjectiles(run);
  expect(GROUND_KINDS[ground.kind[0]!]).toBe('pull');
  for (let t = 0; t < COMBAT.gravity.ticks - 1; t++) {
    run.state.tick = t;
    burn(run);
    advanceEnemies(run);
  }
  expect(e.x[2]).toBeGreaterThan(230);
  expect(e.y[2]).toBe(450 - COMBAT.gravity.height);
  expect(e.hp[2]).toBe(100);
  run.state.tick++;
  burn(run);
  expect(e.y[2]).toBe(450);
  expect(ground.count).toBe(0);
  expect([...e.hp.slice(0, 4)]).toEqual([100, 94, 94, 94]);
});

it.each([false, true])('slams and slows bosses (mini %s) and heavy machines without moving them', mini => {
  const run = arena('gravity-charge', 2), { state: s } = run, e = s.enemies;
  for (const kind of ['rivetmaw', 'hulk', 'meteor', 'carrier'] as const) addEnemy(run, 200, 400, 100, kind);
  s.boss = { id: e.id[0]!, boss: 'rivetmaw', mini, second: false, stunned: 0, attack: null, ...restingBoss(), trait: restingTrait() };
  run.grid.rebuild();
  gravity(run, 0, 210, 400, 20, 2);
  for (; s.tick < COMBAT.gravity.ticks; s.tick++) burn(run);
  for (let i = 0; i < e.count; i++) {
    expect(run.combat.burns.slamAt[i]).toBe(0);
    expect(e.hp[i]).toBeLessThan(100);
    expect(e.slow[i]).toBeGreaterThan(0);
    expect(e.slow[i]).toBeLessThan(1);
  }
});

it('blocks firing during lift, then allows movement and fire through overlapping fields until rested', () => {
  const run = arena('gravity-charge'), s = run.state, e = s.enemies;
  const y = FOES.bomberY + COMBAT.gravity.height + 1;
  addEnemy(run, 200, y, 100, 'bomber');
  e.slow[0] = 1;
  e.timer[0] = run.rules.boltTicks - 1;
  const slam = COMBAT.gravity.ticks - 1, ready = slam + COMBAT.gravity.rest;
  for (; s.tick <= ready; s.tick++) {
    run.grid.rebuild();
    if ([0, slam - 1, ready - 1, ready].includes(s.tick)) gravity(run, 0, 200, y, 1, 1);
    burn(run);
    advanceEnemies(run);
    moveFoes(run);
    if (s.tick < slam) expect(run.bolts).toBe(0);
    if (s.tick === slam) expect(run.bolts).toBe(1);
    if (s.tick >= slam && s.tick < ready) expect(e.y[0]).toBeCloseTo(y);
  }
  expect(e.y[0]).toBeLessThan(y);
});

it('keeps the top edge and original height, then echoes at half strength', () => {
  const run = arena('gravity-charge', 4), s = run.state, e = s.enemies;
  addEnemy(run, 20, 20);
  run.grid.rebuild();
  gravity(run, 0, 0, 65, 20, 4);
  for (; s.tick < COMBAT.gravity.ticks; s.tick++) {
    burn(run);
    if (s.tick < COMBAT.gravity.ticks - 1) advanceEnemies(run);
    expect(e.x[0]).toBeGreaterThanOrEqual(13);
    expect(e.y[0]).toBeGreaterThanOrEqual(13);
    expect(e.y[0]).toBeLessThanOrEqual(20);
  }
  expect(e.y[0]).toBe(20);
  expect(e.hp[0]).toBe(80);
  s.tick += COMBAT.echoTicks - 1;
  burn(run);
  expect(e.hp[0]).toBe(70);
});

it('repeats the same seeded Gravity Staff battle', () => {
  function play() {
    const run = arena('gravity-charge', 4);
    for (const x of [215, 245, 270, 290]) addEnemy(run, x, 450, 500);
    for (let t = 0; t < 360; t++) step(run);
    expect(run.state.enemies.hp[2]).toBeLessThan(500);
    return hash(run);
  }
  expect(play()).toBe(play());
});

it('Shield Pylon caps charge, absorbs only what it has and bursts once within 220 units', () => {
  const run = arena('shield-pylon');
  for (let i = 0; i < 730; i++) step(run);
  expect(run.state.barrier?.hp).toBe(15);
  addEnemy(run, gun.x, gun.y - 220);
  addEnemy(run, gun.x, gun.y - 221);
  expect(absorb(run, 10, 42)).toBe(0);
  expect(absorb(run, 8, 42)).toBe(3);
  expect(absorb(run, 5, 42)).toBe(5);
  expect(run.state.barrier).toBeNull();
  expect([...run.state.enemies.hp.slice(0, 2)]).toEqual([84, 100]);
  expect(run.events.filter(e => e.kind === 'barrier')).toMatchObject([{ broke: false }, { broke: true, amount: 5 }]);
});

it('honours boss damage but halves slows and prevents execution, freezing and displacement', () => {
  const run = arena('cryo-beam', 4);
  const s = run.state;
  addEnemy(run, gun.x, 450);
  s.boss = { id: 1, boss: 'rivetmaw', mini: false, second: false, stunned: 0, attack: null, ...restingBoss(), trait: restingTrait() };
  run.build.stats['boss-damage'] = 2;
  applyEffect(run.build, { kind: 'weapon', weapon: 'cryo-beam', add: { execute: 0.9 } });
  directHit(run, 0, 0, 10);
  expect(s.enemies.hp[0]).toBe(80);
  expect(s.enemies.slow[0]).toBe(0.7);
  expect(s.enemies.frozenUntil[0]).toBe(0);
  addEnemy(run, gun.x + 40, 500);
  run.grid.rebuild();
  applyEffect(run.build, { kind: 'weapon', weapon: 'cryo-beam', add: { pull: 80 } });
  fireWeapons(run);
  expect(s.enemies.x[0]).toBe(gun.x);
});

function fight(weapon: WeaponId, effect?: CardEffect) {
  const run = arena(weapon);
  if (effect) applyEffect(run.build, effect);
  const { enemies: e } = run.state;
  for (const [x, y] of [[316, 680], [316, 625], [316, 560], [316, 500], [395, 615], [155, 650], [134, 590], [480, 590], [325, 658], [325, 610], [431, 610], [357, 680]] as const) {
    addEnemy(run, x, y, 1000);
  }
  e.maxHp[0] = 10000;
  run.state.aim.x = 316;
  run.state.aim.y = 680;
  for (let tick = 0; tick < 260; tick++) {
    run.state.tick = tick;
    if (tick === 80) {
      e.lit[5] = 1;
      run.state.aim.x = 155;
      run.state.aim.y = 650;
    }
    expireSlows(run);
    run.grid.rebuild();
    fireWeapons(run);
    flyProjectiles(run);
    burn(run);
    if (tick === 3) absorb(run, 20, 300);
    resolveDeaths(run);
  }
  // Exclude the effect itself from the hash. Only the outcome of combat may differ.
  run.build.weapons.clear();
  return hash(run);
}

it('all trait options change a fixed fight, independently of their build data', () => {
  const names = new Set<string>();
  for (const { id } of WEAPONS) {
    if (id === 'popgun') continue;
    const plain = fight(id);
    expect(TRAITS[id]).toHaveLength(4);
    for (const { options } of TRAITS[id]) {
      for (const option of options) {
        names.add(option.name);
        expect(option.text.length).toBeLessThan(60);
        expect.soft(fight(id, option.effect), option.name).not.toBe(plain);
      }
    }
  }
  expect(names.size).toBe(8 * (WEAPONS.length - 1));
});

it('applies local power to direct and secondary hits and counts empowered shots per weapon', () => {
  const run = arena('seeker-missiles');
  applyEffect(run.build, {
    kind: 'weapon', weapon: 'seeker-missiles',
    add: { every: 2, everyMul: 3, splash: 40 }, mul: { power: 2 },
  });
  addEnemy(run, 220, 420);
  addEnemy(run, 190, 420);
  for (let i = 0; i < 62; i++) step(run);
  // The second shot of three is empowered, so five shots' worth lands on both, at double power, Locked or splashed.
  const [a, b] = run.state.enemies.hp;
  expect(a).toBe(b);
  expect(100 - a!).toBeCloseTo(10 * WEAPONS.find(w => w.id === 'seeker-missiles')!.ranks[0]!.stats.damage!);
  expect(run.damage['seeker-missiles']).toBeCloseTo(200 - a! - b!);
});

it('keeps burns with a swapped enemy and never transfers them to a new spawn', () => {
  const run = arena('scorch-jet');
  addEnemy(run, 25, 200);
  addEnemy(run, gun.x, 680);
  step(run);
  run.removeEnemy(0);
  addEnemy(run, 50, 200);
  run.state.tick = 6;
  const e = run.state.enemies, before = e.hp[0]!;
  expireSlows(run);
  expect(e.hp[0]).toBeLessThan(before);
  expect(e.hp[1]).toBe(100);
});
