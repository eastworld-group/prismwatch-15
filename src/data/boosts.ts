import type { BoostId } from '../contracts/sim';

/** How a swarm flies. It leaves one by one, fans out, and every missile turns in on its own machine. */
export const SWARM = {
  /** Ticks between two launches. A big swarm launches more at once, so all are out after `within` launches. */
  every: 2, within: 14,
  /** How far to the side the first and the last of a group leave, as a slope against the aim. */
  near: 0.18, far: 1, steps: 4,
  /** Ticks straight ahead. Then the turn grows from `from` by `bend` a tick, up to `most`. A share of the weapon's own turn, 0.12 is 1. */
  coast: 7, from: 0.03, bend: 0.005, most: 0.4, turn: 0.12,
  /** Share of the full speed at the start, what it gains a tick, and the most. */
  slow: 0.75, gain: 0.012, fast: 1.5,
  /** The big last ones: damage against a common missile, and their blast. */
  queen: { damage: 3, radius: 62, share: 0.6, speed: 0.85 },
} as const;

/**
 * How much of the extra shots of the gear a weapon fires at each level in the run. Every level card adds shots that can be seen,
 * however strong the gear is. Fewer shots hit harder, so a volley always does the same damage.
 */
export const VOLLEY = {
  share: [0.1, 0.4, 0.7, 1],
  /** From these waves on one card offers level 2, 3 and 4 of the main weapon, unless a hand just before had it. */
  due: [2, 5, 9],
} as const;

/** Shots that jump from machine to machine, and back off the sides of the field when there is nobody left. */
export const RICOCHET = {
  speed: 15, range: 330, ticks: 200,
  /** A weapon starts at most one every so many ticks. What it hits in between is saved up for the next. */
  gap: 8,
  /** Never more of them than this in the air. */
  most: 70,
  /** What is left of its strength after each bounce. */
  keeps: 0.85,
} as const;

/** What is in the capsule of a courier or a small boss. One at a time. */
export const BOOST = {
  flight: 48,
  ticks: { overdrive: 480, ricochet: 480, freeze: 300, rain: 420 } as Readonly<Record<BoostId, number>>,
  rate: 1.7,
  ricochet: { bounces: 3, share: 0.5 },
  /** Everything stands still for so long, then stays slow until it ends. */
  freeze: { ticks: 120, slow: 0.4 },
  rain: { every: 18, count: 2, seconds: 0.3 },
} as const;
/** What the player reads when Rusty catches one. */
export const BOOST_TEXT: Readonly<Record<BoostId, { readonly name: string; readonly text: string }>> = {
  overdrive: { name: 'Overdrive', text: 'Weapons fire 70% faster' }, ricochet: { name: 'Ricochet', text: 'Every shot bounces' },
  freeze: { name: 'Freeze', text: 'Everything stands still' }, rain: { name: 'Missile rain', text: 'Missiles from all sides' },
};
