import { expect, it } from 'vitest';
import { BOSS, TUNING } from '../../data';
import { createBattle } from '../core/battle';
import { config, FIGHTS, stub } from '../core/fixtures';
import { hash } from '../core/hash';
import { send, step } from '../core/step';
import { hitScale, isJammed, startBoss } from './boss';

const at = (stage: number) => FIGHTS.find(f => f.stage === stage && !f.endless)!;

function fight({ stage, endless, wave }: (typeof FIGHTS)[number], damage = 0) {
  const run = createBattle({ ...config, stage, endless, loadout: ['lance-laser'] }, stub);
  run.empty = run.quiet = true;
  run.state.wave = wave;
  run.state.weapons[0]!.rank = 4;
  run.build.stats.damage = damage;
  return run;
}

function play(place: (typeof FIGHTS)[number], strength = 0.95) {
  const { stage, def } = place;
  // A robot and a city upgraded as far as this stage asks for, so the fight tests the boss and not the balance.
  const run = fight(place, strength * TUNING.stageHp[stage - 1]! * TUNING.bossHp[stage - 1]!);
  const s = run.state;
  // Late cities have about 1000 health, and a barrier and repairs that this one lacks.
  if (stage > 10) s.hp = s.maxHp = 1000;
  // Bring a second damage source against bosses that learn the main gun.
  if (def.traits?.some(t => t.kind === 'adapt')) {
    s.weapons.push({ weapon: 'cryo-beam', rank: 4, cooldown: 0, targets: [], ramp: 0, end: null });
  }
  const hashes = [];
  if (place.endless) {
    // So deep in Endless it has grown past all measure. Here it is as strong as the last boss of that stage.
    step(run);
    const life = def.hp * TUNING.stageHp[stage - 1]! * TUNING.bossHp[stage - 1]!;
    s.enemies.hp[0] = s.enemies.maxHp[0] = life;
  }
  for (let n = 0; n < 8000 && s.phase === 'combat' && !run.bosses.length; n++) {
    const warning = s.boss?.attack;
    const mark = warning && warning.tick >= 24 && warning.marks.find((m, i) =>
      m.open && m.lit < m.need && (warning.rule !== 'true-one' || i === warning.real));
    if (mark) {
      const centre = s.enemies.x[s.enemies.id.indexOf(s.boss!.id)]!;
      const x = warning.rule === 'mirror' ? 2 * centre - mark.x : mark.x;
      send(run, { kind: 'aim', tick: s.tick, seq: n, x: Math.round(x), y: Math.round(mark.y) });
    } else if (s.boss) {
      let i = s.enemies.id.indexOf(s.boss.id);
      // With one beam, steer through the brood instead of relying on an automatic split.
      if (def.traits?.some(t => t.kind === 'brood')) {
        for (let j = 0; j < s.enemies.count; j++) if (s.enemies.y[j]! > s.enemies.y[i]!) i = j;
      }
      send(run, { kind: 'aim', x: Math.round(s.enemies.x[i]!), y: Math.round(s.enemies.y[i]!), tick: s.tick, seq: n });
    }
    step(run);
    if (s.tick % 100 === 0) hashes.push(hash(run));
  }
  hashes.push(hash(run));
  return { run, hashes };
}

it.each(FIGHTS)('defeats $name with simple manual aim and real laser damage', place => {
  const { run } = play(place), { def } = place;
  if (!place.endless) expect(run.state.phase).toBe('won');
  expect(run.bosses).toEqual([def.id]);
  expect(run.events.filter(e => e.kind === 'boss-second')).toHaveLength(1);
  const attacks = run.events.filter(e => e.kind === 'boss-attack');
  expect(attacks.every(e => e.stopped)).toBe(true);
  expect(run.blocked).toBe(attacks.length);
  expect(run.blocked).toBeGreaterThan(0);
  if (!place.endless) expect(run.events.slice(-2).map(e => e.kind)).toEqual(['boss-death', 'run-end']);
  // The last moves come in their order, and the very last one repeats.
  if (!def.finale) return;
  const names = def.finale.map(a => a.id), last = attacks.map(e => e.attack).filter(id => names.includes(id));
  expect(last).toEqual(last.map((_, i) => names[Math.min(i, names.length - 1)]));
  expect(attacks.at(-1)!.attack).toBe(last.at(-1));
});

it('replays the same hashes through phase two, overtime reinforcements and death', () => {
  // Too weak to finish before overtime.
  const first = play(at(6), 0.6);
  expect(first.run.state.waveTick).toBeGreaterThan(BOSS.overtime);
  expect(first.run.events.some(e => e.kind === 'spawn' && e.enemy === BOSS.escort)).toBe(true);
  expect(play(at(6), 0.6).hashes).toEqual(first.hashes);
});

