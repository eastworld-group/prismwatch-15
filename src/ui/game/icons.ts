import { COLOUR_SHAPE, type CardDef, type CardEffect, type Colour, type FlatId, type FusionColour, type HookId, type PlanId, type Visitor, type SkillId, type StatId, type WeaponId } from '../../contracts';

/**
 * Icons on a 32 grid, in the robot's materials: b is worn bone, o is ochre, s is steel, d is a dark gap,
 * and e is energy, the only saturated part. Its colour comes from --c.
 */
const svg = (inner: string, box = 32) => `<svg viewBox="0 0 ${box} ${box}" focusable="false">${inner}</svg>`;
const p = (cls: string, d: string) => `<path class="${cls}" d="${d}"/>`;
const line = (cls: string, d: string, w: number) => `<path class="${cls}l" stroke-width="${w}" d="${d}"/>`;
const at = (x: number, y: number, k: number, inner: string, turn = 0) => `<g transform="translate(${x} ${y}) rotate(${turn}) scale(${k})">${inner}</g>`;

/** Points up, its middle at 0,0, 20 tall. */
const MISSILE = p('e', 'M0-11 3.4-4.6H-3.4Z') + p('b', 'M-3.4-3.8H3.4V4.4H-3.4Z') + p('d', 'M-3.4-.6H3.4V1H-3.4Z') + p('s', 'M-3.4 1.6-6.4 6V8.4L-3 6.4H3L6.4 8.4V6L3.4 1.6V5.2H-3.4Z');
const BLAST = p('e', 'M0-11 2.6-4.6 8.4-8 5-2.4 11 0 5 2.4 8.4 8 2.6 4.6 0 11-2.6 4.6-8.4 8-5 2.4-11 0-5-2.4-8.4-8-2.6-4.6Z');
const BRACKETS = line('s', 'M4 11V4h7M21 4h7v7M28 21v7h-7M11 28H4v-7', 2.8);
const RING = p('s', 'M11 3H21L29 11V21L21 29H11L3 21V11ZM12.3 6.4 6.4 12.3V19.7L12.3 25.6H19.7L25.6 19.7V12.3L19.7 6.4Z');
const SHIELD = 'M16 3 27 7V16C27 22.5 22.5 27 16 29.5 9.500 27 5 22.500 5 16V7Z';

const SHAPES: Record<Colour, string> = {
  red: '<path d="M8 1.500 15.200 14.200H.800Z"/>',
  green: '<path d="M2 2H14V14H2Z"/>',
  blue: '<circle cx="8" cy="8" r="6.800"/>',
};
/** Colour is always paired with its shape. */
export const shapeSvg = (colour: Colour): string => `<svg class="pw-shape" data-colour="${colour}" data-shape="${COLOUR_SHAPE[colour]}" viewBox="0 0 16 16" focusable="false">${SHAPES[colour]}</svg>`;

const core = (colour: Colour) => svg(RING + `<g class="e" transform="translate(9.500 9.200) scale(.82)">${SHAPES[colour]}</g>`);

const WEAPON_ICONS: Record<WeaponId, string> = {
  popgun: svg(at(15, 17, 1, p('s', 'M-4-8H4V6H-4Z') + p('b', 'M-6-10H6V-6H-6ZM-7 1H7V9H-7Z') +
    p('d', 'M-6 4H2V6H-6Z') + p('o', 'M-5-4H5V-1H-5Z') + p('e', 'M-2-16H2V-12H-2ZM3 3H6V7H3Z'), 34)),
  'seeker-missiles': svg(at(7, 18, .86, MISSILE, -10) + at(25, 18, .86, MISSILE, 10) + at(16, 14, 1.080, MISSILE)),
  'lance-laser': svg(line('e', 'M16 18V2', 4) + p('w', 'M15 2h2V18h-2Z') + p('b', 'M9 15h4v6h6v-6h4V26H9Z') + p('s', 'M6 24H26V30H6Z') + p('d', 'M11 26h10v2H11Z')),
  'siege-rocket': svg(at(16, 16, 1.45, MISSILE, 45)),
  'scorch-jet': svg(p('e', 'M16 1C18 7 25 9 24 16 23.500 20 20 21 16 21 12 21 8.500 20 8 16 7.500 12 12 11 11 6 14 7 15 5 16 1Z') + p('w', 'M16 11C17 14 19.500 14.500 19 17.500 18.500 19.500 13.500 19.500 13 17.500 12.500 15 15.500 14 16 11Z') + p('b', 'M9 20H23L21 25H11Z') + p('s', 'M12 25H20V31H12Z')),
  'rail-driver': svg(p('b', 'M7 5H12V29H7ZM20 5h5V29H20Z') + p('d', 'M7 11h5v2H7ZM20 11h5v2H20ZM7 19h5v2H7ZM20 19h5v2H20Z') + p('e', 'M16 1 18.600 7V24H13.400V7Z')),
  'arc-coil': svg(p('e', 'M19 1 9 13H15L12 21 24 9H17.500Z') + p('b', 'M8 20H24V23.500H8Z') + p('s', 'M10 23.500H22V27H10ZM6 27H26V31H6Z')),
  'cryo-beam': svg(line('e', 'M16 2V22M7.300 7 24.700 17M24.700 7 7.300 17M12.500 3.500 16 6.500 19.500 3.500M12.500 20.500 16 17.500 19.500 20.500', 2.6) + p('b', 'M9 23H23L21 27H11Z') + p('s', 'M7 27H25V31H7Z')),
  'gravity-charge': svg('<circle class="e" cx="16" cy="16" r="5"/>' + line('s', 'M16 5A11 11 0 0 1 27 16M16 27A11 11 0 0 1 5 16', 3) + p('b', 'M21 3 27 9 20 11ZM11 29 5 23 12 21Z')),
  'buzz-blade': svg(p('e', 'M21.1 3 19.9 8.3 28.8 10.4 24.2 13.3 29 21.1 23.7 19.9 21.6 28.8 18.7 24.2 10.9 29 12.1 23.7 3.2 21.6 7.8 18.7 3 10.9 8.3 12.1 10.4 3.2 13.3 7.8Z') + '<circle class="b" cx="16" cy="16" r="7.500"/><circle class="d" cx="16" cy="16" r="3.600"/>' + line('s', 'M2 12A15 15 0 0 1 8 3.500M30 20A15 15 0 0 1 24 28.500', 2.2)),
  'shield-pylon': svg(line('e', 'M4 20A12 12 0 0 1 28 20', 3.4) + p('b', 'M13 14H19L21 26H11Z') + p('d', 'M14.500 17h3v5h-3Z') + p('s', 'M7 26H25V30H7Z')),
  'ray-gun': svg(line('e', 'M16 3A9 9 0 1 1 15.900 3M16 8A4 4 0 1 1 15.900 8', 2.6) + p('b', 'M13 21H19V27H13Z') + p('s', 'M9 26H23V30H9Z')),
  'sonic-horn': svg(line('e', 'M9 5Q16 1 23 5M6 10Q16 4 26 10', 2.6) + p('b', 'M8 13H24L18 24H14Z') + p('s', 'M13 23H19V30H13Z')),
};

