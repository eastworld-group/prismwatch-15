import { duelBody } from './duels';
import { jawBody } from './jaw';
import type Phaser from 'phaser';
import { SPRITES } from '../../art/pixel/manifest';
import type { PixelSprite } from '../../art/pixel/types';
import { FIELD_H, FIELD_W } from '../../contracts/ids';
import { FOES } from '../../data/enemies';
import type { Atlas } from './atlas';
import { clamp, extent, FILL, type Layers, noise, type Painter, type Pic, TINT, WHITE } from './paint';
import { fine, grid, loadSheet, piece, snap, sprite, stamp } from './pixels';
import type { Pose, Rig } from './rig';

/** The coat the common machines wear on this part of the journey. */
export const coatOf = (stage: number): string => stage <= 5 ? 'scrap' : stage <= 15 ? '' : stage <= 25 ? 'sky' : stage <= 40 ? 'space' : 'alien';

/** What falls on the city there: the big missiles take turns between three looks, and the small ones have the last of them, so there are never more than three. */
export interface Looks { readonly missiles: readonly [string, string, string]; readonly stones: readonly string[] }
const MISSILES: Readonly<Record<string, Looks['missiles']>> = {
  scrap: ['warhead', 'rivet-bomb', 'milk-bottle'], '': ['warhead', 'torpedo', 'corkscrew'], sky: ['warhead', 'twin-tube', 'sky-whistle'],
  space: ['warhead', 'moon-shell', 'finned-dart'], alien: ['warhead', 'moon-shell', 'corkscrew'],
};
const CHIPS = ['meteor-small-1', 'meteor-small-2'] as const;
export const looksOf = (stage: number): Looks => ({
  missiles: MISSILES[coatOf(stage)]!, stones: stage <= 35 ? ['meteor-big', 'iron-meteor'] : stage <= 45 ? ['ice-comet'] : ['star-stone'],
});
/** The look of one of them, the same for all its life. A dart with a timer below zero is a piece of a meteor. */
export const fallerOf = (id: string, timer: number, looks: Looks, n: number): string =>
  id === 'meteor' ? looks.stones[n % looks.stones.length]! : id === 'warhead' ? looks.missiles[n % 3]! : timer < 0 ? CHIPS[n % 2]! : `${looks.missiles[2]}-small`;

/** Figures move as they did on sixteen bits: whole sprite pixels, in steps, so many a second. */
export const BEAT = 12;
/** The time of the last step. The hair more keeps a step that rounding would miss. */
export const ticked = (t: number): number => Math.floor(t * BEAT + 1e-6) / BEAT;

/** Which of its two pictures a machine shows: about six changes a second, each machine from a moment of its own. */
export const machinePicture = (t: number, id: number, still: boolean): 0 | 1 => still ? 0 : (Math.floor(t * 6 + noise(id) * 2) & 1) as 0 | 1;

export type BossPicture = 'stand' | 'move' | 'strike';
export interface BossMood {
  /** Real seconds. */
  t: number; heavy: boolean; second: boolean; warned: boolean;
  /** A mark still waits for the finger. It was placed on the standing picture. */
  waits: boolean;
  strikes: boolean; stun: number;
  /** Reduced motion. */
  still: boolean;
}
/** Which picture a boss shows. Heavy ones hold each longer, all of them are quicker when hurt or about to strike. */
export function bossPicture(m: BossMood): BossPicture {
  if (m.strikes) return 'strike';
  if (m.still || m.waits || m.stun > 0.5) return 'stand';
  // Shorter than this nobody can read it.
  const hold = Math.max(0.2, (m.heavy ? 0.5 : 0.25) * (m.second ? 0.7 : 1) * (m.warned ? 0.7 : 1));
  return Math.floor(m.t / hold + 1e-6) & 1 ? 'move' : 'stand';
}

const cut = (s: PixelSprite, flip = false): Pic => piece(s.sheet, s.box[0]!, s.box[1]!, s.box[2]!, s.box[3]!, flip);
/** The same picture upside down. */
const tipped = new Map<Pic, Pic>();
function upended(pic: Pic): Pic {
  let to = tipped.get(pic);
  if (!to) tipped.set(pic, to = { ...pic, uv: { ...pic.uv, v0: pic.uv.v1, v1: pic.uv.v0 } });
  return to;
}

