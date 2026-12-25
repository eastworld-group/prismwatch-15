import type { Outfit } from '../../contracts/view';
import { iconOf } from './looks';
import { SPRITES } from './manifest';
import type { PixelSprite } from './types';

type Gear = Outfit['items'];
const colours = {
  hive: [166, 130, 56], juno: [31, 163, 167], isla: [129, 164, 214], bram: [157, 83, 46],
  rook: [192, 54, 34], nix: [188, 47, 139], cosmo: [133, 94, 214],
};
const slots = ['helmet', 'pack', 'armour', 'glove', 'core'] as const;
export const wardrobeKey = (gear: Gear) => slots.map(k => gear[k] ? gear[k].set + gear[k].tier : '-').join('.');
export const dressed = (gear: Gear) => !!gear.gun || slots.some(k => gear[k]);

/** Bake the gear once per pose. Coordinates follow the lens and belt so the same
 * kit stays attached to the idle, recoil, raised and throwing poses. */
export function tailor(s: PixelSprite, source: CanvasImageSource, icons: CanvasImageSource, gear: Gear) {
  const [sx, sy, w, h] = s.box as [number, number, number, number];
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.drawImage(source, sx, sy, w, h, 0, 0, w, h);
  if (!s.lens || !s.belt) return canvas;
  const [x, y] = s.lens as [number, number], side = s.faces ?? -1, belt = s.belt;
  const u = (h - belt) / 29, waist = s.pivot[0]!, rear = x - side * 11 * u;
  let handX = rear, handY = belt - 7 * u, nearest = Infinity;
  const image = c.getImageData(0, 0, w, h), pixels = image.data;
  for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const i = (row * w + col) * 4;
    if (!pixels[i + 3]) continue;
    const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!, v = (r * 3 + g * 5 + b * 2) / 10;
    const dx = (col - x) * side / u, dy = (row - y) / u, hip = (col - waist) * side / u;
    const head = Math.abs(dx) < 10 && dy > -12 && dy < 7;
    const glove = dy > 10 && row < belt && r > 1.7 * g && b < r * 0.72 && dx > -13 && dx < 17;
    if (glove) {
      const distance = (dx + 4) ** 2 + (dy - 20) ** 2;
      if (distance < nearest) { nearest = distance; handX = col; handY = row; }
    }
    // Preserve the scarf, blacks, highlights and the barrel side of the sprite.
    if (v < 19 || v > 230 || (!head && (dy < 10 || hip > 18 || (row < belt && dx > 3 && !glove)))) continue;
    const part = head ? gear.helmet : glove ? gear.glove : dx < -16 && row < belt ? gear.pack : gear.armour;
    const shade = part ? colours[part.set] : head ? [131, 139, 149] : [145, 133, 116];
    const mix = part ? 0.62 : 0.9, light = Math.max(0, v - 125) * 0.66;
    for (let j = 0; j < 3; j++) pixels[i + j] = pixels[i + j]! * (1 - mix) + (shade[j]! * v / 132 + light) * mix;
  }
  c.putImageData(image, 0, 0);
  function attach(slot: 'helmet' | 'pack' | 'core' | 'glove', cx: number, cy: number, size: number) {
    const part = gear[slot];
    if (!part) return;
    const art = SPRITES[iconOf(part.set + '-' + slot, part.tier) ?? ''];
    if (!art) return;
    const [a, b, iw, ih] = art.box as [number, number, number, number], ratio = size * u / Math.max(iw, ih);
    const width = Math.round(iw * ratio), height = Math.round(ih * ratio);
    c.save();
    c.translate(Math.max(Math.ceil(width / 2), Math.min(w - Math.ceil(width / 2), Math.round(cx))), Math.max(Math.ceil(height / 2), Math.round(cy)));
    if (side > 0 && slot === 'helmet') c.scale(-1, 1);
    c.drawImage(icons, a, b, iw, ih, -Math.floor(width / 2), -Math.floor(height / 2), width, height);
    c.restore();
  }
  c.globalCompositeOperation = 'destination-over';
  attach('pack', rear - side * 9 * u, y + 14 * u, 27);
  c.globalCompositeOperation = 'source-over';
  attach('helmet', x, y - u, 22);
  if (!gear.helmet) {
    // The unarmoured head is the original scrap shell. Align the eyes even
    // when the gun's raised pose places the head far below the barrel.
    const base = SPRITES[s.sheet === 'menu' ? 'rusty/d@menu' : 'rusty/d']!;
    const [bx, by, bw, bh] = base.box as [number, number, number, number], scale = (bh - base.belt!) / 29;
    const [lx, ly] = base.lens as [number, number];
    const width = Math.round(Math.min(bw, 21 * scale)), height = ly + Math.round(scale * 7);
    c.drawImage(source, bx + lx - Math.floor(width / 2), by, width, height,
      Math.round(x - width * u / scale / 2), Math.max(0, Math.round(y - ly * u / scale)), Math.round(width * u / scale), Math.round(height * u / scale));
  }
  attach('glove', handX, handY, 10);
  attach('core', waist, belt - 2 * u, 11);
  return canvas;
}
