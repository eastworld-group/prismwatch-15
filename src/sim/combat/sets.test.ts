import { expect, it } from 'vitest';
import { PROJECTILE_KINDS, type CardEffect, type SetId } from '../../contracts';
import { SET_DEFS, TUNING } from '../../data';
import { applyEffect } from '../build';
import { createBattle } from '../core/battle';
import { addEnemy, config, FIGHTS, stub } from '../core/fixtures';
import { step } from '../core/step';
import { startBoss } from '../foes/boss';
import { draft } from '../draft';
import { flyProjectiles } from './projectiles';
import { fireWeapons } from './weapons';

const { gun } = TUNING;

const set = (id: SetId) => SET_DEFS.find(s => s.id === id)!;
/** The first of the two final builds. */
const rebuilt = (id: SetId): CardEffect => set(id).builds[0].steps[3].effect;

function fight(id: SetId, change = false) {
  const run = createBattle({ ...config, loadout: [set(id).weapons[0]], effects: change ? [rebuilt(id)] : [] }, stub);
  addEnemy(run, gun.x, 500);
  addEnemy(run, gun.x, 300);
  addEnemy(run, gun.x + 45, 500);
  run.grid.rebuild();
  return run;
}

it.each([['rook', 'hive'], ['juno', 'isla'], ['nix', 'bram']] as const)('%s and %s share a gun, but not a passive or a skill', (one, two) => {
  const [a, b] = [one, two].map(robot => createBattle({ ...config, robot, gunTier: 1, loadout: [set(robot).weapons[0]] }, draft));
  expect(set(one).weapons[0]).toBe(set(two).weapons[0]);
  expect(a!.skill!.id).not.toBe(b!.skill!.id);
  if (one === 'rook') {
    for (const run of [a!, b!]) {
      addEnemy(run, gun.x, 200, 1e6);
      for (let i = 0; i < 40; i++) fireWeapons(run);
    }
    expect(b!.state.projectiles.count).toBeGreaterThan(a!.state.projectiles.count);
    expect(a!.build.stats['splash-radius']).toBeGreaterThan(b!.build.stats['splash-radius']);
    expect(b!.build.hooks.has('hunter')).toBe(true);
  } else if (one === 'juno') {
    expect(a!.build.stats['fire-rate']).toBeGreaterThan(b!.build.stats['fire-rate']);
    expect(a!.build.stats['damage-red']).toBeGreaterThan(b!.build.stats['damage-red']);
    expect(b!.build.stats['slow-time']).toBeGreaterThan(a!.build.stats['slow-time']);
    expect(b!.build.hooks.has('shatter')).toBe(true);
  } else {
    expect(a!.build.flats.offers).toBe(b!.build.flats.offers + 1);
    expect(b!.state.hp).toBe(a!.state.hp + 50);
    expect(b!.build.stats['turret-power']).toBeCloseTo(1.4);
  }
});

it('Swarm grows from two missiles at tier D to a cloud at SSS, with giants at the end', () => {
  const seen = [1, 2, 3, 4, 5, 6, 7].map(tier => {
    const run = createBattle({ ...config, loadout: ['seeker-missiles'], effects: [set('hive').builds[0].steps[tier - 1]!.effect] }, stub);
    addEnemy(run, gun.x, 200, 1e6);
    for (let i = 0; i < 40; i++) fireWeapons(run);
    const { projectiles: p } = run.state, kinds = [...p.kind.slice(0, p.count)].map(k => PROJECTILE_KINDS[k]);
    return [p.count, kinds.filter(k => k === 'queen').length];
  });
  expect(seen).toEqual([[2, 0], [3, 0], [4, 0], [5, 0], [7, 1], [9, 1], [12, 2]]);
});

it('Laser heats up twice as fast and Prism adds two weaker beams', () => {
  function laser(id: SetId, change = false) {
    const run = fight(id, change);
    fireWeapons(run);
    return { beam: run.state.weapons[0]!, hit: 100 - run.state.enemies.hp[0]! };
  }
  const base = laser('juno'), needle = laser('juno', true), fan = laser('isla', true);
  expect(needle.beam.ramp).toBeCloseTo(2 * base.beam.ramp);
  expect(needle.hit).toBeGreaterThan(base.hit);
  expect(fan.beam.targets.length).toBe(3);
  expect(fan.hit).toBeCloseTo(base.hit * 0.55);
});

