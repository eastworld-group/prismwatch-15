import type { HookId, Legend, SetId } from '../contracts';

const power = (hook: HookId, name: string, text: readonly [string, string], legendary: Readonly<Record<string, number>>, mythic: Readonly<Record<string, number>>): Legend =>
  ({ name, text, effect: [{ kind: 'behaviour', hook, params: legendary }, { kind: 'behaviour', hook, params: { ...legendary, ...mythic } }] });

/**
 * The Legendary form of each weapon: a name of its own and one power that no other weapon has. Mythic is the same power, a clear step further.
 * `every` and `ticks` are ticks, `seconds` is damage: what all weapons together do in that time, so a power is worth the same early and late.
 * Special weapons have the powers of both parents.
 */
export const LEGENDS: Readonly<Record<SetId, readonly [Legend, Legend]>> = {
  rook: [
    power('legend-geyser', 'Old Faithful', ['Every crater erupts three more times', 'Every crater erupts five more times, and wider'],
      { bursts: 3, every: 34, radius: 78, seconds: 0.055, most: 4 }, { bursts: 5, radius: 104 }),
    power('legend-split', 'The Landslide', ['Rocks break in two at the first hit and at the walls', 'Rocks break in three at the first hit and at the walls'],
      { pieces: 2, breaks: 2, size: 0.72, share: 0.3, fan: 0.55, most: 40 }, { pieces: 3, share: 0.2 }),
  ],
  juno: [
    power('legend-star', 'Broadway Star', ['Every 4 seconds beams draw a star through the crowd', 'Every 4 seconds a star with eight points, and a flash in it'],
      { every: 240, points: 5, radius: 150, width: 12, line: 5, seconds: 0.22, flash: 0 }, { points: 8, radius: 175, seconds: 0.15, flash: 0.25 }),
    power('legend-bird', 'The Firebird', ['Every 6 seconds a bird of fire sweeps through the crowd', 'Every 6 seconds two birds of fire cross the crowd'],
      { every: 360, birds: 1, speed: 6.5, radius: 50, seconds: 0.75, fire: 0.08, fireTicks: 100, fireRadius: 40, drop: 13 }, { birds: 2, seconds: 0.5 }),
  ],
  nix: [
    power('legend-carousel', 'The Carousel', ['A ring of five blades circles the crowd', 'A ring of eight blades circles the crowd, for longer'],
      { every: 270, blades: 5, radius: 72, width: 34, ticks: 120, pulse: 12, seconds: 0.3 }, { blades: 8, radius: 92, ticks: 170 }),
    power('legend-vanish', 'The Vanishing Act', ['Gravity slams send machines back to the top', 'They also lose a third of their health on the way'],
      { most: 4, y: 26, hurt: 0 }, { most: 7, hurt: 0.33 }),
  ],
  hive: [
    power('legend-finale', 'Fourth of July', ['The last missile bursts into a ring of fireworks', 'The last missile bursts into two rings of fireworks'],
      { rings: 1, sparks: 8, reach: 74, radius: 40, wait: 3, seconds: 0.09 }, { rings: 2, seconds: 0.13 }),
    power('legend-orb', 'Saint Elmo', ['Ball lightning stays in the crowd and strikes five times', 'Two balls of lightning strike ten times each'],
      { every: 300, orbs: 1, strikes: 5, pulse: 22, jumps: 3, range: 210, seconds: 0.5 }, { orbs: 2, strikes: 10, seconds: 0.25 }),
  ],
  isla: [
    power('legend-mirror', 'The Mirror Ball', ['A mirror ball turns four beams across the sky', 'A mirror ball turns eight beams across the sky'],
      { every: 420, beams: 4, reach: 270, width: 9, ticks: 180, pulse: 6, y: 300, seconds: 0.02 }, { beams: 8 }),
    power('legend-palace', 'The Winter Palace', ['Every 8 seconds a wall of ice holds everything back', 'The wall of ice holds longer, then bursts into splinters'],
      { every: 480, ticks: 120, above: 70, y: 600, splinters: 0, seconds: 0 }, { ticks: 180, splinters: 9, seconds: 0.35 }),
  ],
  bram: [
    power('legend-dipper', 'The Big Dipper', ['Saws take one more round, much larger', 'Saws take two more rounds, larger each time'],
      { rounds: 1, grow: 1.45, share: 0.1 }, { rounds: 2, share: 0.09 }),
    power('legend-train', 'The Night Train', ['An armoured train rolls along the wall and fires', 'A longer train, more often, with more guns'],
      { every: 660, wagons: 3, gap: 62, speed: 2.6, reload: 26, seconds: 1.6 }, { every: 480, wagons: 5, seconds: 1.2 }),
  ],
  cosmo: [
    power('legend-crown', 'Saturn’s Crown', ['The last ring of a shot stays and glows for 3 seconds', 'Two rings stay and glow for 5 seconds'],
      { most: 1, ticks: 180, size: 84, pulse: 15, seconds: 0.25 }, { most: 2, ticks: 300, seconds: 0.2 }),
    power('legend-dance', 'The Charleston', ['Every fourth blast makes all machines dance', 'Every third blast makes them dance, and for longer'],
      { every: 4, ticks: 75, sway: 2.2, beat: 15, reach: 60, seconds: 0.06 }, { every: 3, ticks: 120 }),
  ],
};

/** Shapes of the powers as plain numbers, because sines differ between browsers. The points of a star are in the order in which it is drawn. */
export const SHAPES = {
  star5: [[0, -1], [0.5878, 0.809], [-0.9511, -0.309], [0.9511, -0.309], [-0.5878, 0.809]],
  star8: [[0, -1], [0.7071, 0.7071], [-1, 0], [0.7071, -0.7071], [0, 1], [-0.7071, -0.7071], [1, 0], [-0.7071, 0.7071]],
  /** Cosine and sine of one part of a full turn. */
  part: { 4: [0, 1], 5: [0.30902, 0.95106], 8: [0.70711, 0.70711] } as Readonly<Record<number, readonly [number, number]>>,
  /** And of one tick of turning. */
  carousel: [0.99396, 0.10978], mirror: [0.99954, 0.03034],
} as const;
