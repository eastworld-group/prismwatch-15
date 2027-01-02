import type { GunId, RunResult, Save } from '../contracts';
import { CHAPTERS } from './stages';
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

/** Cosmetic campaign medals use the existing lifetime counters. They never
 * pay coins, change stats or replace the separate Endless records. */
export const MEDALS = [
  { name: 'Bronze', goal: 'Hold 8 waves' },
  { name: 'Silver', goal: 'Win a stage' },
  { name: 'Gold', goal: 'Beat a chapter boss' },
] as const;
export const medalKey = (gun: GunId) => `campaignMedal:${gun}`;
export const medalLevel = (save: Save, gun: GunId) => Math.min(MEDALS.length, save.counts[medalKey(gun)] ?? 0);
export function campaignLevel({ config, won, wavesCleared }: Pick<RunResult, 'config' | 'won' | 'wavesCleared'>) {
  if (config.endless || !config.gunTier || config.robot === 'rusty' || config.gunBuild === undefined) return 0;
  if (won) return CHAPTERS.some(chapter => chapter.last === config.stage) ? 3 : 2;
  return wavesCleared >= 8 ? 1 : 0;
}