const LOCK_MARK = p('e', 'M16 10 22 16 16 22 10 16Z');
const HEART = 'M16 28 4 16V9L9 4H13L16 7 19 4H23L28 9V16Z';
const BOLT = 'M19 1 6 18H14L11 31 26 13H17.500Z';
const DRONE = p('b', 'M-4-3H4L6 1 3 5H-3L-6 1Z') + line('s', 'M-6-1-11-4M6-1 11-4', 2.4) + p('s', 'M-14-6H-8V-3.500H-14ZM8-6H14V-3.500H8Z') + p('e', 'M-2-1H2V2.500H-2Z');
const FLAKE = 'M16 3V29M4.800 9.500 27.200 22.500M27.200 9.500 4.800 22.500';
const WRENCH = 'M21 3A8 8 0 0 0 14 13.500L3.500 24 8 28.500 18.500 18A8 8 0 0 0 29 11L24.500 14 19.500 12.500 18.500 7.500Z';
const CARD = 'M3 5H15L18 8V27H6L3 24Z';

const POWER = svg('<circle class="s" cx="16" cy="16" r="14"/><circle class="d" cx="16" cy="16" r="10.500"/>' + at(16, 16, .78, BLAST));
const STAT_ICONS: Record<StatId, string> = {
  'power-damage': POWER, 'power-rate': POWER, 'power-size': POWER,
  'slow-time': svg(line('s', 'M16 4A12 12 0 1 0 28 16', 3) + line('b', 'M16 9V16L21 19', 3) + line('e', 'M25 2V12M20.700 4.500 29.300 9.500M29.300 4.500 20.700 9.500', 2)),
  'skill-rate': svg(line('s', 'M16 4A12 12 0 1 1 5.600 10', 3.4) + p('b', 'M17 0V9L11 4.500Z') + at(16, 16, .5, `<g transform="translate(-16 -16)">${p('e', BOLT)}</g>`)),
  'boss-damage': svg(p('b', 'M5 6 11 9H21L27 6 29 17 24 26H8L3 17Z') + p('d', 'M8 13 14 16V19H9ZM24 13 18 16V19H23ZM11 22H21V24H11Z') + line('e', 'M4 30 28 2', 3)),
  damage: svg(RING + p('e', 'M16 8 21.500 16 16 24 10.500 16Z') + p('w', 'M16 12.500 18.300 16 16 19.500 13.700 16Z')),
  'damage-red': core('red'),
  'damage-green': core('green'),
  'damage-blue': core('blue'),
  'turret-power': svg(p('s', 'M9 22H23L28 30H4Z') + at(16, 17, 1, p('b', 'M-8-3H8V5L4 8H-4L-8 5Z') + p('s', 'M-6.500-11H-2.500V-3H-6.500ZM2.500-11H6.500V-3H2.500Z') + p('e', 'M-7.500-15H-1.500V-11.500H-7.500ZM1.500-15H7.500V-11.500H1.500Z') + p('d', 'M-5 0H5V3H-5Z'))),
  'fire-rate': svg(at(10.500, 17, 1.100, MISSILE) + line('e', 'M19 13 24 8 29 13M19 20 24 15 29 20M19 27 24 22 29 27', 3)),
  'lock-bonus': svg(BRACKETS + p('e', 'M16 8 24 16 16 24 8 16Z') + p('w', 'M16 13 19 16 16 19 13 16Z')),
  'lock-width': svg(line('s', 'M14 29 3 4M18 29 29 4', 3) + LOCK_MARK),
  energy: svg(p('s', 'M13.500 2H18.500L19.300 6 22.600 7.400 26 5.200 28.800 8.500 26.500 12 27.500 15 31 16.500 30 21 26 21.500 23.500 24.500 24 28.500 19.500 30 17 27H14L11.500 30 7.500 28.300 8 24.200 5.800 21.500 2 21 1.200 16.500 5 14.500 6 11.400 4 8 7.200 4.800 10.700 7Z') + p('d', 'M16 8 24 16 16 24 8 16Z') + p('e', 'M18 9.500 11.500 17H15.500L14 22.500 20.500 15H16.500Z')),
  'splash-radius': svg(at(16, 16, .72, BLAST) + line('s', 'M10 3.500 3.500 3.500 3.500 10M22 3.500H28.500V10M28.500 22V28.500H22M10 28.500H3.500V22', 2.8)),
};

