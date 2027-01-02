import { SETS, type Save, type SetId } from '../contracts';

/** The set he builds towards, as its place in SETS plus one. The counters survive every save, so old saves need no change. */
export const GOAL_KEY = 'set:goal';
/** Only what the player picked himself. Until then `save.goal` is a suggestion and changes nothing in his bag. */
export const chosenGoal = ({ counts }: Pick<Save, 'counts'>): SetId | null => SETS[(counts[GOAL_KEY] ?? 0) - 1] ?? null;
/** Remembers that he has worn all six pieces of a set. */
export const setSeen = (set: SetId) => `full-set:${set}`;

/** Earn the two armour bonuses first. The pack completes the six-piece suit.
 * Rotate the order by set so every slot can drop in the opening chapter. */
const clothing = ['armour', 'helmet', 'glove', 'core'] as const;
const unlocked = [0, 4, 6, 10] as const;
export function slotOpen(set: SetId, slot: keyof Save['worn'], wins: number) {
  if (slot === 'gun') return true;
  if (slot === 'pack') return wins >= 16;
  return wins >= unlocked[(clothing.indexOf(slot) + SETS.indexOf(set)) % clothing.length]!;
}