it('Blade throws more discs with every tier, and Saw cuts a wider path with a heavier, slower throw', () => {
  function cut(id: SetId, tier = 0) {
    const run = createBattle({ ...config, loadout: ['buzz-blade'], effects: tier ? [set(id).builds[0].steps[tier - 1]!.effect] : [] }, stub);
    addEnemy(run, gun.x, 500);
    addEnemy(run, gun.x + 45, 500);
    run.grid.rebuild();
    fireWeapons(run);
    const { projectiles: p, weapons, enemies } = run.state;
    const shots = p.count, hit = p.damage[0]!;
    for (let i = 0; i < 20; i++) flyProjectiles(run);
    return { shots, hit, time: weapons[0]!.cooldown, side: 100 - enemies.hp[1]! };
  }
  const base = cut('nix'), wide = cut('bram', 4);
  expect([1, 2, 3, 4, 5, 6, 7].map(tier => cut('nix', tier).shots)).toEqual([1, 1, 2, 2, 3, 4, 5]);
  expect(wide.hit).toBeCloseTo(base.hit * 1.3);
  expect(wide.time).toBeCloseTo(base.time * 1.2);
  expect(base.side).toBe(0);
  expect(wide.side).toBeGreaterThan(0);
});

it('sends out every giant and every missile, also when a fast launcher never gets empty', () => {
  const run = createBattle({ ...config, loadout: ['seeker-missiles'], effects: [set('hive').builds[0].steps[6]!.effect] }, stub), { projectiles: p, enemies: e } = run.state;
  run.build.stats['fire-rate'] = 6;
  addEnemy(run, gun.x, 200, 1e9);
  let queens = 0, all = 0;
  for (let i = 0; i < 600; i++) {
    run.state.tick = i;
    fireWeapons(run);
    all += p.count;
    queens += [...p.kind.slice(0, p.count)].filter(k => PROJECTILE_KINDS[k] === 'queen').length;
    p.count = 0;
  }
  expect(e.count).toBe(1);
  expect(all).toBeGreaterThan(400);
  expect(queens / all).toBeCloseTo(2 / 12, 2);
  // What still waits is less than the last two volleys.
  expect(run.combat.progress.racks[0]!.volleys.reduce((sum, v) => sum + v.size - v.next, 0)).toBeLessThan(40);
});

it('a card that makes the swarm bigger takes no giant from the volley that is leaving', () => {
  const run = createBattle({ ...config, loadout: ['seeker-missiles'], effects: [set('hive').builds[0].steps[6]!.effect] }, stub), { projectiles: p } = run.state;
  addEnemy(run, gun.x, 200, 1e9);
  run.build.stats['fire-rate'] = 3.22;
  const kinds: string[] = [];
  for (let i = 0; kinds.length < 26; i++) {
    run.state.tick = i;
    if (kinds.length === 6) applyEffect(run.build, { kind: 'weapon', weapon: 'seeker-missiles', add: { count: 1 } });
    fireWeapons(run);
    kinds.push(...[...p.kind.slice(0, p.count)].map(k => PROJECTILE_KINDS[k]!));
    p.count = 0;
  }
  // Twelve, then fourteen, each with its two giants at the end.
  expect(kinds.flatMap((k, i) => k === 'queen' ? [i] : [])).toEqual([10, 11, 24, 25]);
});

it('Fire reaches every boss with the smallest flame, but goes for machines nearby first', () => {
  for (const [i, { def: boss, stage, endless, wave }] of FIGHTS.entries()) {
    const run = createBattle({ ...config, stage, endless, loadout: ['scorch-jet'], effects: [set('juno').builds[1].steps[0]!.effect] }, stub), s = run.state;
    run.empty = run.quiet = true;
    s.wave = wave;
    startBoss(run);
    for (let t = 0; t < 400; t++) step(run);
    expect(run.events.some(e => e.kind === 'hit' && e.target === s.enemies.id[0]), boss.id).toBe(true);
    if (i) continue;
    addEnemy(run, gun.x, 600, 1e9);
    step(run);
    expect(s.weapons[0]!.targets).toEqual([s.enemies.id[s.enemies.count - 1]]);
  }
});

it('Volcano leaves burning ground at its first tier', () => {
  const run = createBattle({ ...config, loadout: ['siege-rocket'], effects: [set('rook').builds[2].steps[3]!.effect] }, stub);
  addEnemy(run, gun.x, 500, 1e9);
  for (let i = 0; i < 300 && !run.state.ground.count; i++) step(run);
  expect(run.state.ground.count).toBeGreaterThan(0);
});

it.each([1,2,3,4,5])('fire reaches the stage %i duel without igniting distant escorts', stage => {
  const run = createBattle({ ...config, stage, revision28:true, revision30:true, loadout:['scorch-jet'] },stub);
  run.empty = run.quiet = true;
  const s = run.state;
  s.wave = TUNING.waves;
  startBoss(run);
  for (let t=0;t<100;t++) step(run);
  const boss = s.boss!;
  expect(boss.duel).toBeDefined();
  addEnemy(run,gun.x,320,1e6);
  for (let t=0;t<22;t++) step(run);
  expect(s.weapons[0]!.targets).toEqual([boss.id]);
  expect(boss.attack!.marks[0]!.lit).toBeGreaterThan(0);
  addEnemy(run,gun.x,600,1e6);
  step(run);
  expect(s.weapons[0]!.targets).not.toContain(boss.id);
});
