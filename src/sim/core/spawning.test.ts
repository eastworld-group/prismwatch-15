import { expect, it } from 'vitest';
import { ENEMIES, FOES, STAGES, TUNING } from '../../data';
import { WAVE } from '../../data/stages';
import { createBattle } from './battle';
import { addEnemy, arena, config, stub } from './fixtures';
import { hash } from './hash';
import { setRules } from './roads';
import { scheduleEndless, scheduleWave, spawnDue } from './spawning';
import { step } from './step';
import { ignite } from '../combat/ground';

it('spends each wave budget, packs swarmers, and applies elite wave HP to all kinds', () => {
  const run = createBattle(config, stub);
  let growth = 1;
  for (const [index, wave] of STAGES[0]!.waves.entries()) {
    run.state.wave = index + 1; run.state.tick = index * TUNING.waveTicks;
    run.plan.length = 0;
    scheduleWave(run);
    const spawns = run.plan;
    for (const [kind, def] of ENEMIES.entries()) {
      expect(spawns.filter(s => s.kind === kind && !s.elite)).toHaveLength(wave.enemies[def.id] ?? 0);
    }
    expect(spawns.filter(s => s.elite).map(s => s.points)).toEqual(wave.elite ? [wave.elite.points] : []);
    for (const s of spawns) {
      expect(s.tick % TUNING.waveTicks).toBeLessThan(TUNING.spawnTicks);
      expect(s.x).toBeGreaterThanOrEqual(40);
      expect(s.x).toBeLessThanOrEqual(500);
      expect(s.hp).toBeCloseTo(s.points * TUNING.hpPerPoint * TUNING.stageHp[0] * (TUNING.welcome[index] ?? 1) * growth * (wave.elite ? TUNING.eliteWaveHp : 1));
      if (ENEMIES[s.kind]!.id === 'swarmer') expect(spawns.some(p => p !== s && p.tick === s.tick)).toBe(true);
    }
    growth *= index < TUNING.hpGrowth.lateFrom - 1 ? TUNING.hpGrowth.early : TUNING.hpGrowth.late[0];
  }
});

it('adds a growing crowd of weak light machines that pays no energy', () => {
  const run = createBattle({ ...config, revision25: true }, stub), old = createBattle(config, stub);
  let last = 0;
  for (const wave of [1, 7, 14]) {
    for (const r of [run, old]) { r.state.wave = wave; r.plan.length = 0; scheduleWave(r); }
    const extra = run.plan.filter(s => !s.points), pay = (plan: typeof run.plan) => plan.reduce((sum, s) => sum + s.points, 0);
    expect(run.plan.length - extra.length).toBe(old.plan.length);
    expect(pay(run.plan)).toBe(pay(old.plan));
    expect(extra.length / old.plan.length).toBeGreaterThan(last);
    last = extra.length / old.plan.length;
    for (const s of extra) {
      const def = ENEMIES[s.kind]!, same = run.plan.find(x => x.points && !x.elite && x.kind === s.kind);
      expect(def.points).toBeLessThanOrEqual(TUNING.crowd.light);
      if (same) expect(s.hp).toBeCloseTo(same.hp * TUNING.crowd.hp);
    }
  }
});

it('holds spawns at the cap, including across waves, then admits the oldest first', () => {
  const run = createBattle(config, stub);
  for (let i = 0; i < TUNING.maxEnemies; i++) addEnemy(run, 200, -20);
  run.state.tick = run.state.waveTick = TUNING.waveTicks - 1;
  step(run);
  expect(run.state.wave).toBe(2);
  step(run);
  expect(run.cursor).toBe(0);
  run.removeEnemy(0);
  spawnDue(run);
  expect(run.cursor).toBe(1);
  expect(run.state.enemies.count).toBe(TUNING.maxEnemies);
  expect(run.state.enemies.x.at(-1)).toBe(run.plan[0]!.x);
});

it('ignores the wave timer and pending picks until the boss dies, even with stragglers', () => {
  const run = arena();
  const s = run.state;
  s.wave = TUNING.waves;
  s.picksOwed = 1;
  step(run);
  s.waveTick = TUNING.waveTicks - 1;
  step(run);
  expect(s.phase).toBe('combat');
  addEnemy(run, 140, 300);
  run.build.stats.damage = 10000;
  for (let n = 0; n < 120 && s.phase === 'combat'; n++) step(run);
  expect(s.phase).toBe('won');
  expect(s.waveTick).toBeGreaterThan(TUNING.waveTicks);
});

