import { FAMILY_IDS, type CardDef as Full, type HookId, type Rarity, type Visitor } from '../contracts/content';
import type { WeaponId } from '../contracts/ids';
import { EVOLUTIONS, PAIRS as RAW_PAIRS } from './pairs';
import { PLANS } from './plans';
import { ROADS } from './roads';
import { wordOf } from './words';
import { WEAPONS } from './weapons';

type CardDef = Omit<Full, 'word' | 'family'>;

const firstRank: Partial<Record<WeaponId, string>> = {
  'seeker-missiles': 'Fire 3 homing missiles per volley',
  'buzz-blade': 'Cut twice, out and back',
  'lance-laser': 'Hold a beam on 1 foe for up to 2.4× damage',
  'siege-rocket': 'Fire 1 rocket with a blast radius of 72',
  'scorch-jet': 'Flames burn nearby foes for 1.5 s',
  'rail-driver': 'Hit every foe along 1 line',
  'arc-coil': 'Lightning jumps to 2 more foes',
  'shield-pylon': 'Gain 5 shield every 4 s, up to 15',
  'ray-gun': 'Fire 1 ring that grows as it flies',
  'sonic-horn': 'Push foes back and strip 30% armour',
};

const pairText: Readonly<Record<string, string>> = {
  'pair-live-wire': 'Laser jumps twice. Coils burn for 2 s',
  'pair-trip-switch': 'Shield bursts jump 6 times. Coils lay mines',
  'pair-sentries': 'Shields fire 12 missiles. Missiles slow 30%',
  'pair-hail': 'Cryo fires 1 missile. Missiles slow 35%',
  'pair-steam': 'Cryo burns for 2 s. Flames freeze for 1 s',
  'pair-cutting': 'Flames pierce 3 more. Rails burn for 2 s',
  'pair-sawtooth': 'Blades jump twice. Coils slow by 30%',
  'pair-grindstone': 'Blades lay 1 mine. Rails jump twice more',
  'pair-orbit': 'Rails pull foes in. Gravity jumps 4 times',
  'pair-collapse': 'Rockets pull foes in. Fields burn for 2.5 s',
  'pair-sunburst': 'Laser hits burst. Rockets fire 3 missiles',
  'pair-radio-hour': 'Rings jump twice. Waves burn for 2 s',
  'pair-moonlight': 'Rings explode. Coils slow foes by 30%',
  'pair-big-band': 'Waves pull foes in. Gravity jumps 4 times',
};

const weaponCards: CardDef[] = WEAPONS.flatMap((w): CardDef[] => [
  // The starter's gun is always in hand and never a side weapon.
  ...(w.id === 'popgun' ? [] : [{ id: `build-${w.id}`, name: w.name, text: firstRank[w.id] ?? w.ranks[0]!.text, rarity: 'rare', weight: 10, maxCopies: 1, effect: { kind: 'build', weapon: w.id } } satisfies CardDef]),
  // The draft shows the text of the rank this card would reach.
  { id: `rank-${w.id}`, name: `${w.name} upgrade`, text: 'Gain 1 weapon rank', rarity: 'rare', weight: 11, maxCopies: 3, effect: { kind: 'rank', weapon: w.id }, needs: { weapons: [w.id] } },
]);

const seeker: WeaponId[] = ['seeker-missiles'], laser: WeaponId[] = ['lance-laser'], rocket: WeaponId[] = ['siege-rocket'], cryo: WeaponId[] = ['cryo-beam'];

