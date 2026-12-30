import type { ItemTier } from '../../contracts';
import type { WeaponId } from '../../contracts/ids';
import type { Atlas } from './atlas';
import { clamp, type Layers, noise, type Painter, WHITE } from './paint';

/**
 * How the shot of the main weapon changes with its tier. D to B stay plain and only grow. From A on every tier has a look of its own:
 * A gets a sharp shape, S moves and changes colour, SS changes again and gets a white twin, SSS turns to gold. Then every family goes its own way: fire becomes
 * dark and molten at Legendary and a blue flame at Mythic, ice turns black and then to northern lights. Seen at every speed: people play at ×4.
 */
export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const stageOf = (tier: ItemTier | 0 | undefined): Stage => !tier || tier < 4 ? 0 : (tier - 3) as Stage;

/** Things that would get huge are drawn smaller than they reach: big pictures hide the machines and make phones slow. */
export const tamed = (across: number, from: number): number => across <= from ? across : from + (across - from) * 0.22;

export const GOLDEN = 0xffb022, PALE = 0xfff0b8, NIGHT = 0x120608;
export interface Palette { /** S, then SS: its own colour gets deeper. */ readonly rise: readonly [number, number]; /** Legendary: its light, and the brighter second one. */ readonly dark: readonly [number, number]; /** Mythic: the colours it drifts through. */ readonly drift: readonly [number, number, number, number, number] }
const OPAL: Palette = { rise: [0x36c8ff, 0x4f7dff], dark: [GOLDEN, PALE], drift: [0xff7ad9, 0xffc65a, 0x7dffd0, 0x7db4ff, 0xc08aff] };
const EMBER: Palette = { rise: [0xff6a1f, 0xff3b2a], dark: [0xff3d12, 0xff9a2e], drift: [0x2f8bff, 0x35c6ff, 0x8fe6ff, 0x5a74ff, 0x8f62ff] };
const POLAR: Palette = { rise: [0x2f9dff, 0x36e0ff], dark: [0x7a5cff, 0xc3b4ff], drift: [0x62ffbf, 0x4fdcff, 0x8c8cff, 0xe48cff, 0x4fe6d8] };
const PALETTES: Partial<Record<WeaponId, Palette>> = {
  'siege-rocket': EMBER, 'scorch-jet': EMBER, 'cryo-beam': POLAR,
  'lance-laser': { ...OPAL, rise: [0xff3d8a, 0xff6a1f], dark: [0xff2438, GOLDEN] },
  'gravity-charge': { rise: [0xd05cff, 0x4f7bff], dark: [0xff4a1f, 0xffc070], drift: [0xff6ad0, 0x9a6bff, 0x4fb4ff, 0xff9a5a, 0xc86bff] },
  'seeker-missiles': { rise: [0x35e0c8, 0x3fa8ff], dark: [0xff5a1f, GOLDEN], drift: [0xff5ad0, 0xa06bff, 0x3fc0ff, 0xff8ad8, 0x7a7bff] },
  'buzz-blade': { ...OPAL, rise: [0x2f8dff, 0x8a6bff], dark: [0xff2f45, GOLDEN] },
  'sonic-horn': { ...OPAL, rise: [0x35e6d0, 0xb06bff] },
  'arc-coil': { rise: [0x3f8cff, 0xa95cff], dark: [0xff2a3c, 0xffb46a], drift: [0x5dffb0, 0xa8ffd0, 0xff8fd8, 0xff5fc0, 0xc79bff] },
};
export const paletteOf = (id: WeaponId | undefined): Palette => (id && PALETTES[id]) || OPAL;
/** The colours of Mythic light. They drift slowly, a whole round takes five seconds, so nothing flickers. */
export function drift(at: number, { drift: c }: Palette = OPAL): number {
  const v = ((at % 5) + 5) % 5, i = Math.floor(v), f = v - i, a = c[i]!, b = c[(i + 1) % 5]!;
  const mix = (s: number) => Math.round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * f) << s;
  return mix(16) | mix(8) | mix(0);
}

/** Halfway to white: for pictures that are tinted and must keep their light. */
export const pale = (c: number): number => ((c >> 1) & 0x7f7f7f) + 0x808080;

export type Flying = 'rocket' | 'missile' | 'blade' | 'rock' | 'hole' | 'planet' | 'wave' | 'dart';

const sides = [-1, 1] as const;

