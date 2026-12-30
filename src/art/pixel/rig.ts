import { gripWidth } from './pose';
import { trimOf } from './scarf';
import type { PixelSprite } from './types';

/**
 * Moves a finished drawing like a figure with joints. A net of small squares lies over it. Head, barrel, chest, knees and cloth
 * each pull at the squares near them, so no drawing is cut apart and every outfit moves, with whatever he wears.
 */
export interface Bend {
  /** As in `Pose`, but gliding. */
  down: number; lean: number; hip: number; hop: number;
  /** The helmet comes after the chest. `nod` in radians. */
  headX: number; headY: number; nod: number;
  /** The barrel runs back along itself by `kick`, and turns after the aim by `swing` radians. */
  kick: number; swing: number;
  /** 0 to 1. */
  breath: number;
  /** How far the coat is blown out, and where its wave is now. */
  sway: number; wave: number;
}
export const STILL: Readonly<Bend> = { down: 0, lean: 0, hip: 0, hop: 0, headX: 0, headY: 0, nod: 0, kick: 0, swing: 0, breath: 0, sway: 0, wave: 0 };

/** What the net can carry before it folds beside the helmet. */
export const MOST = { kick: 3.4, swing: 0.1, head: 1.4, nod: 0.08, sway: 3.2 } as const;

export interface Spot { x: number; y: number }
/** One square of the net: where it is cut, and its four corners in the net. */
export interface Cell { x: number; y: number; w: number; h: number; a: number; b: number; c: number; d: number }

const CELL = 5, BOOTS = 9;
const ease = (from: number, to: number, v: number) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Which side of him is loose cloth: 0 none, 1 behind him, 2 both. */
export function clothOf(look: string): 0 | 1 | 2 {
  const [, kind, set] = /^rusty\/(?:(plain|legendary|mythic)-)?([a-z]+)/.exec(look) ?? [];
  if (kind === 'plain') return 0;
  return set === 'juno' || set === 'nix' ? 1 : set === 'isla' || set === 'rook' || (kind === 'mythic' && set === 'cosmo') ? 2 : 0;
}

export class Rig {
  readonly cells: Cell[] = [];
  /** The corners of the net, counted from the pivot: as drawn, and moved. */
  readonly points: Spot[] = [];
  readonly moved: Spot[] = [];
  /** The first row of his boots. They stay where they are drawn. */
  readonly boots: number;
  /** The angle of the barrel from straight up, positive to the right, or null when nothing here can swing. */
  readonly barrel: number | null = null;
  private readonly belt: number;
  private readonly head: Spot;
  private readonly chest: Spot;
  private readonly along: Spot = { x: 0, y: 0 };
  private readonly reach: number = 0;
  /** What each corner follows, worked out once. */
  private readonly pulls: { leg: number; top: number; head: number; gun: number; cloth: number }[] = [];

  constructor(sprite: PixelSprite, private readonly base: number, cloth: 0 | 1 | 2, loose: boolean) {
    const [, , w, h] = sprite.box as [number, number, number, number], px = sprite.pivot[0]!, belt = sprite.belt || Math.round(h * 0.6);
    const lens = sprite.lens ?? [px, belt - 26], [mx, my] = sprite.muzzle ?? sprite.pivot;
    this.boots = h - BOOTS; this.belt = belt - base;
    this.head = { x: lens[0]! - px, y: lens[1]! - 1 - base };
    this.chest = { x: lens[0]! - px, y: Math.min(belt - 4, lens[1]! + 13) - base };
    const dx = mx! - px - this.chest.x, dy = my! - base - this.chest.y, reach = Math.hypot(dx, dy);
    if (loose && !gripWidth(sprite) && !sprite.wind && my! < belt - 6 && reach > 14) {
      this.reach = reach; this.along = { x: dx / reach, y: dy / reach }; this.barrel = Math.atan2(dx, -dy);
    }
    this.side = cloth === 1 ? -(sprite.faces ?? -1) : 0; this.cloth = cloth > 0;
    // The scrap of the old scarf outside the figure stays out of the net.
    const trim = trimOf(sprite), cuts = (n: number, ...extra: number[]) =>
      [...new Set([...Array.from({ length: Math.ceil(n / CELL) }, (_, i) => i * CELL), n, ...extra])].sort((a, b) => a - b);
    const from = Math.max(0, trim), to = w + Math.min(0, trim), xs = cuts(w, from, to), ys = cuts(this.boots, belt);
    for (const y of ys) for (const x of xs) {
      const p = { x: x - px, y: y - base };
      this.points.push(p); this.moved.push({ ...p }); this.pulls.push(this.pull(p.x, p.y));
    }
    const wide = xs.length;
    for (let j = 0; j + 1 < ys.length; j++) for (let i = 0; i + 1 < wide; i++) {
      const x = xs[i]!, y = ys[j]!, a = j * wide + i;
      if (y < belt && (x < from || x >= to)) continue;
      this.cells.push({ x, y, w: xs[i + 1]! - x, h: ys[j + 1]! - y, a, b: a + wide, c: a + wide + 1, d: a + 1 });
    }
  }
  private readonly side: number;
  private readonly cloth: boolean;

