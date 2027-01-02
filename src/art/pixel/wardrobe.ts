import { fullSet, type Gear } from '../equipment';
import { barrelOf, mountBarrel } from './arsenal';
import { bodies, ROCKET_SHEET, ROCKET_START } from './rocketStart';
import { iconOf } from './looks';
import { SPRITES } from './manifest';
import { POSES, type Dot, type Piece } from './pose';
import type { PixelSprite } from './types';
export { fullSet } from '../equipment';

const colours = {
  hive: [166, 130, 56], juno: [31, 163, 167], isla: [129, 164, 214], bram: [157, 83, 46],
  rook: [192, 54, 34], nix: [188, 47, 139], cosmo: [133, 94, 214],
};
const slots = ['gun', 'helmet', 'pack', 'armour', 'glove', 'core'] as const;
const setLight = (gear: Gear) => gear.bonus === undefined ? fullSet(gear) : gear.bonus;
export const wardrobeKey = (gear: Gear) => slots.map(k => gear[k] ? gear[k].set + gear[k].tier : '-').join('.') +
  '/' + (setLight(gear) ?? '-');
export const dressed = (gear: Gear) => slots.some(k => gear[k]);

/** The free hand, measured from the eyes in battle pixels. The same drawing
 * at menu resolution shares the rest anchor. Several throws swap hands and
 * the supporting glove isn't necessarily red, even on the scrap drawings. */
type Hand = readonly [x: number, y: number];
const hands = new Map<PixelSprite, Hand>();
function grips(names: string, rest: Hand, raised: Hand, fire = rest, follow = raised) {
  for (const name of names.split(' ')) {
    for (const [suffix, hand] of [['', rest], ['@menu', rest], ['!', fire], ['^', raised], ['^!', follow]] as const) {
      const pose = SPRITES['rusty/' + name + suffix];
      if (pose) hands.set(pose, hand);
    }
  }
}
grips('c', [10, 30], [3, 31], [8, 30]);
grips('d', [10, 30], [-14, 3], [11, 27]);
grips('plain-bram-saw', [10, 30], [-25, 15], [9, 30], [21, 31]);
grips('plain-bram-hammer', [-12, 25], [15, 24], [-12, 25], [-20, 1]);
grips('plain-cosmo-ray', [-13, 24], [-16, 16]);
grips('plain-cosmo-sonic', [-7, 25], [-10, 21]);
grips('plain-hive-swarm', [-13, 28], [11, 25], [-9, 23]);
grips('plain-hive-lightning', [-15, 29], [5, 26]);
grips('plain-isla-frost', [-3, 23], [-13, 20]);
grips('plain-isla-prism', [10, 31], [-12, 21]);
grips('plain-juno-laser', [4, 23], [-10, 19]);
grips('plain-juno-flame', [8, 27], [-9, 24], [4, 22]);
grips('plain-nix-blade', [23, 25], [-22, 15], [25, 25], [23, 28]);
grips('plain-nix-void', [-12, 28], [8, 13]);
grips('plain-rook-rocket', [9, 30], [-15, 14], [4, 28]);
grips('plain-rook-boulder', [-12, 25], [25, 13], [-12, 25], [-23, 27]);

