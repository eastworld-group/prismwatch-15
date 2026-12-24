import { CHAPTERS, WAVE } from './stages';

export const TOUR: readonly number[] = CHAPTERS.map(world => world.last);
export const tourTier = (level: number) => level < 5 ? 8 : 9;

export const ENDLESS_GOALS = [
  { wave: 15, crate: 'salvage' }, { wave: 30, crate: 'salvage' },
  { wave: 45, crate: 'prime' }, { wave: 60, crate: 'prime' },
  { wave: 80, crate: 'prime' }, { wave: 100, crate: 'prime' },
] as const;
export const nextChest = (best: number) => ENDLESS_GOALS.find(g => g.wave > best)?.wave;

// Leave room for the one-time chests. The combined bonus for blocks and
// field coins cannot exceed half the reduced wave pay.
export const ENDLESS_PAY = { share: 0.5, bonus: 0.5, pieceInterval: 2 } as const;

// Start at the old rate. Halve the excess over 1.5% every time the
// denominator doubles. The point budget also keeps climbing each wave.
export function endlessGrowth(wave: number, smooth?: boolean) {
  if (!smooth) return WAVE.endlessGrowth;
  const floor = 1.015, span = 7;
  return floor + (WAVE.endlessGrowth - floor) * span / (span + wave - 2);
}
