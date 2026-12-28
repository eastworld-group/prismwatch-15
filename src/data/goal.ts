import { SETS, type Save, type SetId } from '../contracts';

/** The set he builds towards, as its place in SETS plus one. The counters survive every save, so old saves need no change. */
export const GOAL_KEY = 'set:goal';
/** Only what the player picked himself. Until then `save.goal` is a suggestion and changes nothing in his bag. */
export const chosenGoal = ({ counts }: Pick<Save, 'counts'>): SetId | null => SETS[(counts[GOAL_KEY] ?? 0) - 1] ?? null;
/** Remembers that he has worn all six pieces of a set. */
export const setSeen = (set: SetId) => `full-set:${set}`;
