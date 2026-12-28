import { COMBAT } from './weapons';
import { SLOTS, type CardEffect, type ItemSlot, type Outfit, type Quirk, type SetDef, type SetId, type WeaponId } from '../contracts';

type Gear = Exclude<ItemSlot, 'gun'>;
type Entry = readonly [key: string, name: string, text: string];
type Collection = Record<Gear, Entry> & { guns: [Entry, Entry] };
const entries = {
  rook: {
    guns: [['talk', 'Big Talk', 'Each kill widens the next blast, up to ten kills.'],
      ['snow', 'Snowball', 'The rock grows up to ten times as it rolls over machines.']],
    helmet: ['ball', 'Round Shot', 'Every third Power Shot fires a cannonball too.'],
    armour: ['wide', 'Payback', 'A city hit doubles the width of the next blast.'],
    glove: ['brick', 'Brickwork', 'Blasting five machines at once repairs 1.'],
    core: ['last', 'Parting Shot', 'The skill ends with one more blast.'],
    pack: ['puff', 'Chimney', 'Every 10 seconds, smoke pushes low machines back.'],
  },
  juno: {
    guns: [['glow', 'Afterglow', 'The beam leaves a briefly burning line.'],
      ['pop', 'Popcorn', 'Burning machines pop when destroyed and set others on fire.']],
    helmet: ['trail', 'Sunbeam', 'Power Shots leave a burning line.'],
    armour: ['hot', 'Firebreak', 'Machines near the city catch fire.'],
    glove: ['ash', 'Warm Hands', 'Every 25th burning kill repairs 2.'],
    core: ['hold', 'Steady Aim', 'Hold one target for half a second to load skills faster.'],
    pack: ['start', 'Head Start', 'Fire faster for the first 5 seconds of each wave.'],
  },
  nix: {
    guns: [['home', 'Homesick', 'Returning blades hit twice as hard.'],
      ['eat', 'Big Appetite', 'Each machine in the field makes the slam stronger.']],
    helmet: ['spare', 'Hidden Edge', 'Golden Power Shots throw a spare blade.'],
    armour: ['trick', 'Illusion', 'Ignore one city hit each wave.'],
    glove: ['hat', 'Hat Trick', 'Every 40th kill gives extra energy.'],
    core: ['hole', 'Trapdoor', 'The skill leaves a small black hole.'],
    pack: ['mirror', 'Double Take', 'Every other shot also fires the other way.'],
  },
  hive: {
    guns: [['wind', 'Second Wind', 'Missiles that lose their target dive faster and hit much harder.'],
      ['grudge', 'Grudge', 'The last machine in a lightning chain takes double damage.']],
    helmet: ['wing', 'Wingmates', 'Power Shots call four missiles.'],
    armour: ['sting', 'Sting', 'City hits send out three missiles.'],
    glove: ['nurse', 'Nurse Bee', 'A drone brings 1 repair every 20 seconds.'],
    core: ['worker', 'Worker', 'Each skill adds a drone for this wave.'],
    pack: ['giant', 'Queen Bee', 'Every tenth missile is a giant.'],
  },
  isla: {
    guns: [['white', 'White Light', 'Three beam hits on one machine cause a damaging flash.'],
      ['ice', 'Icicles', 'Frozen machines drop icicles on machines below.']],
    helmet: ['mist', 'Cold Snap', 'Power Shots leave a patch of freezing mist.'],
    armour: ['winter', 'Thin Ice', 'The first city hit each wave freezes nearby machines.'],
    glove: ['thaw', 'Defrost', 'Every 20th frozen kill repairs 2.'],
    core: ['slow', 'Deep Cold', 'The skill slows everything for 2 seconds.'],
    pack: ['drop', 'Hail', 'An icicle falls from the sky every 12 seconds.'],
  },
  bram: {
    guns: [['saw', 'Overtime', 'Each bounce off the sides makes the saw hit harder.'],
      ['drum', 'Drum Roll', 'Every fourth strike lands twice.']],
    helmet: ['signal', 'Signal', 'Power Shots make the wall guns fire too.'],
    armour: ['plate', 'Rivets', 'Wall guns shield the city every 20 kills.'],
    glove: ['oil', 'Oil Can', 'Repairs speed up wall guns for 5 seconds.'],
    core: ['steel', 'Tempered', 'The skill hardens the city and its shield for 3 seconds.'],
    pack: ['box', 'Toolbox', 'A toolbox hits the strongest machine every 15 seconds.'],
  },
  cosmo: {
    guns: [['encore', 'Encore', 'Rings come back down from the top of the sky.'],
      ['domino', 'Dominoes', 'Machines pushed into each other both take damage.']],
    helmet: ['bounce', 'Bank Shot', 'Power Shots bounce once off the sky’s edge.'],
    armour: ['float', 'Weightless', 'Low machines float for 1 second every 12 seconds.'],
    glove: ['mark', 'Bullseye', 'Each completed boss mark repairs 2.'],
    core: ['boss', 'Showdown', 'The skill loads 25% faster against bosses.'],
    pack: ['comet', 'Starfall', 'A comet crosses the sky every 20 seconds.'],
  },
} as const satisfies Record<SetId, Collection>;
export const full = {
  rook: ['castle', 'Meteor Storm', 'More rockets and meteors. Three shells fall every 20 seconds.'],
  juno: ['noon', 'Giant Beam', 'The laser becomes one giant beam. Flames spread much wider.'],
  nix: ['finale', 'Giant Blades', 'Blades and gravity fields are huge. Every 60th kill throws more.'],
  hive: ['order', 'Endless Swarm', 'Many more missiles. Lightning becomes a thunderstorm in four colours.'],
  isla: ['zero', 'Ice Storm', 'Beams become streams of ice. Waves start with damage and a freeze.'],
  bram: ['barrels', 'Iron City', 'Double wall guns, one more saw and a far wider flame.'],
  cosmo: ['moon', 'Planet Parade', 'More planets and sound waves. A moon guards the city.'],
} as const satisfies Record<SetId, Entry>;
export type QuirkKey = (typeof entries)[SetId][Gear][0] | (typeof entries)[SetId]['guns'][number][0] | (typeof full)[SetId][0] | 'odd';
export const trait = (key: QuirkKey, level = 1): CardEffect => ({ kind: 'behaviour', hook: 'quirk', params: { [key]: level } });
const wakesAt = (slot: ItemSlot): 3 | 4 => slot === 'gun' ? 3 : 4;
/** Both the menu and the battle use the tiers the campaign has opened. */
export function oddSocks({ items }: Outfit) {
  return SLOTS.every(slot => items[slot]) && new Set(SLOTS.map(slot => items[slot]!.set)).size === SLOTS.length
    && SLOTS.some(slot => items[slot]!.tier >= wakesAt(slot));
}
export function quirk(set: SetId, slot: ItemSlot, build: 0 | 1 = 0): Quirk {
  const [key, name, text] = slot === 'gun' ? entries[set].guns[build] : entries[set][slot];
  return { name, text, from: wakesAt(slot), effect: trait(key) };
}
export function awakeEffect(q: Quirk, tier: number): CardEffect | null {
  if (tier < q.from || q.effect.kind !== 'behaviour') return null;
  return tier < 8 ? q.effect : trait(Object.keys(q.effect.params)[0] as QuirkKey, 2);
}
// Only lines that quote a changing number need a second wording.
const stronger: Partial<Record<QuirkKey, string>> = {
  home: 'Returning blades hit three times as hard.',
  drum: 'Every fourth strike lands three times.',
  grudge: 'The last machine in a lightning chain takes triple damage.',
  wide: 'A city hit doubles the width of the next two blasts.',
  brick: 'Blasting five machines at once repairs 2.',
  ash: 'Every 25th burning kill repairs 4.',
  trick: 'Ignore two city hits each wave.',
  nurse: 'A drone brings 2 repairs every 20 seconds.',
  thaw: 'Every 20th frozen kill repairs 4.',
  slow: 'The skill slows everything for 4 seconds.',
  steel: 'The skill hardens the city and its shield for 6 seconds.',
  float: 'Low machines float for 2 seconds every 12 seconds.',
  mark: 'Each completed boss mark repairs 4.',
  boss: 'The skill loads 50% faster against bosses.',
};
export function quirkText(q: Quirk, tier: number) {
  if (tier < 8 || q.effect.kind !== 'behaviour') return q.text;
  return stronger[Object.keys(q.effect.params)[0] as QuirkKey] ?? q.text;
}

