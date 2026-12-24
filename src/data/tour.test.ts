import { expect, it } from 'vitest';
import { WAVE } from './stages';
import { endlessGrowth, nextChest, TOUR } from './tour';

it('marks each world finale and the next unclaimed wave', () => {
  expect(TOUR).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  expect([0, 15, 30, 45, 60, 80, 100].map(nextChest)).toEqual([15, 30, 45, 60, 80, 100, undefined]);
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
