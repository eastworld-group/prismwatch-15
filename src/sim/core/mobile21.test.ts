import { expect, it } from 'vitest';
import { TUNING, waveBudget } from '../../data';
import { bossPressure, endlessGrowth, endlessPay, formationWave } from '../../data/tour';
import { PATTERN } from '../../data/signatures';
import { drawIn } from '../combat/ground';
import { signature } from '../combat/signatures';
import { onWaveStart } from '../combat/skills';
import { startBoss } from '../foes/boss';
import { createBattle } from './battle';
import { addEnemy, config, stub } from './fixtures';
import { scheduleEndless, scheduleWave } from './spawning';

it('keeps campaign relief specific to new stage 24 battles', () => {
  const stats = (stage: number, revision21: boolean, ascension = 0) => {
    const r = createBattle({ ...config, stage, ascension, revision18: true, mobileRevision: true, revision20: true, revision21 }, stub);
    scheduleWave(r);
    const crowd = r.plan[0]!.hp;
    r.state.wave = TUNING.waves;
    startBoss(r);
    return [crowd, r.state.enemies.maxHp[0]!] as const;
  };
  for (const stage of [23, 25]) expect(stats(stage, true)).toEqual(stats(stage, false));
  expect(stats(24, true, 1)).toEqual(stats(24, false, 1));
  const old = stats(24, false), current = stats(24, true);
  expect(current[0] / old[0]).toBeCloseTo(0.9);
  expect(current[1] / old[1]).toBeCloseTo(0.82);
});

it('bounds formation points and transfers the overflow to health, preserving older runs', () => {
  function sample(wave: number, revision21: boolean) {
    const r = createBattle({ ...config, endless: true, revision21 }, stub);
    r.state.wave = wave;
    scheduleEndless(r);
    return [r.plan.reduce((n, a) => n + a.points, 0), r.plan.reduce((n, a) => n + a.hp, 0)] as const;
  }
  expect(sample(59, true)).toEqual(sample(59, false));
  for (const wave of [61, 89, 91, 226, 401]) {
    const old = sample(wave, false), now = sample(wave, true);
    expect(now[0]).toBe(waveBudget(formationWave(wave)));
    expect(now[0]).toBeLessThanOrEqual(316);
    expect(now[1] / old[1]).toBeCloseTo(1, 6);
  }
  expect(bossPressure(45)).toBe(1);
  expect(bossPressure(105)).toBe(2.5);
  expect(endlessGrowth(75, true, true, true)).toBe(endlessGrowth(75, true, true));
  expect(endlessGrowth(226, true, true, true)).toBeCloseTo(1.044);
});

it('pays late bounties only on completed boss waves', () => {
  const extra = (wave: number) => endlessPay(6, wave, 0, 0, true).total - endlessPay(6, wave, 0, 0).total;
  expect([89, 90, 91, 104, 105].map(extra)).toEqual([0, 60, 60, 60, 120]);
});

it('awards boss shields once and charges only paired Mythic gear on a Starburst', () => {
  for (const armourAegis of [undefined, 8, 9] as const) {
    const r = createBattle({ ...config, ...(armourAegis && { armourAegis }), revision17: true, revision18: true, revision21: true,
      robot: 'juno', gunTier: 9, gunBuild: 0, loadout: ['lance-laser'] }, stub);
    r.state.maxHp = 1000;
    r.state.wave = 14;
    onWaveStart(r);
    expect(r.state.barrier).toBeFalsy();
    r.state.wave++;
    onWaveStart(r);
    expect(r.state.barrier?.hp ?? 0).toBe(armourAegis === 9 ? 350 : armourAegis ? 200 : 0);
    if (r.state.barrier) r.state.barrier.hp = 1;
    onWaveStart(r);
    const initial = r.state.barrier?.hp ?? 0;
    expect(initial).toBe(armourAegis ? 1 : 0);
    addEnemy(r, 270, 390, 1e12);
    r.grid.rebuild();
    for (let beat = 0; beat < 3; beat++) {
      r.state.tick = beat * PATTERN.every;
      signature(r);
      r.state.tick += PATTERN.delay;
      signature(r);
      expect(r.state.barrier?.hp ?? 0).toBe(initial + Number(armourAegis === 9 && beat === 2) * 30);
    }
  }
});

it('groups enemies without pulling them down into the city, except in old replays', () => {
  for (const revision21 of [true, false]) {
    const r = createBattle({ ...config, revision21, loadout: ['lance-laser'] }, stub);
    const y = TUNING.baseLine - 60;
    addEnemy(r, 220, y, 100);
    r.grid.rebuild();
    drawIn(r, 0, 270, TUNING.baseLine, 180, 180, {});
    const e = r.state.enemies;
    expect(e.x[0]).toBe(270);
    expect(e.y[0]).toBe(revision21 ? y : TUNING.baseLine);
    drawIn(r, 0, 270, y - 20, 180, 180, {});
    expect(e.y[0]).toBeLessThan(y);
  }
});
