import type { SimState } from '../contracts/sim';
import { ECONOMY } from './economy';
import { TUNING } from './tuning';
import { CHAPTERS, WAVE } from './stages';

export const TOUR: readonly number[] = CHAPTERS.map(world => world.last);
export const tourTier = (level: number) => level < 5 ? 8 : 9;

/** Waves that give a chest. `old` is where the same chest was before revision 25, when Endless grew more slowly. */
export const ENDLESS_GOALS = [
  { wave: 10, old: 15, crate: 'salvage' }, { wave: 20, old: 30, crate: 'salvage' },
  { wave: 30, old: 45, crate: 'prime' }, { wave: 35, old: 60, crate: 'prime' },
  { wave: 45, old: 80, crate: 'prime' }, { wave: 50, old: 100, crate: 'prime' },
  ...([[55, 115], [60, 130], [65, 150], [70, 175], [75, 200], [80, 225], [90, 250]] as const).map(([wave, old]) => ({ wave, old, crate: 'prime' as const })),
] as const;
export const nextChest = (best: number) => ENDLESS_GOALS.find(g => g.wave > best)?.wave;

// Every 15 clears raise the rate for the next stretch. The last rate continues
// indefinitely. Only incidental income is bounded, to prevent farming one boss.
export const ENDLESS_PAY = {
  rates: [0.75, 1, 1.25, 1.5], bonus: 0.6, pieceInterval: 2,
  // A clear, including on a repeat run, earns four extra waves at the final rate.
  bountyFrom: 60, bountyWaves: 4,
} as const;

export const bountyWave = (wave: number) => wave >= ENDLESS_PAY.bountyFrom && wave % TUNING.waves === 0;

// An end-of-wave draft is already earned. An opening draft has no elapsed ticks.
export const heldWaves = (s: Pick<SimState, 'wave' | 'phase' | 'waveTick'>) =>
  s.wave - 1 + Number(s.phase === 'draft' && s.waveTick > 0);

export function endlessPay(stage: number, waves: number, coins: number, blocked: number, revision21 = false) {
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
  // Only actual waves expand the field budget. A boss pays once, regardless
  // of the time or number of blocks it took to defeat it.
  const budget = Math.floor(Math.round(units * ECONOMY.perWave * scale) * bonus);
  const bosses = Math.max(0, 1 + Math.floor((waves - ENDLESS_PAY.bountyFrom) / TUNING.waves));
  units += bosses * ENDLESS_PAY.bountyWaves * rates[rates.length - 1]!;
  if (revision21 && waves >= LATE.bounty) {
    const late = 1 + Math.floor((waves - LATE.bounty) / TUNING.waves);
    units += late * LATE.bountyExtra * rates[rates.length - 1]!;
  }
  const pay = Math.round(units * ECONOMY.perWave * scale);
  const field = Math.min(budget, coins);
  const blocks = Math.min(budget - field, Math.round(blocked * ECONOMY.perBlocked * scale));
  return { base, pay, field, blocks, total: base + pay + field + blocks };
}

// Keep the opening playable, then sustain enough growth to catch triple Power picks.
// The second curve is retained so paused runs reconstruct exactly after an update.
export const PRESSURE = { start: 0.29, floor: 1.057, span: 9, boss: 1.55, mobSpan: 18, mobExtra: 4, bossSpan: 45 } as const;

/** Revision 25: every simulated run went to wave 160 and more, a quarter of an hour at ×4. This much more growth in each wave after `from`, reached over `over` waves. */
export const PACE = { from: 10, over: 15, extra: 0.1 } as const;

// Start at the old rate. Halve the excess over 1.5% every time the
// denominator doubles. The point budget also keeps climbing each wave.
export function endlessGrowth(wave: number, smooth?: boolean, pressure?: boolean, revision21?: boolean, revision25?: boolean): number {
  if (revision25) return endlessGrowth(wave, smooth, pressure, revision21) + PACE.extra * Math.min(1, Math.max(0, (wave - PACE.from) / PACE.over));
  if (!smooth) return WAVE.endlessGrowth;
  const { floor, span } = pressure ? PRESSURE : { floor: 1.015, span: 7 };
  const rate = floor + (WAVE.endlessGrowth - floor) * span / (span + wave - 2);
  if (!revision21 || !pressure || wave <= LATE.softenFrom) return rate;
  const blend = Math.min(1, (wave - LATE.softenFrom) / (LATE.settled - LATE.softenFrom));
  return rate + (LATE.growth - rate) * blend;
}

/** The wave of today that is as hard as this wave was before revision 25. A chest that was still to win stays to win. */
export function pacedWave(old: number): number {
  let wave = Math.min(1, old), goal = 1, now = 1;
  for (let n = 2; n <= old; n++) goal *= endlessGrowth(n, true, true, true);
  while (wave < old && (now *= endlessGrowth(wave + 1, true, true, true, true)) <= goal) wave++;
  const next = ENDLESS_GOALS.find(g => g.old > old);
  return next ? Math.min(wave, next.wave - 1) : wave;
}

// Campaign HP compensates for specific encounters. Endless draws the same
// machines everywhere. Interpolate a separate scale between progression
// milestones so clearing a single stage never multiplies the whole field.
// Both the wave planner and the boss builder already include stageHp.
const ENTRY_HP = [
  [1, 10], [2, 90], [3, 140], [5, 320], [7, 800], [10, 2100],
  [12, 5400], [15, 12000], [20, 26000], [25, 52000], [30, 95000],
  [35, 200000], [40, 430000], [45, 945000], [50, 2050000],
] as const;

export function endlessEntryFactor(stage: number) {
  const upper = ENTRY_HP.findIndex(([at]) => at >= stage);
  const [end, high] = ENTRY_HP[upper]!;
  const [start, low] = ENTRY_HP[Math.max(0, upper - 1)]!;
  const hp = stage === end ? high : low + (high - low) * (stage - start) / (end - start);
  return hp / TUNING.stageHp[stage - 1]!;
}

// Late equipment erases the early bosses before the first warning. Ease
// this extra pressure out as regular Endless growth catches up.
export function openingBossFactor(stage: number, wave: number) {
  const left = Math.min(1, Math.max(0, (120 - wave) / 105));
  return 1 + Math.min(15, Math.max(0, stage - 30)) * 0.42 * left * left;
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

// Beyond the fourth boss, invest the growing budget in sturdier machines.
// Spend whole, even points so a final scout always fits the formation.
export const LATE = {
  start: 60, maxFormation: 75, softenFrom: 75, settled: 110, growth: 1.044,
  bossFrom: 45, bossPeak: 105, bossExtra: 1.5, bounty: 90, bountyExtra: 2,
} as const;

export function formationWave(wave: number) {
  return wave <= LATE.start ? wave : Math.min(LATE.maxFormation, LATE.start + Math.ceil((wave - LATE.start) / 2));
}

export function bossPressure(wave: number) {
  return 1 + LATE.bossExtra * Math.max(0, Math.min(1, (wave - LATE.bossFrom) / (LATE.bossPeak - LATE.bossFrom)));
}