/** With all six pieces every shot of the set itself changes, so the reward is on screen from the first second. */
const grown = (weapon: WeaponId, mul: Readonly<Record<string, number>>, add: Readonly<Record<string, number>> = {}): CardEffect => ({ kind: 'weapon', weapon, mul, add });
const GROWN: Readonly<Record<SetId, readonly CardEffect[]>> = {
  rook: [grown('siege-rocket', { splash: 1.1, damage: 0.88 }, { count: 1 })],
  juno: [grown('lance-laser', { dps: COMBAT.giant.laser }, { wide: COMBAT.giant.wide }), grown('scorch-jet', { dps: COMBAT.giant.flame }, { cone: COMBAT.giant.cone })],
  nix: [grown('buzz-blade', { width: 1.5 }), grown('gravity-charge', { splash: 1.3, pull: 1.3 })],
  hive: [grown('seeker-missiles', { damage: 0.6 }, { count: 5 }), grown('arc-coil', { damage: 0.75 }, { count: 2, jumps: 3 })],
  isla: [grown('lance-laser', { dps: 0.5 }, { beams: 5 }), grown('cryo-beam', { dps: 0.75 }, { beams: 5 })],
  bram: [grown('buzz-blade', { width: 1.1 }, { count: 1 }), grown('scorch-jet', {}, { cone: COMBAT.giant.cone })],
  cosmo: [grown('ray-gun', { width: 1.05, grow: 1.05 }, { count: 1 }), grown('sonic-horn', { width: 1.1, grow: 1.1 }, { count: 1 })],
};
export function complete(set: SetDef): SetDef {
  const [key, name, text] = full[set.id];
  // The Laser set is its giant beam. The others keep their own power as well.
  const effects = set.id === 'juno' ? GROWN.juno : [trait(key), ...GROWN[set.id]];
  return { ...set, bonuses: [...set.bonuses, { pieces: 6, text: name + ' · ' + text, effect: { kind: 'all', effects } }] };
}