const HOOK_ICONS: Record<HookId, string> = {
  'power-fan': POWER, 'power-freeze': POWER, 'power-burn': POWER, 'power-pull': POWER, 'power-echo': POWER, 'power-rush': POWER, 'power-chain': POWER, 'bomb-wide': POWER, 'bomb-heal': POWER,
  'burn-rounds': POWER, 'ice-rounds': POWER, 'shock-rounds': POWER, 'blast-rounds': POWER, kindling: POWER, 'fire-line': POWER, escort: POWER,
  ricochet: POWER, pinball: POWER, wildfire: POWER, frost: POWER, thunder: POWER, airstrike: POWER, wingmen: POWER, ambush: POWER, guard: POWER, 'low-gravity': POWER,
  'legend-geyser': POWER, 'legend-split': POWER, 'legend-star': POWER, 'legend-bird': POWER, 'legend-carousel': POWER, 'legend-vanish': POWER, 'legend-finale': POWER, 'legend-orb': POWER, 'legend-mirror': POWER, 'legend-palace': POWER, 'legend-dipper': POWER, 'legend-train': POWER, 'legend-crown': POWER, 'legend-dance': POWER, quirk: POWER,
  'lock-echo': svg(BRACKETS + LOCK_MARK + line('e', 'M16 6 26 16 16 26 6 16Z', 1.6)),
  'reserve-rack': svg(at(9, 14, .85, MISSILE) + at(23, 14, .85, MISSILE) + at(16, 12, .85, MISSILE) + p('b', 'M3 24H29V30H3Z') + p('d', 'M6 26h4v2H6ZM14 26h4v2h-4ZM22 26h4v2h-4Z')),
  conductive: svg(at(9, 10, .7, BLAST) + line('e', 'M14 13 19 14 17 19 23 21', 2.6) + at(24, 24, .5, BLAST)),
  'emergency-weld': svg(p('s', SHIELD) + p('d', 'M16 6.300 24 9.200V16C24 20.700 21 24 16 26.300 11 24 8 20.700 8 16V9.200Z') + p('e', 'M13.500 10H18.500V14H22.500V19H18.500V23H13.500V19H9.500V14H13.500Z')),
  'spare-heart': svg(p('b', HEART) + p('d', 'M16 24 7.500 15.500V10.500L10.500 7.500H12L16 11.500 20 7.500H21.500L24.500 10.500V15.500Z') + p('e', 'M17.500 9.500 11.500 17H15L14.500 22.500 20.500 14.500H17Z')),
  counterweight: svg(p('b', 'M3 25H29V30H3Z') + at(10, 13, .9, MISSILE, -14) + at(22, 13, .9, MISSILE, 14) + p('s', 'M13 20H19V25H13Z')),
  'pressure-valve': svg(line('s', 'M16 4A12 12 0 1 1 15.900 4', 3) + line('e', 'M16 9A7 7 0 1 1 15.900 9', 2.4) + p('w', 'M16 12.500 19.500 16 16 19.500 12.500 16Z')),
  salvage: svg(p('o', 'M10 5H22L28 16 22 27H10L4 16Z') + p('d', 'M16 9.500A6.500 6.500 0 1 1 15.900 9.500Z') + p('e', 'M18 10.500 12.500 17H15.500L14.500 21.500 19.500 15.200H16.700Z')),
  blackout: svg(p('s', 'M9 4H23L27 11 23 18H9L5 11Z') + p('d', 'M10 8H14V13H10ZM18 8H22V13H18Z') + line('e', 'M6 22H12L14 27 18 20 20 25H26', 2.6)),
  undertow: svg(LOCK_MARK + p('b', 'M2 4 11 6 5 12ZM30 4 27 12 21 6ZM30 28 21 26 27 20ZM2 28 5 20 11 26Z') + line('s', 'M8 9 11.500 12M24 9 20.500 12M24 23 20.500 20M8 23 11.500 20', 2.4)),
  'ice-shards': svg(p('e', 'M16 1 18.500 12H13.500ZM31 16 20 18.500V13.500ZM16 31 13.500 20H18.500ZM1 16 12 13.500V18.500Z') + p('b', 'M26 6 20.500 13.500 18.500 11.500ZM26 26 18.500 20.500 20.500 18.500ZM6 26 11.500 18.500 13.500 20.500ZM6 6 13.500 11.500 11.500 13.500Z')),
  'thermal-debt': svg(line('e', FLAKE, 2.6) + p('b', 'M16 8C17 12 21 13.500 20.500 17.500 20 21 12 21 11.500 17.500 11.500 14.500 15 13 16 8Z')),
  'deep-crater': svg(at(16, 11, .8, BLAST) + line('b', 'M3 21C8 27 24 27 29 21', 3) + line('s', 'M8 28C12 30.500 20 30.500 24 28', 2.4)),
  'hot-swap': svg(line('e', 'M9 28V9', 4) + p('b', 'M5 22H13V30H5Z') + line('s', 'M15 8H25M25 24H15', 2.6) + p('b', 'M23 3 30 8 23 13ZM17 19 10.500 24 17 29Z')),
  hunter: svg(at(16, 15, .9, DRONE) + BRACKETS),
  'opening-salvo': svg(at(6, 20, .75, MISSILE) + at(13, 13, .85, MISSILE) + at(21, 13, .85, MISSILE) + at(27, 20, .75, MISSILE) + p('s', 'M2 29H30V31H2Z')),
  'extra-missiles': svg(at(8, 18, 1, MISSILE) + at(19, 18, 1, MISSILE) + p('e', 'M25 2h3.500V6H32V9.500H28.500V13H25V9.500H21.500V6H25Z')),
  'cluster-warheads': svg(at(16, 11, .85, BLAST) + at(6.500, 25, .5, BLAST) + at(25.500, 25, .5, BLAST) + p('b', 'M14.500 21h3v3h-3ZM14.500 26h3v3h-3Z')),
  'free-missile': svg(at(16, 16, 1.050, MISSILE) + line('s', 'M8 6A13 13 0 0 0 8 26M24 26A13 13 0 0 0 24 6', 2.8) + p('b', 'M4.500 5 11.500 3.500 10 10ZM27.500 27 20.500 28.500 22 22Z')),
  'laser-split': svg(line('e', 'M16 20 7 3M16 20 25 3', 3.4) + p('b', 'M16 13 23 20 16 27 9 20Z') + p('s', 'M13 26H19V31H13Z')),
  shatter: svg(p('e', 'M14 2 6 11 10 14 7 19 14 29 13 20 16 16 12.500 11Z') + p('b', 'M18 2 26 12 23 15 25 20 18 30 17 21 20 16 16.500 10Z')),
  'tenth-shot': svg(at(21.500, 16, 1.350, MISSILE) + p('b', 'M1 10 4.500 8V23H1.500V12L1 12.300ZM6.500 8H13V23H6.500ZM9 10.800V20.200H10.500V10.800Z')),
  repulse: svg(line('e', 'M5 17A12.500 12.500 0 0 1 27 17', 3.2) + line('b', 'M9 23A8.500 8.500 0 0 1 23 23', 3.2) + p('s', 'M10 26H22V30H10Z') + p('e', 'M16 0 20.500 6H11.500Z')),
  'lock-blast': svg(BRACKETS + at(16, 16, .8, BLAST)),
  execute: svg(p('b', 'M8 4H24L28 10V19L23 23V28H9V23L4 19V10Z') + p('d', 'M9 11 14 14V18H9ZM23 11 18 14V18H23ZM12 24h2v4h-2ZM18 24h2v4h-2Z') + line('e', 'M3 29 29 3', 3.4)),
  'last-stand': svg(p('s', SHIELD) + p('d', 'M16 6.300 24 9.200V16C24 20.700 21 24 16 26.300 11 24 8 20.700 8 16V9.200Z') + p('e', 'M18.500 7 10.500 17.500H15L13.500 25 21.500 14H17Z')),
  'armour-break': svg(p('b', 'M14 3.700 5 7V16C5 22 9 26.500 14 28.700L12.500 21 16 17 12 12Z') + p('s', 'M18 3.700 27 7V16C27 22 23 26.500 17 29L16.200 21.500 20 17 16 11.500Z') + line('e', 'M16 1 14.200 11.500 18 17 14.500 21.300 15.500 31', 1.800)),
  repair: svg(p('b', WRENCH) + p('e', 'M23 19h4v3.500h3.500v4H27V30H23V26.500H19.500v-4H23Z')),
};