grips('bram legendary-bram mythic-bram', [19, 25], [16, 31], [16, 22], [12, 27]);
grips('bram-hammer legendary-bram-hammer', [-13, 22], [-14, 25], [-8, 25], [-18, 3]);
grips('bram-stronghold legendary-bram-stronghold', [18, 24], [-14, 28]);
grips('cosmo cosmo-sonic cosmo-bigbang legendary-cosmo mythic-cosmo', [-10, 19], [-14, 14], [-12, 14]);
grips('legendary-cosmo-sonic legendary-cosmo-bigbang', [-10, 19], [-14, 14], [-5, 11]);
grips('hive legendary-hive mythic-hive', [-7, 27], [10, 28]);
grips('hive-lightning legendary-hive-lightning hive-storm legendary-hive-storm', [-8, 27], [8, 29]);
grips('isla legendary-isla mythic-isla', [8, 24], [-15, 19]);
grips('isla-frost legendary-isla-frost', [-6, 21], [-13, 21]);
grips('isla-aurora legendary-isla-aurora', [-17, 28], [-16, 21]);
grips('juno juno-comet legendary-juno legendary-juno-comet mythic-juno', [1, 19], [-12, 16]);
grips('juno-flame legendary-juno-flame', [7, 23], [-12, 23]);
grips('nix mythic-nix', [24, 21], [-18, 17], [23, 21], [22, 26]);
grips('nix-doom', [24, 21], [-21, 17], [23, 21], [22, 26]);
grips('legendary-nix legendary-nix-doom', [24, 21], [-18, 17], [23, 21], [23, 29]);
grips('nix-void legendary-nix-void', [-9, 26], [6, 16], [-5, 25]);
grips('rook legendary-rook mythic-rook', [14, 29], [-12, 23], [8, 26]);
grips('rook-boulder', [-17, 23], [-3, 26], [-16, 21], [-18, 24]);
grips('legendary-rook-boulder', [-17, 23], [-21, 18], [-16, 21], [-18, 24]);
grips('rook-volcano legendary-rook-volcano', [-7, 22], [-11, 26], [-4, 19]);

export function gloveAt(s: PixelSprite): Hand | undefined {
  const hand = hands.get(s);
  if (!hand || !s.lens || !s.belt) return;
  const u = (s.box[3]! - s.belt) / 29;
  return [Math.round(s.lens[0]! + hand[0] * u), Math.round(s.lens[1]! + hand[1] * u)];
}

function buckleAt(s: PixelSprite, hand: Hand | undefined) {
  const x = s.lens![0]!, waist = s.pivot[0]!, belt = s.belt!, u = (s.box[3]! - belt) / 29;
  // Keep the buckle clear of a hand crossing the waist.
  let buckle = (x + waist) / 2;
  if (hand && Math.abs(hand[1] - (belt - 5 * u)) < 8 * u) {
    const away = Math.sign(buckle - hand[0]);
    buckle += away * Math.min(4 * u, Math.max(0, 10 * u - Math.abs(buckle - hand[0])));
  }
  return buckle;
}

const lamps = { hive: 0xffd866, juno: 0x65f5dc, isla: 0x85eaff, bram: 0xff9756,
  rook: 0xff7654, nix: 0xff98df, cosmo: 0x85ffc7 };
const glint = [0, 1, 2, 2, 1, 0];
const pulse = [0, 1, 1, 2, 2, 2, 1, 1, 0];

/** Cache local marks before the poses are repacked into a battle sheet.
 * The torso cut carries both lights through recoil, jumps and turns. */
export function accentsFor(s: PixelSprite, gear?: Gear) {
  if (!s.lens || !s.belt) return;
  const u = (s.box[3]! - s.belt) / 29;
  const x = Math.round(s.lens[0]! - 4 * u), y = Math.max(1, Math.round(s.lens[1]! - 5 * u));
  const cx = Math.round(buckleAt(s, gloveAt(s))), cy = Math.round(s.belt - 5 * u);
  const core = gear?.core && lamps[gear.core.set];
  const rim = gear?.helmet ? lamps[gear.helmet.set] : 0xbdfaff;
  return (body: Piece, time: number, dot: Dot) => {
    const frame = Math.floor(time * POSES + 1e-6);
    const r = glint[frame % 63 - 12];
    if (r !== undefined) {
      const left = body.dx + x + r, top = body.dy + y;
      dot(left - r, top, 2 * r + 1, 1, rim);
      dot(left, top - r, 1, 2 * r + 1, 0xfff7d6);
    }
    if (!core) return;
    const beat = pulse[frame % 34];
    if (beat === undefined) return;
    const left = body.dx + cx, top = body.dy + cy;
    dot(left - beat, top, beat * 2 + 1, 1, core);
    if (beat === 2) {
      dot(left, top - 1, 1, 3, core);
      dot(left, top, 1, 1, 0xfffbe4);
    }
  };
}

