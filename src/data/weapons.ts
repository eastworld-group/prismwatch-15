import type { WeaponDef } from '../contracts/content';

/**
 * Homing shots never miss, so they hit for less than a beam or a rail that has to be aimed. The simulated players set the balance.
 * Beams: `dps`. Shots: `damage` each, every `cooldown` ticks.
 */
export const WEAPONS: readonly WeaponDef[] = [
  {
    id: 'popgun', name: 'Popgun', colour: 'green', role: 'damage', range: 1100,
    job: 'One barrel. It mostly works',
    ranks: [
      { text: 'Fires single shots at the nearest machine', stats: { power: 1, cooldown: 34, count: 1, damage: 20, speed: 13 } },
      { text: 'Two shots at once', behaviour: 'double', stats: { power: 1, cooldown: 34, count: 2, damage: 14, speed: 13 } },
      { text: 'Heavier shots, fired faster', stats: { power: 1, cooldown: 29, count: 2, damage: 16, speed: 14 } },
      { text: 'Shots go through 2 enemies', behaviour: 'pierce', stats: { power: 1, cooldown: 27, count: 2, damage: 18, speed: 15, pierce: 2 } },
    ],
  },
  {
    id: 'seeker-missiles', name: 'Swarm Missiles', colour: 'green', role: 'damage', range: 900,
    job: 'Homing volleys that hunt',
    ranks: [
      { text: 'Fires homing missiles one by one', stats: { power: 1, cooldown: 66, count: 3, damage: 2.8, splash: 0, turn: 0.12, speed: 7.5 } },
      { text: 'Heavier missiles, plus a giant at the end', behaviour: 'queen', stats: { power: 1, cooldown: 66, count: 4, damage: 3.5, splash: 0, turn: 0.14, speed: 8, queens: 1 } },
      { text: '1 more missile, and all hit harder', stats: { power: 1, cooldown: 60, count: 5, damage: 4, splash: 0, turn: 0.15, speed: 8.5, queens: 1 } },
      { text: 'Missiles split up, then burst into two', behaviour: 'burst', stats: { power: 1, cooldown: 60, count: 5, damage: 4.8, splash: 0, turn: 0.16, speed: 9, queens: 1, spread: 1, minis: 2, miniDamage: 1.7 } },
    ],
  },
  {
    id: 'buzz-blade', name: 'Buzz Blade', colour: 'blue', role: 'damage', range: 800,
    job: 'Cuts through a line on the way out and back',
    ranks: [
      { text: 'Cuts through enemies twice, out and back', stats: { power: 1, cooldown: 72, count: 1, damage: 4.5, speed: 42, width: 46, reach: 800 } },
      { text: 'Slows enemies for the return cut', behaviour: 'snag', stats: { power: 1, cooldown: 72, count: 1, damage: 8, speed: 42, width: 50, reach: 800, slow: 0.35, slowTicks: 90 } },
      { text: 'A wider blade bites deeper', stats: { power: 1, cooldown: 70, count: 1, damage: 14, speed: 44, width: 60, reach: 800, slow: 0.35, slowTicks: 90 } },
      { text: 'Jumps to two more enemies before returning', behaviour: 'star', stats: { power: 1, cooldown: 70, count: 1, damage: 25, hops: 2, speed: 44, width: 60, reach: 800, slow: 0.35, slowTicks: 90 } },
    ],
  },
  {
    id: 'lance-laser', name: 'Lance Laser', colour: 'red', role: 'damage', range: 820,
    job: 'Beam that grows on one target',
    ranks: [
      { text: 'A beam that gets stronger the longer it hits', stats: { power: 1, dps: 14.5, rampMax: 2.4, rampTicks: 150, beams: 1, keep: 0 } },
      { text: 'Keeps half its strength when it changes target', behaviour: 'keep-ramp', stats: { power: 1, dps: 17.5, rampMax: 2.6, rampTicks: 140, beams: 1, keep: 0.5 } },
      { text: 'Burns hotter', stats: { power: 1, dps: 24, rampMax: 2.8, rampTicks: 130, beams: 1, keep: 0.5 } },
      { text: 'Pierces every enemy in its path', behaviour: 'pierce', stats: { power: 1, dps: 25.5, rampMax: 3, rampTicks: 120, beams: 1, fullLine: 1, extraPierceShare: 0.2, keep: 0.6 } },
    ],
  },
  {
    id: 'siege-rocket', name: 'Boom Rocket', colour: 'red', role: 'damage', range: 860,
    job: 'Slow, with a huge blast',
    ranks: [
      { text: 'A heavy rocket with a big blast', stats: { power: 1, cooldown: 170, count: 1, damage: 78, splash: 72, turn: 0.05, speed: 4.6 } },
      { text: 'Leaves burning ground', behaviour: 'burn', stats: { power: 1, cooldown: 165, count: 1, damage: 90, splash: 78, turn: 0.05, speed: 4.8, burnDps: 27, burnTicks: 120 } },
      { text: 'Bigger warhead', stats: { power: 1, cooldown: 155, count: 1, damage: 126, splash: 92, turn: 0.055, speed: 5, burnDps: 36, burnTicks: 130 } },
      { text: 'One bomb, one huge blast', behaviour: 'bomb', stats: { power: 1, cooldown: 155, count: 1, damage: 265, splash: 152, turn: 0.06, speed: 5.2, bomb: 1 } },
    ],
  },
  {
    id: 'cryo-beam', name: 'Cryo Beam', colour: 'blue', role: 'control', range: 760,
    job: 'Slows whatever it touches',
    ranks: [
      { text: 'Slows its target by 45%', stats: { power: 1, dps: 30, slow: 0.45, slowTicks: 50, beams: 1 } },
      { text: 'Reaches 1 more target', behaviour: 'split', stats: { power: 1, dps: 36, slow: 0.45, slowTicks: 60, beams: 2 } },
      { text: 'Colder, for longer', stats: { power: 1, dps: 48, slow: 0.55, slowTicks: 80, beams: 2 } },
      { text: 'Frozen enemies shatter on death, hurting neighbours', behaviour: 'freeze', stats: { power: 1, dps: 57, shatter: 26, shardRadius: 89, slow: 0.6, slowTicks: 90, beams: 3, freezeEvery: 180, freezeTicks: 45 } },
    ],
  },
  {
    id: 'scorch-jet', name: 'Flamethrower', colour: 'red', role: 'damage', range: 330,
    job: 'Burns everything close by',
    ranks: [
      { text: 'Scorches nearby enemies and sets them on fire', stats: { power: 1, beams: 1, dps: 36, cone: 0.94, burnDps: 20, burnTicks: 90 } },
      { text: 'A wider flame slows enemies', behaviour: 'smoke', stats: { power: 1, beams: 1, dps: 48, cone: 0.9, burnDps: 28, burnTicks: 100, slow: 0.2, slowTicks: 45 } },
      { text: 'Hotter flames burn longer', stats: { power: 1, beams: 1, dps: 68, cone: 0.9, burnDps: 40, burnTicks: 120, slow: 0.25, slowTicks: 60 } },
      { text: 'Flames leave burning ground', behaviour: 'inferno', stats: { power: 1, beams: 1, dps: 88, cone: 0.85, burnDps: 56, burnTicks: 150, slow: 0.3, slowTicks: 75, groundDps: 16, groundRadius: 78, groundTicks: 120, groundEvery: 30 } },
    ],
  },
  {
    id: 'rail-driver', name: 'Rail Driver', colour: 'green', role: 'damage', range: 900,
    job: 'Drills through a whole line',
    ranks: [
      { text: 'Fires through every enemy in a line', stats: { power: 1, cooldown: 100, count: 1, damage: 64.5 } },
      { text: 'Each hit throws off sparks that jump once', behaviour: 'sparks', stats: { power: 1, cooldown: 100, count: 1, damage: 78.5, jumps: 1, jumpRange: 90, jumpShare: 0.3 } },
      { text: 'Stronger shots with longer sparks', stats: { power: 1, cooldown: 100, count: 1, damage: 101, jumps: 1, jumpRange: 125, jumpShare: 0.4 } },
      { text: 'Fires down two lines', behaviour: 'fork', stats: { power: 1, cooldown: 100, count: 2, damage: 106.5, jumps: 1, jumpRange: 140, jumpShare: 0.4 } },
    ],
  },
  {
    id: 'arc-coil', name: 'Arc Coil', colour: 'green', role: 'damage', range: 850,
    job: 'Jumps between close enemies',
    ranks: [
      { text: 'Lightning jumps twice', stats: { power: 1, cooldown: 60, count: 1, damage: 32, jumps: 2, jumpRange: 130, jumpShare: 0.5 } },
      { text: 'Lightning slows enemies and jumps once more', behaviour: 'shock', stats: { power: 1, cooldown: 60, count: 1, damage: 42, jumps: 3, jumpRange: 140, jumpShare: 0.5, slow: 0.2, slowTicks: 45 } },
      { text: 'Longer jumps and stronger shocks', stats: { power: 1, cooldown: 55, count: 1, damage: 51, jumps: 4, jumpRange: 165, jumpShare: 0.55, slow: 0.25, slowTicks: 60 } },
      { text: 'A storm cloud strikes nearby foes for three seconds', behaviour: 'thunder', stats: { power: 1, cooldown: 50, count: 1, damage: 55, jumps: 5, jumpRange: 180, jumpShare: 0.6, slow: 0.3, slowTicks: 75, stormTicks: 180, stormEvery: 30, stormRange: 148, stormShare: 0.22, stormLimit: 6, stormHeight: 62 } },
    ],
  },
  {
    id: 'gravity-charge', name: 'Gravity Staff', colour: 'green', role: 'control', range: 900,
    job: 'Shoots black holes that lift and slam a crowd',
    ranks: [
      { text: 'One field lifts and slams a crowd', stats: { power: 1, cooldown: 198, count: 1, damage: 6, speed: 6, turn: 0.1, splash: 79, pull: 80 } },
      { text: 'Slows enemies after the slam', behaviour: 'drag', stats: { power: 1, cooldown: 186, count: 1, damage: 8, speed: 6, turn: 0.1, splash: 86, pull: 92, slow: 0.35, slowTicks: 60 } },
      { text: 'A wider, stronger slam', stats: { power: 1, cooldown: 174, count: 1, damage: 11, speed: 7, turn: 0.12, splash: 101, pull: 108, slow: 0.4, slowTicks: 75 } },
      { text: 'Slam again at half strength', behaviour: 'echo', stats: { power: 1, cooldown: 162, count: 1, damage: 14, speed: 7, turn: 0.12, splash: 108, pull: 120, slow: 0.45, slowTicks: 90, echo: 0.5 } },
    ],
  },
  {
    id: 'shield-pylon', name: 'Shield Pylon', colour: 'blue', role: 'defence', range: 220,
    job: 'Builds a shield that bursts when broken',
    ranks: [
      { text: 'A shield for the city, up to 15. Bursts when broken', stats: { power: 1, cooldown: 240, barrier: 5, barrierMax: 15, burst: 16 } },
      { text: 'The burst slows nearby enemies', behaviour: 'brake', stats: { power: 1, cooldown: 225, barrier: 7, barrierMax: 21, burst: 22, slow: 0.4, slowTicks: 90 } },
      { text: 'Builds a stronger shield faster', stats: { power: 1, cooldown: 210, barrier: 9, barrierMax: 30, burst: 30, slow: 0.5, slowTicks: 100 } },
      { text: 'The burst leaves three mines', behaviour: 'minefield', stats: { power: 1, cooldown: 180, barrier: 12, barrierMax: 40, burst: 38, slow: 0.6, slowTicks: 120, mines: 3, mineDamage: 15 } },
    ],
  },
  {
    id: 'ray-gun', name: 'Ray Gun', colour: 'green', role: 'damage', range: 900,
    job: 'Rings that grow and pass through',
    ranks: [
      { text: 'Fires a glowing ring that grows on its way', stats: { power: 1, cooldown: 84, count: 1, damage: 15, speed: 8, width: 18, grow: 0.54 } },
      { text: 'One more ring follows', behaviour: 'follow', stats: { power: 1, cooldown: 84, count: 2, damage: 15, speed: 8, width: 18, grow: 0.54 } },
      { text: 'Brighter rings hit harder', stats: { power: 1, cooldown: 80, count: 2, damage: 21, speed: 8.5, width: 20, grow: 0.6 } },
      { text: 'Rings slow what they pass through', behaviour: 'haze', stats: { power: 1, cooldown: 76, count: 2, damage: 27, speed: 8.5, width: 20, grow: 0.6, slow: 0.35, slowTicks: 70 } },
    ],
  },
  {
    id: 'sonic-horn', name: 'Sonic Horn', colour: 'blue', role: 'control', range: 700,
    job: 'Sound waves that push back',
    ranks: [
      { text: 'A sound wave pushes machines back and shakes armour loose', stats: { power: 1, cooldown: 108, count: 1, damage: 17, speed: 9, width: 42, grow: 0.36, push: 22, shake: 0.3 } },
      { text: 'Machines stay dizzy and slow for a moment', behaviour: 'dizzy', stats: { power: 1, cooldown: 108, count: 1, damage: 22, speed: 9, width: 42, grow: 0.36, push: 26, shake: 0.35, slow: 0.3, slowTicks: 60 } },
      { text: 'Louder waves reach wider', stats: { power: 1, cooldown: 102, count: 1, damage: 30, speed: 9.5, width: 50, grow: 0.42, push: 30, shake: 0.4, slow: 0.3, slowTicks: 70 } },
      { text: 'One more wave follows', behaviour: 'encore', stats: { power: 1, cooldown: 102, count: 2, damage: 30, speed: 9.5, width: 50, grow: 0.42, push: 30, shake: 0.5, slow: 0.35, slowTicks: 80 } },
    ],
  },
];