const FLAT_ICONS: Record<FlatId, string> = {
  'base-hp': svg(p('b', 'M3 12H8V8H12V12H20V8H24V12H29V28H3Z') + p('d', 'M13 19H19V28H13Z') + p('e', 'M14.300 1H17.700V3.300H20V6.700H17.700V9H14.300V6.700H12V3.300H14.300Z')),
  repair: HOOK_ICONS.repair,
  'start-picks': svg(p('s', 'M4 7H24V11H28V21H24V25H4Z') + p('d', 'M7 10H21V22H7Z') + p('e', 'M8.500 11.500H13V20.500H8.500ZM14.500 11.500H16.500V20.500H14.500Z')),
  rerolls: svg(line('b', 'M6 18A10 10 0 1 0 9.500 8', 3.4) + p('b', 'M13.500 2.500 12 12.500 4 6.500Z') + p('e', 'M16 13.500 20.500 18 16 22.500 11.500 18Z')),
  bans: svg(p('s', CARD) + line('b', 'M14 14 28 28M28 14 14 28', 3.4)),
  offers: svg(p('s', 'M9 3H21V6H12V24H9Z') + `<g transform="translate(9 3)">${p('b', CARD)}${p('e', 'M10.500 10 14.500 16 10.500 22 6.500 16Z')}</g>`),
};

