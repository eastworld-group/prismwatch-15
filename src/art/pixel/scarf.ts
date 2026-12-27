import { SPRITES } from './manifest';
import type { PixelSprite } from './types';

export const SCARF = 'scarf', FRAMES = 16;

// Four battle cuts still have a scrap of the old tail outside the figure.
// Positive trims the left. A tailored copy keeps the same scarf mark.
const trims = new Map<NonNullable<PixelSprite['scarf']>, number>();
for (const [name, edge] of Object.entries({
  'isla^': -10, 'mythic-hive^': 8, 'rook-boulder^!': 8, 'legendary-rook-boulder^!': 12,
})) {
  const mark = SPRITES['rusty/' + name]?.scarf;
  if (mark) trims.set(mark, edge);
}
export function trimOf(sprite: PixelSprite): number {
  return sprite.scarf ? trims.get(sprite.scarf) ?? 0 : 0;
}

// Atlas rows are paired (left, right) for each wind. A transparent gutter
// keeps neighbouring frames out of texture samples, even at the tips.
function frame(size: number, side: number, wind: number, tick: number) {
  const w = 38 * size, h = 36 * size;
  return { x: tick % FRAMES * w, y: (size === 1 ? 0 : 216) + (2 * wind + Number(side > 0)) * h,
    w, h, knot: side > 0 ? 2 : w - 3, row: 16 * size };
}

const frames = Array.from({ length: 12 * FRAMES }, (_, i) =>
  frame(i < 6 * FRAMES ? 1 : 2, Math.floor(i / FRAMES) % 2 ? 1 : -1, Math.floor(i / (2 * FRAMES)) % 3, i % FRAMES));

export function frameOf(size: number, side: number, wind: number, tick: number) {
  return frames[((size - 1) * 6 + 2 * wind + Number(side > 0)) * FRAMES + tick % FRAMES]!;
}

const knots = new WeakMap<PixelSprite, { x: number; y: number; size: number }>();

/** The cut includes everything from neck to tip, sometimes even above the
 * helmet. Keep its inboard edge within the wrap below the lenses. */
export function knotOf(sprite: PixelSprite, size: number) {
  const cached = knots.get(sprite);
  if (cached?.size === size) return cached;
  const { at, box, side } = sprite.scarf!, [lx, ly] = sprite.lens ?? sprite.pivot;
  const edge = at[0]! + (side < 0 ? box[2]! - 1 : 0);
  const reach = sprite.wind ? 0 : Math.max(-6 * size, Math.min(7 * size, side * (edge - lx!) - 3 * size));
  // A cut on the far side of the neck needs extra clearance under the chin.
  const clearance = reach < -5 * size ? 12 : reach < 0 ? 11 : 9;
  const drop = Math.max(clearance * size, Math.min(11 * size, at[1]! + box[3]! - 4 * size - ly!));
  const knot = { x: lx! + side * reach, y: ly! + drop, size };
  knots.set(sprite, knot);
  return knot;
}

export function windOf(home: boolean, gust: number): number {
  if (!home) return gust >= 2 ? 2 : 1;
  return gust >= 3 ? 2 : gust < 1 ? 0 : 1;
}
