import { complete, quirk } from './quirks';
import type { CardEffect, Focus, FormDef, ItemDef, ItemPerk, Look, PerTier, SetDef, SlotDef, StatId } from '../contracts/content';
import { ITEM_TIERS, SETS, type CrateId, type GunBuild, type GunId, type ItemKey, type ItemKind, type ItemSlot, type ItemTier, type SetId, type StageId, type WeaponId } from '../contracts/ids';
import { LEGENDS } from './legends';
import { ROBOTS } from './robots';
import { TRAITS } from './traits';
import { TUNING } from './tuning';
import { WEAPONS } from './weapons';

type Hook = Extract<CardEffect, { kind: 'behaviour' }>['hook'];
const stat = (id: StatId, amount: number): CardEffect => ({ kind: 'stat', stat: id, amount });
const flat = (id: Extract<CardEffect, { kind: 'flat' }>['flat'], amount: number): CardEffect => ({ kind: 'flat', flat: id, amount });
const hook = (id: Hook, params: Record<string, number>): CardEffect => ({ kind: 'behaviour', hook: id, params });
const gun = (weapon: WeaponId, mul: Readonly<Record<string, number>>, add: Readonly<Record<string, number>> = {}): CardEffect => ({ kind: 'weapon', weapon, mul, add });
const both = (...effects: CardEffect[]): CardEffect => ({ kind: 'all', effects });
const perTier = <T>(list: PerTier<number>, make: (n: number) => T): PerTier<T> => list.map(make) as unknown as PerTier<T>;

/** Worst to best. Three alike make one of the next. */
export const TIER_NAMES: PerTier<string> = ['D', 'C', 'B', 'A', 'S', 'SS', 'SSS', 'Legendary', 'Mythic'];
export const MERGE = 3;
/** Legendary and Mythic. They come out of chests by luck, or from merging by hand. `Merge all` neither makes nor uses them. */
export const WONDER_TIER = 8;
/** The picture a piece wears at this tier. */
export const lookOf = (tier: ItemTier): Look => tier <= 3 ? 'plain' : tier <= 6 ? 'fine' : 'grand';
export const SLOT_MAX = 60;
/** How many stages must be won before each tier works and can be merged, D first. So every few stages bring a new tier, for everybody. */
export const TIER_OPENS: PerTier<number> = [0, 1, 3, 6, 11, 17, 24, 35, 45];
/** First stage win that allows each place to merge into a tier. A lucky
 * find still works at the ordinary tier gate. Stagger the six recipes so
 * saved spares go on Rusty a piece at a time. */
export const MERGE_OPENS: Readonly<Record<ItemSlot, PerTier<number>>> = {
  gun:    TIER_OPENS,
  core:   [0, 1, 3, 6, 12, 17, 24, 35, 45],
  armour: [0, 1, 3, 7, 13, 19, 25, 37, 46],
  pack:   [0, 1, 3, 6, 11, 20, 26, 39, 47],
  helmet: [0, 1, 4, 9, 15, 21, 28, 41, 48],
  glove:  [0, 2, 5, 10, 16, 22, 31, 43, 49],
};
/** The highest level of a place and of a wall gun: at the start, and what each won stage adds. */
export const LEVELS_OPEN = { slot: 8, slotPerStage: 3, wall: 4, wallPerStage: 1 } as const;

/** Six places on Rusty. What he wears there can change, the level of the place stays. */
export const SLOT_DEFS: readonly SlotDef[] = [
  { slot: 'gun', name: 'Weapon', stat: 'Damage', text: 'Decides how Rusty fights', step: '+10%', perLevel: stat('damage', 0.1),
    perTier: perTier([0.1, 0.25, 0.5, 1, 1.8, 3, 5, 8, 12.5], (n) => stat('damage', n)), tierText: perTier([10, 25, 50, 100, 180, 300, 500, 800, 1250], (n) => `+${n}% damage`),
    marks: [
      { level: 5, text: 'Finishes machines below 6% health', effect: hook('execute', { share: 0.06 }) },
      { level: 15, text: 'The gun strips its target’s armour', effect: hook('armour-break', {}) },
      { level: 25, text: 'Every 12th shot hits 6 times as hard', effect: hook('tenth-shot', { every: 12, multiplier: 6 }) },
      { level: 40, text: 'Finishes machines below 12% health', effect: hook('execute', { share: 0.12 }) },
      { level: 55, text: 'Every 8th shot hits 9 times as hard', effect: hook('tenth-shot', { every: 8, multiplier: 9 }) },
    ] },
  { slot: 'pack', name: 'Backpack', stat: 'Fire rate', text: 'Carries a second weapon', step: '+3%', perLevel: stat('fire-rate', 0.03),
    perTier: perTier([0.04, 0.08, 0.14, 0.22, 0.32, 0.45, 0.6, 0.77, 0.96], (n) => stat('fire-rate', n)), tierText: perTier([4, 8, 14, 22, 32, 45, 60, 77, 96], (n) => `+${n}% fire rate`),
    marks: [
      { level: 5, text: 'Every wave opens with 6 missiles', effect: hook('opening-salvo', { missiles: 6, damage: 10 }) },
      { level: 15, text: '4 missiles at the gun’s target every 6 s', effect: hook('reserve-rack', { missiles: 4, damage: 10, cooldown: 360 }) },
      { level: 25, text: 'Golden shots speed up weapons 40% for 2 s', effect: hook('power-rush', { rate: 1.4, ticks: 120 }) },
      { level: 40, text: 'Every wave opens with 10 more missiles', effect: hook('opening-salvo', { missiles: 10, damage: 14 }) },
      { level: 55, text: 'A drone flies along and fires missiles', effect: hook('escort', { every: 60, count: 1, seconds: 0.35 }) },
    ] },
  { slot: 'armour', name: 'Armour', stat: 'City health', text: 'The city can take more hits', step: '+8', perLevel: flat('base-hp', 8),
    perTier: perTier([10, 25, 45, 75, 120, 180, 260, 360, 480], (n) => flat('base-hp', n)), tierText: perTier([10, 25, 45, 75, 120, 180, 260, 360, 480], (n) => `+${n} city health`),
    marks: [
      { level: 5, text: 'The first hit of a wave repairs 6', effect: hook('emergency-weld', { heal: 6 }) },
      { level: 15, text: 'City hits push machines back every 6 s', effect: hook('repulse', { distance: 120, cooldown: 360 }) },
      { level: 25, text: 'Survive one deadly hit per run', effect: hook('spare-heart', { hp: 20 }) },
      { level: 40, text: 'Every wave starts with a shield of 10%', effect: hook('guard', { share: 0.1 }) },
      { level: 55, text: 'Below 40% city health, damage is 60% higher', effect: hook('last-stand', { below: 0.4, multiplier: 1.6 }) },
    ] },
  { slot: 'core', name: 'Core', stat: 'Energy', text: 'More card picks, and a faster weapon skill', step: '+3%', perLevel: both(stat('energy', 0.03), stat('skill-rate', 0.03)),
    perTier: perTier([0.04, 0.08, 0.14, 0.22, 0.32, 0.45, 0.6, 0.77, 0.96], (n) => both(stat('energy', n), stat('skill-rate', n))), tierText: perTier([4, 8, 14, 22, 32, 45, 60, 77, 96], (n) => `+${n}% energy and skill speed`),
    marks: [
      { level: 5, text: 'Every 30 kills give 6 energy', effect: hook('salvage', { every: 30, energy: 6 }) },
      { level: 15, text: 'A pulse hits everything every 8 s', effect: hook('pressure-valve', { damage: 25, every: 480 }) },
      { level: 25, text: '1 more card to choose from', effect: flat('offers', 1) },
      { level: 40, text: 'Every 40 kills stun everything for 1 s', effect: hook('blackout', { every: 40, ticks: 60 }) },
      { level: 55, text: 'After the first wave you pick 2 cards more', effect: flat('start-picks', 2) },
    ] },
  { slot: 'helmet', name: 'Helmet', stat: 'Power Shot damage', text: 'Power Shots hit harder', step: '+8%', perLevel: stat('power-damage', 0.08),
    perTier: perTier([0.1, 0.25, 0.5, 1, 1.8, 3, 5, 8, 12.5], (n) => stat('power-damage', n)), tierText: perTier([10, 25, 50, 100, 180, 300, 500, 800, 1250], (n) => `+${n}% Power Shot damage`),
    marks: [
      { level: 5, text: 'Power Shots are 20% wider', effect: stat('power-size', 0.2) },
      { level: 15, text: 'Power Shots fire again for 35% damage', effect: hook('power-echo', { share: 0.35 }) },
      { level: 25, text: 'Golden shots restore 85% charge', effect: hook('power-chain', { refund: 0.85 }) },
      { level: 40, text: 'Power Shots freeze what they hit for 1 s', effect: hook('power-freeze', { ticks: 60 }) },
      { level: 55, text: 'Power Shots fire 2 more to the sides, at 40%', effect: hook('power-fan', { spread: 0.24, share: 0.4 }) },
    ] },
  { slot: 'glove', name: 'Glove', stat: 'Repair', text: 'Repairs the city after every wave', step: '+1', perLevel: flat('repair', 1),
    perTier: perTier([1, 2, 4, 6, 9, 13, 18, 24, 31], (n) => flat('repair', n)), tierText: perTier([1, 2, 4, 6, 9, 13, 18, 24, 31], (n) => `+${n} repair a wave`),
    marks: [
      { level: 5, text: 'Every bomb shot down repairs 4', effect: hook('bomb-heal', { heal: 4 }) },
      { level: 15, text: '1 more reroll each run', effect: flat('rerolls', 1) },
      { level: 25, text: 'City hits fire 10 missiles every 6 s', effect: hook('counterweight', { missiles: 10, damage: 12, cooldown: 360 }) },
      { level: 40, text: 'The first hit of a wave repairs 15', effect: hook('emergency-weld', { heal: 15 }) },
      { level: 55, text: '2 more bans and 1 more reroll each run', effect: both(flat('bans', 2), flat('rerolls', 1)) },
    ] },
];