const SKILL_ICONS: Record<SkillId, string> = {
  moonrise: svg(p('e', 'M20 2A11 11 0 1 0 27 20 9 9 0 0 1 20 2Z') + line('s', 'M5 30H27', 3)),
  barrage: svg(at(6, 21, .8, MISSILE) + at(16, 13, 1.150, MISSILE) + at(26, 21, .8, MISSILE)),
  overdrive: svg(line('s', 'M4 24A13 13 0 1 1 28 24', 3.4) + p('e', 'M22 6 18 20A3 3 0 1 1 13.500 17Z') + p('b', 'M9 26H23V30H9Z')),
  swarm: svg(at(16, 8, .8, DRONE) + at(9, 19, .62, DRONE) + at(23, 19, .62, DRONE) + at(16, 28, .5, DRONE)),
  'deep-freeze': svg(line('e', FLAKE + 'M12 4.500 16 8.500 20 4.500M12 27.500 16 23.500 20 27.500M4.500 14.500 9.500 13 8 8M27.500 14.500 22.500 13 24 8M4.500 17.500 9.500 19 8 24M27.500 17.500 22.500 19 24 24', 2.3)),
  bulwark: svg(line('e', 'M3 17A13 13 0 0 1 29 17', 3.6) + p('b', 'M9 18H13V15H19V18H23V29H9Z') + p('d', 'M14 22H18V29H14Z')),
  eclipse: svg('<circle class="mix" data-colour="red" cx="16" cy="10.500" r="8"/><circle class="mix" data-colour="green" cx="10.500" cy="20.500" r="8"/><circle class="mix" data-colour="blue" cx="21.500" cy="20.500" r="8"/><circle class="d" cx="16" cy="17" r="4"/>'),
};

const fusionIcon = (a: Colour, b: Colour) => svg(`<g class="mix" data-colour="${a}" transform="translate(1 8.500) scale(1.12)">${SHAPES[a]}</g><g class="mix" data-colour="${b}" transform="translate(13 8.500) scale(1.12)">${SHAPES[b]}</g>` + p('w', 'M16 10 18.800 17 16 24 13.200 17Z') + line('s', 'M8 4H24M8 29.500H24', 2.4));
export const FUSION_ICONS: Record<FusionColour, string> = { yellow: fusionIcon('red', 'green'), cyan: fusionIcon('green', 'blue'), magenta: fusionIcon('red', 'blue') };

const UNKNOWN = svg(RING);
export const weaponIcon = (id: WeaponId): string => WEAPON_ICONS[id] ?? UNKNOWN;

export const statIcon = (id: StatId): string => STAT_ICONS[id];
export const CITY_ICON = FLAT_ICONS['base-hp'];
export const skillIcon = (id: SkillId): string => SKILL_ICONS[id];


// Small enough to read next to weapon ranks. The same silhouettes appear on the plates.
const PLAN_ICONS: Record<PlanId, string> = {
  fire: svg(p('e', 'M16 1C19 8 27 11 26 21A10 10 0 0 1 6 21Q6 16 11 9L12 15Q17 11 16 1Z') + p('w', 'M16 15Q26 27 16 28Q9 26 16 15Z')),
  ice: SKILL_ICONS['deep-freeze'],
  shock: svg(p('e', BOLT)),
  blast: svg(at(16, 16, 1.3, BLAST) + at(16, 16, .55, p('w', 'M0-10 8 0 0 10-8 0Z'))),
  swarm: svg(at(6, 19, .78, MISSILE) + at(26, 19, .78, MISSILE) + at(16, 13, 1, MISSILE)),
  force: svg(BRACKETS + LOCK_MARK),
  city: svg(p('e', SHIELD) + p('d', 'M14 9H18V14H23V18H18V23H14V18H9V14H14Z')),
  glass: svg(p('e', 'M2 11 9 3H23L30 11 16 30Z') + p('w', 'M4 11 10 5H15L11 11ZM17 13H26L18 22Z') + p('d', 'M19 3 12 15H17L13 26 22 12H17Z')),
  fortress: svg(p('b', 'M2 5H7V9H11V5H15V12H18V5H22V9H26V5H30V29H2Z') + p('d', 'M11 29V21L16 17 21 21V29Z') + p('e', 'M5 14H9V21H5ZM23 14H27V21H23Z')),
  'big-gun': svg(at(14, 19, 1, p('s', 'M-6-13H6V1H-6Z') + p('b', 'M-9-15H9V-9H-9ZM-9-2H9V8H-9Z') + p('e', 'M-5-7H5V-4H-5ZM-6 1H6V5H-6Z'), 40)),
  collector: svg(p('s', 'M1 9 10 5 16 24 7 28ZM31 9 22 5 16 24 25 28Z') + p('b', 'M9 5H23V29H9Z') + LOCK_MARK),
  'boss-hunter': svg(BRACKETS + p('b', 'M7 9 13 12H19L25 9 24 20 20 24H12L8 20Z') + p('d', 'M10 14 15 16V19H11ZM22 14 17 16V19H21Z')),
  treasure: svg(p('o', 'M2 12 5 5H27L30 12V28H2Z') + p('d', 'M2 13H30V17H2Z') + p('e', 'M18 7 10 18H15L13 25 22 13H17Z')),
};
export const planIcon = (id: PlanId) => PLAN_ICONS[id];

