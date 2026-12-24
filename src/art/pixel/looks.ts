import legacy from '../../../tools/sprites/legacy.json';
import * as manifest from './manifest';
import type { PixelSprite, World } from './types';

/** What decides how Rusty looks. The tier runs from 1 (D) to 9 (Mythic). */
export interface Wears {
  readonly robot: string | null;
  readonly build: number | null;
  readonly items: { readonly gun: { readonly tier: number } | null };
  readonly costume?: number;
}

type Arsenal = Readonly<Record<string, Readonly<Record<number, string>>>>;

// The checked-in sheets predate these fields. Freeze their defaults until the first rebuild.
const { SPRITES, WORLDS, WEAPONS = legacy.weapons }: typeof manifest & { WEAPONS?: Arsenal } = manifest;
const oldThrows = new Set(legacy.throws.map(name => `rusty/${name}`));
const oldStrikes = new Set(legacy.strikes.map(name => `rusty/${name}`));
const oldWidths = new Map<PixelSprite, number>();
for (const [name, width] of Object.entries(legacy.grip)) {
  const sprite = SPRITES[`rusty/${name}`];
  if (sprite && sprite.grip === undefined) oldWidths.set(sprite, width);
}

/** From these tiers on he looks fine, and then grand. The items change at the same steps. */
const FINE = 4, GRAND = 7, MYTHIC = 9;

/** The pictures that fit, best first. He always holds the weapon he wears: plain, fine or grand. Only bare hands get the popgun suit. */
export function wishes({ robot, build, items, costume }: Wears): string[] {
  const tier = costume ?? items.gun?.tier ?? 0;
  if (!robot || !tier) return ['d'];
  const later = build ? WEAPONS[robot]?.[build] : undefined, fine = later ? `${robot}-${later}` : robot;
  // Special weapons begin with the fine look. Below it they work like the first weapon, and so he holds that one.
  if (tier < FINE) return [`plain-${robot}-${later && build !== 2 ? later : WEAPONS[robot]?.[0]}`, 'c', 'd'];
  if (tier < GRAND) return [fine, robot, 'c', 'd'];
  return [...(tier >= MYTHIC && !later ? [`mythic-${robot}`] : []), `legendary-${fine}`, fine, `legendary-${robot}`, robot, 'c', 'd'];
}

/** A Mythic weapon without a picture of its own shimmers like opal. */
export const opalOf = ({ items, costume }: Wears, look: string | null): boolean => (costume ?? items.gun?.tier ?? 0) >= MYTHIC && !!look && !look.startsWith('rusty/mythic-');

export const throwsIt = (look: string): boolean => SPRITES[look]?.throws ?? oldThrows.has(look);
export const strikes = (look: string): boolean => SPRITES[look]?.strikes ?? oldStrikes.has(look);
export const gripOf = (sprite: PixelSprite): number => sprite.grip ?? oldWidths.get(sprite) ?? 0;

/** Rusty's sprite for what he wears, `rusty/…`, or null while there is no picture at all. */
export function lookOf(outfit: Wears, have: Readonly<Record<string, PixelSprite>> = SPRITES): string | null {
  const look = wishes(outfit).find((name) => `rusty/${name}` in have);
  return look ? `rusty/${look}` : null;
}

/** The picture of an item: worn metal up to B, fine up to SS, grand from SSS on. A missing one shows the fine one. `kind` is `set-place` or `set-build`. */
export function iconOf(kind: string, tier: number, have: Readonly<Record<string, PixelSprite>> = SPRITES): string | null {
  const [set = '', place = ''] = kind.split('-'), weapon = WEAPONS[set]?.[Number(place)], name = weapon && /^\d+$/.test(place) ? `weapon-${weapon}` : kind;
  const wanted = tier < 4 ? 'icon-plain' : tier < 7 ? 'icon' : 'icon-grand';
  return [`${wanted}/${name}`, `icon/${name}`].find((n) => n in have) ?? null;
}

/** Five stages share a world. One without a picture shows the nearest earlier one. */
export function worldOf(stage: number, have: Readonly<Record<number, World>> = WORLDS): World | null {
  const last = Math.max(0, ...Object.keys(have).map(Number)), wanted = Math.floor((Math.max(1, stage) - 1) / 5) + 1;
  for (let n = Math.min(wanted, last); n > 0; n--) if (have[n]) return have[n]!;
  for (let n = wanted; n <= last; n++) if (have[n]) return have[n]!;
  return null;
}