/** From these tiers of the weapon on: its skill, a third weapon, two uses of the skill, and that third weapon at rank 2 from the first wave. A special weapon brings its second half at once. */
export const GUN_AT = { skill: 1, third: 5, skillTwice: 6, headStart: 7 } as const;
/** A share of all damage the player has, so it is what it says at any level. */
const SHARE = 0.25;

/** What every weapon looks like at each tier. It starts small and each tier adds something that can be seen. How strong a tier is comes from EVEN, not from here. */
type Pair = readonly [number, number];
type Step = { readonly text: string; readonly effect: CardEffect };
const steps = <T>(values: PerTier<T>, text: (v: T, tier: number) => string, effect: (v: T, tier: number) => CardEffect): PerTier<Step> =>
  values.map((v, i) => ({ text: text(v, i + 1), effect: effect(v, i + 1) })) as unknown as PerTier<Step>;
/** The special weapons do what both of their parents do at that tier. */
const joined = (a: PerTier<Step>, b: PerTier<Step>): PerTier<Step> => a.map((s, i) => ({ text: `${s.text}. ${b[i]!.text}`, effect: both(s.effect, b[i]!.effect) })) as unknown as PerTier<Step>;
const many = (n: number, one: string, more = `${one}s`) => n === 1 ? `1 ${one}` : `${n} ${more}`;
/** What the weapon fires at its last level in a run. See VOLLEY. */
const upTo = (n: number, one: string) => n === 1 ? `1 ${one}` : `Up to ${n} ${one}s`;

const SWARM = steps([2, 3, 4, 5, 7, 9, 12, 14, 16], (n, t) => `Up to ${n} missiles${t >= 7 ? ', and 2 giants at the end' : t >= 5 ? ', and a giant at the end' : ''}`,
  (n, t) => gun('seeker-missiles', {}, { count: n - 3, queens: t >= 7 ? 2 : t >= 5 ? 1 : 0 }));
const LIGHTNING = steps([[1, 2], [1, 3], [1, 4], [1, 6], [2, 6], [2, 8], [3, 10], [3, 12], [4, 12]] as PerTier<Pair>, ([bolts, n]) => `${upTo(bolts, 'bolt')}, ${bolts > 1 ? 'each jumps' : 'jumps'} ${n} times`,
  ([bolts, n]) => gun('arc-coil', {}, { count: bolts - 1, jumps: n - 2 }));
const ROCKET = steps([[1, 0.75], [1, 0.95], [1, 1.15], [1, 1.4], [2, 1.4], [2, 1.65], [3, 1.8], [3, 2], [4, 2]] as PerTier<Pair>, ([n, w], t) => `${upTo(n, ['small rocket', 'rocket', 'big rocket'][t - 1] ?? 'heavy rocket')}, blast ${Math.round(72 * w)} wide`,
  ([n, w]) => gun('siege-rocket', { splash: w }, { count: n - 1 }));
const BOULDER = steps([[1, 44], [1, 56], [1, 70], [1, 90], [2, 90], [2, 108], [3, 120], [3, 132], [4, 132]] as PerTier<Pair>, ([n, w], t) => `${upTo(n, ['pebble', 'stone', 'rock', 'huge rock', 'huge rock'][t - 1] ?? 'giant rock')}, ${w} wide`,
  ([n, w]) => gun('siege-rocket', {}, { roll: w, shove: 40 + w / 3, count: n - 1 }));
const LASER = steps([[1, 0], [1, 1], [1, 2], [1, 4], [2, 4], [2, 6], [3, 8], [3, 10], [4, 10]] as PerTier<Pair>, ([n, p]) => `${upTo(n, 'beam')}${p ? `, through ${many(p, 'more machine')}` : ''}`,
  ([n, p]) => gun('lance-laser', { rampTicks: 0.5 }, { pierce: p, beams: n - 1 }));
const FIRE = steps([[1, 70], [1, 150], [1, 230], [1, 330], [2, 330], [2, 400], [3, 460], [3, 520], [4, 520]] as PerTier<Pair>, ([n, far]) => `${upTo(n, 'flame')}, ${330 + far} long`,
  ([n, far]) => gun('scorch-jet', {}, { far, beams: n - 1 }));
const BLADE = steps([[1, 0.8], [1, 1.1], [2, 1], [2, 1.2], [3, 1.2], [4, 1.2], [5, 1.35], [6, 1.4], [7, 1.5]] as PerTier<Pair>, ([n, w]) => `${upTo(n, 'blade')}, ${Math.round(46 * w)} wide`,
  ([n, w]) => gun('buzz-blade', { width: w }, { count: n - 1 }));
const GRAVITY = steps([[1, 0.75], [1, 0.9], [1, 1.1], [1, 1.3], [2, 1.2], [2, 1.35], [3, 1.4], [3, 1.55], [4, 1.55]] as PerTier<Pair>, ([n, w]) => `${upTo(n, 'black hole')}, ${Math.round(79 * w)} wide`,
  ([n, w]) => gun('gravity-charge', { cooldown: 0.5, pull: w, splash: w }, { count: n - 1 }));
const PRISM = steps([2, 3, 4, 5, 6, 7, 9, 10, 12], n => `Up to ${n} beams`, n => gun('lance-laser', { dps: 0.55 }, { beams: n - 1 }));
const FROST = steps([1, 2, 3, 4, 5, 6, 8, 9, 11], n => `${upTo(n, 'ice stream')}`, n => both(hook('shatter', { bonus: 0.25 }), gun('cryo-beam', {}, { beams: n - 1 })));
const SAW = steps([[1, 1.1], [1, 1.35], [1, 1.6], [1, 1.9], [1, 2.2], [2, 2], [2, 2.4], [2, 2.7], [3, 2.7]] as PerTier<Pair>, ([n, w]) => `${upTo(n, 'saw')}, ${Math.round(46 * w)} wide`,
  ([n, w]) => gun('buzz-blade', { damage: 1.3, width: w, cooldown: 1.2 }, { count: n - 1 }));
const FORTRESS = steps([[0.3, 20], [0.5, 35], [0.75, 50], [1, 80], [1.3, 110], [1.6, 150], [2, 200], [2.5, 260], [3.1, 330]] as PerTier<Pair>, ([p, hp]) => `Wall guns are ${Math.round(p * 100)}% stronger, +${hp} city health`,
  ([p, hp]) => both(stat('turret-power', p), flat('base-hp', hp)));
const VOLCANO = steps([[1, 44], [1, 56], [1, 70], [1, 90], [2, 90], [2, 108], [3, 120], [3, 132], [4, 132]] as PerTier<Pair>, ([n, w]) => `${upTo(n, 'burning rock')}, ${w} wide, with a huge blast`,
  ([n, w]) => gun('siege-rocket', { splash: 1.4 }, { roll: w, shove: 40 + w / 3, count: n - 1, burnDps: 14, burnTicks: 40 }));
