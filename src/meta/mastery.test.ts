import { describe, expect, it } from 'vitest';
import type { GunId, RunResult } from '../contracts';
import { bestKey, gunRecord, masteryKey } from '../data/mastery';
import { createMeta, finishRun, runConfig } from './index';
import { clean, fromText, newSave, pack, toText } from './save';

function equipped(gun: GunId) {
  return clean({
    ...newSave(), runs: 8, stagesWon: [1, 2, 3, 4, 5, 6], bestEndless: 150,
    bag: { 'rook-0:4': 1, 'rook-1:4': 1, 'rook-2:4': 1 }, worn: { gun: `${gun}:4` },
  })!;
}

const start = equipped('rook-0');
function run(clears: number, gun: GunId = 'rook-0'): RunResult {
  return {
    config: runConfig(equipped(gun), { seed: 27, stage: 3, endless: true }),
    won: false, wavesCleared: clears, ticks: 1, level: 1, kills: 100, hp: 0, maxHp: 85,
    bosses: Array.from({ length: Math.floor(clears / 15) }, () => 'rivetmaw' as const),
    cards: [], blocked: 0, coins: 0, fusions: [], elites: 0, bombs: { popped: 0, landed: 0 },
    perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {},
  };
}

describe('Endless gun mastery', () => {
  it('pays crossed boss clears automatically, once per gun, and still tracks later records', () => {
    const first = finishRun(start, run(61));
    expect(first.rewards.newBest).toBe(false);
    expect(first.rewards.mastery).toEqual({ gun: 'rook-0', best: 61, previous: 0, level: 3, coins: 350 });
    expect(first.rewards.parts).toContainEqual({ label: 'Gun mastery', amount: 350 });
    expect(first.rewards.parts.reduce((n, part) => n + part.amount, 0)).toBe(first.save.coins - start.coins);
    expect(gunRecord(start, 'rook-0')).toEqual({ best: 0, level: 0 });
    const restored = fromText(toText(first.save))!;
    for (const clears of [30, 61, 62]) {
      const again = finishRun(restored, run(clears));
      expect(again.rewards.mastery).toMatchObject({ best: Math.max(61, clears), previous: 61, coins: 0 });
      expect(again.rewards.parts.some(p => p.label === 'Gun mastery')).toBe(false);
    }
    const last = finishRun(restored, run(120));
    expect(last.rewards.mastery).toMatchObject({ level: 5, coins: 700 });
    expect(finishRun(last.save, run(160)).rewards.mastery).toMatchObject({ best: 160, level: 5, coins: 0 });
  });

  it('uses the original build, including alternate and combined guns, across rack changes', () => {
    const alternate = finishRun(start, run(15, 'rook-1'));
    const combined = finishRun(alternate.save, run(15, 'rook-2'));
    expect(alternate.rewards.mastery).toMatchObject({ gun: 'rook-1', coins: 50 });
    expect(combined.rewards.mastery).toMatchObject({ gun: 'rook-2', coins: 50 });
    expect(gunRecord(combined.save, 'rook-0').best).toBe(0);
    expect(gunRecord(combined.save, 'rook-1').best).toBe(15);
    const result = run(15, 'rook-1');
    expect(finishRun(combined.save, { ...result, config: { ...result.config, gunTier: 1 } }).rewards.mastery?.coins).toBe(0);
  });

  it('requires a kill and a clear together, including a cash-out during the draft', () => {
    const cash = { ...run(14), cashedOut: true, cashOutWave: 15 };
    const before = finishRun(start, cash);
    expect(before.rewards.mastery).toMatchObject({ best: 14, coins: 0 });
    expect(finishRun(start, { ...cash, bosses: ['rivetmaw'] }).rewards.mastery?.coins).toBe(0);
    expect(finishRun(start, { ...cash, wavesCleared: 15 }).rewards.mastery?.coins).toBe(0);
    const draft = { ...cash, ...run(15) };
    expect(finishRun(start, { ...draft, cashOutWave: 14 }).rewards.mastery?.coins).toBe(0);
    const banked = finishRun(before.save, draft);
    expect(banked.rewards.mastery).toMatchObject({ best: 15, coins: 50 });
    expect(finishRun(banked.save, { ...draft, cashOutWave: 16 }).rewards.mastery?.coins).toBe(0);
  });

  it('preserves paid runs across tabs and cleans invalid imported counters', () => {
    const items = new Map([['prismwatch.v6.a', pack(start)]]);
    const box = { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => { items.set(k, v); } };
    const a = createMeta(box), b = createMeta(box), result = run(30);
    expect(a.finish(result, 27)?.mastery?.coins).toBe(150);
    expect(b.finish(result, 27)).toBeNull();
    expect(b.importText(a.exportText())).toBe(true);
    expect(b.finish(result, 28)?.mastery?.coins).toBe(0);
    const repaired = clean({ ...start, counts: { [bestKey('rook-0')]: -8, [masteryKey('rook-0')]: '5' } })!;
    expect(gunRecord(repaired, 'rook-0')).toEqual({ best: 0, level: 0 });
  });

  it('leaves earlier battles, campaign runs and popguns alone', () => {
    const r = run(15);
    for (const config of [
      { ...r.config, revision20: undefined }, { ...r.config, revision20: false },
      { ...r.config, endless: false }, runConfig(newSave(), { seed: 1, stage: 1, endless: true }),
    ]) {
      const out = finishRun(start, { ...r, config });
      expect(out.rewards.mastery).toBeUndefined();
      expect(gunRecord(out.save, 'rook-0')).toEqual({ best: 0, level: 0 });
    }
  });
});

it('awards each campaign medal once to the actual weapon and retains it through export', () => {
  const fight = (waves: number, stage = 3): RunResult => ({
    ...run(waves), config: runConfig(start, { stage, endless: false, seed: 27 }), won: waves === 15,
  });
  const bronze = finishRun(equipped('rook-1'), fight(8));
  expect(bronze.rewards.medal).toEqual({ gun: 'rook-0', level: 1 });
  expect(finishRun(bronze.save, fight(9)).rewards.medal).toBeUndefined();
  const silver = finishRun(bronze.save, fight(15));
  expect(silver.rewards.medal?.level).toBe(2);
  const gold = finishRun(silver.save, fight(15, 5));
  expect(gold.rewards.medal?.level).toBe(3);
  expect(finishRun(gold.save, fight(15, 5)).rewards.medal).toBeUndefined();
  expect(finishRun(start, fight(7)).rewards.medal).toBeUndefined();
  expect(finishRun(start, run(15)).rewards.medal).toBeUndefined();
  expect(fromText(toText(gold.save))?.counts['campaignMedal:rook-0']).toBe(3);
});