export const DRAFT = { maxOffers: 5, samePurpose: 2,
  direct: ['lock-blast', 'hunter', 'free-missile', 'burn-rounds', 'ice-rounds', 'shock-rounds', 'blast-rounds'] as readonly HookId[],
  openingBuilds: 2, pairRank: 3, fusionWeight: 2.5, guestWorth: 2, familyPull: 0.6, familyMost: 2.8 } as const;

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
  ...RAW_PAIRS.map(c => ({ ...c, text: pairText[c.id] ?? c.text })),

  // Offered as soon as two colours reach the fusion rank. Never left to luck.
  { id: 'fusion-yellow', name: 'Yellow fusion', text: 'Direct kills explode for 40% of enemy HP', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'yellow' }, needs: { colours: ['red', 'green'] } },
  { id: 'fusion-cyan', name: 'Cyan fusion', text: 'Shots slow enemies and go through, for 60%', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'cyan' }, needs: { colours: ['green', 'blue'] } },
  { id: 'fusion-magenta', name: 'Magenta fusion', text: 'Shots jump twice, for 50% damage', rarity: 'legendary', weight: 0, maxCopies: 1, effect: { kind: 'fusion', colour: 'magenta' }, needs: { colours: ['red', 'blue'] } },

  // Every plain number is a trade or a big step, so taking one changes how the next wave goes.
  { id: 'power', name: 'Heavy rounds', text: '+60% damage, but weapons fire 15% slower', rarity: 'common', weight: 7, maxCopies: 2, effect: both(stat('damage', 0.6), stat('fire-rate', -0.15)) },
  { id: 'fast-loader', name: 'Overclock', text: '+35% fire rate, −12% damage', rarity: 'common', weight: 7, maxCopies: 2, effect: both(stat('fire-rate', 0.35), stat('damage', -0.12)) },
  { id: 'sharp-lock', name: 'Dead aim', text: 'Rusty’s target takes 25% more damage', rarity: 'common', weight: 6, maxCopies: 2, effect: stat('lock-bonus', 1) },
  { id: 'wide-lock', name: 'Wide eye', text: 'Rusty aims at more at once, and they take 25% more damage', rarity: 'common', weight: 4, maxCopies: 1, effect: stat('lock-width', 1) },
  { id: 'scavenger', name: 'Scavenger', text: 'Kills give 30% more energy', rarity: 'common', weight: 5, maxCopies: 1, effect: stat('energy', 0.3) },
  { id: 'wide-blast', name: 'Wide blast', text: 'Weapon blasts reach 55% farther', rarity: 'common', weight: 5, maxCopies: 2, effect: stat('splash-radius', 0.55), needs: { blasts: true } },

  // Any weapon can carry these, so every family is open to every robot.
  hook('burn-rounds', 'Fire rounds', 'Shots burn for 2 s at 25% weapon damage/s', 'rare', { share: 0.25, ticks: 120 }),
  hook('ice-rounds', 'Ice rounds', 'Shots slow foes by 25% for 1 s', 'rare', { slow: 0.25, slowTicks: 60 }),
  hook('shock-rounds', 'Shock rounds', 'Your shots jump to 2 more machines for 40%', 'rare', { share: 0.4, jumps: 2, range: 125 }),
  hook('ricochet', 'Ricochet', '2 bounces, starting at 50% damage', 'rare', { bounces: 2, share: 0.5 }),
  hook('pinball', 'Pinball', '4 bounces at 45%, +5% per bounce', 'legendary', { bounces: 4, share: 0.45, grows: 1.05 }),
  hook('blast-rounds', 'Blast rounds', 'Shots burst for 50% damage nearby', 'rare', { share: 0.5, radius: 54 }),
  hook('escort', 'Escort drone', 'A drone fires 1 missile per second', 'rare', { every: 60, count: 1, seconds: 0.35 }),
  hook('kindling', 'Kindling', 'Burning machines take 22% more damage', 'rare', { bonus: 0.22 }, { burning: true }),
  hook('fire-line', 'Wall of fire', 'A fire wall protects the city every 7 s', 'rare', { every: 420, y: 610, radius: 95, share: 0.45, ticks: 200 }),

  // The robot's Power Shot, and the bombs it shoots down.
  { id: 'power-big', name: 'Big one', text: 'Power Shots are 35% wider and hit 25% harder', rarity: 'common', weight: 6, maxCopies: 2, effect: both(stat('power-size', 0.35), stat('power-damage', 0.25)) },
  { id: 'power-quick', name: 'Fast charge', text: 'Power Shots charge 35% faster', rarity: 'common', weight: 6, maxCopies: 2, effect: stat('power-rate', 0.35) },
  hook('power-fan', 'Triple shot', '2 side Power Shots at 50% damage', 'rare', { spread: 0.24, share: 0.5 }),
  hook('power-freeze', 'Cold shot', 'Power Shots freeze non-bosses for 1.5 s', 'rare', { ticks: 90 }),
  hook('power-burn', 'Napalm', 'Power Shots burn ground for 3 s', 'rare', { share: 0.35, ticks: 180 }),
  hook('power-pull', 'Black hole', 'Power Shots pull from twice their radius', 'rare', { reach: 2, pull: 90 }),
  hook('power-echo', 'Double tap', 'A Power Shot goes off again for 60%', 'rare', { share: 0.6 }),
  hook('power-rush', 'Adrenaline', 'Every 3rd Power Shot speeds fire 70% for 3 s', 'rare', { rate: 1.7, ticks: 180 }),
  hook('power-chain', 'Encore', 'Every 3rd Power Shot refills 70%', 'rare', { refund: 0.7 }),
  hook('bomb-wide', 'Bigger boom', 'Bombs shot down explode 60% wider', 'rare', { wide: 1.6 }),
  hook('bomb-heal', 'Bomb squad', 'Shoot down a bomb to repair 10', 'rare', { heal: 10 }),

  { id: 'extra-missiles', name: 'Extra launchers', text: '2 more missiles in every volley', rarity: 'rare', weight: 7, maxCopies: 3, effect: { kind: 'behaviour', hook: 'extra-missiles', params: { count: 2 } }, needs: { weapons: seeker } },
  { id: 'cluster', name: 'Cluster warheads', text: 'Missiles also hurt what is close, for 60%', rarity: 'epic', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'cluster-warheads', params: { radius: 46, share: 0.6 } }, needs: { weapons: seeker } },
  { id: 'free-missile', name: 'Chain launch', text: 'Each direct kill fires 1 missile', rarity: 'legendary', weight: 2, maxCopies: 1, effect: { kind: 'behaviour', hook: 'free-missile', params: { damage: 12 } }, needs: { weapons: seeker, minLevel: 6 } },
  { id: 'laser-split', name: 'Splitter lens', text: 'Laser hits 1 extra target', rarity: 'epic', weight: 5, maxCopies: 2, effect: { kind: 'behaviour', hook: 'laser-split', params: { beams: 1 } }, needs: { weapons: laser } },
  { id: 'shatter', name: 'Shatter', text: 'Slowed enemies take 35% more damage', rarity: 'rare', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'shatter', params: { bonus: 0.35 } }, needs: { slowing: true } },
  { id: 'tenth-shot', name: 'Tenth shot', text: 'Every 10th weapon shot deals 8× damage', rarity: 'epic', weight: 4, maxCopies: 1, effect: { kind: 'behaviour', hook: 'tenth-shot', params: { every: 10, multiplier: 8 } } },
  { id: 'lock-blast', name: 'Marked for scrap', text: 'Kills in sight explode for 50% of their HP', rarity: 'rare', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'lock-blast', params: { radius: 70, share: 0.5 } } },
  { id: 'armour-break', name: 'Armour breaker', text: 'Aimed hits ignore 100% of armour', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'armour-break', params: {} } },
  { id: 'execute', name: 'Finisher', text: 'Hits finish non-bosses below 15% health', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'execute', params: { share: 0.15 } } },
  { id: 'repulse', name: 'Repulsor', text: 'City hits push foes back 125 every 8 s', rarity: 'rare', weight: 5, maxCopies: 1, effect: { kind: 'behaviour', hook: 'repulse', params: { distance: 125, cooldown: 480 } } },
  { id: 'repair', name: 'Patch team', text: '+20 city health, and repairs 4 after every wave', rarity: 'common', weight: 6, maxCopies: 2, effect: { kind: 'behaviour', hook: 'repair', params: { max: 20, perWave: 4 } } },
  { id: 'last-stand', name: 'Last stand', text: 'Below 30% city health, all damage doubles', rarity: 'legendary', weight: 2, maxCopies: 1, effect: { kind: 'behaviour', hook: 'last-stand', params: { below: 0.3, multiplier: 2 } }, needs: { minLevel: 5 } },
  { id: 'giant-hunter', name: 'Giant hunter', text: '+25% damage to bosses', rarity: 'rare', weight: 5, maxCopies: 2, effect: { kind: 'stat', stat: 'boss-damage', amount: 0.25 } },
  { id: 'quick-charge', name: 'Quick charge', text: '+45% skill recharge rate', rarity: 'rare', weight: 5, maxCopies: 2, effect: { kind: 'stat', stat: 'skill-rate', amount: 0.45 } },

  hook('lock-echo', 'Lock echo', 'What Rusty aimed at takes 40% more damage for 1 s', 'rare', { ticks: 60 }),
  hook('reserve-rack', 'Reserve rack', '6 missiles at Rusty’s targets, every 5 s', 'epic', { missiles: 6, damage: 14, cooldown: 300 }),
  hook('conductive', 'Conductive dust', 'Blasts jump to 3 enemies for 25% damage', 'epic', { share: 0.25, targets: 3 }, { weapons: rocket }),
  hook('emergency-weld', 'Emergency weld', 'First city hit each wave repairs 12', 'rare', { heal: 12 }),
  hook('spare-heart', 'Spare heart', 'Survive one fatal hit with 20 health', 'legendary', { hp: 20 }),
  hook('counterweight', 'Counterweight', 'City hits fire 12 missiles, once per 6 s', 'epic', { missiles: 12, damage: 14, cooldown: 360 }),
  hook('pressure-valve', 'Pressure valve', 'Hit all foes every 5 s for 60 damage', 'legendary', { every: 300, damage: 60 }),
  hook('salvage', 'Salvage rain', 'Gain 12 Energy every 20 kills', 'rare', { every: 20, energy: 12 }),
  hook('blackout', 'Blackout', 'Every 20 kills freeze non-bosses for 1.5 s', 'epic', { every: 20, ticks: 90 }),
  hook('undertow', 'Undertow', 'Hits pull nearby machines 35 closer', 'rare', { pull: 35 }, { weapons: seeker }),
  hook('ice-shards', 'Splinter storm', 'Direct kills on frozen foes fire 8 shards', 'epic', { count: 8, damage: 6 }, { weapons: cryo }),
  hook('thermal-debt', 'Thermal debt', 'Thawing hits for 40 damage or more', 'rare', { damage: 40 }, { weapons: cryo }),
  hook('deep-crater', 'Deep crater', 'Blasts repeat at 60% power after 0.75 s', 'epic', { share: 0.6 }, { weapons: rocket }),
  hook('hot-swap', 'Hot swap', 'Laser kills keep the beam hot for 2 s', 'rare', { ticks: 120 }, { weapons: laser }),
  hook('hunter', 'Hunter tax', 'Every 12th kill launches a hunter drone', 'rare', { every: 12, damage: 40 }),
  hook('opening-salvo', 'Opening salvo', 'Start each wave with 10 missiles', 'epic', { missiles: 10, damage: 18 }),

  mod('popgun', 'rubber-slugs', 'Rubber slugs', 'Popgun shots bounce to 1 more enemy', { jumps: 1, jumpShare: 0.7 }),
  mod('popgun', 'hollow-points', 'Hollow points', 'Popgun shots burst in a radius of 34', { splash: 34 }),
  mod('popgun', 'big-nails', 'Big nails', 'Popgun shots go through 1 more enemy', { pierce: 1 }),
  mod('popgun', 'lucky-shot', 'Lucky shot', 'Every 5th popgun shot hits 4 times as hard', { every: 5, everyMul: 4 }),
  mod('popgun', 'third-barrel', 'Third barrel', 'The popgun fires 1 more shot', { count: 1 }),

  mod('seeker-missiles', 'backfill', 'Backfill', 'Every 4th missile deals triple damage', { every: 4, everyMul: 3 }),
  mod('seeker-missiles', 'buckshot', 'Buckshot', 'Each missile fires 2 more small missiles', { minis: 2, miniDamage: 1 }, 'epic'),
  mod('seeker-missiles', 'needle', 'Needle tips', 'Missiles go through 2 more enemies', { pierce: 2 }),
  mod('seeker-missiles', 'static', 'Static trail', 'Missile hits jump to 1 more enemy', { jumps: 1 }),

  mod('buzz-blade', 'saw-teeth', 'Saw teeth', 'Blades cut 20 wider', { width: 20 }),
  mod('buzz-blade', 'heavy-disc', 'Heavy disc', 'Every 3rd blade deals 3× damage', { every: 3, everyMul: 3 }),
  mod('buzz-blade', 'razor-wire', 'Razor wire', 'Blade hits jump to one more target', { jumps: 1 }),
  mod('buzz-blade', 'spare-disc', 'Spare disc', 'Throw one more blade', { count: 1 }, 'epic'),

  mod('lance-laser', 'afterimage', 'Afterimage', 'Laser burns targets for +8 damage per second', { burnDps: 8, burnTicks: 120 }),
  mod('lance-laser', 'prism-scar', 'Prism scar', 'The laser goes through 2 more enemies', { pierce: 2 }),
  mod('lance-laser', 'flare-tip', 'Flare tip', 'Every 10th laser hit deals 5× damage', { every: 10, everyMul: 5 }),
  mod('lance-laser', 'wide-aperture', 'Wide aperture', 'Laser also hits within a 12° cone', { cone: 0.995 }, 'epic'),

  mod('siege-rocket', 'sidewind', 'Sidewind', '+1 rocket per volley, −10% rocket damage', { count: 1 }, 'epic', { damage: 0.9 }),
  mod('siege-rocket', 'furnace-rain', 'Furnace rain', 'Rockets scatter 5 more small missiles', { minis: 5, miniDamage: 4 }),
  mod('siege-rocket', 'vacuum-shell', 'Vacuum shell', 'Rockets pull foes in and blast 30 wider', { pull: 60, splash: 30 }),
  mod('siege-rocket', 'delayed-fuse', 'Delayed fuse', 'Rocket blasts leave 2 more timed mines', { mines: 2, mineDamage: 12 }),

  mod('cryo-beam', 'cold-wake', 'Cold wake', 'Cryo spreads cold in a radius of 75', { splash: 75 }),
  mod('cryo-beam', 'ice-coffin', 'Ice coffin', 'Every 1 s, Cryo freezes for 1 s', { freezeEvery: 120, freezeTicks: 60 }, 'epic', { freezeEvery: 0.5 }),
  mod('cryo-beam', 'winter-circuit', 'Winter circuit', 'Cryo jumps to 3 more enemies', { jumps: 3 }),
  mod('cryo-beam', 'ice-fan', 'Ice fan', 'Cryo gains 1 beam and 20% longer slows', { beams: 1 }, 'epic', { slowTicks: 1.2 }),

  mod('scorch-jet', 'firebreak', 'Firebreak', 'Scorch fires 1 more flame', { beams: 1 }, 'epic'),
  mod('scorch-jet', 'firestorm', 'Firestorm', 'Scorch hits jump to 2 more targets', { jumps: 2 }),
  mod('scorch-jet', 'updraft', 'Updraft', 'Scorch pulls 25 closer and hits 15% harder', { pull: 25 }, 'rare', { dps: 1.15 }),
  mod('scorch-jet', 'ember', 'Flying embers', 'Each flame hit fires 1 small missile', { minis: 1, miniDamage: 2 }),

  mod('rail-driver', 'crossfire', 'Crossfire', 'Fire 1 more rail line at −15% damage each', { count: 1 }, 'epic', { damage: 0.85 }),
  mod('rail-driver', 'shrapnel', 'Shrapnel', 'Each rail hit fires 3 more small missiles', { minis: 3, miniDamage: 3 }),
  mod('rail-driver', 'rail-mines', 'Track layers', 'Each rail hit leaves 2 more mines', { mines: 2, mineDamage: 8 }),
  mod('rail-driver', 'brake', 'Brake pads', 'Rail hits slow foes by 35% for 1.5 s', { slow: 0.35, slowTicks: 90 }),

  mod('arc-coil', 'twin-poles', 'Twin poles', 'Arc Coil fires 1 more bolt', { count: 1 }, 'epic'),
  mod('arc-coil', 'arc-fork', 'Forked path', 'Arc Coil jumps 3 more times', { jumps: 3 }),
  mod('arc-coil', 'spark-gap', 'Spark gap', 'Arc Coil goes through 2 more enemies', { pierce: 2 }),
  mod('arc-coil', 'surge', 'Power surge', 'Every 3rd bolt hits 4 times as hard', { every: 3, everyMul: 4 }),

  mod('gravity-charge', 'satellites', 'Satellites', 'Gravity slams fire 6 small missiles', { minis: 6, miniDamage: 4 }),
  mod('gravity-charge', 'event-horizon', 'Event horizon', 'Slams freeze light foes for 1 s and hit 25% harder', { freezeEvery: 60, freezeTicks: 60 }, 'rare', { damage: 1.25 }),
  mod('gravity-charge', 'fault', 'Fault line', 'Gravity slams leave 2 more mines', { mines: 2, mineDamage: 10 }),
  mod('gravity-charge', 'binary', 'Binary orbit', 'Launch 1 more gravity field', { count: 1 }, 'epic'),

  mod('shield-pylon', 'shockwave', 'Shockwave', 'Repeat shield bursts for 60% extra damage', { echo: 0.6 }, 'epic'),
  mod('shield-pylon', 'firewall', 'Firewall', 'Shield bursts burn for 12 damage/s for 2 s', { burnDps: 12, burnTicks: 120 }),
  mod('shield-pylon', 'scrap-trap', 'Scrap trap', 'Shield bursts leave 3 more mines', { mines: 3, mineDamage: 10 }),
  mod('shield-pylon', 'rebound', 'Rebound', 'Shield bursts fire 8 more small missiles', { minis: 8, miniDamage: 6 }),

  mod('ray-gun', 'moon-rings', 'Moon rings', 'Ray Gun fires 1 more ring', { count: 1 }, 'epic'),
  mod('ray-gun', 'glow-paint', 'Glow paint', 'Ring hits burn for 8 damage/s for 2 s', { burnDps: 8, burnTicks: 120 }),
  mod('ray-gun', 'ring-static', 'Ring static', 'Ring hits jump to one more target', { jumps: 1 }),
  mod('ray-gun', 'radio-star', 'Radio star', 'Every 4th ring hits 3 times as hard', { every: 4, everyMul: 3 }),

  mod('sonic-horn', 'brass-section', 'Brass section', 'Sonic Horn sends 1 more wave', { count: 1 }, 'epic'),
  mod('sonic-horn', 'big-bell', 'Big bell', 'Sound waves gain 36 width', { width: 36 }),
  mod('sonic-horn', 'megaphone', 'Megaphone', 'Waves push machines 24 farther', { push: 24 }),
  mod('sonic-horn', 'loose-screws', 'Loose screws', 'Waves strip 25% more armour', { shake: 0.25 }),

  // After wave 5. A friend, so nothing here has a price.
  // A card that counts twice or three times, but fits only once, turns the rest into these.
  ...([...FAMILY_IDS, 'plain'] as const).map((family): CardDef => ({ id: `spare-${family}`, name: 'More power', text: '+20% damage', spare: true, rarity: 'common', weight: 0, maxCopies: 99, effect: stat('damage', 0.2) })),
  { id: 'rare-damage', name: 'Extra damage', text: '+40% damage', spare: true, rarity: 'rare', weight: 0, maxCopies: 99, effect: stat('damage', 0.4) },
  ...ROADS.map(({ id, name, text, hard }): CardDef => ({ id: `road-${id}`, name, text, visitor: 'crossroads', rarity: hard ? 'epic' : 'common', weight: 0, maxCopies: 1, effect: { kind: 'road', road: id } })),
  ...PLANS.map(({ id, name, text, price, family }): CardDef => ({ id: `plan-${id}`, name, text: price ? `${text}. ${price}` : text, visitor: 'planner', rarity: family ? 'rare' : 'epic', weight: 0, maxCopies: 1, effect: { kind: 'plan', plan: id } })),
  visit('mechanic', 'patch-up', 'Patch the walls', 'Repairs 40% of the city', { heal: 0.4 }),
  visit('mechanic', 'open-hood', 'Open the hood', '1 card now, counted twice', { picks: 2 }),
  visit('mechanic', 'good-parts', 'The good parts', '1 Rare or better card now', { picks: 1, rare: 1 }),
  // After wave 10. Not a friend.
  visit('dealer', 'shady-core', 'Shady core', 'Lose 20% of full health. A Rare card that counts double', { max: -0.2, picks: 2, rare: 2 }),
  visit('dealer', 'loose-change', 'Loose change', '60 coins to take home', { coins: 60 }),
  visit('dealer', 'hot-goods', 'Hot goods', 'Lose 10% of max HP. 1 card ×3', { max: -0.1, picks: 3 }),
  // A machine that crashed in the street. Nobody is there to ask.
  visit('wreck', 'wreck-grab', 'Grab and go', 'A card right now, and 30 coins', { picks: 1, coins: 30 }),
  visit('wreck', 'wreck-carry', 'Carry it all', 'The city takes 25% damage. A card that counts three times', { hurt: 0.25, picks: 3 }),
  { id: 'wreck-button', name: 'Press the button', text: '50% chance of 1 Rare ×3 or lose 20% HP', visitor: 'wreck', rarity: 'epic', weight: 0, maxCopies: 1,
    effect: { kind: 'gamble', chance: 0.5, win: { kind: 'deal', picks: 3, rare: 3 }, lose: { kind: 'deal', hurt: 0.2 } } },
  ...EVOLUTIONS,
];