/** What the Ray Gun of Cosmo adds to the growth of its rings. */
const GROWTH: PerTier<number> = [1.06, 1.12, 1.18, 1.25, 1.33, 1.42, 1.55, 1.7, 1.9];
/** How wide a ring or a wave has become when it reaches the top of the field, with the numbers the battle uses. */
function wideAtTop(weapon: WeaponId, w: number, growth = 1) {
  const { width, grow, speed } = WEAPONS.find(d => d.id === weapon)!.ranks[0]!.stats;
  return Math.round(2 * w * (width! + grow! * growth * TUNING.gun.y / speed!));
}
const RINGS = steps([[1, 0.8], [1, 1], [2, 1], [2, 1.2], [3, 1.25], [4, 1.3], [5, 1.45], [6, 1.55], [7, 1.7]] as PerTier<Pair>, ([n, w], t) => `${upTo(n, 'ringed planet')}, ${wideAtTop('ray-gun', w, GROWTH[t - 1])} wide at the top`,
  ([n, w]) => gun('ray-gun', { width: w, grow: w }, { count: n - 1 }));
const WAVES = steps([[1, 0.75], [1, 1], [1, 1.25], [2, 1.25], [2, 1.5], [3, 1.5], [4, 1.6], [5, 1.7], [6, 1.8]] as PerTier<Pair>, ([n, w]) => `${upTo(n, 'sound wave')}, ${wideAtTop('sonic-horn', w)} wide at the top`,
  ([n, w]) => gun('sonic-horn', { width: w, grow: w }, { count: n - 1 }));
const BIG_BANG = joined(RINGS, WAVES);
const COMET = joined(LASER, FIRE), DOOMCALLER = joined(BLADE, GRAVITY), STORMCALLER = joined(SWARM, LIGHTNING), AURORA = joined(PRISM, FROST), STRONGHOLD = joined(SAW, FORTRESS);

