import type { PixelSprite } from './types';

export const SCARF = 'scarf', FRAMES = 16;

// Atlas rows are paired (left, right) for each wind. A transparent gutter
// keeps neighbouring frames out of texture samples, even at the tips.
export function frameOf(size: number, side: number, wind: number, tick: number) {
  const w = 38 * size, h = 36 * size;
  return { x: tick % FRAMES * w, y: (size === 1 ? 0 : 216) + (2 * wind + Number(side > 0)) * h,
    w, h, knot: side > 0 ? 2 : w - 3, row: 16 * size };
}

/** The cut includes everything from neck to tip, sometimes even above the
 * helmet. Keep its inboard edge within the wrap below the lenses. */
export function knotOf(sprite: PixelSprite, size: number) {
  const { at, box, side } = sprite.scarf!, [lx, ly] = sprite.lens ?? sprite.pivot;
  const edge = at[0]! + (side < 0 ? box[2]! - 1 : 0);
  const reach = sprite.wind ? 0 : Math.max(-6 * size, Math.min(7 * size, side * (edge - lx!) - 3 * size));
  // A cut on the far side of the neck needs extra clearance under the chin.
  const clearance = reach < -5 * size ? 12 : reach < 0 ? 11 : 9;
  const drop = Math.max(clearance * size, Math.min(11 * size, at[1]! + box[3]! - 4 * size - ly!));
  return { x: lx! + side * reach, y: ly! + drop };
}

export function windOf(home: boolean, gust: number): number {
  // During volleys the shoulders alternate between two and four. Hold the wind.
  if (!home) return gust >= 2 ? 2 : 1;
  return gust >= 3 ? 2 : gust < 1 ? 0 : 1;
}