const BUTTON = svg(p('s', 'M1 18H31V28H1Z') + p('d', 'M5 21H27V25H5Z') + p('e', 'M6 18V11L11 5H21L26 11V18Z') + p('w', 'M10 11 13 8H21V11Z'));
const WRECK_ICONS: Record<string, string> = {
  'wreck-grab': svg(p('b', CARD) + p('s', 'M7 9H14V13H7Z') + '<circle class="d" cx="21" cy="20" r="10"/><circle class="e" cx="21" cy="20" r="8"/>' + p('w', 'M21 15 25 20 21 25 17 20Z')),
  'wreck-carry': svg(p('b', 'M3 7H9V17H3ZM13 3H19V17H13ZM23 7H29V17H23Z') + p('s', 'M1 16H31L27 29H5Z') + p('e', 'M11 16H21V24H11Z')),
};

export function effectIcon(e: CardEffect | null | undefined): string {
  switch (e?.kind) {
    case 'build': case 'rank': case 'weapon': return weaponIcon(e.weapon);
    case 'plan': return planIcon(e.plan);
    case 'gamble': return BUTTON;
    case 'road': return ICONS.crossroads;
    case 'fusion': return FUSION_ICONS[e.colour];
    case 'stat': return STAT_ICONS[e.stat];
    case 'flat': return FLAT_ICONS[e.flat];
    case 'behaviour': return HOOK_ICONS[e.hook] ?? UNKNOWN;
    case 'deal':
      if (e.heal) return HOOK_ICONS.repair;
      if (e.coins) return ICONS.coins;
      return e.rare ? ICONS.core : FLAT_ICONS.offers;
    case 'all': return effectIcon(e.effects[0]);
    default: return UNKNOWN;
  }
}
export const cardIcon = (card: CardDef | null): string => (card && WRECK_ICONS[card.id]) ?? effectIcon(card?.effect);