/** Seven sets. A weapon of a set makes Rusty fight like it, and 2 or 4 pieces of armour of a set pay a bonus. */
export const SET_DEFS: readonly SetDef[] = ([
  { id: 'rook', name: 'Rook', kit: 'Rocket', text: 'Huge blasts from a walking castle', shot: 'rocket', weapons: ['seeker-missiles', 'siege-rocket', 'arc-coil', 'gravity-charge'], pack: 'siege-rocket', bonuses: [
    { pieces: 2, text: 'Every blast is 25% wider', effect: stat('splash-radius', 0.25) },
    { pieces: 4, text: '+50% boss damage and +25% to all damage', effect: stat('boss-damage', 0.5), share: SHARE }], builds: [
    { name: 'Rocket', gun: 'Boom Rocket', text: 'Heavy rockets with a huge explosion. The blast gets wider and wider', swap: true, steps: ROCKET, shape: 2 },
    { name: 'Boulder', gun: 'Boulder Thrower', text: 'A burning meteor that flies through everything, throws machines back and bounces off the sides', swap: true, steps: BOULDER, shape: 1 },
    { name: 'Volcano', gun: 'Volcano', text: 'Burning rocks with a huge blast roll through everything', swap: true, steps: VOLCANO, shape: 2 }] },
  { id: 'juno', name: 'Juno', kit: 'Laser', text: 'Fires fast and burns what comes close', shot: 'beam', weapons: ['lance-laser', 'scorch-jet', 'cryo-beam', 'gravity-charge'], pack: 'scorch-jet', bonuses: [
    { pieces: 2, text: 'All weapons fire 20% faster', effect: stat('fire-rate', 0.2) },
    { pieces: 4, text: '+35% red damage and +25% to all damage', effect: stat('damage-red', 0.35), share: SHARE }], builds: [
    { name: 'Laser', gun: 'Lance Laser', text: 'One beam that heats up and goes through machines', steps: LASER, shape: 1 },
    { name: 'Fire', gun: 'Flamethrower', text: 'Burns nearby enemies. When the lane clears, fires embers at a distant boss', swap: true, steps: FIRE, shape: 2 },
    { name: 'Comet', gun: 'Comet', text: 'A piercing beam, and a flamethrower beside it', steps: COMET, shape: 2 }] },
  { id: 'nix', name: 'Nix', kit: 'Blade', text: 'One more card to choose from, and black holes', shot: 'disc', weapons: ['buzz-blade', 'gravity-charge', 'rail-driver', 'arc-coil'], pack: 'gravity-charge', bonuses: [
    { pieces: 2, text: 'Finishes machines below 10% health', effect: hook('execute', { share: 0.1 }) },
    { pieces: 4, text: '2 more cards at the start and +25% to all damage', effect: flat('start-picks', 2), share: SHARE }], builds: [
    { name: 'Blade', gun: 'Blade Thrower', text: 'Blades that fly out and come back, more of them with every tier', steps: BLADE, shape: 1 },
    { name: 'Staff', gun: 'Gravity Staff', text: 'Shoots black holes. They pull a crowd in, lift it and slam it down', swap: true, steps: GRAVITY, shape: 2 },
    { name: 'Doomcaller', gun: 'Doomcaller', text: 'Blades cut through crowds while black holes lift and slam them', steps: DOOMCALLER, shape: 2 }] },
  { id: 'hive', name: 'Hive', kit: 'Swarm', text: 'A cloud of missiles, and lightning', shot: 'rocket', weapons: ['seeker-missiles', 'arc-coil', 'gravity-charge', 'siege-rocket'], pack: 'arc-coil', bonuses: [
    { pieces: 2, text: 'A drone flies along and fires missiles', effect: hook('escort', { every: 60, count: 1, seconds: 0.35 }) },
    { pieces: 4, text: '2 more drones and +25% to all damage', effect: hook('escort', { every: 60, count: 2, seconds: 0.35 }), share: SHARE }], builds: [
    { name: 'Swarm', gun: 'Swarm Missiles', text: 'Many small missiles that scatter, and each hunts its own machine', steps: SWARM, shape: 1 },
    { name: 'Lightning', gun: 'Lightning Coil', text: 'Lightning that jumps from machine to machine', swap: true, steps: LIGHTNING, shape: 2 },
    { name: 'Stormcaller', gun: 'Stormcaller', text: 'A swarm of missiles, and lightning that jumps', steps: STORMCALLER, shape: 2 }] },
  { id: 'isla', name: 'Isla', kit: 'Ice', text: 'Slows everything, and slowed machines break', shot: 'beam', weapons: ['lance-laser', 'cryo-beam', 'arc-coil', 'gravity-charge'], pack: 'cryo-beam', bonuses: [
    { pieces: 2, text: 'Slowed enemies take 25% more damage', effect: hook('shatter', { bonus: 0.25 }) },
    { pieces: 4, text: 'Slows last 50% longer and +25% to all damage', effect: stat('slow-time', 0.5), share: SHARE }], builds: [
    { name: 'Prism', gun: 'Prism Splitter', text: 'A crystal splits the laser into more and more beams', steps: PRISM, shape: 2 },
    { name: 'Frost', gun: 'Frost Lamp', text: 'Shoots ice and hail. Slowed machines take 25% more damage', swap: true, steps: FROST, shape: 1 },
    { name: 'Aurora', gun: 'Aurora', text: 'A fan of beams, and a freezing lamp. Slowed machines take 25% more damage', steps: AURORA, shape: 2 }] },
  { id: 'bram', name: 'Bram', kit: 'Fortress', text: 'A tougher city, and a forge flame', shot: 'disc', weapons: ['buzz-blade', 'scorch-jet', 'shield-pylon', 'gravity-charge'], pack: 'rail-driver', bonuses: [
    { pieces: 2, text: 'Wall guns are 30% stronger, and +60 city health', effect: both(stat('turret-power', 0.3), flat('base-hp', 60)) },
    { pieces: 4, text: 'Wall guns are 50% stronger and +25% to all damage', effect: stat('turret-power', 0.5), share: SHARE }], builds: [
    { name: 'Saw', gun: 'Great Saw', text: 'A huge saw that flies out and comes back', steps: SAW, shape: 2 },
    { name: 'Fortress', gun: 'Wall Hammer', text: 'Makes the wall guns much stronger, and the city tougher', steps: FORTRESS, shape: 1 },
    { name: 'Stronghold', gun: 'Stronghold', text: 'A huge saw, strong wall guns and a tough city', steps: STRONGHOLD, shape: 2 }] },
  { id: 'cosmo', name: 'Cosmo', kit: 'Cosmic', text: 'Rings of light and waves of sound from the Moon', shot: 'disc', weapons: ['ray-gun', 'sonic-horn', 'arc-coil', 'gravity-charge'], pack: 'sonic-horn', bonuses: [
    { pieces: 2, text: 'The weapon skill loads 40% faster', effect: stat('skill-rate', 0.4) },
    { pieces: 4, text: 'Power Shots fire again for 35% damage, and +25% to all damage', effect: hook('power-echo', { share: 0.35 }), share: SHARE }], builds: [
    { name: 'Ray', gun: 'Ray Gun', text: 'Ringed planets that grow and pass through everything', steps: RINGS, shape: 1 },
    { name: 'Horn', gun: 'Sonic Horn', text: 'Sound waves that push machines back and shake their armour loose', swap: true, steps: WAVES, shape: 2 },
    { name: 'Big Bang', gun: 'Big Bang', text: 'Ringed planets, and sound waves that push everything back', steps: BIG_BANG, shape: 2 }] },
] satisfies SetDef[]).map(complete);
/** The first stage in space, where the seventh set begins. */
const SPACE: StageId = 26;
/** Sets that chests, drops and hunts bring only from this stage on. Space begins there. */
export const SET_FROM: Partial<Readonly<Record<SetId, StageId>>> = { cosmo: SPACE };
const firstSets = SETS.filter(set => !SET_FROM[set]);
/** What can be found when this stage is the newest one he has reached. */
export const setsAt = (stage: StageId): readonly SetId[] => stage < SPACE ? firstSets : SETS;
/** Strength of the main gun by weapon and tier. Measured with simulated runs on the stages where each tier is worn, so that all fourteen weapons are equally strong and the choice is a matter of taste. Special weapons are stronger on purpose, and start at tier A. */
export const EVEN: Readonly<Record<SetId, readonly [PerTier<number>, PerTier<number>, PerTier<number>]>> = {
  rook: [[1.95, 2.33, 2.22, 2.3, 1.27, 1.76, 1.9, 3.85, 5.21], [1.12, 1.56, 1.6, 2.25, 1.45, 2.2, 2.81, 5.05, 6.64], [1, 1, 1, 1.9, 1.32, 2.13, 3.03, 3.93, 4.23]],
  juno: [[0.75, 0.95, 1.07, 1.28, 0.88, 1.3, 1.51, 1.79, 1.84], [0.3, 0.39, 0.22, 0.28, 0.2, 0.61, 0.81, 0.94, 1.02], [1, 1, 1, 0.95, 0.45, 1.14, 1.05, 1.1, 0.94]],
  nix: [[2.82, 3.35, 1.99, 2.4, 2.77, 4.08, 4.95, 4.22, 5.1], [7.97, 5.9, 3.56, 5.46, 5.63, 7.28, 8.06, 8.41, 2.98], [1, 1, 1, 2.44, 1.69, 2.36, 3.25, 2.72, 1.99]],
  hive: [[1.24, 1.22, 1.41, 1.91, 1.77, 2.87, 4.92, 5.66, 6.75], [0.46, 0.58, 0.7, 1.23, 1.09, 2.53, 3.17, 3.18, 3.72], [1, 1, 1, 1.9, 1.04, 1.79, 2.41, 3.48, 3.09]],
  isla: [[1.24, 1.3, 1.12, 1.62, 1.29, 2.48, 2.72, 2.92, 2.89], [0.44, 0.47, 0.45, 0.77, 0.74, 1.38, 1.32, 1.79, 2.14], [1, 1, 1, 1.12, 0.62, 1.01, 1.56, 1.3, 1.04]],
  bram: [[1.39, 1.3, 0.95, 1.69, 3.22, 3.92, 10.79, 8.54, 7.59], [1.54, 1.15, 0.75, 1.6, 3.09, 8.47, 23.0, 23.27, 26.06], [1, 1, 1, 2.2, 2.23, 3.1, 5.68, 5.99, 5.87]],
  cosmo: [[1.23, 1.48, 1.16, 1.72, 1.47, 3.19, 4.95, 5.39, 6.73], [1.15, 0.95, 1.41, 2.48, 2.89, 5.26, 5.71, 11.28, 9.78], [1, 1, 1, 2.35, 1.81, 3.28, 4.05, 7.08, 7.16]],
};
/** All six pieces of a set: this much more damage, by weapon. Measured with `tools/bots/setsRun.ts`, so that a finished set always beats mixed gear and every set is as good a goal as another. */
export const WHOLE: Readonly<Record<SetId, readonly [number, number, number]>> = {
  rook: [0, 0.04, -0.5],
  juno: [0.45, 1.15, 0.79],
  nix: [0.92, 0.55, 0.43],
  hive: [0.08, 0.1, -0.15],
  isla: [0.1, 1.1, 0.9],
  bram: [1.22, 1.02, 1.17],
  cosmo: [0.45, 0.95, 0.37],
};
/** Strength of the backpack's weapon, by set, and of the third weapon. Nix’s own weapons are light, and a full rail gun beside them would make them look like toys. */
export const PACK_POWER: Readonly<Record<SetId, number>> = { rook: 0.87, juno: 0.82, nix: 2.2, hive: 1.27, isla: 1.07, bram: 0.6, cosmo: 2.4 };
export const THIRD_POWER: Partial<Readonly<Record<SetId, number>>> = { nix: 0.35 };
/** What a backpack brings if Rusty holds its weapon already. */
export const SPARE_PACK: readonly WeaponId[] = ['seeker-missiles', 'rail-driver'];
/** The first real weapon is one of these. */
export const FIRST_GUNS: readonly GunId[] = ['rook-0', 'juno-0', 'nix-0'];
/** Fourteen weapons. A boss gives his up the first time he is beaten. Who has had it already gets a chest instead. */
export const GUN_STAGES: Readonly<Partial<Record<StageId, GunId>>> = {
  1: 'hive-0', 2: 'nix-0', 3: 'juno-1', 4: 'hive-1', 5: 'isla-1', 6: 'nix-1', 7: 'juno-0', 8: 'bram-0', 9: 'isla-0', 10: 'rook-0', 12: 'rook-1', 15: 'bram-1', 26: 'cosmo-0', 28: 'cosmo-1',
};
export const gunId = (set: SetId, build: GunBuild): GunId => `${set}-${build}`;
export const gunParts = (gun: GunId): readonly [SetId, GunBuild] => [gun.slice(0, -2) as SetId, Number(gun.at(-1)) as GunBuild];
/** Both weapons of a set, from this tier on, merge into its special weapon. In the power number its second half counts this much. */
export const SPECIAL_FROM: ItemTier = 4;
export const SPECIAL_WORTH = 1.5;
/** The four pieces of armour of a set, with any weapon and backpack, build a small robot that flies beside Rusty. `tiers`: what all six need for each rank. It brings the first weapon of its set that Rusty does not carry, at this strength, and every rank of every helper adds a share to all damage for good. */
export const HERO = { tiers: [3, 4, 5, 6, 7], power: [0.35, 0.5, 0.7, 0.85, 1], share: 0.04 } as const;
/** Rusty grows with his weapon: the first time he holds one of a tier, he takes that form for good. */
export const FORMS: readonly FormDef[] = [
  { name: 'Scrap Rusty', needs: 1, text: 'Built from what was lying around', effect: null, share: 0 },
  { name: 'Tin Rusty', needs: 2, text: '+10% to all damage and +40 city health', effect: flat('base-hp', 40), share: 0.1 },
  { name: 'Iron Rusty', needs: 3, text: '+10% to all damage and 1 more reroll each run', effect: flat('rerolls', 1), share: 0.1 },
  { name: 'Steel Rusty', needs: 4, text: '+10% to all damage and 1 more card at the start', effect: flat('start-picks', 1), share: 0.1 },
  { name: 'Golden Rusty', needs: 5, text: '+15% to all damage and +50% Power Shot damage', effect: stat('power-damage', 0.5), share: 0.15 },
  { name: 'Blazing Rusty', needs: 6, text: '+15% to all damage, and all weapons fire 15% faster', effect: stat('fire-rate', 0.15), share: 0.15 },
  { name: 'Prism Rusty', needs: 7, text: '+25% to all damage and 2 more cards at the start', effect: flat('start-picks', 2), share: 0.25 },
  { name: 'Midnight Rusty', needs: 8, text: '+30% to all damage and +100 city health', effect: flat('base-hp', 100), share: 0.3 },
  { name: 'Radiant Rusty', needs: 9, text: '+40% to all damage, and all weapons fire 20% faster', effect: stat('fire-rate', 0.2), share: 0.4 },
];
/** With a Mythic weapon he wears the costume of its set, and its name. */
export const COSMIC: Readonly<Record<SetId, string>> = { rook: 'Thousand Suns', juno: 'Supernova', nix: 'Black Hole', hive: 'Storm King', isla: 'Frozen Aurora', bram: 'Meteor Forge', cosmo: 'Galaxy Ruler' };
/** Two sets share each main gun. The first takes the first way at every trait, the second the other, so they never play alike. */
const SECOND: ReadonlySet<SetId> = new Set(['hive', 'isla', 'bram', 'cosmo']);