export class Dress {
  palette: Palette = OPAL;
  private gold = GOLDEN;
  private shine = PALE;
  constructor(private readonly l: Layers, private readonly a: Atlas) {}

  /** SSS is gold for everyone. Legendary has the dark light of its family. */
  wear(stage: Stage, palette: Palette): void {
    this.palette = palette;
    [this.gold, this.shine] = stage === 5 ? palette.dark : stage === 6 ? [palette.drift[1], palette.drift[2]] : [GOLDEN, PALE];
  }

  /** `size`: how far the thing itself reaches from its middle. `own`: its colour. `light`: 0 to 1. */
  flying(kind: Flying, stage: Stage, x: number, y: number, turn: number, age: number, id: number, size: number, own: number, clock: number, light: number, calm: boolean): void {
    if (!stage) return;
    const t = calm ? 0.3 : age, hue = stage === 6 ? drift(clock + id * 0.4, this.palette) : stage >= 4 ? this.gold : own;
    if (kind === 'blade') this.blade(stage, x, y, t, id, size, own, hue, clock, light);
    else if (kind === 'rock') this.rock(stage, x, y, turn, t, id, size, hue, clock, light);
    else if (kind === 'hole') this.hole(stage, x, y, t, id, size, hue, clock, light);
    else if (kind === 'planet') this.planet(stage, x, y, turn, t, id, size, own, hue, clock, light);
    else if (kind === 'wave') this.wave(stage, x, y, turn, t, size, hue, clock, light);
    else this.arrow(stage, x, y, turn, t, id, kind === 'rocket' ? 1.95 : kind === 'missile' ? 0.95 : 0.9, own, hue, clock, light);
  }

  /** Arrowheads of light that race along a beam. Legendary beams have a dark heart, Mythic ones carry stars. */
  along(stage: Stage, x0: number, y0: number, x1: number, y1: number, width: number, clock: number, own: number, light: number, dark: boolean, racing = true): void {
    if (!stage) return;
    const { fx, bodies } = this.l, { soft, star } = this.a, dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
    if (d < 40) return;
    const ux = dx / d, uy = dy / d, n = stage < 3 ? 2 : stage < 5 ? 3 : 4, wing = width * 0.8 + 7, back = wing * 1.5;
    if (dark && stage === 5) bodies.line(soft, x0 + ux * 14, y0 + uy * 14, x1, y1, width * 0.4, width * 0.75, NIGHT, 0.9 * light, 0.9 * light);
    if (racing) for (let i = 0; i < n; i++) {
      const f = (clock * 1.35 + i / n) % 1, at = f * d, x = x0 + ux * at, y = y0 + uy * at, a = light * Math.min(1, f * 6, (1 - f) * 5);
      const tint = stage === 6 ? drift(clock + i * 1.3, this.palette) : stage >= 4 ? (i % 2 ? this.shine : this.gold) : own;
      for (const side of sides) {
        fx.line(soft, x, y, x - ux * back - uy * wing * side, y - uy * back + ux * wing * side, 7, 1, tint, a, 0);
        if (stage === 5) fx.line(soft, x + ux * 16, y + uy * 16, x - ux * back * 0.5 - uy * wing * 1.5 * side, y - uy * back * 0.5 + ux * wing * 1.5 * side, 4, 0, this.shine, a, 0);
      }
      if (stage === 6) fx.sprite(star, x + ux * 6, y + uy * 6, 0.8, 0.8, clock * 4 + i, WHITE, a);
    }
  }

  /** Two or three strands wind behind it and open like the wake of a ship. */
  private helix(on: Painter, strands: number, x: number, y: number, turn: number, t: number, long: number, wide: number, width: number, tint: (k: number) => number, light: number): void {
    const s = Math.sin(turn), c = -Math.cos(turn);
    for (let k = 0; k < strands; k++) {
      let px = x, py = y, pa = light;
      for (let i = 1; i <= 8; i++) {
        const f = i / 8, off = Math.sin(f * 7.5 - t * 15 + k * 6.283 / strands) * wide * Math.min(1, f * 2.2), nx = x - s * long * f - c * off, ny = y - c * long * f + s * off, a = light * (1 - f);
        on.line(this.a.soft, px, py, nx, ny, width * (1.1 - f * 0.6), width * (1 - f * 0.7), tint(k), pa, a);
        px = nx; py = ny; pa = a;
      }
    }
  }