// Times in ticks. Extra attacks expressed in seconds of the current arsenal's output.
export const Q = {
  snowSteps: 10, maxRockShare: 0.5, holdTicks: 30, repeatShell: 1 / 3, soloToolbox: 0.15,
  maxFlash: 105, lines: 128, workerTicks: 60, signal: 0.11, shotOffset: 8, frostHit: 5.5, mistHit: 0.005, odd: 1.25, talk: 0.41, cap: 10, grow: 7, snow: 0.038, glow: 0.34, delay: 6,
  pop: 3, spread: 210, burn: 75, eat: 0.018, feast: 0.06, wind: 6.1, windLegend: 9.1, dive: 1.6, white: 1.3,
  ice: 0.29, column: 96, saw: 0.65, encore: 0.41, domino: 0.64,
  fringe: 0.2, ball: 2.2, trail: 0.07, spare: 1.4, wing: 0.16, mist: 90, mistRadius: 75, bounce: 0.95,
  hot: 0.09, low: 230, sting: 0.13, winter: 145, plate: 0.018, float: 60,
  energy: 12, oil: 300, oilRate: 0.38, last: 7, hold: 0.34, hole: 1.6, holeRadius: 112, pull: 6,
  worker: 0.53, slow: 120, chill: 0.55, steel: 180, hard: 0.4, boss: 0.25,
  puff: 600, lift: 100, start: 300, haste: 0.31, mirror: 1.08, giant: 1.12, drop: 720,
  shard: 1.5, box: 900, hammer: 15, comet: 1200, star: 3.2, nurse: 1200,
  castle: 1200, shell: 8, shellRadius: 208, radius: 105, noon: 600, heat: 0.8, order: 720, queen: 5.5,
  zero: 120, moon: 240, orbit: 200, altitude: 155, moonSize: 51, knock: 105, moonHit: 1.45,
  tip: 76, finale: 7, passes: 14, gap: 135, curtain: 6, barrel: 1.8, flash: 16, line: 18,
  hat: 40, brick: 5, ash: 25, thaw: 20, wall: 20, blades: 60, drum: 4, rays: 3,
  third: 3, missiles: 4, counter: 3, tenth: 10, shells: 3, repair: 2, double: 2,
} as const;
