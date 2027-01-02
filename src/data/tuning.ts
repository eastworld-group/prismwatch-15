/** Every balance number that is not a weapon, enemy, card or wave. Bots correct these. */
export const TUNING = {
  // Tiers 2 and 3 have very different crowd coverage before the second weapon.
  earlyWaves: {
    'lance-laser': [1, 1, 1.12, 1.017, .976, .99],
    'siege-rocket': [1, 1, 1.62, 1.266, 1.24, 1.15],
    'buzz-blade': [1, 1, 1.14, .975, 1.035, 1.08],
  } as Readonly<Record<string, readonly number[]>>,
  chapterOne: { 2: 0.97, 3: 1.08, 4: 1.12, 5: 1.48 } as Readonly<Partial<Record<number, number>>>,
  waveTicks: 1200,
  /** Spawning stops this long before the wave ends. */
  spawnTicks: 960,
  waves: 15,
  hpPerPoint: 10,
  /** Gentle at first, so every run gets to build something. Then steeper than the cards grow, so a win is close and a loss comes late. */
  hpGrowth: { early: 1.18, late: [1.42, 1.34, 1.3, 1.28, 1.27], /** Each number of `late` is for this many stages. */ stages: 10, lateFrom: 6 },
  /** One choice after a wave, never more. It takes up to this many earned cards at once, and the card counts that often. The rest waits. */
  cardsPerPick: 3,
  /** Cards still waiting when the last boss comes turn into this much damage each. */
  spareCard: 0.25,
  /** Boss health on each stage, on top of the numbers in bosses.ts and `stageHp`. */
  /** Additional health factors for new campaign runs at the first double twist. */
  // Additional campaign-only adjustments to the mobile curve, after the SS unlock.
  mirrorCirrus: { stage: 24, crowd: 0.9, boss: 0.82 },
  pathWave: { 22: 0.97, 23: 0.92, 24: 0.95, 28: 1.17 } as Readonly<Partial<Record<number, number>>>,
  pathBoss: { 22: 0.95, 23: 0.73, 28: 1.14 } as Readonly<Partial<Record<number, number>>>,
  mobileWave: { 21: 0.91, 22: 0.89, 23: 0.74, 24: 0.82 } as Readonly<Partial<Record<number, number>>>,
  mobileBoss: { 21: 0.83, 22: 0.79, 23: 0.8, 24: 0.85 } as Readonly<Partial<Record<number, number>>>,
  /** Revision 24, campaign only: health jumped tenfold from stage 10 to 12, and stages 11 to 20 took 47 runs of simulated players. Less health for the crowds and for the last bosses there. */
  middleWave: { 11: 0.6, 12: 0.5, 13: 0.55, 14: 0.65, 15: 0.6, 16: 0.55, 17: 0.65, 18: 0.6, 19: 0.65, 20: 0.7, 21: 0.75, 22: 0.8, 23: 0.8, 24: 0.85, 25: 0.85, 26: 0.8, 27: 0.8, 28: 0.7, 29: 0.75, 30: 0.8 } as Readonly<Partial<Record<number, number>>>,
  middleBoss: { 11: 0.55, 12: 0.45, 13: 0.5, 14: 0.6, 15: 0.55, 16: 0.5, 17: 0.6, 18: 0.5, 19: 0.6, 20: 0.65, 21: 0.75, 22: 0.8, 23: 0.8, 24: 0.85, 25: 0.8, 26: 0.75, 27: 0.75, 28: 0.65, 29: 0.7, 30: 0.75 } as Readonly<Partial<Record<number, number>>>,
  /** Revision 25, not in Endless: light machines on top of every wave, as a share of the machines in it. They are quick to fall and pay no energy, so the cards come as before. `light`: the dearest kind that may come as one. */
  crowd: { from: 0.4, step: 0.06, hp: 0.35, light: 3 },
  /** Revision 25, campaign only: health of the crowds and of the last boss on each stage, after the weapons were made equal again. */
  grade: { 2: 0.97, 3: 0.71, 4: 0.79, 5: 0.73, 6: 0.69, 7: 0.89, 8: 0.88, 9: 1.19, 10: 0.78, 11: 1.16, 12: 0.95, 13: 0.91, 14: 1.06, 16: 0.83, 17: 1.08, 18: 1.01, 19: 0.98, 20: 0.83, 21: 1.66, 22: 1.4, 23: 1.61, 24: 1.64, 25: 0.85, 26: 0.87, 27: 1.14, 28: 1.08, 29: 1.19, 30: 1.21, 31: 1.08, 32: 1.49, 33: 1.45, 34: 1.5, 35: 1.1, 36: 1.15, 37: 1.21, 38: 1.31, 39: 1.33, 40: 0.99, 41: 0.77, 42: 0.85, 43: 1.25, 44: 1.82, 45: 1.02, 46: 1.43, 47: 1.31, 48: 1.43, 49: 1.52, 50: 1.58 } as Readonly<Partial<Record<number, number>>>,
  /** Revision 27, campaign only: a finished set wins far more, so each chapter of ten stages has this much more health. */
  rise: [1, 1.35, 1.35, 1.2, 1.15] as readonly number[],
  bossRelief: { 21: 0.80, 24: 0.85 } as Readonly<Partial<Record<number, number>>>,
  bossHp: [5, 10, 18, 23, 26, 22, 24, 23, 20, 32, 16, 18, 17, 20, 29, 32, 22, 21, 32, 36, 16, 16, 12, 18, 18, 18, 16, 15, 18, 17,
    16, 16, 17, 16, 17, 17, 16, 18, 18, 19, 17, 17, 18, 18, 18, 18, 18, 17, 20, 20],
  /** Enemy and boss health on each stage, measured with simulated careers. Not a smooth line: some stages have harder machines, so they get less health. */
  stageHp: [10, 90, 130, 285, 320, 405, 980, 1400, 1500, 1300, 5400, 13000, 14000, 9500, 12000, 14000, 17500, 31000, 25500, 27000, 92000, 68000, 122000, 100000, 125000, 250000, 220000, 410000, 410000, 400000,
    560000, 310000, 390000, 660000, 710000, 1200000, 940000, 1400000, 2100000, 1600000,
    3000000, 3300000, 3700000, 4200000, 4700000, 5300000, 5900000, 6600000, 7500000, 8500000],
  /** Every hit on the city gets this much stronger with each stage after `from`, so a run that kills nothing ends around wave 4 to 7 everywhere. */
  hitGrowth: { from: 5, step: 0.2 },
  /** The first waves of stage 1 are weaker still, so that a very first run gets to build something. */
  welcome: [0.25, 0.4, 0.55, 0.7, 0.85],
  /** Endless starts at this share of the furthest stage won, so it is neither empty for a strong robot nor closed to a weak one. */
  endlessStart: 0.15,
  /** Waves with an elite. */
  eliteWaveHp: 1.35,
  /** A share of an armoured enemy's hit always gets through. */
  minHitShare: 0.2,
  baseHp: 85,
  /** Enemies crossing this line hit the base. */
  baseLine: 850,
  energyPerPoint: 1,
  energyFirstLevel: 4,
  energyPerLevel: 5,
  rerolls: 1,
  bans: 1,
  skipRepair: 6,
  offers: 3,
  /** Where shots start, matching the robot drawing. */
  gun: { x: 302, y: 815 },
  racks: [{ x: 239, y: 810 }, { x: 232, y: 817 }, { x: 248, y: 813 }],
  /** What the gun points at is Locked: it takes more damage and every weapon prefers it. Always on, never held. */
  lock: {
    bonus: 0.25,
    /** Tangent of the cone's half angle, about 6 degrees. */
    halfWidth: 0.105,
    /** Tangents of the maximum turn per tick (3.5° auto, 1.5° assisted) and gun travel (80°). */
    autoTurn: 0.0612, assistTurn: 0.0262, widest: 5.67,
    /** Rusty lines up a new slug more slowly inside 27°. Once aligned it follows at full speed. */
    slugFineWidth: 0.5095, slugTurn: 0.0062,
    /** Keep the current threat unless another lands at least this many ticks earlier. */
    switchTicks: 24,
    /** Tangents of hand capture angles (3°, 6°, 9°), and fraction of angular error corrected. */
    assistWidth: { 1: 0.0524, 2: 0.105, 4: 0.1584 },
    assistShare: { 1: 0.65, 2: 0.95, 4: 1 },
    /** Fade out through the outer part of the cone so the gun releases smoothly. */
    assistFade: 0.18,
    /** How long a hand on the screen wins over the robot, in real-time 60 Hz ticks. */
    handTicks: 150,
    /** The same from revision 25 on while Auto is on: a stray tap barely interrupts it. */
    autoHandTicks: 45,
    /** Revision 25: extra damage on aimed targets from Wide eye and from each Lock echo. With auto aim the wider cone alone was worth 3%, the echo 5%. */
    wideBonus: 0.25, echoBonus: 0.4,
  },
  /** How far behind the first enemy a slug can still hit another one. */
  slugCarry: 160,
  /** Waves after which something else than cards waits, in the very first runs and without plans. */
  visitors: { 3: 'crossroads', 5: 'mechanic', 7: 'crossroads', 10: 'dealer', 11: 'crossroads' },
  /** With plans, two different guests come in every run, each at one of two waves. A short cut never leaves these out. The first one is one of the `early` ones: a copier needs cards to copy. */
  guests: { pool: ['mechanic', 'dealer', 'wreck', 'copier', 'smith'], early: 3, waves: [[4, 5], [8, 10]] },
  maxEnemies: 512,
  maxProjectiles: 768,
  fusion: {
    /** Both colours need a weapon of this rank. */
    rank: 2,
    yellow: { radius: 62, damageShare: 0.4 },
    cyan: { slow: 0.3, slowTicks: 45, pierceShare: 0.6 },
    magenta: { jumps: 2, range: 130, damageShare: 0.5 },
  },
} as const;
