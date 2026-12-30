import { frameOf, knotOf, SCARF, trimOf, windOf } from './scarf';
import { gripOf } from './looks';
import { SPRITES } from './manifest';
import type { PixelSprite } from './types';

/** One upright piece of a sprite: where it lies on its sheet, and where its top left goes, counted from the pivot. */
export interface Piece { sheet: string; x: number; y: number; w: number; h: number; dx: number; dy: number }

/**
 * Everything Rusty can do. It is animated like a figure of sixteen bits: few clear poses, each held for a moment, one after the
 * other without anything soft between them. Everything moves by whole sprite pixels: he is never turned, stretched or blurred.
 */
export type Action = 'shot' | 'launcher' | 'laser' | 'ice' | 'flame' | 'lightning' | 'sound' | 'throw' | 'hammer';
export interface Move {
  action?: Action;
  /** Battle drawings can differ by a pixel at the soles. Use the same pair through the kick. */
  boots?: PixelSprite;
  beamAge?: number;
  released?: number;
  /** Screen seconds in a sustained volley, wind-up or landing. */
  burstAge?: number;
  winding?: number;
  arrival?: number;
  turning?: boolean;
  skill?: boolean;
  cleared?: boolean;
  drift?: number;
  charging?: boolean;
  /** Seconds. */
  time: number;
  /** Seconds since the last shot, and how strong it was: about 0.5 for a small one, 1.8 for the strongest usual one. */
  since: number;
  force: number;
  /** Shots so close together that he does not come to rest between them. */
  rapid: boolean;
  /** A raised barrel, and whether he is watching enemies. */
  up: boolean;
  alert: boolean;
  /** A steady beam. */
  beam: boolean;
  /** Just before the next shot. */
  ready: boolean;
  /** 0 to 1. */
  cheer: number;
  slump: number;
  /** 0 to 1: a hit he has just taken. */
  hurt: number;
  /** Seconds since a great shot: it lifts him off his feet, and he lands in a crouch. */
  leap: number;
  /** No movement of its own, for players who asked for less. */
  calm: boolean;
}
export const REST: Readonly<Move> = { time: 0, since: 9, force: 0, rapid: false, up: false, alert: false, beam: false, ready: false, cheer: 0, slump: 0, hurt: 0, leap: 9, calm: true };

/** Where his parts are, in whole pixels of the sprite. The feet stay, the rest leans over them. */
export interface Pose {
  /** The helmet stays with the chest so even a barrel across the neck stays straight. */
  down: number; head: number;
  /** How far the top of him and his hips are to the right. */
  lean: number; hip: number;
  /** How high he is in the air, and seconds since he landed. */
  hop: number; landed: number;
  /** How far his scarf is blown back. */
  gust: number;
}

/** Poses a second. */
export const POSES = 12;
const tick = (seconds: number) => Math.floor(seconds * POSES + 1e-6);
// The weight takes longer to move than a breath.
const BREATH = [0, 0, 1, 1, 2, 2, 2, 1, 1, 0];
const WEIGHT = [0, 1, 1, 2, 2, 2, 1, 1, 0, -1, -1, -1, -2, -2, -1, -1, 0];
const TUG = [0, 1, -1, -2, -2, -1, 0];