  /** A swept pair of wings: from the nose back to both sides, thin and sharp. */
  private wings(on: Painter, x: number, y: number, turn: number, back: number, side: number, width: number, tint: number, light: number): void {
    const s = Math.sin(turn), c = -Math.cos(turn);
    for (const k of sides) on.line(this.a.soft, x + s * 9, y + c * 9, x - s * back - c * side * k, y - c * back + s * side * k, width, 0, tint, light, 0);
  }

  /** Part of a circle that thins out to its tail. */
  private arc(on: Painter, x: number, y: number, r: number, from: number, sweep: number, width: number, tint: number, light: number, flat = 1): void {
    let px = x + Math.cos(from) * r, py = y + Math.sin(from) * r * flat;
    for (let i = 1; i <= 6; i++) {
      const f = i / 6, at = from - sweep * f, nx = x + Math.cos(at) * r, ny = y + Math.sin(at) * r * flat;
      on.line(this.a.soft, px, py, nx, ny, width * (1 - (f - 1 / 6)), width * (1 - f), tint, light * (1.17 - f), light * (1 - f));
      px = nx; py = ny;
    }
  }

  private arrow(stage: Stage, x: number, y: number, turn: number, t: number, id: number, k: number, own: number, hue: number, clock: number, light: number): void {
    const { fx, trails, bodies } = this.l, { soft, star, glow } = this.a, s = Math.sin(turn), c = -Math.cos(turn);
    if (stage < 4) {
      this.wings(fx, x, y, turn, 34 * k, 14 * k, 6 * k, own, 0.9 * light);
      if (stage === 3) this.wings(fx, x - s * 13 * k, y - c * 13 * k, turn, 32 * k, 17 * k, 5 * k, WHITE, 0.8 * light);
      if (stage > 1) this.helix(trails, stage - 1, x - s * 12 * k, y - c * 12 * k, turn, t, 78 * k, 9 * k, 6 * k, n => n ? WHITE : own, 0.85 * light);
      return;
    }
    const tint = (n: number) => stage === 6 ? drift(clock + n * 1.67 + id * 0.4, this.palette) : n === 2 ? own : n ? this.shine : this.gold;
    this.helix(trails, stage === 4 ? 2 : 3, x - s * 12 * k, y - c * 12 * k, turn, t, (stage === 6 ? 118 : 96) * k, 12 * k, 7 * k, tint, 0.95 * light);
    trails.line(soft, x - s * 62 * k, y - c * 62 * k, x, y, 0, 15 * k, hue, 0, light);
    this.wings(fx, x, y, turn, 38 * k, 17 * k, 7 * k, hue, light);
    fx.sprite(glow, x + s * 8 * k, y + c * 8 * k, 0.3 * k, 0.3 * k, 0, this.shine, 0.8 * light);
    if (stage === 5) {
      // A second pair, swept the sharper way, and a dark heart between them.
      this.wings(fx, x - s * 14 * k, y - c * 14 * k, turn, 44 * k, 27 * k, 5 * k, this.shine, 0.95 * light);
      bodies.line(soft, x - s * 42 * k, y - c * 42 * k, x + s * 4, y + c * 4, 0, 8 * k, NIGHT, 0, 0.85 * light);
    }
    if (stage === 6) for (let i = 0; i < 3; i++) {
      const at = t * 6 + i * 2.094, out = 17 * k;
      fx.sprite(star, x + Math.cos(at) * out - s * 8, y + Math.sin(at) * out * 0.6 - c * 8, 0.5 * k, 0.5 * k, at, drift(clock + i * 1.6, this.palette), light);
    }
  }

