import type { Atlas } from './atlas';
import { clamp, extent, FILL, type Layers, noise, type Pic, TINT, WHITE } from './paint';

/** What a boss is doing, from 0 to 1 unless said otherwise. */
export interface Pose {
  /** Seconds of game time. */
  t: number;
  attack: string | null;
  /** How far the warning has run. */
  wind: number;
  jaw?: import('../../contracts').BossState;
  /** 1 at the moment an attack lands, then falls. */
  strike: number;
  stun: number;
  /** Second half: 0 or 1, eased. */
  second: number;
  /** 1 in the first half, -1 in the second: pieces that belong to a mark change sides with it. */
  flip: number;
  health: number;
  shut: number;
  sunk: number;
  count: number;
  /** Seconds of real time for the figure itself, however fast the battle runs. It stands while the battle does. */
  beat: number;
  /** Sprite pixels its head leans to the side. */
  lean: number;
  heavy: boolean;
  /** 1 to -1 and back when a face turns away. */
  turn: number;
  /** Which way it is moving, -1 to 1. */
  drift: number;
  /** Where the player's gun points, in radians from straight up. */
  aim: number;
  /** The marks of this warning, from the middle of the boss, in its own units. */
  marks: { x: number; y: number; share: number; open: boolean }[];
}

/** Puts a boss together from its pieces: one place that moves, tilts, whitens and finally tears apart everything. */
export class Rig {
  x = 0;
  y = 0;
  rotation = 0;
  scale = 1;
  shade = WHITE;
  flash = 0;
  /** White heat before it blows, 0 to 1. */
  heat = 0;
  /** Seconds since it came apart, 0 while whole. */
  apart = 0;
  private piece = 0;
  /** A heavy piece throws sparks once, on the way down. */
  private readonly fallen = new Set<number>();
  crash?: (x: number, y: number) => void;

  constructor(readonly atlas: Atlas, readonly layers: Layers) {}

  begin(): void { this.piece = 0; if (!this.apart) this.fallen.clear(); }

  put(pic: Pic, x: number, y: number, rotation = 0, sx = 1, sy = 1, tint = WHITE): void {
    const n = this.piece++, { bodies } = this.layers, k = this.scale;
    let c = Math.cos(this.rotation), s = Math.sin(this.rotation), px = this.x + (x * c - y * s) * k, py = this.y + (x * s + y * c) * k, turn = rotation + this.rotation, alpha = 1;
    if (this.apart > 0) {
      const t = this.apart, a = Math.atan2(y, x) + (noise(n) - 0.5) * 1.6, v = 130 + noise(n + 9) * 210;
      c = Math.cos(a); s = Math.sin(a);
      const heavy = Math.max(pic.w * Math.abs(sx), pic.h * Math.abs(sy)) >= 62;
      if (heavy) {
        const horizon = 755 + noise(n + 2) * 70;
        px += clamp(c * v, -px * 0.45, (540 - px) * 0.45) * t;
        py += (s * 170 - 110) * t + 425 * t * t;
        if (py >= horizon) {
          if (!this.fallen.has(n) && this.fallen.size < 6) { this.fallen.add(n); this.crash?.(px, horizon); }
          return;
        }
      } else {
        px += c * v * t; py += s * v * t + 210 * t * t;
        alpha = clamp(1.7 - t, 0, 1);
      }
      turn += (noise(n + 5) - 0.5) * 6 * t;
    }
    if (alpha <= 0) return;
    const depth = this.apart > 0 ? Math.max(0.22, 1 - this.apart * 0.44) : 1;
    bodies.sprite(pic, px, py, sx * k * depth, sy * k * depth, turn, tint === WHITE ? this.shade : tint, alpha, TINT);
    const white = Math.max(this.flash * 0.34, this.heat);
    if (white > 0.02) bodies.sprite(pic, px, py, sx * k, sy * k, turn, this.heat > 0.1 ? 0xffe2b8 : WHITE, white * alpha, FILL);
  }