/** One machine in its coat: a picture, or one for every slant when it flies nose first. */
export interface Machine { readonly slants: readonly Pic[]; readonly mirrored: readonly Pic[]; readonly w: number; readonly h: number; readonly move?: Move; /** Its second picture, and how far the middle of that lies from the middle of the first, in sprite pixels. */ readonly moved: Pic | null; readonly ox: number; readonly oy: number }
/** What turns or flaps on a machine: `spin` mirrors the rows above `at` like a propeller, `flap` lifts its sides. `at` is a share of its height. */
interface Move { readonly kind: 'spin' | 'flap'; readonly at: number }
const MOVES: Readonly<Record<string, Move>> = {
  scout: { kind: 'spin', at: 0.22 }, swarmer: { kind: 'flap', at: 1 }, weaver: { kind: 'flap', at: 1 }, courier: { kind: 'flap', at: 1 },
};
const machines = new Map<string, Machine | null>();

/** The picture of a machine, or null while there is none: then the older drawing is used. */
export function machineOf(id: string, coat: string, elite: boolean): Machine | null {
  const key = `${id} ${coat} ${elite}`, known = machines.get(key);
  if (known !== undefined) return known;
  const at = [`machine/${id}@${coat}`, `machine/${id}`].map((n) => n + (elite ? '!' : '')).find((n) => SPRITES[n]);
  if (at && !sprite(at)) return null;
  const all = at ? [0, 15, 30, 45].map((turn) => sprite(turn ? `${at}#${turn}` : at)).filter((s) => s !== null) : [], first = all[0], second = at ? sprite(`${at}+`) : null;
  // Both stand on the same point.
  const off = (i: 0 | 1) => first && second ? (second.box[i + 2]! - first.box[i + 2]!) / 2 + first.pivot[i]! - second.pivot[i]! : 0;
  const machine = first ? { slants: all.map((s) => cut(s)), mirrored: all.map((s) => cut(s, true)), w: first.box[2]!, h: first.box[3]!, move: MOVES[id], moved: second && cut(second), ox: off(0), oy: off(1) } : null;
  machines.set(key, machine);
  return machine;
}
/** The picture for the way it leans. `turn` is in radians, clockwise. What is thrown up stands on its head. */
export function slanted(m: Machine, turn: number): Pic {
  const up = Math.abs(turn) > Math.PI / 2, n = Math.min(m.slants.length - 1, Math.round((up ? Math.PI - Math.abs(turn) : Math.abs(turn)) / (Math.PI / 12)));
  const pic = (turn > 0 ? m.mirrored : m.slants)[n]!;
  return up ? upended(pic) : pic;
}

const EGGS = ['nest-egg', 'nest-egg-mid', 'nest-egg-small'] as const;
/** Three machines change their picture while they live: by the shells an egg has lost, by the meals a picker had, and by what is in front of a link. */
export const pictureOf = (id: string, timer: number, link: number): string =>
  id === 'nest-egg' ? EGGS[timer] ?? id : id === 'ragpicker' && timer * 2 > FOES.ragpicker.most ? 'ragpicker-full' : id === 'crawler' && !link ? 'crawler-head' : id;

