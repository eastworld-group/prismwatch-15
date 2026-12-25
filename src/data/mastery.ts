import type { GunId, Save } from '../contracts';
import { TUNING } from './tuning';

/** One payment per gun at each full boss clear. Longer runs can earn several at once. */
export const GUN_MASTERY = [
  { bosses: 1, coins: 50 },
  { bosses: 2, coins: 100 },
  { bosses: 4, coins: 200 },
  { bosses: 6, coins: 300 },
  { bosses: 8, coins: 400 },
].map(goal => ({ ...goal, wave: goal.bosses * TUNING.waves }));

// These lifetime counters already round-trip through save cleaning. They are
// maxima, never additions. The paid level is independent of the wave record.
export const bestKey = (gun: GunId) => `endlessBest:${gun}`;
export const masteryKey = (gun: GunId) => `endlessMastery:${gun}`;

export function gunRecord(save: Save, gun: GunId) {
  const best = save.counts[bestKey(gun)] ?? 0;
  const level = Math.min(GUN_MASTERY.length, save.counts[masteryKey(gun)] ?? 0);
  return { best, level };
}