  light(pic: Pic, x: number, y: number, sx: number, sy: number, tint: number, alpha: number, rotation = 0): void {
    if (this.apart > 0) return;
    const c = Math.cos(this.rotation), s = Math.sin(this.rotation), k = this.scale;
    this.layers.foeLight.sprite(pic, this.x + (x * c - y * s) * k, this.y + (x * s + y * c) * k, sx * k, sy * k, rotation + this.rotation, tint, alpha);
  }

  line(pic: Pic, x0: number, y0: number, x1: number, y1: number, width: number, tint: number, alpha: number, lit = false): void {
    if (this.apart > 0) return;
    const c = Math.cos(this.rotation), s = Math.sin(this.rotation), k = this.scale;
    (lit ? this.layers.foeLight : this.layers.bodies).line(pic, this.x + (x0 * c - y0 * s) * k, this.y + (x0 * s + y0 * c) * k, this.x + (x1 * c - y1 * s) * k, this.y + (x1 * s + y1 * c) * k, width * k, width * k, tint, alpha, alpha);
  }

  /** A band of wall between two points, `high` units tall whatever its slope. */
  wall(pic: Pic, x0: number, y0: number, x1: number, y1: number, high: number, tint: number): void {
    if (this.apart > 0) return;
    const c = Math.cos(this.rotation), s = Math.sin(this.rotation), k = this.scale, ax = this.x + (x0 * c - y0 * s) * k, ay = this.y + (x0 * s + y0 * c) * k, bx = this.x + (x1 * c - y1 * s) * k, by = this.y + (x1 * s + y1 * c) * k, h = high * k;
    this.layers.bodies.quad(pic, ax, ay, ax, ay + h, bx, by + h, bx, by, tint, 1, 1);
  }

  /** From a point on the boss straight up and out of the sky. */
  hang(x: number, y: number, link: number, dark: number, pale: number): void {
    if (this.apart > 0) return;
    const { bodies } = this.layers, { solid } = this.atlas, c = Math.cos(this.rotation), s = Math.sin(this.rotation), k = Math.min(1, this.scale), px = this.x + (x * c - y * s) * this.scale, py = this.y + (x * s + y * c) * this.scale;
    link *= k;
    bodies.line(solid, px, py, px, -extent.sky - 40, (link ? 3 : 4.5) * k, (link ? 3 : 4.5) * k, dark, 1, 1);
    if (!link) { bodies.line(solid, px - 0.8, py, px - 0.8, -extent.sky - 40, 1.2 * k, 1.2 * k, pale, 0.9, 0.9); return; }
    for (let at = py - 4, i = 0; at > -extent.sky - 30; at -= link, i++) { bodies.sprite(solid, px, at, ((i % 2 ? 4 : 9) * k) / 8, (link * 0.8) / 8, 0, dark, 1); bodies.sprite(solid, px, at, ((i % 2 ? 1.6 : 5.6) * k) / 8, (link * 0.62) / 8, 0, pale, 1); }
  }
}

export type Draw = (r: Rig, p: Pose) => void;
export const either = (first: Pic, then: Pic, p: Pose) => (p.second > 0.5 ? then : first);
export const is = (p: Pose, ...ids: string[]) => (p.attack !== null && ids.includes(p.attack) ? p.wind : 0);
/** Cracks show under 75%, more under 30%, and again late in the second half. */
export const wear = (r: Rig, pic: Pic, x: number, y: number, p: Pose, rotation = 0, sx = 1, sy = 1) => {
  const worn = clamp((0.78 - p.health) * 5, 0, 1);
  if (worn > 0 && r.apart === 0) r.layers.bodies.sprite(pic, r.x + (x * Math.cos(r.rotation) - y * Math.sin(r.rotation)) * r.scale, r.y + (x * Math.sin(r.rotation) + y * Math.cos(r.rotation)) * r.scale, sx * r.scale, sy * r.scale, rotation + r.rotation, WHITE, worn * (0.8 + 0.2 * Math.sin(p.t * 6)));
};