const BUBBLES = [['bubble-small', false], ['bubble', false], ['bubble-big', false], ['bubble-small', true], ['bubble', true], ['bubble-big', true]] as const;
/** The drawn bubble that fits best round something this large, in field units from its middle. Null while there is none. */
export function bubbleOf(radius: number): Machine | null {
  let best: Machine | null = null, off = Infinity;
  for (const [name, big] of BUBBLES) {
    const m = machineOf(name, '', big), d = m ? Math.abs(m.w * grid.unit / 2 - radius) : Infinity;
    if (d < off) { best = m; off = d; }
  }
  return best;
}
/** The pieces of a body, cut once for every picture. */
const cuts = new WeakMap<Pic, (Pic | undefined)[]>();
function cutOf(pic: Pic, slot: number, px: number, py: number, w: number, h: number, flip: boolean): Pic {
  let all = cuts.get(pic);
  if (!all) cuts.set(pic, all = []);
  const { u0, v0, u1, v1 } = pic.uv, a = u0 + ((u1 - u0) * px) / pic.w, b = u0 + ((u1 - u0) * (px + w)) / pic.w;
  return all[slot] ??= { uv: { u0: flip ? b : a, u1: flip ? a : b, v0: v0 + ((v1 - v0) * py) / pic.h, v1: v0 + ((v1 - v0) * (py + h)) / pic.h }, w, h, sheet: pic.sheet };
}
/** The body in its pieces: a propeller that flips over, wings that beat, and a slight lean when it slides sideways. All in whole sprite pixels. */
export function machineBody(on: Painter, m: Machine, pic: Pic, x: number, y: number, step: number, lean: number, tint: number, alpha: number, mode: number): void {
  const { unit } = grid, { move } = m;
  if (!move && !lean) { on.sprite(pic, x, y, unit, unit, 0, tint, alpha, mode); return; }
  const left = x - (pic.w * unit) / 2, top = y - (pic.h * unit) / 2;
  const part = (slot: number, px: number, py: number, w: number, h: number, dx: number, dy: number, flip = false) => {
    on.sprite(cutOf(pic, slot, px, py, w, h, flip), left + (px + dx + w / 2) * unit, top + (py + dy + h / 2) * unit, unit, unit, 0, tint, alpha, mode);
  };
  if (move?.kind === 'flap') {
    // Wings: the outer thirds beat, the body in the middle stays.
    const side = Math.round(pic.w * 0.3), up = [0, -1, -2, -1][step & 3]!;
    part(0, 0, 0, side, pic.h, 0, up); part(1, pic.w - side, 0, side, pic.h, 0, up); part(2, side, 0, pic.w - side * 2, pic.h, 0, 0);
    return;
  }
  const head = move ? Math.round(pic.h * move.at) : 0, mid = head + Math.round((pic.h - head) / 2);
  if (head) {
    // Seen from the side a propeller is wide, then narrow, then wide the other way round.
    if (step & 1) { const w = Math.round(pic.w * 0.5), from = (pic.w - w) >> 1; part(0, from, 0, w, head, 0, 0); } else { const back = (step & 2) > 0; part(back ? 1 : 2, 0, 0, pic.w, head, 0, 0, back); }
  }
  part(3, 0, head, pic.w, mid - head, lean, 0); part(4, 0, mid, pic.w, pic.h - mid, 0, 0);
}
const AROUND = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
/** A hard line round a sprite, one sprite pixel wide. */
export function outline(on: Painter, pic: Pic, x: number, y: number, tint: number, alpha: number): void {
  const { unit } = grid;
  for (const [dx, dy] of AROUND) on.sprite(pic, x + dx * unit, y + dy * unit, unit, unit, 0, tint, alpha, FILL);
}
/** Holes and scorches on a machine that has lost health: dark sprite pixels at fixed places. */
export function scorch(on: Painter, atlas: Atlas, x: number, y: number, w: number, h: number, id: number, count: number): void {
  const { unit } = grid, k = unit / atlas.solid.w;
  for (let i = 0; i < count; i++) {
    const px = Math.round((noise(id * 7 + i) - 0.5) * w * 0.5), py = Math.round((noise(id * 11 + i) - 0.5) * h * 0.4);
    on.sprite(atlas.solid, x + px * unit, y + py * unit, 3 * k, 2 * k, 0, 0x17121c, 0.9);
    on.sprite(atlas.solid, x + (px + 1) * unit, y + (py + 1) * unit, 2 * k, 2 * k, 0, 0x17121c, 0.9);
  }
}

/** The sprite of a boss for its size, or undefined when none was drawn. */
const MARK: Readonly<Record<BossPicture, string>> = { stand: '', move: '+', strike: '!' };
const nameOf = (id: string, small: boolean, picture: BossPicture = 'stand') => [`boss/${id}${MARK[picture]}${small ? '@small' : ''}`].concat(small ? `boss/${id}@small` : [], `boss/${id}`).find((n) => SPRITES[n]);

export async function loadBossSheets(scene: Phaser.Scene, ids: readonly string[]): Promise<void> {
  await Promise.all([...new Set(ids.flatMap((id) => (['stand', 'move', 'strike'] as const).flatMap((picture) => [nameOf(id, false, picture), nameOf(id, true, picture)])).flatMap((n) => n ? [SPRITES[n]!.sheet] : []))].map((s) => loadSheet(scene, s)));
}

/** Pieces a boss breaks into, in sprite pixels. */
const CHUNK = 13;
/**
 * The body in rows, from its crown to what hangs under it: where each begins, as a share of its height, and how far it goes along.
 * The upper half sways with the head, the middle stays where it is, and what hangs down follows a step later.
 */