it('replays the same hashes through lessons and countdowns on The First Machine', () => {
  const first = play(at(30));
  const traits = first.run.events.filter(e => e.kind === 'boss-trait').map(e => e.trait);
  expect(traits).toContain('adapt');
  expect(traits).toContain('countdown');
  expect(play(at(30)).hashes).toEqual(first.hashes);
});

it('steers gradually to marks, fills at Auto-aim speed and exposes for the stun duration', () => {
  const run = fight(at(1));
  const s = run.state;
  s.aim.auto = true;
  for (let n = 0; n < BOSS.arrival; n++) step(run);
  const mark = s.boss!.attack!.marks[0]!;
  const prior = s.aim.x, goal = mark.x;
  const ax = prior - TUNING.gun.x, ay = s.aim.y - TUNING.gun.y;
  step(run);
  const dx = s.aim.x - TUNING.gun.x, dy = s.aim.y - TUNING.gun.y;
  expect(s.aim.x).toBeGreaterThan(goal);
  expect((ay * dx - ax * dy) / (ax * dx + ay * dy)).toBeCloseTo(TUNING.lock.autoTurn);
  expect(mark.lit).toBe(0);
  for (let n = 0; n < 60 && !mark.lit; n++) step(run);
  expect(mark.lit).toBe(BOSS.autoFill);
  for (let n = 1; n < mark.need / BOSS.autoFill; n++) step(run);
  expect(s.boss!.attack).toBeNull();
  expect(s.boss!.stunned).toBe(120);
  expect(hitScale(run, 0)).toBe(1.5);
  for (let n = 0; n < 120; n++) step(run);
  expect(hitScale(run, 0)).toBe(1);
});

it('resolves missed warnings, jams exactly one slot and lets the base fall', () => {
  const run = fight(at(5));
  const s = run.state;
  s.aim.x = 0;
  s.weapons.push({ weapon: 'cryo-beam', rank: 1, cooldown: 0, targets: [], ramp: 0, end: null });
  for (let n = 0; n < 600 && run.bossClock.jamSlot < 0; n++) step(run);
  expect(s.hp).toBe(TUNING.baseHp - 35);
  expect(s.weapons.filter((_, i) => isJammed(run, i))).toHaveLength(1);
  for (let n = 0; n < 180; n++) step(run);
  expect(s.weapons.some((_, i) => isJammed(run, i))).toBe(false);
  for (let n = 0; n < 4000 && s.hp; n++) step(run);
  expect(s.phase).toBe('lost');
});

it('keeps a warning on its original side, then mirrors the next one and calls escorts', () => {
  const run = fight(at(2));
  const { enemies: e } = run.state;
  for (let n = 0; n < BOSS.arrival; n++) step(run);
  const boss = run.state.boss!;
  const hatch = boss.attack!.marks[0]!;
  expect(hatch.x).toBeLessThan(e.x[0]!);
  e.hp[0] = e.maxHp[0]! * 0.4;
  step(run);
  expect(boss.second).toBe(true);
  expect(hatch.x).toBeLessThan(e.x[0]!);
  for (let n = 0; n < 240 && boss.attack?.id !== 'swarm'; n++) step(run);
  expect(run.events.filter(e => e.kind === 'spawn' && e.enemy === 'splitter')).toHaveLength(2);
  expect(boss.attack!.marks[0]!.x).toBeGreaterThan(e.x[0]!);
});

it('restores health and adds a shield based on maximum HP after a missed transfer', () => {
  const run = fight(at(4));
  run.state.aim.x = 0;
  const e = run.state.enemies;
  step(run);
  const hp = e.maxHp[0]!;
  e.hp[0] = hp * 0.7;
  for (let n = 0; n < 500 && !e.shield[0]; n++) step(run);
  expect(e.hp[0]).toBeCloseTo(hp * 0.76);
  expect(e.shield[0]).toBeCloseTo(hp * 0.06);
});

it('applies Cloud boss relief only to fresh campaign rules and preserves the Ascension fight', () => {
  const hp = (stage: number, revision18: boolean, ascension = 0, endless = false, wave: number = TUNING.waves) => {
    const run = createBattle({ ...config, stage, revision18, ascension, endless }, stub);
    run.state.wave = wave;
    startBoss(run);
    expect(run.state.boss).toBeTruthy();
    return run.state.enemies.hp[0]!;
  };
  for (const stage of [20, 21, 22, 23, 24, 25]) {
    expect(hp(stage, true) / hp(stage, false)).toBeCloseTo(stage === 21 ? 0.8 : stage === 24 ? 0.85 : 1);
    expect(hp(stage, true, 1)).toBe(hp(stage, false, 1));
  }
  expect(hp(45, true, 0, true, 15)).toBeGreaterThan(hp(45, false, 0, true, 15));
  expect(hp(45, true, 0, true, 120)).toBeLessThan(hp(45, false, 0, true, 120));
});
