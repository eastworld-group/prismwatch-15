import type { FamilyId, Save } from '../contracts';
import { FAMILY_IDS } from '../contracts/content';

/** A build is a family with all six steps. Each one pays once when it is first finished, once more when a stage is won with it, and never again. Coins on stage 1. */
export const BUILD_PAY = { made: 60, won: 120 } as const;
/** Steps that finish a build. */
export const BUILD_STEPS = 6;

/** What every shot does once the build is finished, in a few plain words. */
export const BUILD_GIFT: Readonly<Record<FamilyId, string>> = {
  fire: 'every shot explodes in flames',
  ice: 'cold machines take 2.5 times the damage',
  shock: 'every shot jumps to 3 more machines',
  blast: 'every shot blows up wide',
  swarm: 'missiles and drones never stop',
  force: 'every 4th shot hits 6 times as hard',
  city: '+120% damage behind a huge shield',
};

// These lifetime counters round-trip through save cleaning, so old saves need no change.
export const madeKey = (family: FamilyId) => `build:made:${family}`;
export const buildWonKey = (family: FamilyId) => `build:won:${family}`;
/** The build to try next, as its place in FAMILY_IDS plus one. */
export const WISH_KEY = 'build:wish';

type Known = Pick<Save, 'counts'>;
export const buildLog = ({ counts }: Known) => FAMILY_IDS.map(family => ({ family, made: !!counts[madeKey(family)], won: !!counts[buildWonKey(family)] }));
export const wishOf = ({ counts }: Known): FamilyId | null => FAMILY_IDS[(counts[WISH_KEY] ?? 0) - 1] ?? null;
/** What to try after this one: a build never finished first, then one that has not won yet. */
export function nextBuild(save: Known, after: FamilyId | null = null): FamilyId | null {
  const log = buildLog(save), from = after ? FAMILY_IDS.indexOf(after) + 1 : 0;
  const order = [...log.slice(from), ...log.slice(0, from)].filter(b => b.family !== after);
  return (order.find(b => !b.made) ?? order.find(b => !b.won))?.family ?? null;
}