  private blade(stage: Stage, x: number, y: number, t: number, id: number, size: number, own: number, hue: number, clock: number, light: number): void {
    const { fx } = this.l, { star, flare } = this.a, spin = t * 7 + id, many = stage < 4 ? stage : stage === 6 ? 5 : 3;
    // Swooshes that chase round its edge. Each better blade cuts more of them into the air.
    for (let i = 0; i < many; i++) this.arc(fx, x, y, size * 1.12, spin + i * 6.283 / many, stage === 6 ? 1.15 : 1.7, 9, stage === 6 ? drift(clock + i, this.palette) : i % 2 && stage === 3 ? WHITE : stage < 4 ? own : hue, 0.95 * light);
    if (stage < 4) return;
    this.arc(fx, x, y, size * 0.74, -spin * 0.8, 2.4, 6, stage === 6 ? drift(clock + 2.5, this.palette) : this.shine, 0.8 * light);
    if (stage === 5) {
      for (let i = 0; i < 6; i++) { const at = -spin * 0.5 + i * 1.0472; fx.line(this.a.soft, x + Math.cos(at) * size * 0.5, y + Math.sin(at) * size * 0.5, x + Math.cos(at + 0.12) * size * 1.42, y + Math.sin(at + 0.12) * size * 1.42, 7, 0, i % 2 ? this.shine : this.gold, 0.95 * light, 0); }
    }
    if (stage === 6) for (let i = 0; i < 3; i++) { const at = -spin * 0.7 + i * 2.094; fx.sprite(star, x + Math.cos(at) * size * 1.35, y + Math.sin(at) * size * 1.35, 0.7, 0.7, at, WHITE, light); }
    else fx.sprite(flare, x, y, size / 70, size / 70, spin * 0.3, this.shine, 0.5 * light);
  }

  private rock(stage: Stage, x: number, y: number, turn: number, t: number, id: number, size: number, hue: number, clock: number, light: number): void {
    const { fx, trails, bodies, shots } = this.l, { shard, soft, disc } = this.a, front = turn - Math.PI / 2, hot = stage < 4 ? 0xffb050 : hue;
    // The air glows in front of it, like a stone that falls from the sky.
    for (const side of sides) {
      const from = front - side * 0.05;
      if (side > 0) this.arc(fx, x, y, size * 0.94, from, 1.35, 8, hot, 0.95 * light);
      else { let px = x + Math.cos(from) * size * 0.94, py = y + Math.sin(from) * size * 0.94; for (let i = 1; i <= 6; i++) { const f = i / 6, at = from + 1.35 * f, nx = x + Math.cos(at) * size * 0.94, ny = y + Math.sin(at) * size * 0.94; fx.line(soft, px, py, nx, ny, 8 * (1.17 - f), 8 * (1 - f), hot, light * (1.1 - f), light * (1 - f)); px = nx; py = ny; } }
    }
    // Splinters fly with it and tumble.
    const n = stage < 4 ? stage : stage === 6 ? 5 : 3;
    for (let i = 0; i < n; i++) {
      const at = t * (stage === 6 ? 3.4 : 2.2) + i * 6.283 / n + id, r = size * (1.16 + 0.1 * noise(id + i)), px = x + Math.cos(at) * r, py = y + Math.sin(at) * r * 0.8;
      shots.sprite(shard, px, py, 0.85, 1.05, at * 2, 0x5a3324, 1); fx.sprite(shard, px, py, 0.6, 0.8, at * 2, stage === 6 ? drift(clock + i, this.palette) : hot, 0.85 * light);
    }
    if (stage > 1) this.helix(trails, 2, x, y, turn, t, size * 3.1, size * 0.5, stage < 4 ? 7 : 9, k => stage === 6 ? drift(clock + k * 2, this.palette) : stage < 4 ? (k && stage === 3 ? WHITE : hot) : k ? this.shine : this.gold, 0.9 * light);
    if (stage < 5) return;
    // Black stone that is about to burst: the light inside comes out through its cracks, and beats slowly.
    bodies.sprite(disc, x, y, size * 0.6 / 74, size * 0.6 / 74, 0, NIGHT, (stage === 5 ? 0.8 : 0.55) * light);
    const beat = 0.75 + 0.25 * Math.sin(clock * 4 + id);
    for (let i = 0; i < 6; i++) {
      const at = id * 1.7 + t * 1.6 + i * 1.0472, bend = at + (i % 2 ? 0.45 : -0.4), mid = size * 0.34, end = size * (0.62 + 0.1 * (i % 3)), mx = x + Math.cos(at) * mid, my = y + Math.sin(at) * mid;
      bodies.line(soft, x, y, mx, my, 6, 5, i % 2 ? this.shine : hot, beat * light, beat * light);
      bodies.line(soft, mx, my, x + Math.cos(bend) * end, y + Math.sin(bend) * end, 6, 2, i % 2 ? this.shine : hot, beat * light, 0.5 * light);
    }
  }