/** Defaults shared by rank, trait, card and skill effects. */
export const COMBAT = {
  /** The giant beam of a full Laser set: half its width at each weapon level, as a share of `wide`. Without it a beam reaches `beamEdge` to each side. */
  giant: { wide: 70, grow: [0.45, 0.62, 0.8, 1], cone: -0.1, laser: 1.1, flame: 1.55 }, beamEdge: 8,
  starRock: { count: 2, damage: 126, splash: 96, burnDps: 42, burnTicks: 140 },
  /** Fixed damage from a card or part is worth at least this many seconds of all weapons for each point. */
  flatSeconds: 0.025,
  gravity: { ticks: 37, rest: 72, height: 24, gather: 0.25, heavyRadius: 24 },
  beamPeriod: 6, pullTicks: 90, echoTicks: 45, salvoDelay: 24,
  mineTicks: 60, mineRadius: 85, pullRadius: 110, jumpRange: 130, jumpShare: 0.5,
  freezeTicks: 45, slowTicks: 60, burnTicks: 90,
  /** Ticks between two rings, or two sound waves, of one shot. */
  ringDelay: 11, waveDelay: 14,
  /** How far the ends of a sound wave hang back, as a share of its half width. */
  waveCurve: 0.42,
  /** A boss keeps at least this much of its armour, however much it is shaken. */
  bossArmour: 0.5,
  bladeSpread: 0.055, boulderSpread: 0.3, boulderClimb: 0.7, rocketSpread: 0.4,
  /** Where helper shots circle while nothing is in reach, and for how many ticks in all before they fly off. */
  waiting: { ticks: 180, x: 270, y: 330, near: 90, step: 28, rings: 5, turn: 0.12 },
  droneSpeed: 9, droneTurn: 0.25,
  /** One shot can hit hundreds. Only this many of its hits also burst, or a crowd would cost its own size squared. */
  burstsPerShot: 12,
} as const;