// Forward lean and knee bend, in held frames.
const KICKS: Record<Action, number[]> = {
  shot:      [-4, 3, -2, 1, 1, -1, 0, 0],
  launcher:  [-5, 4, -4, 5, -3, 4, -1, 2, 1, 0, 2, -1, 1, 0, 0, 1],
  throw:     [3, -2, 5, 1, 5, 4, 3, 3, 0, 1, -1, 0, 0, 0],
  hammer:    [5, 5, 5, 5, 4, 5, 4, 4, 2, 2, 0, 0, -1, -1, 0, 0],
  lightning: [-3, 2, -1, 1, 2, -2, 1, -1, 0, 0],
  sound:     [-4, 4, -3, 3, 0, 1, 2, -1, 1, 0, 0, 1],
  laser:     [-3, 4, 1, 3, 3, 1, 1, -1, 0, 0],
  ice:       [-1, 4, 0, 4, 2, 3, 2, 1, 1, -1, 0, 0],
  flame:     [-2, 3, 2, 2, 4, 2, 3, 1, 1, 0, 0, 0],
};
// Two frames per step. Repeated shots never restart the wave.
const VOLLEY = [1, 4, 2, 3, 3, 2, 4, 2, 4, 3, 3, 4, 2, 4, 1, 3];
const LASER = [2, 4, 3, 3, 4, 2, 4, 1, 3, 2, 2, 3];
const FLAME = [2, 3, 3, 2, 4, 2, 5, 1, 5, 2, 4, 3, 3, 4, 2, 4];
const ICE = [1, 4, 2, 4, 3, 3, 3, 2, 2, 2, 1, 3];
const RELEASE = [2, 2, 1, -1, 0, -1, 0, 0];

const FLIGHT = [5, 9, 11, 9, 5], BOOST = [6, 12, 15, 15, 12, 7, 3];
const ARRIVAL = [19, 15, 10, 6, 3, 1], LAND = [4, 4, 2, 0, -1, 0];
const JUMP = [4, 9, 13, 13, 10, 5, 0, 0, 0, 4, 8, 10, 8, 4, 0, 0];
const POSE: Pose = { down: 0, head: 0, lean: 0, hip: 0, hop: 0, landed: 9, gust: 0 };

