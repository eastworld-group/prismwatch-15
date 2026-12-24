import { gripOf } from './looks';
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
/** He stands in twelve poses, three frames each: two breaths, while his weight goes from one leg to the other. */
const HOLD = 3, BREATH = [0, 0, 1, 2, 2, 1], SWAY = [2, 2, 1, 0, -1, -2, -2, -2, -1, 0, 1, 2], HIPS = [1, 1, 1, 0, 0, -1, -1, -1, -1, 0, 0, 1];
/** Now and then he tugs his weapon into place: from pose 18 of every 36. */
const TUG = [-1, -2, -2, 1];
// Pairs of forward lean and knee bend, in held frames. The first frame of a beam is its ignition.
const LASER = [2, 4, 5, 1, 3, 0, 1, 3, 2, 4, 4, 2];
const FIRE = [2, 2, 4, 1, 5, 0, 3, 2, 1, 3, 3, 3];
const ICE = [0, 4, 1, 4, 2, 3, 3, 2, 3, 3, 2, 4];
const THROW = [4, -2, 5, 2, 3, 4, -2, 1, -1, 0];
const HAMMER = [3, -2, 5, 3, 4, 5, 1, 3, -2, 0, 0, 1];
const SOUND = [-3, 4, 1, -2, -2, 3, 1, -1, 0, 1];
const ZAP = [-2, 3, 1, -1, -3, 4, 2, -1, 0, 0];
const HEAVY = [-5, 5, -4, 4, -2, 2, 1, -1, 2, -2, 1, 0, 0, 1];
const SHOT = [-4, 4, -2, 2, 1, -1, 0, 0];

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
    let active = true;
    const { action, beamAge = move.time, released = 9 } = move;
    const step = Math.floor(since * POSES + 1e-6);
    const swing = action === 'throw' || action === 'hammer';
    const sequence = action === 'launcher' ? HEAVY : action === 'lightning' ? ZAP : action === 'sound' ? SOUND :
      action === 'hammer' ? HAMMER : swing ? THROW : SHOT;
    if ((move.charging && since >= 2 / POSES) || (move.ready && !move.beam)) {
      down = 2; lean = faces * (swing ? -2 : 2); gust = 1;
    } else if (move.beam) {
      const brace = action === 'flame' ? FIRE : action === 'ice' ? ICE : LASER;
      const age = Math.floor(beamAge * POSES + 1e-6);
      const index = 2 * (Math.floor((age - 1) / (brace === ICE ? 3 : 2)) % 6);
      lean = faces * (age === 0 ? (move.up ? -2 : -4) : brace[index]!);
      down = age === 0 ? 5 : brace[index + 1]!;
      gust = age === 0 ? 7 : 2 + down;
    } else if (released < 3 / POSES && since >= released) {
      lean = released < 1 / POSES ? faces * 2 : 0;
      down = released < 1 / POSES ? 1 : released < 2 / POSES ? -2 : 0;
      gust = 1;
    } else if (move.rapid && since < 0.32) {
      const drift = Math.round(move.drift ?? 1), kick = frame % 2, side = frame % 4 < 2 ? 1 : -1;
      lean = faces * (swing ? (kick ? 4 : -1) : side - drift - kick);
      down = drift + (kick ? (side > 0 ? 3 : 2) : -1);
      gust = 2 + kick * 4;
    } else if (force > 0 && step * 2 < sequence.length) {
      const power = sequence === HEAVY ? (force >= 1.2 ? 5 : 4) : Math.min(5, 2 + Math.floor(force * 1.6));
      const recoil = (sequence === HEAVY || sequence === SHOT) && step < 2;
      const back = step ? Math.ceil(power / 2) : power;
      lean = faces * (recoil ? -(move.up ? Math.floor(back / 2) : back) : sequence[step * 2]!);
      down = recoil ? (move.up ? back : Math.ceil(back * 0.65)) : sequence[step * 2 + 1]!;
      gust = step === 0 || (sequence === ZAP && step === 2) ? power + 3 : Math.max(0, 5 - step * 2);
    } else if (move.drift) {
      down = Math.round(move.drift); lean = -faces * down;
    } else active = false;
    if (active) hip = Math.sign(lean) * Math.ceil(Math.abs(lean) / 2);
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
  if (sprite.wind && (!move.ready && !move.charging || (sprite.muzzle?.[1] ?? 0) >= (sprite.belt ?? 0))) down = lean = hip = 0;
  // In the lowered hammer drawing the head already rests on the floor.
  if (move.action === 'hammer' && gripOf(sprite) && !hop) down = Math.min(0, down);
  out.down = down * size; out.head = out.down; out.lean = lean * size || 0; out.hip = hip * size; out.hop = hop * size; out.landed = landed; out.gust = gust * size;
  return out;
}

