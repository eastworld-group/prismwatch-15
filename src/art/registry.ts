import type { ArtPart, Bolt, CharacterArt, Mount, Point } from '../contracts/art';
import type { HeroRank, Outfit } from '../contracts/view';
import { ITEM_TIERS, SETS, SLOTS, type ItemKey, type ItemSlot, type ItemTier, type SetId } from '../contracts/ids';
import { SET_DEFS } from '../data/items';
import { WEAPONS } from '../data/weapons';
import { visibleGear } from './equipment';
import { SOCKETS } from './kit';
import { armour, glove, helmet, layers, type OutfitArt, type Tiers } from './steam/base';
import type { Suit, Tier } from './steam/contract';
import { at, glowPaint, disc, g, hub, line, m, ml, on, rim, round, tube } from './steam/kit';
import { juno } from './steam/suits/juno';
import { isla } from './steam/suits/isla';
import { rook } from './steam/suits/rook';
import { hive } from './steam/suits/hive';
import { nix } from './steam/suits/nix';
import { bram } from './steam/suits/bram';
import { recoloured } from './standIn';

import { device, getMountArt } from './steam/mounts';
export { getMountArt };

const suits: Readonly<Record<SetId, Suit>> = { rook, hive, juno, isla, nix, bram, cosmo: recoloured(isla, 'cosmo') };

const complete = (items: Outfit['items']) => !!items.gun && SLOTS.every(slot => items[slot]?.set === items.gun!.set);

// Short namespaces matter here: every paint reference repeats the key.
export function outfitKey(o: Outfit): string {
  const { weapons, form, robot, build } = o, items = visibleGear(o);
  // Mixed radix: an unbound slot is empty or one of all sets x tiers.
  const tiers = ITEM_TIERS.length;
  const gear = SLOTS.reduce((key, slot) => {
    const item = items[slot];
    const code = item ? SETS.indexOf(item.set) * tiers + item.tier : 0;
    return key * (SETS.length * tiers + 1) + code;
  }, 0);
  const look = (form * (SETS.length + 1) + (robot ? SETS.indexOf(robot) + 1 : 0)) * 4 + (build ?? 3);
  const guns = weapons.map(w => (WEAPONS.findIndex(d => d.id === w) + 1).toString(36)).join('');
  return 'r' + look.toString(36).padStart(2, '0') + gear.toString(36) + '-' + guns + (complete(o.items) ? '-full' : '');
}
/** Stand-in until Legendary and Mythic have pictures of their own: they look like SSS. */
const drawn = (tier: number) => Math.min(7, tier) as Tier;
const third = ({ x, y }: Point) => ({ x: round(x / 3), y: round(y / 3) });
const definition = (set: SetId) => SET_DEFS.find(s => s.id === set)!;

// A weapon determines the grip. Other slots keep their own designs.
function tailor(robot: Outfit['robot'], items: Outfit['items']): Suit | null {
  const first = items.armour?.set ?? robot ?? items.gun?.set ?? items.pack?.set ?? items.helmet?.set ?? items.glove?.set ?? items.core?.set;
  if (!first) return null;
  const donor = (slot: ItemSlot) => suits[items[slot]?.set ?? first];
  const body = suits[first], gun = robot ? suits[robot] : donor('gun'), pack = donor('pack');
  return {
    ...body,
    stand: { ...body.stand, aim: gun.stand.aim },
    fly: { ...body.fly, aim: gun.fly.aim },
    reach: t => gun.reach(t),
    gun: (t, b) => gun.gun(t, b),
    pack: (t, b, flying) => pack.pack(t, b, flying),
    wings: (t, b) => pack.wings(t, b),
    helmet: (t, b) => donor('helmet').helmet(t, b),
    bracer: (t, near) => donor('glove').bracer(t, near),
    glove: t => donor('glove').glove(t),
    core: t => donor('core').core(t),
  };
}