/** His pose in this moment. `size` 2 is the finer drawing of the menus. Without `out` the answer is the same object every time. */
export function posture(sprite: PixelSprite, move: Move, size = 1, out: Pose = POSE): Pose {
  const faces = sprite.faces ?? -1, frame = tick(move.time), { since, force, action = 'shot' } = move;
  let down = 0, lean = 0, hip = 0, hop = 0, landed = 9, gust = 0;
  if (move.calm) {
    // Not a pixel of his own.
  } else if (move.slump > 0.05) {
    const s = move.slump;
    down = s < .28 ? 1 : s < .5 ? 3 : s < .7 ? 6 : s < .86 ? 9 : 8 + Number(frame % 42 >= 23);
    lean = faces * (s < .28 ? -2 : s < .5 ? 0 : s < .7 ? 2 : s < .86 ? 4 : 3);
    hip = s < .5 ? 0 : -faces;
  } else if (move.cheer > .5 || move.cleared) {
    const at = move.cleared ? JUMP.length : frame;
    hop = JUMP[at] ?? 0;
    if (at < JUMP.length) {
      down = hop > 8 ? -2 : hop ? 0 : at === 8 ? 2 : 3;
      lean = hop ? faces * (at < 8 ? 2 : -2) : 0;
      if (!hop) landed = (at - (at < 9 ? 6 : 14)) / POSES;
      gust = at > 0 ? 4 : 0;
    } else {
      down = at === JUMP.length && !move.cleared ? 0 : -2 + Number(frame % 36 > 21);
      lean = -faces * 2; hip = faces;
    }
  } else {
    const beat = Math.floor(frame / 3), weight = WEIGHT[beat % WEIGHT.length]!;
    const tug = TUG[beat % 39 - 18];
    down = BREATH[beat % BREATH.length]!;
    lean = faces * weight;
    hip = faces * Math.sign(weight);
    if (move.alert) {
      down = Number(down === 2); lean = faces * Number(weight >= 0); hip = 0;
    } else if (tug !== undefined) {
      down = tug; lean = faces * (tug < 0 ? -2 : 1); gust = tug < -1 ? 2 : 0;
    }

    const step = tick(since), sequence = KICKS[action], release = tick(move.released ?? 9);
    let active = true;
    if (move.beam || move.rapid) {
      const age = tick(move.beam ? move.beamAge ?? move.time : move.burstAge ?? move.time);
      const wave = !move.beam ? VOLLEY : action === 'flame' ? FLAME : action === 'ice' ? ICE : LASER;
      const index = (Math.floor(Math.max(0, age - 1) / (wave === ICE ? 3 : 2)) * 2) % wave.length;
      const ignition = move.beam && !age;
      lean = faces * (ignition ? (move.up ? -2 : -4) : wave[index]!);
      down = ignition ? 5 : wave[index + 1]!;
      gust = age ? 4 : 1;
    } else if (move.ready || (move.charging && step >= 2)) {
      const pull = tick(move.winding ?? .2) > 0, swing = action === 'throw' || action === 'hammer';
      const heavy = action === 'launcher' || swing || move.charging;
      lean = faces * (swing ? -1 : 1) * (pull ? heavy ? 3 : 2 : 1);
      down = pull ? heavy ? 3 : 1 : 2;
      gust = pull ? 1 : 0;
    } else if (release < RELEASE.length / 2 && since >= (move.released ?? 9)) {
      lean = faces * RELEASE[2 * release]!; down = RELEASE[2 * release + 1]!;
      gust = release ? 1 : 4;
    } else if (force > 0 && step * 2 < sequence.length) {
      lean = faces * sequence[step * 2]!; down = sequence[step * 2 + 1]!;
      if (action === 'shot' && step < 2) {
        const kick = Math.min(5, 2 + Math.floor(force * 1.6)), back = step ? Math.ceil(kick / 2) : kick;
        lean = -faces * (move.up ? Math.floor(back / 2) : back);
        down = move.up ? back : Math.ceil(back * .65);
      } else if (action === 'launcher' && step < 3 && move.up) {
        lean = Math.trunc(lean / 2); down = step === 2 ? 4 : 5;
      }
      gust = step === 0 ? 1 : step <= 3 ? 5 : 1;
    } else if (move.drift) {
      down = Math.round(move.drift); lean = faces * down;
    } else active = false;
    if (active) hip = Math.sign(lean) * Math.ceil(Math.abs(lean) / 2);

    const airborne = move.leap < 1.2, path = airborne ? move.skill ? BOOST : FLIGHT : ARRIVAL;
    const flight = tick(airborne ? move.leap : move.arrival ?? 9);
    if (flight < path.length) {
      hop = path[flight]!;
      if (!active || airborne) {
        down = flight < 3 ? -1 : 0;
        lean = faces * (airborne ? move.skill ? 2 : -2 : 1); hip = 0;
      }
      gust = flight || !airborne ? 5 : 1;
    } else if (flight < path.length + LAND.length) {
      const at = flight - path.length;
      landed = at / POSES;
      if (!active || (airborne && since >= move.leap)) {
        down = LAND[at]!; lean = at < 2 ? faces : 0; hip = 0;
      }
      if (!at) gust = 4;
    }
    if (move.hurt > .08 && step !== 0) {
      const hard = move.hurt > .48;
      lean = faces * (hard ? -4 : move.hurt > .25 ? -2 : move.hurt > .13 ? 1 : 0);
      hip = hard ? -faces * 2 : 0; down = hard ? 1 : move.hurt > .25 ? 4 : 2;
      gust = hard ? 1 : 3;
    }
    if (move.turning) { lean = hip = 0; down = 3; gust = 1; }
  }
  // A low wind-up already has both hands on the floor.
  if (sprite.wind && (sprite.muzzle?.[1] ?? 0) >= (sprite.belt ?? 0)) down = lean = hip = 0;
  out.down = down * size || 0; out.head = out.down; out.lean = lean * size || 0; out.hip = hip * size || 0;
  out.hop = hop * size; out.landed = landed; out.gust = gust * size;
  return out;
}