/** Where his boots begin. They stay on the ground, and what he sinks is taken out of his shins right above them. */
const bootsOf = (sprite: PixelSprite, size: number) => sprite.box[3]! - 9 * size;

/** Width of the strips a scarf is waved in, and how many pixels its loose end goes up and down. */
const STRIP = 2, WAVE = 6;
let count = 0;
// A bent knee may need more strips than a straight one. Keep spares across changes in length.
const spares = new WeakMap<Piece[], Piece[]>();
function add(out: Piece[], sheet: string, x: number, y: number, w: number, h: number, dx: number, dy: number): void {
  if (h <= 0) return;
  const p = (out[count++] ??= spares.get(out)?.pop() ?? { sheet, x, y, w, h, dx, dy });
  p.sheet = sheet; p.x = x; p.y = y; p.w = w; p.h = h; p.dx = dx; p.dy = dy;
}

/** Only the legs bend. Rows just above the boots are covered or repeated as he crouches or rises. */
function legs(out: Piece[], sprite: PixelSprite, pose: Pose, size: number, belt: number, left: number, planted: PixelSprite): void {
  const [bx, by, w, h] = sprite.box as [number, number, number, number], boots = bootsOf(sprite, size);
  const dx = left - sprite.pivot[0]!, dy = -sprite.pivot[1]! - pose.hop;
  const foot = boots + Math.min(0, pose.down), end = boots - Math.max(0, pose.down);
  if (planted === sprite) {
    add(out, sprite.sheet, bx + left, by + foot, w - left, h - foot, dx, dy + foot);
  } else {
    const [x, y, width, height] = planted.box as [number, number, number, number];
    add(out, planted.sheet, x, y + height - 9, width, 9, -planted.pivot[0]!, dy + boots);
    add(out, sprite.sheet, bx, by + foot, w, boots - foot, dx, dy + foot);
  }
  const slope = Math.abs(pose.hip) / (end - belt), sign = Math.sign(pose.hip);
  for (let start = belt; start < end;) {
    const x = sign * Math.round(slope * (end - start));
    let next = start + 1;
    while (next < end && sign * Math.round(slope * (end - next)) === x) next++;
    add(out, sprite.sheet, bx + left, by + start, w - left, next - start, dx + x, dy + start + pose.down);
    start = next;
  }
}

/** The pieces of Rusty for this moment, back to front, facing the way he is drawn. They are written into `out`, which is used again. */
export function pieces(sprite: PixelSprite, move: Move, size = 1, out: Piece[] = []): Piece[] {
  const pose = posture(sprite, move, size), { down, lean, hop } = pose, px = sprite.pivot[0]!, py = sprite.pivot[1]!, tall = sprite.box[3]!, belt = sprite.belt ?? 0, { scarf } = sprite;
  count = 0;
  if (scarf) {
    const sx = scarf.box[0]!, sy = scarf.box[1]!, sw = scarf.box[2]!, sh = scarf.box[3]!, ax = scarf.at[0]!, ay = scarf.at[1]!, knot = lean;
    // Loose at its end and tied at the knot, so the wave grows on the way out.
    const wide = STRIP * size, limp = move.slump > 0.3, still = move.calm && !limp, time = Math.floor(move.time * POSES + 1e-6) / POSES;
    for (let at = 0; at < sw; at += wide) {
      const far = (scarf.side < 0 ? sw - at : at) / sw;
      const wave = still ? 0 : limp ? far * far * 20 : (Math.sin(time * 6.2 - far * 3.6) * WAVE - pose.gust / size * 1.4) * far ** 1.3 + hop / size * far * 0.35;
      add(out, scarf.sheet, sx + at, sy, Math.min(wide, sw - at), sh, ax + at - px + knot, ay - py + down - hop + Math.round(wave * size));
    }
  }
  if (belt > 0) {
    const [bx, by, w] = sprite.box as [number, number, number];
    const held = gripOf(sprite);
    // The shorter barrels can end just below the belt. Keep a few rows around the tip.
    const tip = sprite.muzzle?.[1] ?? 0;
    const seam = held || tip < belt || size > 1 ? belt : Math.min(bootsOf(sprite, size) - 9, tip + 4);
    const boots = move.boots;
    legs(out, sprite, pose, size, seam, held, boots && !held && size === 1 && !gripOf(boots) && !sprite.wind &&
      sprite.sheet === boots.sheet && tip < bootsOf(sprite, size) ? boots : sprite);
    // Some saws and hammers reach right down beside his boots.
    if (held) add(out, sprite.sheet, bx, by + belt, held, tall - belt, lean - px, belt - py + down - hop);
    add(out, sprite.sheet, bx, by, w, seam, lean - px, down - py - hop);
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
