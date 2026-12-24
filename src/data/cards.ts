import { FAMILY_IDS, type CardDef as Full, type HookId, type Rarity, type Visitor } from '../contracts/content';
import type { WeaponId } from '../contracts/ids';
import { PAIRS as RAW_PAIRS } from './pairs';
import { PLANS } from './plans';
import { ROADS } from './roads';
import { wordOf } from './words';
import { WEAPONS } from './weapons';

type CardDef = Omit<Full, 'word' | 'family'>;

const weaponCards: CardDef[] = WEAPONS.flatMap((w): CardDef[] => [
  // The starter's gun is always in hand and never a side weapon.
  ...(w.id === 'popgun' ? [] : [{ id: `build-${w.id}`, name: w.name, text: w.ranks[0]!.text, rarity: 'rare', weight: 10, maxCopies: 1, effect: { kind: 'build', weapon: w.id } } satisfies CardDef]),
  // The draft shows the text of the rank this card would reach.
  { id: `rank-${w.id}`, name: `${w.name} upgrade`, text: 'Raises this weapon by one rank', rarity: 'rare', weight: 11, maxCopies: 3, effect: { kind: 'rank', weapon: w.id }, needs: { weapons: [w.id] } },
]);

const seeker: WeaponId[] = ['seeker-missiles'], laser: WeaponId[] = ['lance-laser'], rocket: WeaponId[] = ['siege-rocket'], cryo: WeaponId[] = ['cryo-beam'];

export const DRAFT = { maxOffers: 5, openingBuilds: 2, pairRank: 3, fusionWeight: 2.5, guestWorth: 2, familyPull: 0.6, familyMost: 2.8 } as const;

/** A second copy of these is as good as the first, so every family can reach its sixth card with any robot. */
const TWICE: readonly HookId[] = ['burn-rounds', 'ice-rounds', 'shock-rounds', 'blast-rounds', 'ricochet', 'kindling', 'power-freeze', 'escort', 'hunter', 'bomb-heal'];
function hook(hook: HookId, name: string, text: string, rarity: Rarity, params: Record<string, number>,
  needs?: CardDef['needs']): CardDef {
  return { id: hook, name, text, rarity, weight: rarity === 'legendary' ? 2 : 5, maxCopies: TWICE.includes(hook) ? 2 : 1,
    effect: { kind: 'behaviour', hook, params }, needs };
}

function mod(weapon: WeaponId, id: string, name: string, text: string, add: Record<string, number>,
  rarity: Rarity = 'rare', mul?: Record<string, number>): CardDef {
  return { id, name, text, rarity, weight: rarity === 'epic' ? 4 : 6, maxCopies: 1,
    effect: { kind: 'weapon', weapon, add, mul }, needs: { weapons: [weapon] } };
}

const stat = (id: Extract<CardDef['effect'], { kind: 'stat' }>['stat'], amount: number): CardDef['effect'] => ({ kind: 'stat', stat: id, amount });
const both = (...effects: CardDef['effect'][]): CardDef['effect'] => ({ kind: 'all', effects });

const visit = (visitor: Visitor, id: string, name: string, text: string, deal: Omit<Extract<CardDef['effect'], { kind: 'deal' }>, 'kind'>): CardDef =>
  ({ id, name, text, visitor, rarity: 'rare', weight: 0, maxCopies: 1, effect: { kind: 'deal', ...deal } });