const ROWS = [0, 0.2, 0.4, 0.56, 0.72, 0.86] as const, SWAY = [1, 0.67, 0.34, 0, 0, 0] as const, TAIL = [0, 0, 0, 0, 0.5, 1] as const, WAIST = 3;
const shifts = [0, 0, 0, 0, 0, 0], ends = [0, 0, 0, 0, 0, 0, 0];
/** Draws a boss as one sprite in one of its pictures. False when it has none, so that the older drawing is used. */
export function paintPixelBoss(id: string, r: Rig, p: Pose, calm: boolean, picture: BossPicture = 'stand'): boolean {
  const small = r.scale < 0.8, name = nameOf(id, small, picture), stands = nameOf(id, small), first = stands ? sprite(stands) : null, s = (name && sprite(name)) ?? first;
  if (!s) return false;
  const { bodies, foeLight } = r.layers, { solid, glow } = r.atlas, { unit } = grid;
  const [bx, by, w, h] = s.box as [number, number, number, number], [px, py] = s.pivot as [number, number];
  const flip = p.turn < 0, left = snap(r.x) - (flip ? w - px : px) * unit, top = snap(r.y) - py * unit;
  if (r.apart > 0) { shatter(r, s, left, top, flip); return true; }
  if (p.jaw && first) { (id === 'rivetmaw' ? jawBody : duelBody)(r, first, p.jaw, calm); return true; }
  // It lives in whole pixels and in steps: it breathes, rears up while it threatens and drops when it strikes.
  const t = ticked(p.beat), pace = (p.heavy ? 1.7 : 2.3) * (p.second > 0.5 ? 1.4 : 1), sway = calm ? 0 : small ? 2 : 3;
  const breath = calm ? 0 : Math.round((small ? 1 : 2) * (1 + Math.sin(t * pace))), rear = Math.round(p.wind * (small ? 2 : 4)), lunge = Math.round(p.strike * 3) * (small ? 1 : 3) - Math.round(p.sunk * 2);
  const up = breath + rear, y = top + lunge * unit, swing = Math.sin(t * pace * 0.6) * sway + p.lean, trail = Math.sin(t * pace * 0.6 - 0.7) * Math.min(2, sway);
  // Every picture is divided at the places of the standing one, so that nothing moves when they change.
  const body = first ?? s, rise = py - body.pivot[1]!;
  for (let i = 0; i < 6; i++) { shifts[i] = Math.round(swing * SWAY[i]! + trail * TAIL[i]!); ends[i] = i ? clamp(Math.round(body.box[3]! * ROWS[i]!) + rise, 0, h) : 0; }
  ends[6] = h;
  const waist = ends[WAIST]!;
  const part = (from: number, tall: number, dx: number, dy: number, tint: number, alpha: number, mode: number) => stamp(bodies, piece(s.sheet, bx, by + from, w, tall, flip), left + dx * unit, y + dy * unit, tint, alpha, mode);
  const whole = (tint: number, alpha: number, mode: number) => {
    const rows = (i: number, lifted: number) => { const from = ends[i]!, tall = ends[i + 1]! - from; if (tall > 0) part(from, tall, shifts[i]!, from - lifted, tint, alpha, mode); };
    for (let i = 5; i >= WAIST; i--) rows(i, 0);
    // The gap under the lifted half is filled with rows of its own.
    if (up > 0) part(waist - up, up, shifts[WAIST - 1]!, waist - up, tint, alpha, mode);
    for (let i = WAIST - 1; i >= 0; i--) rows(i, up);
  };
  whole(r.shade, 1, TINT);
  const shiftAt = (row: number) => { let i = 5; while (i > 0 && row < ends[i]!) i--; return shifts[i]!; };
  const spot = (x: number, yy: number, wide: number, tall: number, tint: number, alpha: number, on: Painter = bodies) => {
    const sx = flip ? w - x - wide : x;
    on.sprite(solid, left + (sx + shiftAt(yy) + wide / 2) * unit, y + (yy - (yy < waist ? up : 0) + tall / 2) * unit, (wide * unit) / solid.w, (tall * unit) / solid.h, 0, tint, alpha);
  };
  const worn = Math.max(p.second > 0.5 ? 1 : 0, clamp((0.62 - p.health) * 3, 0, 1)), marked = s.soot ? s : body, spots = marked.soot ?? [], mx = marked === s ? 0 : px - body.pivot[0]!, my = marked === s ? 0 : rise;
  for (let i = 0; i < Math.round(spots.length * worn); i++) {
    const [sx, sy, wide, tall] = spots[i] as [number, number, number, number], x = sx + mx, yy = sy + my;
    spot(x, yy, wide, tall, 0x17121c, 0.82); spot(x + 1, yy + tall, Math.max(1, wide - 2), 1, 0x17121c, 0.82);
    // Some of them still burn inside.
    if (i % 3 === 0) spot(x + (wide >> 1), yy, 1, 1, Math.sin(p.t * 9 + i * 2) > 0 ? 0xff8a3a : 0xc0401e, 1);
  }
  if (r.flash > 0.02 || r.heat > 0.02) whole(r.heat > 0.1 ? 0xffe2b8 : WHITE, Math.max(r.flash * 0.6, r.heat), FILL);
  const lamp = marked.lamp;
  if (lamp && p.stun < 0.5) {
    const lx = lamp[0]! + mx, ly = lamp[1]! + my, flicker = worn > 0.5 && Math.sin(p.t * 23) + Math.sin(p.t * 7.3) > 1.1, on = flicker ? 0 : clamp(0.16 + p.wind * 1.1 + p.strike, 0, 1);
    const cx = left + ((flip ? w - lx : lx) + shiftAt(ly) + 0.5) * unit, cy = y + (ly - (ly < waist ? up : 0) + 0.5) * unit;
    if (flicker) spot(lx - 2, ly - 2, 5, 5, 0x17121c, 0.7);
    foeLight.sprite(glow, cx, cy, 0.7 + on * (small ? 0.8 : 1.9), 0.7 + on * (small ? 0.8 : 1.9), 0, 0xff7a3a, 0.75 * on);
    if (p.wind > 0.05 && Math.sin(p.t * 20) > -0.3) { spot(lx - 3, ly - 1, 7, 3, 0xfff0c8, p.wind); spot(lx - 1, ly - 3, 3, 7, 0xfff0c8, p.wind); }
  }
  return true;
}