it('hashes pending commands, builds, live slots, ground, schedules and both generators, ignoring stale slots', () => {
  const run = createBattle(config, stub);
  scheduleWave(run);
  const start = hash(run);
  run.state.enemies.hp[123] = 1;
  expect(hash(run)).toBe(start);
  const hashes = new Set([start]);
  run.commands.push({ tick: 5, seq: 1, kind: 'auto-aim', enabled: true });
  hashes.add(hash(run));
  run.build.stats.damage++;
  hashes.add(hash(run));
  run.combatRng.int(10);
  hashes.add(hash(run));
  run.draftRng.int(10);
  hashes.add(hash(run));
  run.plan[0]!.x++;
  hashes.add(hash(run));
  spawnDue(run);
  hashes.add(hash(run));
  run.state.enemies.hp[0]!++;
  hashes.add(hash(run));
  ignite(run, 0, 10, 20, 80, 10, 60);
  hashes.add(hash(run));
  run.draft = { ...stub, hash: (_, h) => h + 1 };
  hashes.add(hash(run));
  expect(hashes.size).toBe(10);
});

it('generates fresh endless budgets around two random bosses without ever winning', () => {
  const run = createBattle({ ...config, endless: true, loadout: ['lance-laser'] }, stub);
  run.build.stats.damage = 1e6;
  const s = run.state;
  s.aim.auto = true;
  s.hp = s.maxHp = 1e6;
  let growth = TUNING.stageHp[config.stage - 1]! * TUNING.endlessStart;
  run.roads = ['short-cut'];
  for (let wave = 1; wave <= 30; wave++) {
    // Nobody shoots down the bombs here.
    s.hp = s.maxHp;
    step(run);
    if (wave % 15 === 0) {
      expect(s.boss).not.toBeNull();
    } else {
      expect(run.plan.reduce((sum, entry) => sum + entry.points, 0)).toBe(16 + wave * 4);
      const first = run.plan[0]!;
      expect(first.hp / first.points).toBeCloseTo(TUNING.hpPerPoint * growth * (wave % 5 ? 1 : TUNING.eliteWaveHp));
    }
    for (let n = 0; n < 1300 && s.wave === wave; n++) {
      if (s.phase === 'draft') { run.commands.push({ tick: s.tick, kind: 'skip', seq: n }); }
      step(run);
      run.events.length = 0;
    }
    // Roads change a wave, and roads.test.ts checks that. Here every wave is plain.
    s.road = null;
    run.roads = ['short-cut'];
    setRules(run);
    expect(s.wave).toBe(wave + 1);
    growth *= WAVE.endlessGrowth;
  }
  expect(run.bosses).toHaveLength(2);
  expect(s.phase).toBe('combat');
});

it('brings meteors into Endless only from their wave on', () => {
  const run = createBattle({ ...config, endless: true }, stub), rock = ENEMIES.findIndex(def => def.id === 'meteor'), met = new Set<number>();
  for (let wave = 1; wave <= 60; wave++) {
    run.state.wave = wave;
    run.plan.length = 0;
    scheduleEndless(run);
    expect(run.plan.reduce((sum, entry) => sum + entry.points, 0)).toBe(16 + wave * 4);
    if (run.plan.some(entry => entry.kind === rock)) met.add(wave);
  }
  expect(Math.min(...met)).toBeGreaterThanOrEqual(FOES.meteor.endlessFrom);
  expect(met.size).toBeGreaterThan(10);
});

it('stacks ascension rules with additive health, including elites and bosses', () => {
  const run = createBattle({ ...config, ascension: 10 }, stub);
  const plain = createBattle(config, stub);
  for (const trial of [run, plain]) { trial.state.wave = 5; scheduleWave(trial); trial.state.wave = 1; }
  const elite = plain.plan.findIndex(p => p.elite);
  expect(elite).toBeGreaterThanOrEqual(0);
  expect(run.plan[elite]!.hp).toBeCloseTo(plain.plan[elite]!.hp * 1.8);
  expect(run.rules.eliteSpeed).toBeGreaterThan(1);
  expect(run.rules.warningCut).toBeGreaterThan(0);
  for (const trial of [run, plain]) {
    trial.empty = true;
    trial.state.wave = TUNING.waves;
    step(trial);
  }
  expect(run.state.enemies.hp[0]).toBeCloseTo(plain.state.enemies.hp[0]! * 1.8);
});

it('makes every world in Ascension as tough as the last stage, and each level tougher', () => {
  const top = (stage: number, ascension: number, revision25: boolean) => {
    const run = createBattle({ ...config, stage: stage as typeof config.stage, ascension, revision25 }, stub);
    run.state.wave = 7; run.plan.length = 0; scheduleWave(run);
    return Math.max(...run.plan.filter(s => s.points && !s.elite).map(s => s.hp / s.points));
  };
  for (const stage of [5, 25, 45]) {
    expect(top(stage, 1, true)).toBeGreaterThan(top(stage, 1, false));
    for (let level = 2; level <= 10; level++) expect(top(stage, level, true)).toBeGreaterThan(top(stage, level - 1, true) * 1.05);
    // The campaign itself is left alone.
    expect(top(stage, 0, true)).toBeLessThan(top(stage, 1, true));
  }
});