const all: readonly CardDef[] = [
  ...weaponCards,
  ...RAW_PAIRS,

  // Offered as soon as two colours reach the fusion rank. Never left to luck.
  { id: 'fusion-yellow', name: 'Yellow fusion', text: 'What your shots destroy explodes, for 40%', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'yellow' }, needs: { colours: ['red', 'green'] } },
  { id: 'fusion-cyan', name: 'Cyan fusion', text: 'Shots slow enemies and go through, for 60%', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'cyan' }, needs: { colours: ['green', 'blue'] } },
  { id: 'fusion-magenta', name: 'Magenta fusion', text: 'Shots jump twice, for 50% damage', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'magenta' }, needs: { colours: ['red', 'blue'] } },

  // Every plain number is a trade or a big step, so taking one changes how the next wave goes.
  { id: 'power', name: 'Heavy rounds', text: '+60% damage, but weapons fire 15% slower', rarity: 'common', weight: 7, maxCopies: 2, effect: both(stat('damage', 0.6), stat('fire-rate', -0.15)) },
  { id: 'fast-loader', name: 'Overclock', text: '+45% fire rate, but hits are 12% weaker', rarity: 'common', weight: 7, maxCopies: 2, effect: both(stat('fire-rate', 0.45), stat('damage', -0.12)) },
  { id: 'sharp-lock', name: 'Dead aim', text: 'What the gun points at takes 25% more damage', rarity: 'common', weight: 6, maxCopies: 2, effect: stat('lock-bonus', 1) },
  { id: 'wide-lock', name: 'Wide eye', text: 'The gun covers 70% more to the sides', rarity: 'common', weight: 4, maxCopies: 1, effect: stat('lock-width', 0.7) },
  { id: 'scavenger', name: 'Scavenger', text: 'Kills give 30% more energy, so more cards', rarity: 'common', weight: 5, maxCopies: 1, effect: stat('energy', 0.3) },
  { id: 'wide-blast', name: 'Wide blast', text: 'Weapon explosions are 40% wider', rarity: 'common', weight: 5, maxCopies: 2, effect: stat('splash-radius', 0.4), needs: { blasts: true } },

  // Any weapon can carry these, so every family is open to every robot.
  hook('burn-rounds', 'Fire rounds', 'Your shots set machines on fire', 'rare', { share: 0.22, ticks: 120 }),
  hook('ice-rounds', 'Ice rounds', 'Your shots slow what they hit by 25%', 'rare', { slow: 0.25, slowTicks: 60 }),
  hook('shock-rounds', 'Shock rounds', 'Your shots jump to 2 more machines for 40%', 'rare', { share: 0.4, jumps: 2, range: 125 }),
  hook('ricochet', 'Ricochet', 'Your shots bounce on to 2 more machines for 50%', 'rare', { bounces: 2, share: 0.5 }),
  hook('pinball', 'Pinball', 'Shots bounce 4 more times and hit harder each time', 'legendary', { bounces: 4, share: 0.5, grows: 1.2 }),
  hook('blast-rounds', 'Blast rounds', 'Your shots burst and hurt what is close, for 50%', 'rare', { share: 0.5, radius: 54 }),
  hook('escort', 'Escort drone', 'A drone flies along and fires a missile every second', 'rare', { every: 60, count: 1, seconds: 0.35 }),
  hook('kindling', 'Kindling', 'Burning machines take 30% more damage', 'rare', { bonus: 0.3 }, { burning: true }),
  hook('fire-line', 'Wall of fire', 'A wall of fire rises before the city every 7 s', 'rare', { every: 420, y: 610, radius: 95, share: 0.45, ticks: 200 }),

  // The robot's Power Shot, and the bombs it shoots down.
  { id: 'power-big', name: 'Big one', text: 'Power Shots are 35% wider and hit 25% harder', rarity: 'common', weight: 6, maxCopies: 2, effect: both(stat('power-size', 0.35), stat('power-damage', 0.25)) },
  { id: 'power-quick', name: 'Fast charge', text: 'The Power Shot charges 40% faster', rarity: 'common', weight: 6, maxCopies: 2, effect: stat('power-rate', 0.4) },
  hook('power-fan', 'Triple shot', 'A Power Shot fires 2 more to the sides, at 60%', 'rare', { spread: 0.24, share: 0.6 }),
  hook('power-freeze', 'Cold shot', 'A Power Shot freezes what it hits for 1.5 s. Not for bosses', 'rare', { ticks: 90 }),
  hook('power-burn', 'Napalm', 'A Power Shot leaves burning ground for 3 s', 'rare', { share: 0.35, ticks: 180 }),
  hook('power-pull', 'Black hole', 'A Power Shot drags machines into its blast', 'rare', { reach: 1.9, pull: 90 }),
  hook('power-echo', 'Double tap', 'A Power Shot goes off again for 60%', 'rare', { share: 0.6 }),
  hook('power-rush', 'Adrenaline', 'Every third Power Shot speeds weapons up by 70% for 3 s', 'rare', { rate: 1.7, ticks: 180 }),
  hook('power-chain', 'Encore', 'Every third Power Shot refills 70% of itself', 'rare', { refund: 0.7 }),
  hook('bomb-wide', 'Bigger boom', 'Bombs shot down explode 60% wider', 'rare', { wide: 1.6 }),
  hook('bomb-heal', 'Bomb squad', 'Every bomb shot down repairs 6', 'rare', { heal: 6 }),

  { id: 'extra-missiles', name: 'Extra launchers', text: '2 more missiles in every volley', rarity: 'rare', weight: 7, maxCopies: 3, effect: { kind: 'behaviour', hook: 'extra-missiles', params: { count: 2 } }, needs: { weapons: seeker } },
  { id: 'cluster', name: 'Cluster warheads', text: 'Missiles also hurt what is close, for 60%', rarity: 'epic', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'cluster-warheads', params: { radius: 46, share: 0.6 } }, needs: { weapons: seeker } },
  { id: 'free-missile', name: 'Chain launch', text: 'Each kill by a shot fires a missile at the next', rarity: 'legendary', weight: 2, maxCopies: 1, effect: { kind: 'behaviour', hook: 'free-missile', params: { damage: 12 } }, needs: { weapons: seeker, minLevel: 6 } },
  { id: 'laser-split', name: 'Splitter lens', text: 'The laser hits one more target', rarity: 'epic', weight: 5, maxCopies: 2, effect: { kind: 'behaviour', hook: 'laser-split', params: { beams: 1 } }, needs: { weapons: laser } },
  { id: 'shatter', name: 'Shatter', text: 'Slowed enemies take 35% more damage', rarity: 'rare', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'shatter', params: { bonus: 0.35 } }, needs: { slowing: true } },
  { id: 'tenth-shot', name: 'Tenth shot', text: 'Every 10th weapon shot deals 8× damage', rarity: 'epic', weight: 4, maxCopies: 1, effect: { kind: 'behaviour', hook: 'tenth-shot', params: { every: 10, multiplier: 8 } } },
  { id: 'lock-blast', name: 'Marked for scrap', text: 'Kills in the gun’s sights explode for half their health', rarity: 'rare', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'lock-blast', params: { radius: 70, share: 0.5 } } },
  { id: 'armour-break', name: 'Armour breaker', text: 'Whatever the gun points at loses all armour', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'armour-break', params: {} } },
  { id: 'execute', name: 'Finisher', text: 'Hits finish non-bosses below 15% health', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'execute', params: { share: 0.15 } } },
  { id: 'repulse', name: 'Repulsor', text: 'A hit on the city throws enemies back, every 8 s', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'repulse', params: { distance: 150, cooldown: 480 } } },
  { id: 'repair', name: 'Patch team', text: '+20 city health, and repairs 4 after every wave', rarity: 'common', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'repair', params: { max: 20, perWave: 4 } } },
  { id: 'last-stand', name: 'Last stand', text: 'Below 30% city health, all damage doubles', rarity: 'legendary', weight: 2, maxCopies: 1, effect: { kind: 'behaviour', hook: 'last-stand', params: { below: 0.3, multiplier: 2 } }, needs: { minLevel: 5 } },
  { id: 'giant-hunter', name: 'Giant hunter', text: '+35% damage to bosses', rarity: 'rare', weight: 5, maxCopies: 2, effect: { kind: 'stat', stat: 'boss-damage', amount: 0.35 } },
  { id: 'quick-charge', name: 'Quick charge', text: '+30% skill recharge rate', rarity: 'rare', weight: 5, maxCopies: 2, effect: { kind: 'stat', stat: 'skill-rate', amount: 0.3 } },

  hook('lock-echo', 'Lock echo', 'The gun’s bonus stays 1 s after it turns away', 'rare', { ticks: 60 }),
  hook('reserve-rack', 'Reserve rack', '6 missiles at what the gun points at, every 5 s', 'epic', { missiles: 6, damage: 14, cooldown: 300 }),
  hook('conductive', 'Conductive dust', 'Blasts jump to 3 enemies for 25% damage', 'epic', { share: 0.25, targets: 3 }, { weapons: rocket }),
  hook('emergency-weld', 'Emergency weld', 'Repair 8 after the first city hit each wave', 'rare', { heal: 8 }),
  hook('spare-heart', 'Spare heart', 'Survive one fatal hit with 20 health', 'legendary', { hp: 20 }),
  hook('counterweight', 'Counterweight', 'City hits fire 12 missiles, once per 6 s', 'epic', { missiles: 12, damage: 14, cooldown: 360 }),
  hook('pressure-valve', 'Pressure valve', 'Every 5 s a pulse hits every machine at once', 'legendary', { every: 300, damage: 60 }),
  hook('salvage', 'Salvage rain', 'Gain 8 Energy every 20 kills', 'rare', { every: 20, energy: 8 }),
  hook('blackout', 'Blackout', 'Every 30 kills freeze non-bosses for 1 s', 'epic', { every: 30, ticks: 60 }),
  hook('undertow', 'Undertow', 'Your hits pull enemies nearby closer', 'rare', { pull: 35 }, { weapons: seeker }),
  hook('ice-shards', 'Splinter storm', 'Frozen enemies your shots kill burst into 8 shards', 'epic', { count: 8, damage: 6 }, { weapons: cryo }),
  hook('thermal-debt', 'Thermal debt', 'Machines take a heavy hit when they thaw', 'rare', { damage: 40 }, { weapons: cryo }),
  hook('deep-crater', 'Deep crater', 'Blasts repeat at 60% power after 0.75 s', 'epic', { share: 0.6 }, { weapons: rocket }),
  hook('hot-swap', 'Hot swap', 'Laser kills keep the beam hot for 2 s', 'rare', { ticks: 120 }, { weapons: laser }),
  hook('hunter', 'Hunter tax', 'Every 12th kill launches a hunter drone', 'rare', { every: 12, damage: 40 }),
  hook('opening-salvo', 'Opening salvo', 'Start each wave with 10 missiles', 'epic', { missiles: 10, damage: 18 }),

  mod('popgun', 'rubber-slugs', 'Rubber slugs', 'Popgun shots bounce to 1 more enemy', { jumps: 1, jumpShare: 0.7 }),
  mod('popgun', 'hollow-points', 'Hollow points', 'Popgun shots burst when they hit', { splash: 34 }),
  mod('popgun', 'big-nails', 'Big nails', 'Popgun shots go through 1 more enemy', { pierce: 1 }),
  mod('popgun', 'lucky-shot', 'Lucky shot', 'Every 5th popgun shot hits 4 times as hard', { every: 5, everyMul: 4 }),
  mod('popgun', 'third-barrel', 'Third barrel', 'The popgun fires 1 more shot', { count: 1 }),

  mod('seeker-missiles', 'backfill', 'Backfill', 'Every 4th missile deals triple damage', { every: 4, everyMul: 3 }),
  mod('seeker-missiles', 'buckshot', 'Buckshot', 'Each missile releases 2 small ones', { minis: 2, miniDamage: 2 }, 'epic'),
  mod('seeker-missiles', 'needle', 'Needle tips', 'Missiles go through 2 more enemies', { pierce: 2 }),
  mod('seeker-missiles', 'static', 'Static trail', 'Missile hits jump to 1 more enemy', { jumps: 1 }),

  mod('buzz-blade', 'saw-teeth', 'Saw teeth', 'Blades cut a wider path', { width: 20 }),
  mod('buzz-blade', 'heavy-disc', 'Heavy disc', 'Every third blade deals triple damage', { every: 3, everyMul: 3 }),
  mod('buzz-blade', 'razor-wire', 'Razor wire', 'Blade hits jump to one more target', { jumps: 1 }),
  mod('buzz-blade', 'spare-disc', 'Spare disc', 'Throw one more blade', { count: 1 }, 'epic'),

  mod('lance-laser', 'afterimage', 'Afterimage', 'Laser burns targets for +8 damage per second', { burnDps: 8, burnTicks: 120 }),
  mod('lance-laser', 'prism-scar', 'Prism scar', 'The laser goes through 2 more enemies', { pierce: 2 }),
  mod('lance-laser', 'flare-tip', 'Flare tip', 'Every 10th laser hit deals 5× damage', { every: 10, everyMul: 5 }),
  mod('lance-laser', 'wide-aperture', 'Wide aperture', 'The laser sweeps from side to side', { cone: 0.995 }, 'epic'),

  mod('siege-rocket', 'sidewind', 'Sidewind', 'Fire 1 more rocket per volley', { count: 1 }, 'epic'),
  mod('siege-rocket', 'furnace-rain', 'Furnace rain', 'Rockets scatter 5 more small missiles', { minis: 5, miniDamage: 4 }),
  mod('siege-rocket', 'vacuum-shell', 'Vacuum shell', 'Rockets pull enemies together', { pull: 100 }),
  mod('siege-rocket', 'delayed-fuse', 'Delayed fuse', 'Rocket blasts leave 2 more timed mines', { mines: 2, mineDamage: 12 }),

  mod('cryo-beam', 'cold-wake', 'Cold wake', 'Cryo hits spread cold in a wider area', { splash: 60 }),
  mod('cryo-beam', 'ice-coffin', 'Ice coffin', 'Cryo freezes enemies solid in bursts', { freezeEvery: 120, freezeTicks: 45 }, 'epic', { freezeEvery: 0.5 }),
  mod('cryo-beam', 'winter-circuit', 'Winter circuit', 'Cryo jumps to 2 more enemies', { jumps: 2 }),
  mod('cryo-beam', 'ice-fan', 'Ice fan', 'Cryo gains 1 beam and 20% longer slows', { beams: 1 }, 'epic', { slowTicks: 1.2 }),

  mod('scorch-jet', 'firebreak', 'Firebreak', 'Scorch fires 1 more flame', { beams: 1 }, 'epic'),
  mod('scorch-jet', 'firestorm', 'Firestorm', 'Scorch hits jump to 2 more targets', { jumps: 2 }),
  mod('scorch-jet', 'updraft', 'Updraft', 'Scorch pulls enemies into its flames', { pull: 10 }),
  mod('scorch-jet', 'ember', 'Flying embers', 'Each flame hit fires 1 more small missile', { minis: 1, miniDamage: 1 }),

  mod('rail-driver', 'crossfire', 'Crossfire', 'Rail Driver fires down 1 more line', { count: 1 }, 'epic'),
  mod('rail-driver', 'shrapnel', 'Shrapnel', 'Each rail hit fires 3 more small missiles', { minis: 3, miniDamage: 3 }),
  mod('rail-driver', 'rail-mines', 'Track layers', 'Each rail hit leaves 2 more mines', { mines: 2, mineDamage: 8 }),
  mod('rail-driver', 'brake', 'Brake pads', 'Rail hits slow targets', { slow: 0.35, slowTicks: 90 }),

  mod('arc-coil', 'twin-poles', 'Twin poles', 'Arc Coil fires 1 more bolt', { count: 1 }, 'epic'),
  mod('arc-coil', 'arc-fork', 'Forked path', 'Arc Coil jumps 3 more times', { jumps: 3 }),
  mod('arc-coil', 'spark-gap', 'Spark gap', 'Arc Coil goes through 2 more enemies', { pierce: 2 }),
  mod('arc-coil', 'surge', 'Power surge', 'Every 3rd bolt hits 4 times as hard', { every: 3, everyMul: 4 }),

  mod('gravity-charge', 'satellites', 'Satellites', 'Gravity blasts fire 4 more small missiles', { minis: 4, miniDamage: 4 }),
  mod('gravity-charge', 'event-horizon', 'Event horizon', 'Gravity wells freeze trapped enemies in bursts', { freezeEvery: 60, freezeTicks: 45 }),
  mod('gravity-charge', 'fault', 'Fault line', 'Gravity blasts leave 2 more mines', { mines: 2, mineDamage: 10 }),
  mod('gravity-charge', 'binary', 'Binary orbit', 'Fire 1 more Gravity Charge', { count: 1 }, 'epic'),

  mod('shield-pylon', 'shockwave', 'Shockwave', 'Repeat shield bursts for 60% extra damage', { echo: 0.6 }, 'epic'),
  mod('shield-pylon', 'firewall', 'Firewall', 'Shield bursts leave a ring of fire', { burnDps: 12, burnTicks: 120 }),
  mod('shield-pylon', 'scrap-trap', 'Scrap trap', 'Shield bursts leave 3 more mines', { mines: 3, mineDamage: 10 }),
  mod('shield-pylon', 'rebound', 'Rebound', 'Shield bursts fire 8 more small missiles', { minis: 8, miniDamage: 6 }),

  mod('ray-gun', 'moon-rings', 'Moon rings', 'Ray Gun fires 1 more ring', { count: 1 }, 'epic'),
  mod('ray-gun', 'glow-paint', 'Glow paint', 'Rings set machines on fire', { burnDps: 8, burnTicks: 120 }),
  mod('ray-gun', 'ring-static', 'Ring static', 'Ring hits jump to one more target', { jumps: 1 }),
  mod('ray-gun', 'radio-star', 'Radio star', 'Every 4th ring hits 3 times as hard', { every: 4, everyMul: 3 }),

  mod('sonic-horn', 'brass-section', 'Brass section', 'Sonic Horn sends 1 more wave', { count: 1 }, 'epic'),
  mod('sonic-horn', 'big-bell', 'Big bell', 'Sound waves are wider', { width: 24 }),
  mod('sonic-horn', 'megaphone', 'Megaphone', 'Waves push machines farther back', { push: 12 }),
  mod('sonic-horn', 'loose-screws', 'Loose screws', 'Waves shake off more armour', { shake: 0.25 }),

  // After wave 5. A friend, so nothing here has a price.
  // A card that counts twice or three times, but fits only once, turns the rest into these.
  ...([...FAMILY_IDS, 'plain'] as const).map((family): CardDef => ({ id: `spare-${family}`, name: 'More power', text: '+20% damage', spare: true, rarity: 'common', weight: 0, maxCopies: 99, effect: stat('damage', 0.2) })),
  { id: 'rare-damage', name: 'Extra damage', text: '+40% damage', spare: true, rarity: 'rare', weight: 0, maxCopies: 99, effect: stat('damage', 0.4) },
  ...ROADS.map(({ id, name, text, hard }): CardDef => ({ id: `road-${id}`, name, text, visitor: 'crossroads', rarity: hard ? 'epic' : 'common', weight: 0, maxCopies: 1, effect: { kind: 'road', road: id } })),
  ...PLANS.map(({ id, name, text, price, family }): CardDef => ({ id: `plan-${id}`, name, text: price ? `${text}. ${price}` : text, visitor: 'planner', rarity: family ? 'rare' : 'epic', weight: 0, maxCopies: 1, effect: { kind: 'plan', plan: id } })),
  visit('mechanic', 'patch-up', 'Patch the walls', 'Repairs 40% of the city', { heal: 0.4 }),
  visit('mechanic', 'open-hood', 'Open the hood', 'A card right now, and it counts double', { picks: 2 }),
  visit('mechanic', 'good-parts', 'The good parts', 'A card right now, Rare or better', { picks: 1, rare: 1 }),
  // After wave 10. Not a friend.
  visit('dealer', 'shady-core', 'Shady core', 'Lose 20% of full health. A Rare card that counts double', { max: -0.2, picks: 2, rare: 2 }),
  visit('dealer', 'loose-change', 'Loose change', '60 coins to take home', { coins: 60 }),
  visit('dealer', 'hot-goods', 'Hot goods', 'Lose 10% of full health. A card that counts three times', { max: -0.1, picks: 3 }),
  // A machine that crashed in the street. Nobody is there to ask.
  visit('wreck', 'wreck-grab', 'Grab and go', 'A card right now, and 30 coins', { picks: 1, coins: 30 }),
  visit('wreck', 'wreck-carry', 'Carry it all', 'The city takes 25% damage. A card that counts three times', { hurt: 0.25, picks: 3 }),
  { id: 'wreck-button', name: 'Press the button', text: '50%: a Rare card ×3. Otherwise 20% damage to the city', visitor: 'wreck', rarity: 'epic', weight: 0, maxCopies: 1,
    effect: { kind: 'gamble', chance: 0.5, win: { kind: 'deal', picks: 3, rare: 3 }, lose: { kind: 'deal', hurt: 0.2 } } },
];

export const CARDS: readonly Full[] = all.map(c => ({ ...c, ...wordOf(c.id) }));
export const PAIRS = CARDS.filter(c => c.id.startsWith('pair-'));

/** Three offers come from three of these as long as there are that many: families first, and ranks, mixes and deals on their own. */
export const kindOf = (c: Full): string => c.effect.kind === 'build' ? 'build' : c.family ?? c.effect.kind;
