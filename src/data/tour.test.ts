import { expect, it } from 'vitest';
import { WAVE } from './stages';
import { district, endlessBoss, endlessCrowd, endlessGrowth, endlessPay, heldWaves, nextChest, TOUR } from './tour';

it('marks each world finale and the next unclaimed wave', () => {
  expect(TOUR).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  expect([0, 15, 30, 45, 60, 80, 100].map(nextChest)).toEqual([15, 30, 45, 60, 80, 100, 115]);
});

it('rotates districts between bosses and continues the chest trail through 250', () => {
  expect([1, 14, 15, 30, 45, 60, 225].map(district).every(x => !x)).toBe(true);
  expect([16, 31, 46, 61, 226].map(w => district(w)?.shape)).toEqual(['wall', 'convoy', 'pincer', 'wall', 'pincer']);
  expect([100, 115, 130, 150, 175, 200, 225].map(nextChest)).toEqual([115, 130, 150, 175, 200, 225, 250]);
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