/** Blocks of a burnt hole, in sprite pixels from its middle. */
const HOLE = [[-6, -4, 8, 6], [1, -6, 6, 5], [-3, 1, 9, 5], [-8, 1, 4, 3], [4, -1, 4, 4]] as const;
/** A burnt hole with a few embers, where a part was broken. */
export function soot(on: Painter, solid: Pic, x: number, y: number, time: number, alpha: number): void {
  const { unit } = grid, cx = snap(x), cy = snap(y), cell = (px: number, py: number, w: number, h: number, tint: number, a: number) => on.sprite(solid, cx + (px + w / 2) * unit, cy + (py + h / 2) * unit, (w * unit) / solid.w, (h * unit) / solid.h, 0, tint, a);
  for (const [px, py, w, h] of HOLE) cell(px, py, w, h, 0x120e18, 0.85 * alpha);
  for (let i = 0; i < 3; i++) if (Math.sin(time * 9 + i * 2.4) > -0.2) cell(-4 + i * 4, -2 + (i % 2) * 4, 1, 1, i % 2 ? 0xffb04a : 0xff7a3a, alpha);
}

/** Allow a small margin when culling enemies at the edge of the field. */
const MARGIN = 16;
/** It bursts along its pixel grid: every block flies on its own, tumbling down in whole pixels. */
function shatter(r: Rig, s: PixelSprite, left: number, top: number, flip: boolean): void {
  const { bodies } = r.layers, { unit } = grid, [bx, by, w, h] = s.box as [number, number, number, number], [px, py] = s.pivot as [number, number], t = r.apart;
  const alpha = clamp((1.9 - t) * 1.6, 0, 1);
  if (alpha <= 0) return;
  let n = 0;
  for (let y = 0; y < h; y += CHUNK) for (let x = 0; x < w; x += CHUNK) {
    const i = n++, wide = Math.min(CHUNK, w - x), tall = Math.min(CHUNK, h - y), at = flip ? w - x - wide : x, ox = at + wide / 2 - (flip ? w - px : px), oy = y + tall / 2 - py, d = Math.hypot(ox, oy) || 1;
    const v = 150 + noise(i) * 230, fly = t * v, dx = (ox / d) * fly + (noise(i + 40) - 0.5) * 70 * t, dy = (oy / d) * fly * 0.8 - 90 * t + 420 * t * t;
    const fx = left + at * unit + dx, fy = top + y * unit + dy;
    if (fx > FIELD_W + MARGIN || fx + wide * unit < -MARGIN || fy > FIELD_H + MARGIN || fy + tall * unit < -extent.sky - MARGIN) continue;
    stamp(bodies, piece(s.sheet, bx + x, by + y, wide, tall, flip), fine(fx), fine(fy), t < 0.12 ? 0xffe2b8 : WHITE, alpha, t < 0.12 ? FILL : TINT);
  }
}

/** A hard shadow on the platform under something that stands or hovers low, in rows of whole pixels. */
export function floorShadow(on: Layers['ground'], atlas: Atlas, x: number, y: number, wide: number, tint: number, alpha: number, lean: number): void {
  const { unit } = grid, k = unit / atlas.solid.w, rows = 7;
  for (let i = 0; i < rows; i++) {
    const f = (i + 0.5) / rows * 2 - 1, across = Math.round(wide * Math.sqrt(1 - f * f));
    if (across > 0) on.sprite(atlas.solid, snap(x) + Math.round(lean * (i - 1)) * unit, snap(y) + (i - 3) * unit, across * k, k, 0, tint, alpha);
  }
}
