import { expect, it, vi } from 'vitest';
import { EVEN, SET_DEFS } from '../../src/data';
import { runConfig } from '../../src/meta';
import { newSave } from '../../src/meta/save';
import { madeUp } from './balance';
import * as play from './play';
import { independentOfSet, measure, score, withGun } from './evenMeasure';
import { cost, FACTORS, formatEven, propose, report, sample, type Result, type Sample } from './evenPlan';

function snapshot(stage: number, player: number): Sample {
  const stagesWon = Array.from({ length: stage - 1 }, (_, i) => i + 1);
  return { stage, player, seed: 100 * player + stage, save: withGun({ ...newSave(), stagesWon }, 'rook-0', 5) };
}

it('samples active guns across typical stages, without counting retries as extra players', () => {
  const pool = [11, 12, 13, 14].flatMap(stage => Array.from({ length: 12 }, (_, i) => snapshot(stage, i + 1)));
  const rare = Array.from({ length: 4 }, () => snapshot(15, 1));
  const { shots, note } = sample([...pool, ...rare], 5, 12);
  expect(shots.map(s => s.stage)).toEqual([12, 12, 12, 12, 13, 13, 13, 13, 14, 14, 14, 14]);
  expect(new Set(shots.map(s => s.player)).size).toBe(12);
  expect(shots).toEqual(sample(pool, 5, 12).shots);
  expect(note).not.toContain('RARE');
  expect(sample(rare, 5, 3)).toMatchObject({ shots: [], note: expect.stringContaining('RARE') });
  expect(sample(pool, 6, 3).shots).toEqual([]);
  const job = { gun: 'rook-0', tier: 5, strength: 1, shots, reference: true } as const;
  expect(cost(job)).toBe(48);
  expect(cost({ ...job, reference: false })).toBe(36);
});

it('keeps the pack and armour bonuses, removing only set bonuses that the gun can complete', () => {
  const { save } = snapshot(12, 1), options = { stage: 12, seed: 1, endless: false };
  const gear = { ...save, worn: { ...save.worn, pack: 'rook-pack:5', helmet: 'rook-helmet:5', armour: 'rook-armour:5', core: 'rook-core:5', glove: 'rook-glove:5' } } as const;
  const { effects } = runConfig(gear, options), kept = effects.filter(independentOfSet);
  expect(kept.length).toBe(effects.length - 1);
  for (const bonus of SET_DEFS.find(d => d.id === 'rook')!.bonuses) {
    expect(kept.includes(bonus.effect)).toBe(bonus.pieces !== 6);
  }
  const other = withGun(gear, 'isla-2', 5);
  expect(other.worn).toEqual({ ...gear.worn, gun: 'isla-2:5' });
  expect(gear.worn.gun).toBe('rook-0:5');
  const mixed = runConfig({ ...other, worn: { ...other.worn, helmet: 'juno-helmet:5', armour: 'nix-armour:5', core: 'bram-core:5', glove: 'hive-glove:5' } }, options);
  expect(mixed.effects.filter(e => !independentOfSet(e))).toHaveLength(1);
});

it('replays matched seeds, scales both halves in later rounds and restores EVEN', () => {
  const shots = [snapshot(12, 1), snapshot(14, 2)], before = structuredClone(EVEN);
  const mock = vi.spyOn(play, 'simulate').mockImplementation((_, __, config) =>
    madeUp(config, config.stage === 12, config.stage === 12 ? 15 : 7));
  try {
    const trial = { shots, tier: 5, factors: FACTORS, bot: 'lazy', neutral: true, reference: true } as const;
    const special = measure({ ...trial, what: 'juno-2', strength: 2 });
    const normal = measure({ ...trial, what: 'rook-0' });
    expect(special).toMatchObject({ was: 2, strong: null, winRate: 0.5 });
    expect(normal.strong).toBe(0.625);
    const configs = mock.mock.calls.map(call => call[2]);
    expect(configs.map(c => [c.stage, c.seed])).toEqual(Array(7).fill([[12, 112], [14, 214]]).flat());
    FACTORS.forEach((k, i) => {
      const config = configs[2 * i]!;
      expect(config.loadout).toHaveLength(2);
      for (const weapon of config.loadout) expect(config.effects).toContainEqual({ kind: 'weapon', weapon, mul: { power: 2 * k } });
    });
    const boosted = configs.at(-1)!;
    for (const weapon of boosted.loadout) expect(boosted.effects).toContainEqual({ kind: 'weapon', weapon, mul: { power: 1.35 } });
    expect(EVEN).toEqual(before);
  } finally {
    mock.mockRestore();
  }
});

it('counts waves and the last boss equally and reports wins separately', () => {
  expect(score({ wavesCleared: 7, bossLeft: null, won: false })).toBe(0.25);
  expect(score({ wavesCleared: 14, bossLeft: 0.3, won: false })).toBe(0.85);
  expect(score({ wavesCleared: 15, bossLeft: 0, won: true })).toBe(1);
});

const plain: Result = { gun: 'rook-0', tier: 5, was: EVEN.rook[0][4], winRate: 0.25, seconds: 1, at: [[0.6, 0.4], [1, 0.5], [1.7, 0.6]], strong: 0.7 };
it('holds noise and wrong-way slopes, limits rises and never cuts beyond the measured low', () => {
  expect(propose(plain, 0.52)).toBe(plain.was);
  expect(propose({ ...plain, at: [[0.6, 0.6], [1, 0.5], [1.7, 0.45]] }, 0.8)).toBe(plain.was);
  expect(propose(plain, 1)).toBe(2 * plain.was);
  // The lower bound follows the measured cell, which changes when guns are tuned.
  const cut = propose(plain, 0.1), floor = plain.was * FACTORS[0];
  expect(cut).toBeGreaterThanOrEqual(floor);
  expect(cut).toBeLessThan(floor + 0.01);
  expect(propose(plain, 0.45)).toBeCloseTo(plain.was * Math.sqrt(0.6), 2);
});

it('uses boosted plain scores for specials and changes only measured cells in the next round', () => {
  const special: Result = { ...plain, gun: 'juno-2', was: EVEN.juno[2][4], strong: null };
  const before = structuredClone(EVEN), { next, text } = report(EVEN, [plain, special]);
  expect(next.juno[2][4]).toBe(2 * special.was);
  expect(text).toContain('Comet (juno-2)');
  expect(text).toContain('25.0%');
  expect(text).toContain('-> keep');
  expect(EVEN).toEqual(before);
  expect(report(next, [{ ...special, was: next.juno[2][4] }]).next).toEqual(next);
  expect(formatEven(next)).toBe(formatEven(before).replace(before.juno[2].join(', '), next.juno[2].join(', ')));
});