/** One bonus that grows. `values` by tier, `text` and `effect` read one of them. */
const focus = <T>(word: string, values: PerTier<T>, text: (v: T) => string, effect: (v: T) => CardEffect): Focus =>
  ({ word, text: values.map(text) as unknown as PerTier<string>, effect: values.map(effect) as unknown as PerTier<CardEffect> });
const share = (n: number) => `${Math.round(n * 100)}%`;

/** What each of the fourteen weapons is good at. */
const GUN_FOCUS: Readonly<Record<SetId, readonly [Focus, Focus]>> = {
  rook: [
    focus('Blast', [0.05, 0.1, 0.15, 0.2, 0.27, 0.35, 0.45, 0.56, 0.7], n => `Blasts are ${share(n)} wider`, n => stat('splash-radius', n)),
    focus('Bosses', [0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.1, 1.45, 1.9], n => `+${share(n)} damage to bosses`, n => stat('boss-damage', n))],
  juno: [
    focus('Heat', [1.05, 1.1, 1.15, 1.2, 1.27, 1.35, 1.45, 1.56, 1.7], n => `The beam gets ${share(n - 1)} hotter on one target`, n => gun('lance-laser', { rampMax: n })),
    focus('Burn', [0.05, 0.08, 0.12, 0.16, 0.2, 0.26, 0.34, 0.43, 0.54], n => `Burning machines take ${share(n)} more damage`, n => hook('kindling', { bonus: n }))],
  nix: [
    focus('Speed', [0.04, 0.08, 0.12, 0.16, 0.21, 0.27, 0.35, 0.44, 0.55], n => `Weapons fire ${share(n)} faster`, n => stat('fire-rate', n)),
    focus('Lift', [1.06, 1.12, 1.18, 1.25, 1.33, 1.42, 1.55, 1.7, 1.9], n => `Black holes are ${share(n - 1)} wider`, n => gun('gravity-charge', { splash: n, pull: n }))],
  hive: [
    focus('Power Shot', [0.1, 0.2, 0.35, 0.5, 0.75, 1.1, 1.6, 2.2, 3], n => `Power Shots hit ${share(n)} harder`, n => stat('power-damage', n)),
    focus('Chain', [1.06, 1.12, 1.18, 1.25, 1.33, 1.42, 1.55, 1.7, 1.9], n => `Lightning jumps ${share(n - 1)} farther`, n => gun('arc-coil', { jumpRange: n }))],
  isla: [
    focus('Target', [0.08, 0.14, 0.2, 0.28, 0.38, 0.5, 0.7, 0.95, 1.25], n => `The gun’s target takes ${share(n)} more damage`, n => stat('lock-bonus', n / TUNING.lock.bonus)),
    focus('Slow', [0.1, 0.2, 0.3, 0.4, 0.5, 0.65, 0.8, 1, 1.25], n => `Slows last ${share(n)} longer`, n => stat('slow-time', n))],
  bram: [
    focus('Width', [1.05, 1.1, 1.15, 1.2, 1.27, 1.35, 1.45, 1.56, 1.7], n => `The saw is ${share(n - 1)} wider`, n => gun('buzz-blade', { width: n })),
    focus('Walls', [0.08, 0.15, 0.22, 0.3, 0.42, 0.56, 0.75, 1, 1.3], n => `Wall guns are ${share(n)} stronger`, n => stat('turret-power', n))],
  cosmo: [
    focus('Growth', GROWTH, n => `Rings grow ${share(n - 1)} faster`, n => gun('ray-gun', { grow: n })),
    focus('Echo', [0.15, 0.25, 0.35, 0.45, 0.6, 0.8, 1, 1.25, 1.5], n => `A last wave follows at ${share(n)} strength`, n => gun('sonic-horn', {}, { again: n }))],
};
/** A special weapon has what both of its parents are good at. */
const pair = ([a, b]: readonly [Focus, Focus]): Focus => ({
  word: `${a.word} + ${b.word}`,
  text: a.text.map((t, i) => `${t}. ${b.text[i]!}`) as unknown as PerTier<string>,
  effect: a.effect.map((e, i) => both(e, b.effect[i]!)) as unknown as PerTier<CardEffect>,
});

/** Armour that does more with this weapon than with another. Only a hint in the menus. */
const FITS: Readonly<Record<SetId, readonly [readonly ItemKind[], readonly ItemKind[]]>> = {
  rook: [['rook-glove', 'hive-core', 'nix-helmet'], ['rook-glove', 'bram-helmet', 'juno-armour']],
  juno: [['bram-helmet', 'isla-glove', 'nix-glove'], ['juno-armour', 'nix-glove', 'isla-helmet']],
  nix: [['nix-helmet', 'nix-core', 'isla-glove'], ['isla-core', 'nix-core', 'isla-glove']],
  hive: [['hive-core', 'juno-core', 'bram-core'], ['nix-core', 'isla-core', 'hive-helmet']],
  isla: [['bram-helmet', 'isla-glove', 'isla-core'], ['isla-glove', 'isla-helmet', 'nix-glove']],
  bram: [['nix-helmet', 'nix-core', 'bram-core'], ['bram-armour', 'hive-glove', 'isla-armour']],
  cosmo: [['nix-helmet', 'juno-core', 'cosmo-core'], ['cosmo-armour', 'isla-glove', 'rook-core']],
};
export function fitsWith(gun: GunId): readonly ItemKind[] {
  const [set, build] = gunParts(gun), own = FITS[set];
  return build === 2 ? [...new Set([...own[0], ...own[1]])] : own[build];
}

/** The main gun of a weapon. */
export const gunWeapon = (set: SetId, build: GunBuild): WeaponId => { const { weapons, builds } = SET_DEFS.find((d) => d.id === set)!; return weapons[builds[build].swap ? 1 : 0]; };

/** What Rusty carries beside his main gun: the weapon in the backpack, and the third. Nothing twice. The second half of a special weapon counts as its third weapon, and joins at once. */
export function carried(gun: { readonly set: SetId; readonly build: GunBuild; readonly tier: ItemTier } | null, pack: SetId | null): readonly [pack: WeaponId | null, third: WeaponId | null] {
  const main: WeaponId = gun ? gunWeapon(gun.set, gun.build) : 'popgun', taken: (WeaponId | null)[] = [main];
  const free = (...ids: readonly WeaponId[]) => { const id = ids.find((w) => !taken.includes(w)) ?? null; taken.push(id); return id; };
  const special = gun?.build === 2, [first, second, ...late] = gun ? SET_DEFS.find((d) => d.id === gun.set)!.weapons : [];
  const twin = special ? free(first!, second!, ...late) : null;
  const back = pack && free(SET_DEFS.find((d) => d.id === pack)!.pack, ...SPARE_PACK);
  return [back, special ? twin : gun && gun.tier >= GUN_AT.third ? free(...late) : null];
}