export const ICONS = {
  coins: svg('<circle class="o" cx="16" cy="16" r="14"/><circle class="e" cx="16" cy="15" r="12"/>' +
    p('o', 'M16 5 26 15 16 25 6 15Z') + p('w', 'M16 9 22 15 16 21 10 15Z')),
  mechanic: svg(p('b', WRENCH)),
  copier: svg(p('b', 'M8 2H24V11H8ZM2 10H30V24H2Z') + p('d', 'M6 17H26V24H6Z') + p('w', 'M9 20H23V30H9Z') + p('o', 'M21 12H27V16H21Z')),
  smith: svg(p('b', 'M1 15H31L25 22H20V25H25V30H7V25H12V22H9Z') + at(16, 7, 1, p('o', 'M-2 0H2V9H-2Z') + p('e', 'M-9-4H9V4H-9Z'), -22)),
  wreck: svg(p('s', 'M14 16Q4 12 11 7Q8 1 17 1Q26 2 19 7Q24 12 14 16Z') + p('b', 'M1 26 7 13 13 18 23 13 31 26 25 29H4Z') + p('d', 'M7 22 23 17 26 23 9 27Z') + p('e', 'M18 21 22 20 23 23 19 24Z')),
  planner: svg(p('o', 'M5 5H27V30H5Z') + p('b', 'M8 8H24V27H8Z') + p('s', 'M11 2H21V10H11Z') + line('d', 'M10 17 15 22 22 13', 3.5)),
  crossroads: svg(p('b', 'M14 30V18L5 9 8 6 16 14 24 6 27 9 18 18V30Z')),
  dealer: svg(p('e', 'M16 1 29 16 16 31 3 16Z') + p('d', 'M16 10 21 16 16 22 11 16Z')),
  pause: svg(p('b', 'M8 6H13.500V26H8ZM18.500 6H24V26H18.500Z')),
  energy: svg(p('e', 'M19 1 6 18H14L11 31 26 13H17.500Z')),
  held: svg(p('s', SHIELD) + p('d', 'M16 6.300 24 9.200V16C24 20.700 21 24 16 26.300 11 24 8 20.700 8 16V9.200Z') + p('e', 'M10.500 15.500 13 13 15.300 15.300 20 10 22.500 12.500 15.300 20.500Z')),
  lock: svg(BRACKETS + p('e', 'M16 10.500 21.500 16 16 21.500 10.500 16Z')),
  warn: svg(p('e', 'M16 3 30 28H2Z') + p('d', 'M14.300 11H17.700L17.100 20H14.900ZM14.400 22H17.600V25H14.400Z')),
  reroll: svg(line('b', 'M6 18A10 10 0 1 0 9.500 8', 3.4) + p('b', 'M13.500 2.500 12 12.500 4 6.500Z')),
  ban: svg(line('b', 'M7 7 25 25M25 7 7 25', 4)),
  skip: svg(p('b', 'M13 5h6v8h8v6H19v8H13V19H5V13h8Z')),
  /** From an elite. */
  core: svg(p('b', 'M16 1 29 16 16 31 3 16Z') + p('d', 'M16 6 24.500 16 16 26 7.500 16Z') + p('e', 'M16 10 21 16 16 22 11 16Z')),
  scrap: svg(p('o', 'M10 4H22L29 16 22 28H10L3 16Z') + p('d', 'M16 9.500A6.500 6.500 0 1 1 15.900 9.500Z') + p('w', 'M10 4H22L23.500 6.600H11.500L6 16H3Z')),
  battle: svg(at(9.500, 21, .9, MISSILE) + at(22.500, 21, .9, MISSILE) + p('e', 'M16 1 22 9H18V15H14V9H10Z')),
  robots: svg(`<path fill="#8f5a1e" d="M5 13h3v7H5ZM24 13h3v7h-3Z"/><path fill="#e0a13c" d="M7 13C7 6 11 3 16 3s9 3 9 10v6l-3 5H10l-3-5Z"/><path fill="#ffdc8a" d="M10 10c1-3 3-5 6-5v3c-2 0-3 1-4 3Z"/><path fill="#140f17" d="M8 13l7 2v4l-5 1-2-3ZM24 13l-7 2v4l5 1 2-3Z"/><path fill="#ffb45c" d="M11 16h2v1.500h-2ZM19 16h2v1.500h-2Z"/><path fill="#8f5a1e" d="M13 21.500h6v1.200h-6Z"/><path fill="#dc3432" d="M8 24h16l2 6H6Z"/><path fill="#9c1f24" d="M8 24h16l.5 1.600h-17Z"/>`),
  weapons: svg(at(9, 17, 1.150, MISSILE) + line('e', 'M23 20V2', 4) + p('b', 'M18 18H28V25H18Z') + p('s', 'M16 25H30V30H16Z')),
  base: svg(p('b', 'M3 10H8V6H12V10H20V6H24V10H29V29H3Z') + p('d', 'M12.500 20H19.500V29H12.500Z') + p('e', 'M7 14H11V17H7ZM21 14H25V17H21Z')),
  modules: svg(p('s', 'M11 1H13.500V5H11ZM18.500 1H21V5H18.500ZM11 27H13.500V31H11ZM18.500 27H21V31H18.500ZM1 11H5V13.500H1ZM1 18.500H5V21H1ZM27 11H31V13.500H27ZM27 18.500H31V21H27Z') + p('b', 'M5 5H27V27H5Z') + p('d', 'M9 9H23V23H9Z') + LOCK_MARK),
  goals: svg(p('s', 'M5 3H8.500V31H5Z') + p('b', 'M8.500 5H28L23 11.500 28 18H8.500Z') + p('e', 'M12 9.800H20V13.200H12Z')),
  settings: svg(line('s', 'M4 8H28M4 16H28M4 24H28', 3) + p('b', 'M18 4H23V12H18ZM8 12H13V20H8ZM20 20H25V28H20Z')),
  guide: svg(line('b', 'M10 12A6 6 0 1 1 18.500 17.400 4 4 0 0 0 16 21', 4.2) + p('e', 'M13.500 24.500H18.500V29.500H13.500Z')),
  padlock: svg(line('s', 'M10 15V10A6 6 0 0 1 22 10V15', 3.4) + p('b', 'M6 14H26V29H6Z') + p('d', 'M14 19H18V25H14Z')),
  check: svg(line('e', 'M6 17 13 24 27 8', 4.4)),
  left: svg(line('b', 'M20 5 9 16 20 27', 4.4)),
  right: svg(line('b', 'M12 5 23 16 12 27', 4.4)),
  boss: svg(p('b', 'M4 5 11 9H21L28 5 30 16 25 27H7L2 16Z') + p('d', 'M7 13 14 16.500V20H9ZM25 13 18 16.500V20H23ZM10 23H22V25H10Z') + p('e', 'M10 16 13 17.500V19H10.500ZM22 16 19 17.500V19H21.500Z')),
  home: svg(p('b', 'M16 3 30 15H26V28H19V20H13V28H6V15H2Z')),
  ascension: svg(line('b', 'M6 17 16 7 26 17', 4) + line('e', 'M6 27 16 17 26 27', 4)),
  mastery: svg(p('s', 'M8 2H14L18 13H12ZM24 2H18L14 13H20Z') + p('o', 'M16 11A9 9 0 1 1 15.900 11Z') + p('d', 'M16 15A5 5 0 1 1 15.900 15Z') + p('e', 'M16 17 19 20 16 23 13 20Z')),
} as const;

export const BRANCH_ICONS = { armour: FLAT_ICONS['base-hp'], repair: svg(p('b', WRENCH)), energy: ICONS.energy, power: STAT_ICONS.damage, command: ICONS.lock };