export function fitting(o: Outfit): OutfitArt {
  const items = visibleGear(o);
  return {
    suit: tailor(o.robot, items),
    tiers: Object.fromEntries(SLOTS.map(slot => [slot, drawn(items[slot]?.tier ?? 0)])) as Tiers,
    gunBuild: o.build, build: o.form >= 5 ? o.build : null,
    flying: o.form >= 4, wingTier: drawn(o.form),
  };
}

// Each part is also a standalone texture. Keep paint servers local and unique.
function texture(id: string, svg: string, tint?: string): string {
  const paint = svg.includes('url(#amber)') ? glowPaint(id + '-amber', tint) : '';
  return paint + '<g stroke-linecap="round" stroke-linejoin="round">' +
    svg.replaceAll('url(#amber)', 'url(#' + id + '-amber)') + '</g>';
}

const flare: Record<SetId, readonly [string, string, string]> = {
  rook: ['#ff8c19', '#ff4220', '#ff6a1c'], hive: ['#ffb42f', '#fff782', '#ffe25a'],
  juno: ['#45efe2', '#ff5721', '#ffd9b0'], isla: ['#eaffff', '#4eceff', '#a8f4ff'],
  nix: ['#bd73ff', '#8130d6', '#e05cff'], bram: ['#5feb67', '#ffbd40', '#c8f050'], cosmo: ['#7dffc4', '#d9fff0', '#a4ffd8'],
};

/** Six places that stay visible on every suit and leave his face and chest free: round the pack, on the shoulders, along the belt. */
function bolts({ pack, packTilt, near, far, lean }: ReturnType<typeof layers>['rig'], tiers: Tiers): Bolt[] {
  const pad = tiers.armour ? 1 : .5;
  return [
    { ...third(on(near.shoulder, lean, -16 * pad, -24 * pad)), turn: -30, over: 'armBack' },
    { ...third(tiers.armour ? on(far.h, 0, 22, -30) : far.h), turn: 82, over: 'body' },
    tiers.pack ? { ...third(on(pack, packTilt, -62, 8)), turn: -84, over: 'back' } :
      { ...third(on(near.shoulder, lean, -16, 5)), turn: -86, over: 'back' },
    { ...third(on(near.h, 0, tiers.armour ? -34 : -10, 4)), turn: -128, over: 'body' },
    tiers.pack ? { ...third(on(pack, packTilt, -30, -84)), turn: packTilt - 22, over: 'back' } :
      { ...third(on(far.shoulder, lean, 13, 10)), turn: 120, over: 'back' },
    { ...third(on(far.shoulder, lean, 0, -16)), turn: 38, over: 'body' },
  ];
}

