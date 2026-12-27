import { expect, it } from 'vitest';
import type { FamilyId, RunResult } from '../contracts';
import { BUILD_PAY, buildLog, familyCounts, nextBuild, wishOf } from '../data';
import { createMeta, finishRun, runConfig } from './index';
import { clean, fromText, newSave, toText } from './save';

const start = clean({ ...newSave(), runs: 8, stagesWon: [1, 2, 3], bag: { 'rook-0:2': 1 }, worn: { gun: 'rook-0:2' } })!;
const run = (steps: Partial<Record<FamilyId, number>>, won = false): RunResult => ({
  config: runConfig(start, { seed: 3, stage: 1, endless: false }), won, wavesCleared: won ? 15 : 6, ticks: 1, level: 1, kills: 40, hp: Number(won), maxHp: 85,
  bosses: [], cards: [], steps: { ...familyCounts([]), ...steps }, blocked: 0, coins: 0, fusions: [], elites: 0, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {},
});
const pay = (r: ReturnType<typeof finishRun>, label: string) => r.rewards.parts.find(p => p.label === label)?.amount;

it('pays a finished build once, and once more for the first win with it', () => {
  const first = finishRun(start, run({ fire: 6 }));
  expect(first.rewards.build).toEqual({ family: 'fire', made: true, won: false });
  expect(pay(first, 'New build')).toBe(BUILD_PAY.made);
  const second = finishRun(first.save, run({ fire: 6 }, true));
  expect(second.rewards.build).toEqual({ family: 'fire', made: false, won: true });
  expect(pay(second, 'New build')).toBeUndefined();
  expect(pay(second, 'First win with it')).toBe(BUILD_PAY.won);
  const third = finishRun(fromText(toText(second.save))!, run({ fire: 6 }, true));
  expect(third.rewards.build).toEqual({ family: 'fire', made: false, won: false });
  expect(pay(third, 'First win with it')).toBeUndefined();
  expect(finishRun(start, run({ fire: 5 })).rewards.build).toBeUndefined();
});

it('remembers the build to try, offers it in the next run and lets go of it when it is done', () => {
  const box = new Map<string, string>(), meta = createMeta({ getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } });
  meta.importText(toText(start));
  expect(meta.act({ kind: 'wish', family: 'ice' })).toBe(true);
  expect(meta.act({ kind: 'wish', family: 'ice' })).toBe(false);
  expect(wishOf(fromText(toText(meta.save))!)).toBe('ice');
  expect(meta.runConfig({ seed: 1, stage: 1, endless: false }).wish).toBe('ice');
  expect(wishOf(finishRun(meta.save, run({ fire: 6 })).save)).toBe('ice');
  expect(wishOf(finishRun(meta.save, run({ ice: 6 })).save)).toBeNull();
  expect(meta.act({ kind: 'wish', family: null })).toBe(true);
  expect(meta.runConfig({ seed: 1, stage: 1, endless: false }).wish).toBeUndefined();
});

it('suggests a build never finished before one that has only not won', () => {
  const made = (families: FamilyId[], won = false) => families.reduce((s, f) => finishRun(s, run({ [f]: 6 }, won)).save, start);
  expect(nextBuild(start, 'fire')).toBe('ice');
  const most = made(['fire', 'ice', 'shock', 'blast', 'swarm', 'force']);
  expect(nextBuild(most, 'force')).toBe('city');
  const all = finishRun(most, run({ city: 6 }, true)).save;
  expect(nextBuild(all, 'city')).toBe('fire');
  expect(buildLog(all).filter(b => b.won).map(b => b.family)).toEqual(['city']);
  expect(nextBuild(made(['fire', 'ice', 'shock', 'blast', 'swarm', 'force', 'city'], true))).toBeNull();
});