  private hole(stage: Stage, x: number, y: number, t: number, id: number, size: number, hue: number, clock: number, light: number): void {
    const { fx } = this.l, arms = stage === 2 ? 2 : stage === 3 ? 3 : stage === 6 ? 5 : 4;
    const wide = stage < 4 ? 2.4 + stage * 0.3 : 4, fat = stage < 4 ? 1 : 1.5;
    // Arms of light that are pulled in.
    for (let k = 0; k < arms; k++) {
      let px = 0, py = 0, pa = 0;
      for (let i = 0; i <= 6; i++) {
        const f = i / 6, r = size * (wide - (wide - 0.95) * f), at = k * 6.283 / arms + id - t * 6 - f * 2.1, nx = x + Math.cos(at) * r, ny = y + Math.sin(at) * r, a = f * light;
        if (i) fx.line(this.a.soft, px, py, nx, ny, (1 + 5 * f) * fat, (2 + 5 * f) * fat, stage === 6 ? drift(clock + k, this.palette) : stage >= 4 ? (k % 2 ? this.shine : this.gold) : hue, pa, a);
        px = nx; py = ny; pa = a;
      }
    }
    if (stage === 5) for (let i = 0; i < 8; i++) {
      const at = i * 0.7854 + t * 0.8, long = i % 2 ? 3 : 4.6;
      fx.line(this.a.soft, x + Math.cos(at) * size * 1.15, y + Math.sin(at) * size * 1.15, x + Math.cos(at) * size * long, y + Math.sin(at) * size * long, 5, 0, this.gold, light, 0);
    }
  }

  private planet(stage: Stage, x: number, y: number, turn: number, t: number, id: number, size: number, own: number, hue: number, clock: number, light: number): void {
    const { fx, trails, bodies } = this.l, { disc, glow } = this.a, ball = clamp(size / 66, 0.5, 1) * 17;
    this.helix(trails, stage === 2 ? 1 : stage === 6 ? 3 : 2, x, y, turn, t, 70 + 14 * stage, ball * 0.9, 7, k => stage === 6 ? drift(clock + k * 1.6, this.palette) : k ? WHITE : stage < 4 ? own : this.gold, 0.9 * light);
    if (stage < 4) return;
    if (stage === 5) {
      // The moon stands before the sun.
      bodies.sprite(disc, x, y, ball * 1.02 / 74, ball * 1.02 / 74, 0, NIGHT, 0.95);
      for (let i = 0; i < 10; i++) { const at = i * 0.6283 + t * 0.7, r = ball * (i % 2 ? 1.55 : 2.1); fx.line(this.a.soft, x + Math.cos(at) * ball, y + Math.sin(at) * ball, x + Math.cos(at) * r, y + Math.sin(at) * r, 6, 0, i % 2 ? this.shine : this.gold, light, 0); }
    } else fx.sprite(glow, x, y, ball / 26, ball / 26, 0, hue, 0.8 * light);
    this.arc(fx, x, y, size * 1.02, t * 5 + id, 2.2, 6, stage === 6 ? hue : this.shine, 0.9 * light, 0.4);
  }

  private wave(stage: Stage, x: number, y: number, turn: number, t: number, size: number, hue: number, clock: number, light: number): void {
    const { fx, trails } = this.l, dx = Math.sin(turn), dy = -Math.cos(turn), n = stage === 2 ? 3 : stage === 3 ? 5 : 7;
    // Strings of a harp: they swing behind the front, one more pair with every step.
    for (let i = 0; i < n; i++) {
      const f = i / (n - 1) * 2 - 1, across = f * size * 0.82, bow = 0.42 * across * across / Math.max(1, size), long = (stage >= 5 ? 74 : 52) * (1 - 0.45 * Math.abs(f));
      const sway = Math.sin(t * 9 + i * 1.3) * 5, x0 = x - dy * across - dx * bow, y0 = y + dx * across - dy * bow;
      const mx = x0 - dx * long * 0.5 - dy * sway, my = y0 - dy * long * 0.5 + dx * sway, tint = stage === 6 ? drift(clock + i * 0.5, this.palette) : stage >= 4 && i % 2 ? this.shine : hue;
      trails.line(this.a.soft, x0, y0, mx, my, 6, 4, tint, 0.95 * light, 0.6 * light);
      trails.line(this.a.soft, mx, my, x0 - dx * long, y0 - dy * long, 4, 0, tint, 0.6 * light, 0);
      if (stage >= 5) fx.line(this.a.soft, x0, y0, x0 + dx * (12 + 12 * (1 - Math.abs(f))), y0 + dy * (12 + 12 * (1 - Math.abs(f))), 7, 0, tint, light, 0);
    }
  }
}