function draw(outfit: Outfit, id: string, mate: boolean): CharacterArt {
  const { form, robot, weapons } = outfit;
  const options = fitting(outfit);
  const { rig, parts: layers600 } = layers({ ...options, mate });
  const { pack, packTilt, near, far, chest, lean } = rig;
  const { tiers } = options;
  // An advanced gun can bring a second device before there is a pack to carry it.
  const rail = !tiers.pack && weapons[1] ? at(chest, lean,
    tube('M-65 7L-110 -4H-151', m, 14) + hub(-151, -4, 12, 12, ml)) : '';
  const mount = (offset: number, shoulder: Point, turn: number): Mount => ({
    ...third(tiers.pack ? on(pack, packTilt, offset, -76) : shoulder),
    part: 'back', turn: tiers.pack ? packTilt : turn, scale: .42,
  });
  const mounts = {
    left: mount(-28, far.shoulder, 42), right: mount(39, on(chest, lean, -151, -4), lean - 82),
    hipLeft: { ...third(tiers.armour ? on(near.h, 0, -24, 40) : near.h), part: 'body', turn: -44, scale: .52 },
    hipRight: { ...third(tiers.armour ? on(far.h, 0, 24, 40) : far.h), part: 'body', turn: 44, scale: .52 },
  } as const;
  const carried = [mounts.left, mounts.right].map((m, i) => {
    const w = weapons[i];
    return w ? device(w, m) : '';
  }).join('');
  // Allow for the opened cape, raised mask, boilers and gun rings even
  // when high-tier equipment is worn before the first flight.
  const margins: Partial<Record<ArtPart['name'], number>> = {
    wings: [0, 24, 36, 45][drawn(form) - 4] ?? 0,
    back: tiers.pack >= 5 ? 18 : 0,
    legs: tiers.armour >= 5 ? 11 : tiers.armour === 4 ? 2 : 0,
    head: tiers.helmet >= 5 ? 4 : 0,
    prop: tiers.gun >= 5 ? 10 : 0,
  };
  const light = robot && !mate && complete(outfit.items) ? flare[robot][0] : null;
  const trim = light ? at(chest, lean, line('M-198 -93Q-146 -109 -107 -67L-79 -44', light, 6)
    + disc(-90, -54, 11, light, 2) + disc(-90, -54, 5, '#fffbe0', 0)) : '';
  const parts: ArtPart[] = layers600.map(({ name, pivot, svg }, z) => {
    const bleed = margins[name];
    const device = name === 'back' ? carried : '';
    return {
      name, z, pivot: third(pivot), ...(bleed ? { bleed } : {}),
      svg: texture(id + '-' + z, g('scale(.333333333)', svg + (name === 'back' ? rail : name === 'head' ? trim : '')) + device),
    };
  });
  const { x, y } = SOCKETS.muzzle;
  const gun = outfit.items.gun;
  const tint = gun ? flare[robot ?? gun.set][options.gunBuild ?? 0] : rim;
  parts.push({
    name: 'glow', z: parts.length, pivot: third(far.palm), blend: 'add',
    svg: texture(id + '-light', disc(x, y, gun ? 11 : 5, 'url(#amber)', 0), tint),
  });
  return {
    id, name: mate && robot ? definition(robot).name : 'Rusty', author: 'codex',
    idea: 'A patched boiler pilot dresses for his trade and takes his workshop into the sky.',
    parts, sockets: SOCKETS, mounts, bolts: bolts(rig, tiers),
    badge: { ...third(on(rig.chest, rig.lean, 22, 49)), part: 'body', turn: 0, scale: 1 },
    motion: { base: options.flying ? 'float' : 'stand', wings: options.flying ? 'fan' : 'still', weight: 1 },
  };
}

export const getOutfitArt = (outfit: Outfit): CharacterArt => draw(outfit, outfitKey(outfit), false);

export function getHeroArt(set: SetId, rank: HeroRank): CharacterArt {
  const tier = (rank + 2) as ItemTier;
  const items = Object.fromEntries(SLOTS.map(slot => [slot, { set, tier }])) as Outfit['items'];
  const [, second, third] = definition(set).weapons;
  return draw({
    items, robot: set, form: tier, build: null, partner: null,
    weapons: [second, tier >= 5 ? third : null]
  }, 'wing-' + set + '-' + rank, true);
}

export function getItemArt(item: ItemKey, id: string): string {
  const [set, place, value] = item.split(/[-:]/) as [SetId, string, string];
  // A weapon has the number of its build where others have their place.
  const build = /^[012]$/.test(place) ? Number(place) as 0 | 1 | 2 : null, slot = build === null ? place as ItemSlot : 'gun';
  const suit = suits[set], tier = drawn(Number(value));
  const { x, y, span } = suit.crop(slot, tier);
  const paint = {
    gun: () => suit.gun(tier, build),
    pack: () => suit.pack(tier, null, false),
    helmet: () => helmet(suit, tier),
    armour: () => armour(suit, tier),
    glove: () => glove(suit, tier),
    core: () => suit.core(tier),
  };
  return texture(id, g(`translate(50 50) scale(${(92 / span).toFixed(6)}) translate(${-x} ${-y})`, paint[slot]()));
}