function gunPerks(set: SetDef, build: GunBuild): readonly ItemPerk[] {
  const { skill, passive } = ROBOTS.find((r) => r.id === set.id)!, main = gunWeapon(set.id, build), way = SECOND.has(set.id) ? 1 : 0;
  const trait = (tier: ItemTier, i: number): ItemPerk => { const { text, effect } = TRAITS[main][i]!.options[way]; return { tier, text, effect }; };
  const better = (i: 0 | 1 | 2): ItemPerk => ({ tier: skill!.upgrades[i].tier, text: `${skill!.name}: ${skill!.upgrades[i].text.toLowerCase()}` });
  const third = WEAPONS.find((w) => w.id === set.weapons[2])!.name;
  return [
    { tier: 1, text: passive.text }, { tier: 1, text: `Skill: ${skill!.name}. ${skill!.text}` },
    trait(2, 0), better(0), trait(3, 1), better(1), better(2),
    build === 2 ? { tier: SPECIAL_FROM, text: `${WEAPONS.find((w) => w.id === carried({ set: set.id, build, tier: SPECIAL_FROM }, null)[1])!.name} fires beside it` } : { tier: 5, text: `${third} joins as a third weapon` }, trait(5, 2),
    trait(6, 3), { tier: 6, text: `${skill!.name} can be stored twice` },
    { tier: 7, text: 'The third weapon starts every run at rank 2' }, { tier: 7, text: '+25% to all damage', share: SHARE },
  ];
}
function packItem(set: SetDef, weapon = set.pack): readonly [string, Focus, readonly ItemPerk[]] {
  const way = SECOND.has(set.id) ? 1 : 0, { name } = WEAPONS.find((w) => w.id === weapon)!;
  return [`${set.name} Pack`,
    focus(name, [1, 1.1, 1.2, 1.35, 1.5, 1.9, 3, 4.4, 6.4], n => n === 1 ? `Brings the ${name}` : `Brings the ${name}, ${share(n - 1)} stronger`, n => gun(weapon, { power: n })),
    [0, 1, 2, 3].map((i) => { const { text, effect } = TRAITS[weapon][i]!.options[way]; return { tier: (i + 2) as ItemTier, text: `${name}: ${text.toLowerCase()}`, effect }; })];
}