// The finer atlas has no grip marks. Cut beside the saw, hammer or prism.
const fineGrips = new Map<PixelSprite, number>();
for (const [name, width] of Object.entries({
  'plain-bram-saw': 42, bram: 48, 'legendary-bram': 51, 'mythic-bram': 51,
  'plain-bram-hammer': 48, 'bram-hammer': 63, 'legendary-bram-hammer': 63,
  'plain-isla-prism': 28, isla: 28, 'legendary-isla': 29, 'mythic-isla': 29,
})) {
  const s = SPRITES[`rusty/${name}@menu`];
  if (s) fineGrips.set(s, width);
}
export function gripWidth(sprite: PixelSprite): number {
  return gripOf(sprite) || fineGrips.get(sprite) || 0;
}

// A few toes extend under the tip. Leave those rows with the planted foot.
function toeRows(sprite: PixelSprite, width: number, size: number): number {
  if (size === 1) {
    if (width === 14) return sprite.box[3] === 77 ? 9 : sprite.box[3] === 76 ? 6 : 5;
    return width === 22 ? 4 : 0;
  }
  if (width === 28) return sprite.box[3] === 133 ? 14 : 5;
  return width === 29 ? 8 : width === 42 ? 10 : 0;
}

function slideOf(sprite: PixelSprite, dy: number, rows: number): number {
  const handle = (sprite.muzzle?.[1] ?? 0) - (sprite.belt ?? 0);
  return Math.max(0, Math.min(handle, dy - rows));
}

/** Where his boots begin. They stay on the ground, and what he sinks is taken out of his shins right above them. */
const bootsOf = (sprite: PixelSprite, size: number) => sprite.box[3]! - 9 * size;

let count = 0;
// A bent knee may need more strips than a straight one. Keep spares across changes in length.
const spares = new WeakMap<Piece[], Piece[]>();
function add(out: Piece[], sheet: string, x: number, y: number, w: number, h: number, dx: number, dy: number): void {
  if (h <= 0) return;
  const p = (out[count++] ??= spares.get(out)?.pop() ?? { sheet, x, y, w, h, dx, dy });
  p.sheet = sheet; p.x = x; p.y = y; p.w = w; p.h = h; p.dx = dx; p.dy = dy;
}

/** Only the legs bend. Rows just above the boots are covered or repeated as he crouches or rises. */
function legs(out: Piece[], sprite: PixelSprite, pose: Pose, size: number, belt: number, left: number, planted: PixelSprite, py: number): void {
  const [bx, by, w, h] = sprite.box as [number, number, number, number], boots = bootsOf(sprite, size);
  const dx = left - sprite.pivot[0]!, dy = -py - pose.hop;
  const foot = boots + Math.min(0, pose.down), end = boots - Math.max(0, pose.down);
  if (planted === sprite) {
    add(out, sprite.sheet, bx + left, by + foot, w - left, h - foot, dx, dy + foot);
  } else {
    const [x, y, width, height] = planted.box as [number, number, number, number];
    const trim = gripOf(planted);
    add(out, planted.sheet, x + trim, y + height - 9, width - trim, 9, trim - planted.pivot[0]!, dy + boots);
    add(out, sprite.sheet, bx + left, by + foot, w - left, boots - foot, dx, dy + foot);
  }
  if (end <= belt) return;
  // Take a deep crouch at both the thigh and ankle, even on narrow legs.
  const tuck = Math.max(0, pose.down - 3 * size), knee = belt + Math.floor((end - belt) / 3);
  const slope = Math.abs(pose.hip) / (end - belt), sign = Math.sign(pose.hip);
  for (let start = belt; start < end;) {
    const x = sign * Math.round(slope * (end - start));
    let next = start + 1;
    while (next < end && (!tuck || next !== knee) && sign * Math.round(slope * (end - next)) === x) next++;
    const row = start < knee ? start : start + tuck;
    add(out, sprite.sheet, bx + left, by + row, w - left, next - start, dx + x, dy + start + pose.down);
    start = next;
  }
}

// Some drawings have an extra row below the pivot. Align the soles before cutting.
function pivotY(sprite: PixelSprite, move: Move): number {
  return move.boots ? sprite.box[3]! : sprite.pivot[1]!;
}