export const CARDS: readonly Full[] = all.map(c => ({ ...c, ...wordOf(c.id) }));
export const PAIRS = CARDS.filter(c => c.id.startsWith('pair-'));

/** Three offers come from three of these as long as there are that many: families first, and ranks, mixes and deals on their own. */
export const kindOf = (c: Full): string => c.effect.kind === 'build' ? 'build' : c.family ?? c.effect.kind;

/** Group by what the player gets, independently of the colour that earns a milestone. */
export function purpose(c: Full): string {
  if (c.spare) return 'damage';
  if (c.effect.kind === 'rank' || c.effect.kind === 'build') return 'weapon';
  if (c.effect.kind === 'fusion' || c.id.startsWith('pair-')) return 'recipe';
  if (c.id.startsWith('power-')) return 'power shot';
  if (['scavenger', 'salvage'].includes(c.id)) return 'energy';
  if (['repair', 'bomb-heal', 'spare-heart', 'emergency-weld'].includes(c.id)) return 'repair';
  if (['ice-rounds', 'repulse', 'blackout', 'undertow', 'updraft', 'event-horizon', 'brake', 'megaphone', 'vacuum-shell', 'ice-coffin'].includes(c.id)) return 'control';
  if (['wide-lock', 'sharp-lock', 'lock-echo', 'armour-break'].includes(c.id)) return 'aim';
  if (['hunter', 'escort', 'opening-salvo', 'free-missile', 'counterweight', 'reserve-rack'].includes(c.id)) return 'missiles';
  if (['shock-rounds', 'blast-rounds', 'lock-blast', 'wide-blast', 'bomb-wide', 'pinball', 'ricochet', 'fire-line', 'pressure-valve'].includes(c.id)) return 'crowd';
  if (c.needs?.weapons) return 'weapon mod';
  return 'damage';
}

/** Cards that need kills, other targets or a machine the boss is immune to. */
export const CROWD_ONLY = new Set([
  'scavenger', 'salvage', 'hunter', 'free-missile', 'blackout', 'ice-shards', 'thermal-debt', 'lock-blast',
  'execute', 'repulse', 'power-freeze', 'power-pull', 'fire-line', 'armour-break', 'loose-screws',
  'ice-coffin', 'event-horizon', 'undertow', 'vacuum-shell', 'updraft', 'megaphone', 'hot-swap',
  'shock-rounds', 'blast-rounds', 'cluster', 'rubber-slugs', 'big-nails', 'needle', 'static', 'razor-wire',
  'prism-scar', 'winter-circuit', 'firestorm', 'arc-fork', 'spark-gap', 'ring-static', 'fusion-yellow',
  'hollow-points', 'wide-blast', 'wide-aperture', 'cold-wake', 'wide-lock', 'laser-split', 'bomb-wide', 'conductive',
  'lock-echo', 'pair-moonlight', 'pair-trip-switch', 'pair-grindstone', 'pair-storm-bell',
  'shockwave', 'firewall', 'scrap-trap', 'fusion-magenta', 'pair-sawtooth', 'pair-orbit', 'pair-big-band',
]);