type Armour = Exclude<ItemSlot, 'gun' | 'pack'>;
type Triple = readonly [number, number, number];
/** 28 pieces of armour. Each does one thing, from tier D on. */
const ARMOUR: Readonly<Record<SetId, Readonly<Record<Armour, readonly [string, Focus]>>>> = {
  rook: {
    armour: ['Castle Plate', focus('Second life', [10, 15, 20, 35, 60, 95, 140, 200, 280], n => `Survive one deadly hit a run with ${n} health`, n => hook('spare-heart', { hp: n }))],
    core: ['Keep Furnace', focus('Pulse', [[12, 600], [18, 540], [25, 480], [40, 420], [60, 360], [90, 330], [130, 300], [185, 270], [260, 240]] as PerTier<Pair>, ([, t]) => `A pulse hits everything every ${t / 60} s`, ([damage, every]) => hook('pressure-valve', { damage, every }))],
    helmet: ['Battlement', focus('Size', [0.1, 0.17, 0.25, 0.37, 0.5, 0.72, 1, 1.35, 1.75], n => `Power Shots are ${share(n)} wider`, n => stat('power-size', n))],
    glove: ['Stone Fist', focus('Bosses', [0.1, 0.2, 0.3, 0.5, 0.7, 1.05, 1.5, 2.1, 2.9], n => `+${share(n)} damage to bosses`, n => stat('boss-damage', n))],
  },
  juno: {
    armour: ['Bumper', focus('Push', [[80, 780], [100, 690], [120, 600], [150, 480], [180, 360], [220, 300], [260, 240], [300, 210], [340, 180]] as PerTier<Pair>, ([, t]) => `City hits throw machines back, every ${t / 60} s`, ([distance, cooldown]) => hook('repulse', { distance, cooldown }))],
    core: ['Turbo', focus('Opening', [[3, 7], [4, 8], [6, 10], [10, 13], [14, 16], [19, 21], [24, 26], [29, 33], [35, 41]] as PerTier<Pair>, ([n]) => `Every wave opens with ${n} missiles`, ([missiles, damage]) => hook('opening-salvo', { missiles, damage }))],
    helmet: ['Racing Goggles', focus('Rush', [[1.12, 90], [1.2, 120], [1.3, 120], [1.45, 150], [1.6, 150], [1.8, 180], [2, 180], [2.25, 210], [2.5, 240]] as PerTier<Pair>, ([n, t]) => `Golden shots speed up weapons ${share(n - 1)} for ${t / 60} s`, ([rate, ticks]) => hook('power-rush', { rate, ticks }))],
    glove: ['Pit Glove', focus('Luck', [[1, 0, 0], [2, 0, 0], [3, 0, 0], [2, 1, 0], [3, 1, 0], [3, 1, 1], [4, 1, 2], [5, 1, 3], [6, 1, 4]] as PerTier<Triple>,
      ([r, o, p]) => [`${r} more reroll${r > 1 ? 's' : ''}`, ...(o ? ['1 more card to choose from'] : []), ...(p ? [`${p} more at the start`] : [])].join(', '),
      ([r, o, p]) => both(flat('rerolls', r), ...(o ? [flat('offers', o)] : []), ...(p ? [flat('start-picks', p)] : [])))],
  },
  nix: {
    armour: ['Shadow Cloak', focus('Rage', [[0.2, 1.2], [0.25, 1.35], [0.3, 1.5], [0.35, 1.75], [0.4, 2], [0.45, 2.25], [0.5, 2.5], [0.55, 2.85], [0.6, 3.25]] as PerTier<Pair>, ([b, m]) => `Below ${share(b)} city health, +${share(m - 1)} damage`, ([below, multiplier]) => hook('last-stand', { below, multiplier }))],
    core: ['Stolen Heart', focus('Energy', [[40, 5], [32, 5], [25, 6], [20, 7], [15, 8], [12, 9], [10, 10], [9, 12], [8, 14]] as PerTier<Pair>, ([k, e]) => `Every ${k} kills give ${e} energy`, ([every, energy]) => hook('salvage', { every, energy }))],
    helmet: ['Hood', focus('Critical', [[20, 4], [17, 5], [14, 6], [11, 7], [9, 8], [7, 9], [6, 10], [5, 11], [4, 12]] as PerTier<Pair>, ([n, m]) => `Every ${n}th shot hits ${m} times as hard`, ([every, multiplier]) => hook('tenth-shot', { every, multiplier }))],
    glove: ['Claws', focus('Finish', [0.08, 0.1, 0.12, 0.14, 0.16, 0.2, 0.25, 0.3, 0.36], n => `Finishes machines below ${share(n)} health`, n => hook('execute', { share: n }))],
  },
  hive: {
    armour: ['Honeycomb', focus('Revenge', [[4, 8, 480], [6, 10, 420], [8, 12, 360], [12, 15, 300], [16, 18, 240], [22, 23, 210], [28, 28, 180], [32, 34, 150], [36, 42, 120]] as PerTier<Triple>, ([n, , t]) => `City hits fire ${n} missiles, every ${t / 60} s`, ([missiles, damage, cooldown]) => hook('counterweight', { missiles, damage, cooldown }))],
    core: ['Queen Cell', focus('Drones', [[25, 14], [20, 17], [15, 20], [11, 25], [8, 30], [6, 38], [5, 48], [4, 58], [3, 64]] as PerTier<Pair>, ([n]) => `Every ${n === 3 ? '3rd' : `${n}th`} kill sends out a drone`, ([every, damage]) => hook('hunter', { every, damage }))],
    helmet: ['Antennas', focus('Fan', [0.08, 0.14, 0.2, 0.32, 0.45, 0.62, 0.8, 1, 1.25], n => `Power Shots fire 2 more to the sides, at ${share(n)}`, n => hook('power-fan', { spread: 0.24, share: n }))],
    glove: ['Worker Bee', focus('Repair', [2, 3, 5, 9, 14, 20, 28, 38, 50], n => `The first hit of a wave repairs ${n}`, n => hook('emergency-weld', { heal: n }))],
  },
  isla: {
    armour: ['Frost Mantle', focus('Shield', [0.03, 0.045, 0.06, 0.09, 0.13, 0.17, 0.22, 0.28, 0.35], n => `Every wave starts with a shield, ${Math.round(n * 1000) / 10}% of city health`, n => hook('guard', { share: n }))],
    core: ['Ice Core', focus('Stun', [[70, 45], [55, 60], [45, 60], [36, 75], [30, 90], [25, 105], [20, 120], [17, 135], [14, 150]] as PerTier<Pair>, ([k, t]) => `Every ${k} kills stun everything for ${t / 60} s`, ([every, ticks]) => hook('blackout', { every, ticks }))],
    helmet: ['Ice Crown', focus('Freeze', [18, 30, 42, 66, 90, 120, 150, 180, 210], t => `Power Shots freeze what they hit for ${t / 60} s`, ticks => hook('power-freeze', { ticks }))],
    glove: ['Ice Mitten', focus('Shatter', [0.05, 0.1, 0.15, 0.25, 0.35, 0.5, 0.7, 0.95, 1.25], n => `Slowed machines take ${share(n)} more damage`, n => hook('shatter', { bonus: n }))],
  },
  bram: {
    armour: ['Forge Apron', focus('Walls', [0.08, 0.16, 0.25, 0.42, 0.6, 0.8, 1, 1.3, 1.7], n => `Wall guns are ${share(n)} stronger`, n => stat('turret-power', n))],
    core: ['Smelter', focus('Missiles', [[2, 8, 360], [3, 9, 330], [4, 10, 300], [6, 12, 270], [8, 14, 240], [11, 18, 210], [14, 22, 180], [16, 27, 150], [18, 33, 120]] as PerTier<Triple>, ([n, , t]) => `${n} missiles at the gun’s target every ${t / 60} s`, ([missiles, damage, cooldown]) => hook('reserve-rack', { missiles, damage, cooldown }))],
    helmet: ['Welding Mask', focus('Pierce', [0.02, 0.04, 0.0625, 0.1, 0.15, 0.22, 0.3, 0.4, 0.52], n => `The gun’s target loses its armour and takes ${share(n)} more damage`, n => both(hook('armour-break', {}), stat('lock-bonus', n / TUNING.lock.bonus)))],
    glove: ['Smith’s Hammer', focus('Bombs', [2, 3, 4, 6, 9, 12, 16, 21, 27], n => `Every bomb shot down repairs ${n}`, n => hook('bomb-heal', { heal: n }))],
  },
  cosmo: {
    armour: ['Pressure Suit', focus('Feather', [0.02, 0.03, 0.045, 0.06, 0.08, 0.1, 0.125, 0.15, 0.18], n => `Machines fall ${Math.round(n * 1000) / 10}% slower`, n => hook('low-gravity', { share: n }))],
    core: ['Moon Battery', focus('Recharge', [0.06, 0.1, 0.15, 0.22, 0.3, 0.4, 0.52, 0.66, 0.85], n => `Power Shots load ${share(n)} faster`, n => stat('power-rate', n))],
    helmet: ['Moon Helmet', focus('Magnet', [40, 55, 70, 90, 110, 130, 155, 180, 210], n => `Power Shots pull in machines within ${n}`, n => hook('power-pull', { radius: n, distance: n }))],
    glove: ['Moon Glove', focus('Bounce', [0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.75, 1, 1.3], n => `Shots bounce to 1 more machine for ${share(n)} damage`, n => hook('ricochet', { bounces: 1, share: n }))],
  },
};
type Names = readonly [plain: string, fine: string, grand: string];
/** What every piece is called in each of its three looks. The fine name is the one it always had. Weapons: the two of the set and the special one, which begins at its fine look. */
const NAMES: Readonly<Record<SetId, { readonly guns: readonly [Names, Names, Names]; readonly pack: Names } & Readonly<Record<Armour, Names>>>> = {
  rook: { guns: [['Tin Rocket', 'Boom Rocket', 'Thunder Rocket'], ['Stone Lobber', 'Boulder Thrower', 'Mountain Mover'], ['Volcano', 'Volcano', 'Great Volcano']],
    pack: ['Coal Sack', 'Rook Pack', 'Boiler Tower'], armour: ['Brick Vest', 'Castle Plate', 'Fortress Plate'], core: ['Coal Stove', 'Keep Furnace', 'Blast Furnace'],
    helmet: ['Tin Bucket', 'Battlement', 'Watchtower'], glove: ['Brick Fist', 'Stone Fist', 'Granite Fist'] },
  juno: { guns: [['Lamp Laser', 'Lance Laser', 'Sun Lance'], ['Blow Torch', 'Flamethrower', 'Inferno Thrower'], ['Comet', 'Comet', 'Great Comet']],
    pack: ['Petrol Can', 'Juno Pack', 'Racing Engine'], armour: ['Tyre Vest', 'Bumper', 'Golden Bumper'], core: ['Lawnmower Motor', 'Turbo', 'Twin Turbo'],
    helmet: ['Dust Goggles', 'Racing Goggles', 'Grand Prix Goggles'], glove: ['Oily Glove', 'Pit Glove', 'Champion’s Glove'] },
  nix: { guns: [['Tin Lid Thrower', 'Blade Thrower', 'Star Blade Thrower'], ['Brass Staff', 'Gravity Staff', 'Star Staff'], ['Doomcaller', 'Doomcaller', 'Great Doomcaller']],
    pack: ['Swag Bag', 'Nix Pack', 'Magic Trunk'], armour: ['Patched Cloak', 'Shadow Cloak', 'Midnight Cloak'], core: ['Clockwork Heart', 'Stolen Heart', 'Diamond Heart'],
    helmet: ['Sack Hood', 'Hood', 'Phantom Hood'], glove: ['Garden Claws', 'Claws', 'Panther Claws'] },
  hive: { guns: [['Firework Box', 'Swarm Missiles', 'Royal Swarm'], ['Spark Coil', 'Lightning Coil', 'Thunder Coil'], ['Stormcaller', 'Stormcaller', 'Great Stormcaller']],
    pack: ['Bee Basket', 'Hive Pack', 'Royal Hive'], armour: ['Wax Vest', 'Honeycomb', 'Golden Honeycomb'], core: ['Bee Box', 'Queen Cell', 'Queen’s Chamber'],
    helmet: ['Wire Feelers', 'Antennas', 'Royal Antennas'], glove: ['Smoke Glove', 'Worker Bee', 'Beekeeper’s Glove'] },
  isla: { guns: [['Glass Splitter', 'Prism Splitter', 'Rainbow Splitter'], ['Icebox Lamp', 'Frost Lamp', 'Polar Lamp'], ['Aurora', 'Aurora', 'Great Aurora']],
    pack: ['Ice Rucksack', 'Isla Pack', 'Polar Engine'], armour: ['Wool Mantle', 'Frost Mantle', 'Glacier Mantle'], core: ['Ice Box', 'Ice Core', 'Glacier Core'],
    helmet: ['Wool Hat', 'Ice Crown', 'Aurora Crown'], glove: ['Wool Mitten', 'Ice Mitten', 'Glacier Mitten'] },
  bram: { guns: [['Hand Saw', 'Great Saw', 'Titan Saw'], ['Wooden Mallet', 'Wall Hammer', 'Steam Hammer'], ['Stronghold', 'Stronghold', 'Great Stronghold']],
    pack: ['Toolbox', 'Bram Pack', 'Travelling Forge'], armour: ['Work Apron', 'Forge Apron', 'Master’s Apron'], core: ['Melting Pot', 'Smelter', 'Great Smelter'],
    helmet: ['Tin Visor', 'Welding Mask', 'Iron Mask'], glove: ['Work Hammer', 'Smith’s Hammer', 'Master’s Hammer'] },
  cosmo: { guns: [['Toy Ray Gun', 'Ray Gun', 'Moonbeam Gun'], ['Tin Trumpet', 'Sonic Horn', 'Star Trumpet'], ['Big Bang', 'Big Bang', 'Great Big Bang']],
    pack: ['Air Bottles', 'Cosmo Pack', 'Moon Tanks'], armour: ['Diving Suit', 'Pressure Suit', 'Moon Suit'], core: ['Lamp Battery', 'Moon Battery', 'Star Battery'],
    helmet: ['Glass Helmet', 'Moon Helmet', 'Eclipse Helmet'], glove: ['Rubber Glove', 'Moon Glove', 'Comet Glove'] },
};
const called = ([plain, fine, grand]: Names): Pick<ItemDef, 'name' | 'names'> => ({ name: fine, names: { plain, fine, grand } });
/** What a piece is called at this tier. */
export const nameAt = ({ names, legend }: Pick<ItemDef, 'names' | 'legend'>, tier: ItemTier): string => tier >= WONDER_TIER && legend ? legend.name : names[lookOf(tier)];
/** The powers of a weapon of this tier. A special one has those of both its parents. */
export const powersOf = ({ set, slot, build }: Pick<ItemDef, 'set' | 'slot' | 'build'>, tier: ItemTier): readonly { readonly name: string; readonly text: string; readonly effect: CardEffect }[] => {
  if (slot !== 'gun' || build === null || tier < WONDER_TIER) return [];
  const at = tier === WONDER_TIER ? 0 : 1;
  return (build === 2 ? LEGENDS[set] : [LEGENDS[set][build]]).map(({ name, text, effect }) => ({ name, text: text[at], effect: effect[at] }));
};
/** 56 kinds of items: for each of the seven sets two weapons, a special one, a backpack and four pieces of armour. */
export const ITEMS: readonly ItemDef[] = SET_DEFS.flatMap((set): ItemDef[] => {
  const own = GUN_FOCUS[set.id], names = NAMES[set.id], [, bonus, perks] = packItem(set);
  return [
    ...([0, 1, 2] as const).map((build): ItemDef => ({ kind: gunId(set.id, build), set: set.id, slot: 'gun', build, ...called(names.guns[build]), quirk: quirk(set.id, 'gun', build === 2 ? (set.id === 'rook' ? 1 : 0) : build), ...(build === 2 ? {} : { legend: LEGENDS[set.id][build] }), focus: build === 2 ? pair(own) : own[build], perks: gunPerks(set, build) })),
    { kind: `${set.id}-pack`, set: set.id, slot: 'pack', build: null, ...called(names.pack), quirk: quirk(set.id, 'pack'), focus: bonus, perks },
    ...(['armour', 'core', 'helmet', 'glove'] as const).map((slot): ItemDef => ({ kind: `${set.id}-${slot}`, set: set.id, slot, build: null, ...called(names[slot]), quirk: quirk(set.id, slot), focus: ARMOUR[set.id][slot][1], perks: [] })),
  ];
});
/** What an item does in his hands. A backpack whose gun he already holds brings another one, and then all it does is for that one. */
export function fitted<T extends Pick<ItemDef, 'slot' | 'set' | 'focus' | 'perks'>>(item: T, pack: WeaponId | null): T {
  const set = SET_DEFS.find((d) => d.id === item.set)!;
  if (item.slot !== 'pack' || !pack || pack === set.pack) return item;
  const [, focus, perks] = packItem(set, pack);
  return { ...item, focus, perks };
}
/** The mark in a save that he has seen a kind of item, and that he keeps both halves of a special weapon. */
export const seenItem = (kind: ItemKind): string => /-[012]$/.test(kind) ? `gun-${kind}` : `item-${kind}`;
export const keepsBoth = (set: SetId, tier: ItemTier): string => `kept-${set}-${tier}`;
export const itemKey = (kind: ItemKind, tier: ItemTier): ItemKey => `${kind}:${tier}`;
/** A special weapon starts at tier A. */
export const tiersOf = ({ build }: ItemDef): readonly ItemTier[] => ITEM_TIERS.filter((t) => build !== 2 || t >= SPECIAL_FROM);