/** The pieces of Rusty for this moment, back to front, facing the way he is drawn. They are written into `out`, which is used again. */
export function pieces(sprite: PixelSprite, move: Move, size = 1, out: Piece[] = [], home?: Pose): Piece[] {
  const pose = home ?? posture(sprite, move, size), { down, lean, hop } = pose, px = sprite.pivot[0]!, py = pivotY(sprite, move), tall = sprite.box[3]!, belt = sprite.belt ?? 0, { scarf } = sprite;
  count = 0;
  if (scarf) {
    const knot = knotOf(sprite, size), tick = move.calm ? 2 : Math.floor(move.time * POSES + 1e-6);
    const wind = move.calm ? 0 : windOf(!!home || move.slump > 0.3, pose.gust / size);
    const f = frameOf(size, scarf.side, wind, tick);
    add(out, SCARF, f.x, f.y, f.w, f.h, knot.x - f.knot - px + lean, knot.y - f.row - py + down - hop);
  }
  if (belt > 0) {
    const [bx, by, w] = sprite.box as [number, number, number];
    const held = gripWidth(sprite);
    // The shorter barrels can end just below the belt. Keep a few rows around the tip.
    const tip = sprite.muzzle?.[1] ?? 0;
    const seam = held || tip < belt ? belt : Math.min(bootsOf(sprite, size) - 9 * size, tip + 4 * size);
    const boots = move.boots;
    const planted = boots && size === 1 && sprite.sheet === boots.sheet && !(sprite.wind && tip >= belt) &&
      (held || tip < bootsOf(sprite, size)) ? boots : sprite;
    legs(out, sprite, pose, size, seam, held, planted, py);
    const trim = gripWidth(planted), toes = toeRows(planted, trim, size);
    if (toes) add(out, planted.sheet, planted.box[0]!, planted.box[1]! + planted.box[3]! - toes, trim, toes,
      -planted.pivot[0]!, tall - toes - py - hop);
    if (held) {
      // As he kneels, let the hand slide down the handle once the head touches the floor.
      const rows = toeRows(sprite, held, size), slide = slideOf(sprite, down - hop, rows);
      add(out, sprite.sheet, bx, by + belt + slide, held, tall - belt - rows - slide, lean - px, belt - py + down - hop);
    }
    const trimTail = trimOf(sprite), left = Math.max(0, trimTail);
    add(out, sprite.sheet, bx + left, by, w - Math.abs(trimTail), seam, lean - px + left, down - py - hop);
  } else add(out, sprite.sheet, sprite.box[0]!, sprite.box[1]!, sprite.box[2]!, tall, -px, -py - hop);
  if (out.length > count) {
    let pool = spares.get(out);
    if (!pool) spares.set(out, pool = []);
    while (out.length > count) pool.push(out.pop()!);
  }
  return out;
}

/** The mouth of his weapon in the same count, for shots and flashes. It is written into `out`. */
export function mouth(sprite: PixelSprite, move: Move, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  const pose = posture(sprite, move), at = sprite.muzzle ?? sprite.pivot;
  // A few older marks lie just beyond the cropped edge of the firing picture.
  const x = Math.max(0, Math.min(sprite.box[2]! - 1, at[0]!)), y = Math.max(0, Math.min(sprite.box[3]! - 1, at[1]!));
  out.x = x + 0.5 - sprite.pivot[0]! + pose.lean;
  const held = gripWidth(sprite), dy = pose.down - pose.hop;
  out.y = y + 0.5 - pivotY(sprite, move) + dy - (x < held ? slideOf(sprite, dy, toeRows(sprite, held, 1)) : 0);
  return out;
}

/** A square of light, smoke or dust, counted from the pivot like the pieces. */
export type Dot = (x: number, y: number, w: number, h: number, tint: number) => void;
const SMOKE = [0xe8e0d2, 0xc9c2ba, 0x9a96a0, 0x6d6a7a], PUFF = [3, 5, 5, 3], DUST = [6, 5, 4, 2];