export const PORTRAITS: Record<Visitor, string> = {
  copier: svg(
    // Raised platen lid, green scan light, a fresh page rolling out of the jaw.
    p('s', 'M2 48V36L9 31H39L46 36V48ZM6 15V9L37 2 42 6 10 14Z') +
    p('b', 'M5 9 36 1 39 3 6 12ZM4 15H42L45 20V32L38 39H9L4 34Z') +
    p('d', 'M8 18H39V26H8ZM10 29H36V35H10ZM5 40H12V48H5ZM36 40H43V48H36Z') +
    '<path fill="#78f2ca" d="M8 13H40V16H8ZM12 20H18V24H12ZM25 20H31V24H25Z"/>' +
    p('o', 'M34 20H37V24H34ZM1 36H9V41H1ZM39 36H47V41H39Z') +
    p('w', 'M13 32H33Q33 42 38 45H16Q12 40 13 32Z') +
    p('s', 'M16 35H29V37H16ZM17 39H26V41H17Z'), 48),
  smith: svg(
    p('s', 'M1 48V31L10 25H26L37 32V48ZM5 9 10 4H26L31 9V21L25 27H11L5 21Z') +
    p('b', 'M7 10V8L12 3H25L29 9V11ZM4 30 9 27 13 39H3ZM30 26 35 28 41 37 31 38Z') +
    p('d', 'M6 12H30V20H6ZM11 21H25L22 27H14Z') +
    p('e', 'M9 14H15V18H9ZM20 14H26V18H20Z') +
    '<path fill="#9f5233" d="M8 26 13 25 15 31H22L24 25 29 27 31 48H6Z"/>' +
    p('o', 'M11 31H14V34H11ZM23 31H26V34H23ZM10 37H21V44L16 46 10 44Z') +
    at(39, 10, 1, p('o', 'M-2-3H2V23H-2Z') + p('b', 'M-8-6H7V5H-8Z') + p('s', 'M-4-6H3V5H-4Z'), 18) +
    p('d', 'M30 23H38V30H30ZM19 35H47L42 41H38V44H43V48H24V44H29V41Z') +
    '<path fill="#ff6531" d="M18 34H47L43 39H24Z"/>' + p('e', 'M17 32H47V36H20ZM19 30 15 26 20 27ZM40 31 44 25 45 29Z') +
    p('w', 'M23 32H40V34H23Z'), 48),
  wreck: svg(
    '<path fill="#435760" d="M23 28Q9 22 14 15C2 9 12-1 20 4 26-4 41 3 35 11 42 16 33 22 28 19Q23 21 23 28Z"/>' +
    p('s', 'M13 12Q7 4 20 5Q27-2 34 7Q27 4 24 10Q17 7 13 12Z') +
    p('o', 'M2 44 6 33 17 39 38 26 46 44ZM5 26 2 18 9 23ZM39 20 44 15 42 22Z') +
    at(24, 33, 1, p('s', 'M-21-4H21V7H-21Z') + p('b', 'M-17-11-6-8-2-12 3-6 17-11 15 6 10 12H-11L-17 5Z') +
      p('d', 'M-14-5 11-3 14 4H-11ZM-3-10 3-5-2 1 4 8-6 2 0-5Z') + p('o', 'M5-1H10V2H5Z'), 18) +
    p('d', 'M0 48V43L7 38 16 43 27 41 34 44 40 38 48 42V48Z') +
    p('e', 'M7 40 11 42H6ZM35 39 39 32 38 39ZM26 36 29 40 25 39Z'), 48),
  planner: svg(
    p('s', 'M3 48V36L14 29H29L39 37V48ZM4 16H38V26H4Z') +
    p('b', 'M7 15H35V27L28 33H14L7 27Z') +
    p('d', 'M8 18H34V25L29 27H12ZM16 29H25V31H16ZM11 32 20 37 29 32 22 46H18Z') +
    '<path fill="#88e5f8" d="M13 20H17V25H13ZM24 20H28V25H24Z"/>' +
    p('o', 'M6 14Q7 3 20 3Q34 3 36 14ZM7 34 12 32 16 48H10Z') +
    p('e', 'M3 13H39V17H3ZM17 1H25V14H17Z') + p('w', 'M18 2H20V11H18ZM5 13H16V15H5Z') +
    at(36, 35, 1, p('o', 'M-10-11H10V12H-10Z') + p('w', 'M-8-9H8V10H-8Z') +
      p('s', 'M-5-13H5V-7H-5Z') + line('d', 'M-5-2-2 1 4-5M-5 5H5', 2), 12) +
    p('s', 'M23 39H30V46H23ZM42 35H48V42H42Z'), 48),
  crossroads: svg(p('b', 'M14 30V18L5 9 8 6 16 14 24 6 27 9 18 18V30Z')),
  mechanic: svg(
    p('s', 'M4 48V41L16 35H32L44 41V48ZM5 18H43V31H5Z') +
    p('b', 'M9 15H39V32L32 39H16L9 32Z') +
    p('d', 'M11 19H37V28L34 30H14L11 27ZM18 33H30V35H18Z') +
    p('e', 'M15 22H20V27H15ZM28 22H33V27H28Z') +
    p('o', 'M9 16V11L17 4H31L39 11V16ZM12 37L18 40V48H12ZM36 37L30 40V48H36Z') +
    p('e', 'M5 14H43V18H5ZM20 2H28V14H20Z') +
    p('w', 'M21 3H23V12H21ZM6 14H19V16H6Z') +
    at(33, 34, .44, p('b', WRENCH), -20), 48),
  dealer: svg(
    '<path fill="#77658d" d="M2 48V40L9 34 5 22 12 8 26 2 39 11 44 28 39 35 46 41V48Z"/>' +
    p('d', 'M9 24 19 12 34 16 40 25 34 36 24 42 13 35Z') +
    p('e', 'M13 21L22 24V27H16ZM35 21L26 24V27H32Z') +
    p('b', 'M19 31H31L24 35Z') +
    '<path fill="#ad92cc" d="M5 22 12 8 26 2 19 9ZM2 34 20 41 24 48H16ZM46 34 28 41 24 48H32Z"/>' +
    p('o', 'M24 4 29 9 24 14 19 9Z') + p('w', 'M24 6 27 9 24 12 21 9Z'), 48),
};
