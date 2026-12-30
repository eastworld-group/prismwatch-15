import { SLOTS, type Reach, type CrateId, type RunConfig, type Feature, type ItemSlot, type Save } from '../contracts';
import { openLevel } from './awake';
import { ECONOMY, FEATURE_UNLOCK, slotCost, WONDER } from '../data';

export type Generation = { generation?: number };
export const generationOf = (value: (Save | RunConfig) & Generation) => value.generation ?? 0;
export type Draft = { -readonly [K in keyof Save]: Save[K] } & Generation & {
  rolls?: Partial<Record<CrateId, number>>;
  bought?: Partial<Record<CrateId, Record<number, number>>>;
};

/** Open bought chests first, oldest first. Earned chests use today's odds. */
export function chestWins(s: Draft, crate: CrateId) {
  return Number(Object.keys(s.bought?.[crate] ?? {})[0] ?? s.stagesWon.length);
}
export const bySlot = <T>(get: (slot: ItemSlot) => T) =>
  Object.fromEntries(SLOTS.map(slot => [slot, get(slot)])) as Record<ItemSlot, T>;

export function hasFeature(s: Save, feature: Feature): boolean {
  const rule = FEATURE_UNLOCK[feature];
  // Keep systems already in use before their unlocks moved.
  if (feature === 'turrets' && Object.keys(s.turrets).length) return true;
  if (feature === 'orders' && s.orders.length) return true;
  if (feature === 'ascension' && (s.ascensionKept || s.ascensionBest)) return true;
  return s.runs >= (rule.runs ?? 0) && (!rule.stage || s.stagesWon.includes(rule.stage));
}

/** Legendary and Mythic pieces can lie in his chests. */
export const wonders = (s: Pick<Save, 'stagesWon'>, wins = s.stagesWon.length) => wins >= WONDER.from - 1;

export function slotPrice(s: Save, slot: ItemSlot) {
  return s.levels[slot] < openLevel(s) ? slotCost(s.levels[slot] + 1) : null;
}

/** How far the coins go from `level`, one price after the other. */
export function reach(price: (to: number) => number, level: number, open: number, coins: number): Reach {
  let levels = 0, cost = 0;
  while (level + levels < open && cost + price(level + levels + 1) <= coins) cost += price(level + ++levels);
  return { levels, cost };
}

/** The cheapest next level of all six places, again and again, until nothing can be paid. */
export function reachAll(s: Save): Reach & { to: Record<ItemSlot, number> } {
  const to = { ...s.levels }, open = openLevel(s);
  let levels = 0, cost = 0;
  for (;;) {
    const slot = SLOTS.reduce((a, b) => to[b] < to[a] ? b : a), next = slotCost(to[slot] + 1);
    if (to[slot] >= open || cost + next > s.coins) return { levels, cost, to };
    to[slot]++; levels++; cost += next;
  }
}

const HOUR = 60 * 60 * 1000;
export function patrol(s: Save, now: number) {
  const { perHour, perStage, hours } = ECONOMY.patrol;
  const rate = hasFeature(s, 'patrol') ? perHour + perStage * s.stagesWon.length : 0;
  const elapsed = rate && s.patrolSince && now > s.patrolSince ? (now - s.patrolSince) / HOUR : 0;
  const battles = s.patrolRuns === undefined ? 0 : Math.max(0, s.patrolRuns - s.runs);
  return { coins: Math.floor(Math.min(hours, elapsed) * rate), full: elapsed >= hours && !battles, perHour: rate, battles };
}

export function spent(price: (to: number) => number, level: number) {
  let total = 0;
  for (let to = 2; to <= level; to++) total += price(to);
  return total;
}