/** A small round cloud: a square without its corners. */
function cloud(dot: Dot, x: number, y: number, side: number, corner: number, tint: number): void {
  x = Math.floor(x); y = Math.floor(y);
  if (side < 3 * corner) { dot(x, y, side, side, tint); return; }
  dot(x + corner, y, side - 2 * corner, side, tint); dot(x, y + corner, side, side - 2 * corner, tint);
}

/** What comes out behind him: puffs and flames of the rocket on his back, and the dust of a landing. */
export function trail(sprite: PixelSprite, move: Move, size: number, dot: Dot): void {
  if (move.calm || move.slump > 0.05) return;
  const pose = posture(sprite, move, size), frame = Math.floor(move.time * POSES + 1e-6), away = -(sprite.faces ?? -1), s = size;
  if (pose.hop > 0) {
    // Out of the pack, down along his back. Never between his legs.
    const x = away * 14 * s + pose.lean, y = -34 * s - pose.hop, more = (pose.hop > 6 * s ? 4 : 0) * s;
    dot(x - 3 * s, y, 6 * s, 13 * s + more, 0xff7a1e); dot(x - 2 * s, y, 4 * s, 18 * s + more, 0xff7a1e); dot(x - s, y, 2 * s, 22 * s + more, 0xff7a1e);
    dot(x - 2 * s, y, 4 * s, 9 * s + more, 0xffc23e); dot(x - s, y, 2 * s, 14 * s + more, 0xffc23e); dot(x - s, y, 2 * s, 8 * s, 0xfff3b8);
  } else {
    // One puff in every three breaths, blown out and away.
    const at = frame % 54;
    if (at < 8) { const step = at >> 1, side = PUFF[step]! * s; cloud(dot, away * (22 + step * 3) * s - side / 2, -(34 + step * 4) * s - side, side, s, SMOKE[step]!); }
  }
  const step = Math.floor(pose.landed * POSES + 1e-6);
  if (step >= 0 && step < 4) for (let i = 0; i < 6; i++) {
    const side = i < 3 ? -1 : 1, k = i % 3, big = Math.max(1, DUST[step]! - (k === 1 ? 1 : 0)) * s;
    cloud(dot, side * (15 + k * 5 + step * 4) * s - big / 2, -((k === 1 ? 4 : 0) + (k ? step : 0)) * s - big, big, s, SMOKE[Math.min(3, step + (k === 2 ? 1 : 0))]!);
  }
}

/** His lenses light up: twice, just before his skill is ready. */
export function lenses(sprite: PixelSprite, move: Move, size: number, dot: Dot): void {
  const { lens } = sprite;
  if (!lens) return;
  const pose = posture(sprite, move, size), row = lens[1]!, x = lens[0]! - sprite.pivot[0]! + pose.lean, y = row - pivotY(sprite, move) + pose.head - pose.hop;
  for (let i = 0; i < 2; i++) {
    const at = x + (i ? 1 : -5) * size;
    dot(at, y - size, 4 * size, 3 * size, 0x4fe9ff); dot(at + size, y, 2 * size, size, 0xffffff);
  }
}

/** The colours of opal, a band of `BAND` sprite pixels each. They climb over him one band at a time. */
const OPAL = [0xffb8e4, 0xfff0b0, 0xb4ffd6, 0xb0e2ff, 0xd8c2ff], BAND = 5;
export const OPAL_LIGHT = 0.2;
export const opalAt = (y: number, time: number): number => OPAL[(Math.floor(y / BAND) + Math.floor(time * 5)) % OPAL.length]!;
export function opal(top: number, tall: number, time: number, size: number, draw: (y: number, h: number, tint: number) => void): void {
  const band = BAND * size, step = Math.floor(time * 5);
  for (let y = 0; y < tall; y += band) draw(top + y, Math.min(band, tall - y), OPAL[(y / band + step) % OPAL.length]!);
}
