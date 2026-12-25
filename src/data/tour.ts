import type { SimState } from '../contracts/sim';
import { ECONOMY } from './economy';
import { TUNING } from './tuning';
import { CHAPTERS, WAVE } from './stages';

export const TOUR: readonly number[] = CHAPTERS.map(world => world.last);
export const tourTier = (level: number) => level < 5 ? 8 : 9;

export const ENDLESS_GOALS = [
  { wave: 15, crate: 'salvage' }, { wave: 30, crate: 'salvage' },
  { wave: 45, crate: 'prime' }, { wave: 60, crate: 'prime' },
  { wave: 80, crate: 'prime' }, { wave: 100, crate: 'prime' },
  ...[115, 130, 150, 175, 200, 225, 250].map(wave => ({ wave, crate: 'prime' as const })),
] as const;
export const nextChest = (best: number) => ENDLESS_GOALS.find(g => g.wave > best)?.wave;

// Every 15 clears raise the rate for the next stretch. The last rate continues
// indefinitely. Only incidental income is bounded, to prevent farming one boss.
export const ENDLESS_PAY = { rates: [0.75, 1, 1.25, 1.5], bonus: 0.6, pieceInterval: 2 } as const;

// An end-of-wave draft is already earned. An opening draft has no elapsed ticks.
export const heldWaves = (s: Pick<SimState, 'wave' | 'phase' | 'waveTick'>) =>
  s.wave - 1 + Number(s.phase === 'draft' && s.waveTick > 0);

export function endlessPay(stage: number, waves: number, coins: number, blocked: number) {
  const scale = 1 + ECONOMY.perStage * (stage - 1);
  const { rates, bonus } = ENDLESS_PAY;
  // Vest the entry bonus over the first stretch so repeated one-wave
  // withdrawals cannot collect the whole bonus on every restart.
  const base = Math.floor(Math.round(ECONOMY.base * scale * rates[0]) * Math.min(1, waves / TUNING.waves));
  let units = 0;
  for (const [i, rate] of rates.entries()) {
    const left = waves - i * TUNING.waves;
    if (left <= 0) break;
    units += rate * (i === rates.length - 1 ? left : Math.min(left, TUNING.waves));
  }
  const pay = Math.round(units * ECONOMY.perWave * scale);
  const budget = Math.floor(pay * bonus);
  const field = Math.min(budget, coins);
  const blocks = Math.min(budget - field, Math.round(blocked * ECONOMY.perBlocked * scale));
  return { base, pay, field, blocks, total: base + pay + field + blocks };
}

// Keep the opening playable, then sustain enough growth to catch triple Power picks.
// The second curve is retained so paused runs reconstruct exactly after an update.
export const PRESSURE = { start: 0.29, floor: 1.057, span: 9, boss: 1.55, mobSpan: 18, mobExtra: 4, bossSpan: 45 } as const;

// Start at the old rate. Halve the excess over 1.5% every time the
// denominator doubles. The point budget also keeps climbing each wave.
export function endlessGrowth(wave: number, smooth?: boolean, pressure?: boolean) {
  if (!smooth) return WAVE.endlessGrowth;
  const { floor, span } = pressure ? PRESSURE : { floor: 1.015, span: 7 };
  return floor + (WAVE.endlessGrowth - floor) * span / (span + wave - 2);
}

// Strengthen the crowds between bosses without making a late boss take minutes.
export const endlessCrowd = (wave: number) => 1 + Math.min(PRESSURE.mobExtra, (wave - 1) / PRESSURE.mobSpan);
export const endlessBoss = (wave: number) => PRESSURE.boss * Math.min(1, PRESSURE.bossSpan / wave);

// Every third formation changes with the district. The first fifteen
// waves remain a predictable baseline. The modifiers rotate without stacking.
const DISTRICTS = [
  { name: 'Iron guard', shield: 0.25, speed: 1, shape: 'wall' },
  { name: 'Fast convoy', shield: 0, speed: 1.18, shape: 'convoy' },
  { name: 'Twin assault', shield: 0.12, speed: 1.1, shape: 'pincer' },
] as const;
export function district(wave: number) {
  const block = Math.floor((wave - 1) / TUNING.waves);
  return block > 0 && wave % TUNING.waves ? DISTRICTS[(block - 1) % DISTRICTS.length] : undefined;
}