// Each atlas drawing lasts three ranks. Finish the metal differently within
// a drawing, retaining ink, specular highlights and the set's own colour.
const finish = [
  [0, 0, 0], [-22, -19, -13], [3, 5, 8], [35, 9, -14],
  [0, 0, 0], [38, 24, -5], [46, -12, -8],
  [-16, -6, 16], [30, 14, -10], [16, 42, 54],
] as const;

/** Retain a Mythic costume’s colours and crown under the actual fittings. */
const finished = new Set(Object.keys(SPRITES).filter(k => k.startsWith('rusty/mythic-')).map(k => SPRITES[k]!));
export const isFinished = (s: PixelSprite) => finished.has(s);

/** Clears what the old hat leaves in the air beside a new one: small islands around the head, up to `limit` pixels. */
export function clearCrumbs(image: { width: number; height: number; data: Uint8ClampedArray }, left: number, right: number, bottom: number, limit: number) {
  const { width: w, height: h, data } = image, seen = new Uint8Array(w * h);
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || !data[start * 4 + 3]) continue;
    const island = [start];
    let inside = true;
    seen[start] = 1;
    for (let n = 0; n < island.length; n++) {
      const x = island[n]! % w, y = (island[n]! - x) / w;
      if (x < left || x > right || y > bottom) inside = false;
      for (let b = Math.max(0, y - 1); b <= Math.min(h - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(w - 1, x + 1); a++) {
        const next = b * w + a;
        if (!seen[next] && data[next * 4 + 3]) { seen[next] = 1; island.push(next); }
      }
    }
    if (inside && island.length <= limit) for (const p of island) data[p * 4 + 3] = 0;
  }
}