  private pull(x: number, y: number): { leg: number; top: number; head: number; gun: number; cloth: number } {
    const floor = this.boots - this.base, leg = Math.min(1, Math.max(0, (floor - y) / (floor - this.belt)));
    const up = (v: number) => Math.max(0, (this.belt - v) / (this.belt - this.head.y));
    let top = Math.min(1.2, up(y));
    let head = 1 - ease(1, 2, Math.hypot((x - this.head.x) / 10, (y - this.head.y) / 10)), gun = 0;
    if (this.barrel !== null) {
      const dx = x - this.chest.x, dy = y - this.chest.y, t = (dx * this.along.x + dy * this.along.y) / this.reach;
      const off = Math.abs(dx * this.along.y - dy * this.along.x), wide = 6 + 12 * Math.min(1.1, Math.max(0, t));
      // Metal does not bend: the barrel and the helmet each move as one piece, and what lies between them gives way.
      const far = ease(-0.25, 0.05, t) * (1 - ease(this.belt - 5, this.belt + 8, y)), core = far * (1 - ease(3, 11, off));
      head *= 1 - core;
      gun = Math.max(core, far * (1 - ease(wide, wide + 13, off)) * (1 - head));
      top += (up(this.chest.y) - top) * gun;
    }
    const out = this.side ? x * this.side : Math.abs(x);
    const cloth = this.cloth ? ease(6, 22, out) * ease(this.belt - 3, this.belt + 12, y) * (1 - ease(floor - 5, floor, y)) : 0;
    return { leg, top, head, gun, cloth };
  }

  /** Where a point of the drawing is now. Both are counted from the pivot. */
  at(x: number, y: number, bend: Bend, out: Spot = { x: 0, y: 0 }): Spot { return this.move(x, y, this.pull(x, y), bend, out); }

  private move(x: number, y: number, pull: ReturnType<Rig['pull']>, b: Bend, out: Spot): Spot {
    const { leg, top, head, gun, cloth } = pull;
    let dx = b.hip * leg + (b.lean - b.hip) * top, dy = b.down * leg - b.breath * Math.min(1, top);
    // He leans from the hips, so the far end of a long barrel dips with him.
    if (top) dy += (x - this.chest.x) * b.lean * 0.012 * Math.min(1, top * 2);
    if (head) {
      dx += head * (b.headX - b.nod * (y - this.head.y));
      dy += head * (b.headY + b.nod * (x - this.head.x));
    }
    if (gun) {
      const rx = x - this.chest.x, ry = y - this.chest.y, c = Math.cos(b.swing) - 1, s = Math.sin(b.swing);
      dx += gun * (rx * c - ry * s - this.along.x * b.kick);
      dy += gun * (rx * s + ry * c - this.along.y * b.kick);
    }
    if (cloth) {
      const out = Math.sign(x) || 1, wave = Math.sin(b.wave - Math.abs(x) * 0.2 - y * 0.09);
      dx += cloth * (out * b.sway * 0.7 + wave * 0.9);
      dy += cloth * (-b.sway + Math.sin(b.wave * 0.8 - Math.abs(x) * 0.26) * 1.5);
    }
    out.x = x + dx; out.y = y + dy - b.hop;
    return out;
  }

  bend(b: Bend): void {
    for (let i = 0; i < this.points.length; i++) { const p = this.points[i]!; this.move(p.x, p.y, this.pulls[i]!, b, this.moved[i]!); }
  }
}