/** The seven ordinary tiers, D to SSS. The two above them have a roll of their own, see `WONDER`. */
type Ordinary = readonly [number, number, number, number, number, number, number];
export interface CrateDef { readonly id: CrateId; readonly name: string; readonly pieces: number; /** By chest level. */ readonly cost: readonly number[]; /** By chest level: chance of each tier, in percent. Shown to the player. */ readonly odds: readonly Ordinary[]; readonly pity: number | null }
/** A prime chest always holds one weapon. A weapon is the one in his hands this often, in percent, because copies make it grow. */
export const CHEST_GUN = { sure: 'prime', held: 35 } as const;
/** Chests get better with every five stages won, so that a merge late in the game needs no hundreds of small pieces. */
export const CHEST_STAGES = 5;
export const chestLevel = (stagesWon: number): number => Math.min(CRATES.prime.odds.length - 1, Math.floor(stagesWon / CHEST_STAGES));
/** Earned by playing. The coin price is there for spare coins. Odds are always on screen. */
export const CRATES: Readonly<Record<CrateId, CrateDef>> = {
  salvage: { id: 'salvage', name: 'Salvage chest', pieces: 2, cost: [90, 150, 230, 330, 450, 600], odds: [
    [92, 8, 0, 0, 0, 0, 0], [82, 17, 1, 0, 0, 0, 0], [62, 32, 6, 0, 0, 0, 0], [38, 44, 17, 1, 0, 0, 0], [10, 48, 35, 7, 0, 0, 0], [0, 25, 50, 22, 3, 0, 0]], pity: null },
  prime: { id: 'prime', name: 'Prime chest', pieces: 3, cost: [300, 500, 750, 1050, 1400, 1900], odds: [
    [45, 50, 5, 0, 0, 0, 0], [20, 62, 17, 1, 0, 0, 0], [0, 58, 36, 6, 0, 0, 0], [0, 30, 50, 18, 2, 0, 0], [0, 0, 52, 38, 10, 0, 0], [0, 0, 24, 48, 24, 4, 0]], pity: 10 },
  // What he saves up for: about four Prime chests, for a far better chance of the two highest tiers. Only coins he has earned buy it.
  star: { id: 'star', name: 'Star chest', pieces: 3, cost: [1200, 2000, 3000, 4200, 5600, 7600], odds: [
    [0, 58, 36, 6, 0, 0, 0], [0, 58, 36, 6, 0, 0, 0], [0, 30, 50, 18, 2, 0, 0], [0, 0, 52, 38, 10, 0, 0], [0, 0, 24, 48, 24, 4, 0], [0, 0, 0, 46, 42, 12, 0]], pity: null },
};
/** The most unopened chests of one kind a loaded text may bring. */
export const CRATES_KEPT = 500;
/** These always hold a weapon. */
export const holdsGun = (crate: CrateId) => crate !== 'salvage';
/** After `pity` prime chests without one, the next holds a piece of this tier, by chest level. */
export const SURE: readonly ItemTier[] = [3, 4, 4, 5, 6, 6];
/**
 * The gamble: once for every chest, from this stage on, whatever tier is open. `odds`: chance of a Legendary and of a Mythic in percent. `within`: Prime chests after which each is certain.
 * It takes the place of one piece. `weapon`: how often it is a weapon, in percent, because only weapons have a power of their own.
 */
export const WONDER = { from: 10, odds: { salvage: [0.3, 0.06], prime: [2.5, 0.8], star: [15, 5] }, within: [50, 150], starWithin: [6, 25], weapon: 40 } as const;
/** Every stage pays a chest the first time the player gets this far. */
export const MILESTONES: readonly { readonly wave: number; readonly crate: CrateId }[] = [
  { wave: 3, crate: 'salvage' }, { wave: 7, crate: 'salvage' }, { wave: 11, crate: 'salvage' }, { wave: 15, crate: 'prime' },
];

/** What machines drop, by stage: chance of each tier, in percent. The last line that fits counts. */
const DROPS: readonly (readonly [from: StageId, odds: Ordinary])[] = [
  [1, [95, 5, 0, 0, 0, 0, 0]], [4, [85, 14, 1, 0, 0, 0, 0]], [8, [70, 26, 4, 0, 0, 0, 0]], [11, [20, 40, 30, 10, 0, 0, 0]],
  [16, [0, 25, 40, 30, 5, 0, 0]], [21, [0, 0, 30, 45, 25, 0, 0]], [26, [0, 0, 25, 45, 30, 0, 0]],
  [31, [0, 0, 5, 35, 45, 15, 0]], [36, [0, 0, 0, 25, 45, 30, 0]], [41, [0, 0, 0, 0, 40, 50, 10]],
];
export const dropOdds = (stage: StageId): Ordinary => DROPS.filter(([from]) => stage >= from).at(-1)![1];
/** Loose pieces of a run: one for this many waves, one for each elite up to a limit, and one from the boss of a won stage that is a tier better. `gunShare` discounts the rack because merging keeps favourite weapons. `hunt` is how many of a hundred pieces belong to the set of the stage. */
export const LOOT = { wavesPerPiece: 7, fromElites: 1, gunShare: 0.75, bossBetter: 1, bossBest: 5, hunt: 50 } as const;
/** The set a stage drops more often than any other. A new set begins with the stage that brings it. */
export const huntOf = (stage: StageId): SetId => { const all = setsAt(stage); return all === firstSets ? all[(stage - 1) % all.length]! : all[(stage - SPACE + firstSets.length) % all.length]!; };