/** Bake once per pose, shared by the rack, home and battle. */
export function tailor(s: PixelSprite, source: CanvasImageSource, icons: CanvasImageSource, gear: Gear, mount?: { layer: 'body' | 'arms'; glove: Hand }) {
  const [sx, sy, w, h] = s.box as [number, number, number, number];
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const c = canvas.getContext('2d')!;
  c.imageSmoothingEnabled = false;
  c.drawImage(source, sx, sy, w, h, 0, 0, w, h);
  if (!s.lens || !s.belt) return canvas;
  const whole = isFinished(s), arms = mount?.layer === 'arms', body = mount?.layer === 'body';
  const [x, y] = s.lens as [number, number], side = s.faces ?? -1, belt = s.belt;
  const u = mount ? 1 : (h - belt) / 29, waist = s.pivot[0]!, hand = mount?.glove ?? gloveAt(s);
  const image = c.getImageData(0, 0, w, h), pixels = image.data;
  const armour = gear.armour, cloth = armour ? colours[armour.set] : [145, 133, 116];
  const trim = finish[armour?.tier ?? 0];
  const shell = [131, 139, 149];
  const barrel = s.grip ?? 0;
  if (!whole) for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
    const i = (row * w + col) * 4;
    if (!pixels[i + 3]) continue;
    const r = pixels[i]!, g = pixels[i + 1]!, b = pixels[i + 2]!, v = (r * 3 + g * 5 + b * 2) / 10;
    // Dark, burnished and brass finishes distinguish ranks sharing a gun.
    if (gear.gun && (arms || (s.muzzle && Math.hypot(col - s.muzzle[0]!, row - s.muzzle[1]!) < 12 * u))) {
      const tone = finish[gear.gun.tier];
      if (gear.gun.tier > 1 && v > 32 && v < 220 && (!arms || row < hand![1] - 5))
        for (let j = 0; j < 3; j++) pixels[i + j]! += tone[j]!;
      continue;
    }
    if (arms || (body && !gear.armour)) continue;
    const dx = (col - x) * side / u, dy = (row - y) / u, hip = (col - waist) * side / u;
    const head = Math.abs(dx) < 10 && dy > -12 && dy < 7;
    // Leave the scarf, red weapon hand, outlines and forward barrel intact.
    const forward = row < belt && dx > 3;
    const weapon = row >= belt && (col < barrel || (hip > 8 && (s.muzzle?.[1] ?? 0) >= belt));
    if (v < 19 || v > 230 || (!head && (dy < 11 || weapon || (forward && (dx > 13 || !s.throws && !s.strikes && dy < 24)) ||
      (row < belt && r > 1.7 * g && b < r * 0.72 && (dx > 3 || dy < 15))))) continue;
    const pack = dx < -16 && row < belt && gear.pack;
    const shade = head ? shell : pack ? colours[pack.set] : cloth;
    const mix = head || (!armour && !pack) ? 0.9 : 0.65, light = Math.max(0, v - 125) * 0.66;
    for (let j = 0; j < 3; j++) {
      const tone = shade[j]! + (head || pack ? 0 : trim[j]!);
      pixels[i + j] = pixels[i + j]! * (1 - mix) + (tone * v / 132 + light) * mix;
    }
  }
  c.putImageData(image, 0, 0);
  const layer = document.createElement('canvas');
  const ink = layer.getContext('2d', { willReadFrequently: true })!;
  function attach(slot: Exclude<keyof Gear, 'bonus' | 'gun'>, cx: number, cy: number, size: number) {
    const part = gear[slot];
    if (!part || (arms && slot !== 'glove') || (body && slot === 'glove')) return;
    const art = SPRITES[iconOf(part.set + '-' + slot, part.tier) ?? ''];
    if (!art) return;
    const [a, b, iw, ih] = art.box as [number, number, number, number], ratio = size * u / Math.max(iw, ih);
    const width = layer.width = Math.round(iw * ratio), height = layer.height = Math.round(ih * ratio);
    ink.imageSmoothingEnabled = false;
    ink.drawImage(icons, a, b, iw, ih, 0, 0, width, height);
    const piece = ink.getImageData(0, 0, width, height), p = piece.data, tint = finish[part.tier];
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const light = (p[i]! + p[i + 1]! + p[i + 2]!) / 3;
      const strength = Math.max(0, Math.min(1, (light - 18) / 60, (246 - light) / 55));
      for (let j = 0; j < 3; j++) p[i + j]! += tint[j]! * strength;
    }
    ink.putImageData(piece, 0, 0);
    const left = Math.max(0, Math.min(w - width, Math.round(cx - width / 2)));
    const top = Math.max(0, Math.min(h - height, Math.round(cy - height / 2)));
    c.save();
    c.translate(left, top);
    if (slot === 'helmet' && side > 0) { c.translate(width, 0); c.scale(-1, 1); }
    if (slot === 'glove' && !mount) {
      // Turn the icon's cuff back towards the sleeve.
      const cuffRight = part.set === 'rook' || part.set === 'isla' || part.set === 'cosmo';
      const cuffUp = part.set === 'rook' || part.set === 'isla' || part.set === 'bram';
      if (cuffRight !== (cx < x)) { c.translate(width, 0); c.scale(-1, 1); }
      if (cuffUp !== (cy > y + 19 * u)) { c.translate(0, height); c.scale(1, -1); }
    }
    if (slot === 'helmet' && (mount || whole)) {
      // Use the crown and brow only. Keep the directional visor and jaw.
      const rows = Math.max(1, Math.min(height, Math.round(y - 2 * u) - top));
      c.drawImage(layer, 0, 0, width, rows, 0, 0, width, rows);
    } else c.drawImage(layer, 0, 0);
    c.restore();
  }
  c.globalCompositeOperation = 'destination-over';
  attach('pack', waist - side * (mount ? 12 : 17) * u, y + (mount ? 17 : 13) * u, mount ? 22 : 26);
  c.globalCompositeOperation = 'source-over';
  if (gear.helmet) {
    const aerial = gear.helmet.set === 'hive' || gear.helmet.set === 'cosmo';
    const centre = mount ? x + (x < waist ? -1 : 1) : x;
    attach('helmet', centre, y - (aerial ? 4.5 : 2.5) * u, aerial ? 23 : 20);
  } else if (!whole && !mount) {
    const base = SPRITES[s.sheet === 'menu' ? 'rusty/d@menu' : 'rusty/d']!;
    const [bx, by, bw, bh] = base.box as [number, number, number, number], scale = (bh - base.belt!) / 29;
    const [lx, ly] = base.lens as [number, number];
    const width = Math.min(bw, Math.round(21 * scale)), height = ly + Math.round(scale * 7);
    c.drawImage(source, bx + lx - Math.floor(width / 2), by, width, height,
      Math.round(x - width / 2), Math.round(y - ly), width, height);
  }
  if (gear.helmet && !whole && !mount) {
    const tidy = c.getImageData(0, 0, w, h);
    clearCrumbs(tidy, x - 18 * u, x + 18 * u, y + 7 * u, 40 * u * u);
    c.putImageData(tidy, 0, 0);
  }
  // Keep the chest plate under the weapon arm and the buckle below it.
  const centre = mount ? waist : buckleAt(s, hand);
  attach('armour', (x + centre) / 2, belt - 15 * u, 14);
  attach('core', centre, belt - 5 * u, 10);
  if (hand) attach('glove', hand[0], hand[1], 11);

  // Four matching pieces energise the outline. Keep the dark keyline and
  // the original pixels, including the weapon, above both bands of light.
  const set = setLight(gear);
  if (set && !arms) {
    layer.width = w; layer.height = h;
    ink.drawImage(canvas, 0, 0);
    ink.globalCompositeOperation = 'source-in';
    c.globalCompositeOperation = 'destination-over';
    // A fine line: on the larger menu drawing two bands of his own pixel size looked like a sticker.
    const edge = 1;
    for (const [distance, colour] of [[edge, '#ffdf87'], [edge * 2, 'rgb(' + colours[set].join(',') + ')']] as const) {
      ink.fillStyle = colour;
      ink.fillRect(0, 0, w, h);
      c.drawImage(layer, -distance, 0);
      c.drawImage(layer, distance, 0);
      c.drawImage(layer, 0, -distance);
      c.drawImage(layer, 0, distance);
    }
    c.globalCompositeOperation = 'source-over';
  }
  return canvas;
}

export const needsRocketSuit = (gear: Gear) => !!(gear.helmet || gear.pack || gear.armour || gear.glove || gear.core || (gear.gun && gear.gun.tier > 1));

/** One paired body and weapon sheet for the current outfit, shared by Home
 * and battle. Bake the glove onto the moving support hand, above the gun. */
export function dressRocket(source: HTMLImageElement, icons: HTMLImageElement, gear: Gear, name: string = ROCKET_START) {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  bodies.forEach(({ lens, belt, glove }, i) => {
    for (const layer of ['body', 'arms'] as const) {
      const x = i % 5 * 80, y = Math.floor(i / 5) * 90 + (layer === 'arms' ? 360 : 0);
      const s = { sheet: ROCKET_SHEET, box: [x, y, 80, 90], pivot: [40, 90], lens, belt };
      const part = tailor({ ...s, faces: lens[0] < 40 && i < 10 ? 1 : -1 }, source, icons, gear, { layer, glove });
      if (layer === 'arms') mountBarrel(part.getContext('2d')!, i, barrelOf(name), gear.gun?.tier ?? 0);
      ctx.clearRect(x, y, 80, 90);
      ctx.drawImage(part, x, y);
    }
  });
  return canvas;
}
