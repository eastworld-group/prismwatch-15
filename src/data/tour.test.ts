import { expect, it } from 'vitest';
import { TUNING } from './tuning';
import { WAVE } from './stages';
import { district, endlessBoss, endlessCrowd, endlessEntryFactor, endlessGrowth, ENDLESS_GOALS, endlessPay, heldWaves, nextChest, PACE, pacedWave, TOUR } from './tour';

it('marks each world finale and the next unclaimed wave', () => {
  expect(TOUR).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  expect([0, 15, 30, 45, 60, 80, 100].map(nextChest)).toEqual([10, 20, 35, 50, 65, 90, undefined]);
});

it('rotates districts between bosses and continues the chest trail through 90', () => {
  expect([1, 14, 15, 30, 45, 60, 225].map(district).every(x => !x)).toBe(true);
  expect([16, 31, 46, 61, 226].map(w => district(w)?.shape)).toEqual(['wall', 'convoy', 'pincer', 'wall', 'pincer']);
  expect([50, 55, 60, 65, 70, 75, 80].map(nextChest)).toEqual([55, 60, 65, 70, 75, 80, 90]);
});

it('keeps climbing smoothly through every goal and preserves old replay growth', () => {
  let last = WAVE.endlessGrowth as number;
  for (let wave = 2; wave <= 250; wave++) {
    const step = endlessGrowth(wave, true);
    expect(step).toBeGreaterThan(1);
    expect(step).toBeLessThanOrEqual(last);
    expect(endlessGrowth(wave)).toBe(WAVE.endlessGrowth);
    last = step;
  }
});

it('grows faster in revision 25 without a jump, and converts old records without giving or taking a chest', () => {
  for (let wave = 2; wave <= 250; wave++) {
    const more = (n: number) => endlessGrowth(n, true, true, true, true) - endlessGrowth(n, true, true, true);
    expect(more(wave)).toBeGreaterThanOrEqual(0);
    expect(more(wave)).toBeLessThanOrEqual(PACE.extra + 1e-9);
    expect(more(wave) - more(wave - 1)).toBeLessThan(0.01);
  }
  const won = (best: number, at: 'wave' | 'old') => ENDLESS_GOALS.filter(g => g[at] <= best).length;
  for (let old = 0, last = 0; old <= 300; old++) {
    const wave = pacedWave(old);
    expect(wave).toBeGreaterThanOrEqual(last);
    expect(wave).toBeLessThanOrEqual(old);
    expect(won(wave, 'wave')).toBe(won(old, 'old'));
    last = wave;
  }
});

it('sustains late pressure for new runs while the previous rules retain their original factors', () => {
  let mobs = 1, boss = 1;
  for (let wave = 2; wave <= 250; wave++) {
    const step = endlessGrowth(wave, true, true);
    expect(step).toBeGreaterThan(1.05);
    expect(endlessGrowth(wave, true)).toBe(1.015 + (1.22 - 1.015) * 7 / (wave + 5));
    expect(step * endlessCrowd(wave)).toBeGreaterThan(mobs);
    expect(step * endlessBoss(wave)).toBeGreaterThan(boss);
    mobs = endlessCrowd(wave);
    boss = endlessBoss(wave);
  }
});

it('raises the coin rate on the next wave after each of the first three bosses', () => {
  const coins = (waves: number) => endlessPay(6, waves, 0, 0).pay;
  for (const [wave, rate] of [[1, 15], [15, 15], [16, 20], [31, 25], [46, 30], [226, 30]] as const) {
    expect(coins(wave) - coins(wave - 1)).toBe(rate);
  }
  expect(heldWaves({ phase: 'draft', wave: 1, waveTick: 0 })).toBe(0);
  expect(heldWaves({ phase: 'draft', wave: 225, waveTick: 240 })).toBe(225);
  expect(heldWaves({ phase: 'combat', wave: 226, waveTick: 10 })).toBe(225);
});

it('vests the entry bonus so restarts never multiply it', () => {
  for (let stage = 1; stage <= 50; stage++) {
    const pay = (waves: number) => endlessPay(stage, waves, 0, 0);
    expect(pay(0).total).toBe(0);
    expect(pay(1).base * 15).toBeLessThanOrEqual(pay(15).base);
    expect(pay(1).total * 60).toBeLessThan(pay(60).total);
  }
});

it('smooths campaign encounter spikes and compresses the late entry gap', () => {
  const hp = (stage: number) => TUNING.stageHp[stage - 1]! * endlessEntryFactor(stage);
  expect(hp(15)).toBeCloseTo(12000);
  expect(hp(30) / hp(15)).toBeLessThan(8); // Previously 33⅓ at the same wave.
  expect(hp(50)).toBeCloseTo(2050000);
  for (let stage = 4; stage <= TUNING.stageHp.length; stage++) {
    const ratio = hp(stage) / hp(stage - 1);
    expect(ratio).toBeGreaterThan(1);
    expect(ratio).toBeLessThan(stage <= 15 ? 1.8 : 1.25);
  }
});

it('pays five regular waves per late boss without increasing the field cap', () => {
  for (const stage of [3, 10, 15, 30, 50]) {
    const bank = (wave: number) => endlessPay(stage, wave, 999999, 999999);
    const normal = bank(59).pay - bank(58).pay;
    for (const wave of [60, 75, 90, 255, 300]) {
      const before = bank(wave - 1), boss = bank(wave);
      expect(boss.pay - before.pay).toBe(5 * normal);
      expect(bank(wave + 1).pay - boss.pay).toBe(normal);
      expect(boss.field - before.field).toBeLessThanOrEqual(Math.ceil(normal * 0.6));
      expect(boss.blocks).toBe(0);
    }
    expect(bank(90).total).toBeGreaterThan(6 * bank(15).total);
  }
  // V17's shorter 66-clear late run still beats 92 clears at stage 15.
  expect(endlessPay(30, 66, 0, 0).total).toBeGreaterThan(endlessPay(15, 92, 0, 0).total);
});
