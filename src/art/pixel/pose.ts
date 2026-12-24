import { frameOf, knotOf, SCARF, windOf } from './scarf';
import { gripOf } from './looks';
import type { PixelSprite } from './types';

/** One upright piece of a sprite: where it lies on its sheet, and where its top left goes, counted from the pivot. */
export interface Piece { sheet: string; x: number; y: number; w: number; h: number; dx: number; dy: number }

/**
 * Everything Rusty can do. It is animated like a figure of sixteen bits: few clear poses, each held for a moment, one after the
 * other without anything soft between them. Everything moves by whole sprite pixels: he is never turned, stretched or blurred.
 */
export interface Move {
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
/** He stands in twelve poses, three frames each: two breaths, while his weight goes from one leg to the other. */
const HOLD = 3, BREATH = [0, 0, 1, 2, 2, 1], SWAY = [2, 2, 1, 0, -1, -2, -2, -2, -1, 0, 1, 2], HIPS = [1, 1, 1, 0, 0, -1, -1, -1, -1, 0, 0, 1];
/** Now and then he tugs his weapon into place: from pose 18 of every 36. */
const TUG = [-1, -2, -2, 1];
/** One pose at the hit, one half way back, then one at rest. */
const KICK = 1 / POSES;
/** A great shot: twelve steps a second of height, then a crouch. */
const FLIGHT = [5, 9, 10, 8, 4], LANDING = 0.17;
/** Joy: frames of height for one jump, the last ones on the ground. */
const JUMP = [5, 10, 13, 13, 10, 5, 0, 0];

const POSE: Pose = { down: 0, head: 0, lean: 0, hip: 0, hop: 0, landed: 9, gust: 0 };

/** His pose in this moment. `size` 2 is the finer drawing of the menus. Without `out` the answer is the same object every time. */
export function posture(sprite: PixelSprite, move: Move, size = 1, out: Pose = POSE): Pose {
  const faces = sprite.faces ?? -1, frame = Math.floor(move.time * POSES + 1e-6), { since, force } = move;
  let down = 0, lean = 0, hip = 0, hop = 0, landed = 9, gust = 0;
  if (move.slump > 0.05) {
    // Down onto his knees in a few steps.
    const s = move.slump;
    down = s > 0.85 ? 9 : s > 0.6 ? 7 : s > 0.3 ? 4 : 1;
    lean = faces * (s > 0.85 ? 3 : s > 0.3 ? 2 : 1);
    hip = faces * (s > 0.6 ? 1 : 0);
  } else if (move.calm) {
    // Not a pixel of his own.
  } else if (move.cheer > 0.5) {
    const at = frame % (JUMP.length * 2), beat = at % JUMP.length;
    hop = JUMP[beat]!;
    down = hop > 9 ? -2 : hop > 0 ? 0 : 3;
    lean = (at < JUMP.length ? 2 : -2) * (hop > 0 ? 1 : 0);
    if (hop === 0) landed = (beat - 6) / POSES;
  } else {
    const pose = Math.floor(frame / HOLD), at = pose % 12, tug = (pose % 36) - 18;
    down = BREATH[at % 6]!; lean = SWAY[at]!; hip = HIPS[at]!;
    if (tug >= 0 && tug < 4) down = TUG[tug]!;
    if (move.alert) {
      down = Math.sign(down); lean = Math.sign(lean); hip = 0;
    }
    if (move.ready) { down = 1; lean = faces; hip = 0; }
    const step = Math.floor(since / KICK + 1e-6);
    if (move.beam || (move.rapid && since < 0.3) || (force > 0 && step < 3)) {
      const odd = frame % 2;
      if (move.beam) {
        // Braced, with a single pixel of tremble every other pose.
        const tremble = Math.floor(frame / 2) % 2;
        lean = move.up ? 0 : -faces * 2; down = 1 + tremble; gust = 2 + tremble;
      } else if (move.rapid && since < 0.3) {
        lean = move.up || !odd ? 0 : -faces * 2; down = odd ? (move.up ? 2 : 1) : 0; gust = 2 + odd * 2;
      } else {
        const strong = force >= 1.8, power = strong ? 3 : force >= 1.2 ? 2 : 1;
        const back = move.up ? Number(strong) : strong ? 3 : 2;
        const sink = move.up ? power : strong ? 2 : 1;
        lean = -faces * (step === 0 ? back : step === 1 ? Math.round(back / 2) : 0);
        down = step === 0 ? sink : step === 1 ? Math.floor(sink / 2) : 0;
        gust = step === 0 ? power + 2 : step === 1 ? power : 0;
      }
      hip = Math.sign(lean) * Math.round(Math.abs(lean) / 2);
    }
    const flight = Math.floor(move.leap * POSES + 1e-6), over = FLIGHT.length / POSES;
    if (flight < FLIGHT.length) { hop = FLIGHT[flight]!; down = flight < 3 ? -1 : 0; gust = 5; }
    else if (move.leap < over + 1) {
      landed = move.leap - over;
      if (landed < LANDING) { down = 4; lean = hip = 0; }
    }
    if (move.hurt > 0.12) {
      // Thrown back, too far forward again, and caught.
      const hit = move.hurt > 0.5 ? 4 : move.hurt > 0.28 ? -2 : 1;
      lean = -faces * hit; hip = hit > 3 ? -faces * 2 : 0; down = hit > 3 ? 1 : 2; gust = 3;
    }
  }
  // He is drawn coiled for the swing, with his weapon low behind him: that picture holds as it is.
  if (sprite.wind) down = lean = hip = 0;
  out.down = down * size; out.head = out.down; out.lean = lean * size; out.hip = hip * size; out.hop = hop * size; out.landed = landed; out.gust = gust * size;
  return out;
}

/** Where his boots begin. They stay on the ground, and what he sinks is taken out of his shins right above them. */
const bootsOf = (sprite: PixelSprite, size: number) => sprite.box[3]! - 9 * size;

let count = 0;
function add(out: Piece[], sheet: string, x: number, y: number, w: number, h: number, dx: number, dy: number): void {
  if (h <= 0) return;
  const p = (out[count++] ??= { sheet, x, y, w, h, dx, dy });
  p.sheet = sheet; p.x = x; p.y = y; p.w = w; p.h = h; p.dx = dx; p.dy = dy;
}

/** Only the legs bend. Rows just above the boots are covered or repeated as he crouches or rises. */
function legs(out: Piece[], sprite: PixelSprite, pose: Pose, size: number, belt: number, left: number): void {
  const [bx, by, w, h] = sprite.box as [number, number, number, number], boots = bootsOf(sprite, size);
  const dx = left - sprite.pivot[0]!, dy = -sprite.pivot[1]! - pose.hop;
  const foot = boots + Math.min(0, pose.down), end = boots - Math.max(0, pose.down);
  add(out, sprite.sheet, bx + left, by + foot, w - left, h - foot, dx, dy + foot);
  const side = (row: number) => Math.sign(pose.hip) * Math.round(Math.abs(pose.hip) * (end - row) / (end - belt));
  for (let start = belt; start < end;) {
    const x = side(start);
    let next = start + 1;
    while (next < end && side(next) === x) next++;
    add(out, sprite.sheet, bx + left, by + start, w - left, next - start, dx + x, dy + start + pose.down);
    start = next;
  }
}

/** The pieces of Rusty for this moment, back to front, facing the way he is drawn. They are written into `out`, which is used again. */
export function pieces(sprite: PixelSprite, move: Move, size = 1, out: Piece[] = [], home?: Pose): Piece[] {
  const pose = home ?? posture(sprite, move, size), { down, lean, hop } = pose, px = sprite.pivot[0]!, py = sprite.pivot[1]!, tall = sprite.box[3]!, belt = sprite.belt ?? 0, { scarf } = sprite;
  count = 0;
  if (scarf) {
    const knot = knotOf(sprite, size), tick = move.calm ? 2 : Math.floor(move.time * POSES + 1e-6);
    const wind = move.calm ? 0 : windOf(!!home || move.slump > 0.3, pose.gust / size);
    const f = frameOf(size, scarf.side, wind, tick);
    add(out, SCARF, f.x, f.y, f.w, f.h, knot.x - f.knot - px + lean, knot.y - f.row - py + down - hop);
  }
  if (belt > 0) {
    const [bx, by, w] = sprite.box as [number, number, number];
    const held = gripOf(sprite);
    // The shorter barrels can end just below the belt. Keep a few rows around the tip.
    const tip = sprite.muzzle?.[1] ?? 0;
    const seam = held || tip < belt || size > 1 ? belt : Math.min(bootsOf(sprite, size) - 9, tip + 4);
    legs(out, sprite, pose, size, seam, held);
    // Some saws and hammers reach right down beside his boots.
    if (held) add(out, sprite.sheet, bx, by + belt, held, tall - belt, lean - px, belt - py + down - hop);
    add(out, sprite.sheet, bx, by, w, seam, lean - px, down - py - hop);
  } else add(out, sprite.sheet, sprite.box[0]!, sprite.box[1]!, sprite.box[2]!, tall, -px, -py - hop);
  out.length = count;
  return out;
}

/** The mouth of his weapon in the same count, for shots and flashes. It is written into `out`. */
export function mouth(sprite: PixelSprite, move: Move, out: { x: number; y: number } = { x: 0, y: 0 }): { x: number; y: number } {
  const pose = posture(sprite, move), at = sprite.muzzle ?? sprite.pivot;
  // A few older marks lie just beyond the cropped edge of the firing picture.
  const x = Math.max(0, Math.min(sprite.box[2]! - 1, at[0]!)), y = Math.max(0, Math.min(sprite.box[3]! - 1, at[1]!));
  out.x = x + 0.5 - sprite.pivot[0]! + pose.lean;
  out.y = y + 0.5 - sprite.pivot[1]! + pose.down - pose.hop;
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
    // From his back down past his boots, flickering between two lengths.
    const x = away * 3 * s, y = -30 * s - pose.hop, more = (frame % 2) * 4 * s;
    dot(x - 4 * s, y, 8 * s, 22 * s + more, 0xff7a1e); dot(x - 3 * s, y, 6 * s, 28 * s + more, 0xff7a1e); dot(x - s, y, 2 * s, 33 * s + more, 0xff7a1e);
    dot(x - 2 * s, y, 4 * s, 25 * s + more, 0xffc23e); dot(x - s, y, 2 * s, 20 * s, 0xfff3b8);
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
  const pose = posture(sprite, move, size), row = lens[1]!, x = lens[0]! - sprite.pivot[0]! + pose.lean, y = row - sprite.pivot[1]! + pose.head - pose.hop;
  for (let i = 0; i < 2; i++) {
    const at = x + (i ? 1 : -5) * size;
    dot(at, y - size, 4 * size, 3 * size, 0x4fe9ff); dot(at + size, y, 2 * size, size, 0xffffff);
  }
}

/** The colours of opal, a band of `BAND` sprite pixels each. They climb over him one band at a time. */
const OPAL = [0xffb8e4, 0xfff0b0, 0xb4ffd6, 0xb0e2ff, 0xd8c2ff], BAND = 5;
export const OPAL_LIGHT = 0.2;
export function opal(top: number, tall: number, time: number, size: number, draw: (y: number, h: number, tint: number) => void): void {
  const band = BAND * size, step = Math.floor(time * 5);
  for (let y = 0; y < tall; y += band) draw(top + y, Math.min(band, tall - y), OPAL[(y / band + step) % OPAL.length]!);
}
