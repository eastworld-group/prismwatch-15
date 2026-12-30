import type { Atlas } from './atlas';
import { clamp, type Layers, lerp, noise, WHITE } from './paint';
import { drift } from './dress';

/** Softly changing numbers from 0 to 1. */
const flow = (v: number) => { const i = Math.floor(v), f = v - i, u = f * f * (3 - 2 * f); return lerp(noise(i & 1023), noise((i + 1) & 1023), u); };
interface Point { x: number; y: number }
interface Ghost { x0: number; y0: number; x1: number; y1: number; age: number }

/** How long the beam needs to reach the sky, how long its last thread glows, and how long the place it left behind does. */
const RISE = 0.07, FADE = 0.34, LINGER = 0.15;
/** How far from the barrel it has found its straight way. */
const BEND = 190;

export interface RayStyle { width: number; rank: number; deep: number; tint: number; ramp: number; hits: boolean; light: number; /** Mythic: every part of the beam has a colour of its own. */ rainbow?: boolean; /** How far its tier has come, 0 to 6: every step throws more sparks. */ stage?: number }

/**
 * The main laser as living light. Its goal jumps up to twenty times a second at ×4, so the beam never goes out between two machines:
 * it leaves the barrel the way the barrel points, curves over to the machine it burns, and only the place it left glows on for a moment.
 */
export class Ray {
  private readonly ghosts: Ghost[] = Array.from({ length: 5 }, () => ({ x0: 0, y0: 0, x1: 0, y1: 0, age: 9 }));
  private next = 0;
  private readonly from: Point = { x: 0, y: 0 };
  private readonly to: Point = { x: 0, y: 0 };
  /** The way the barrel points, following the aim. */
  private angle = 0;
  /** Where its light falls on the city. It glides, so the houses never flicker. */
  private glowX = 0;
  private power = 0;
  private on = 0;
  private off = 9;
  private drawn = false;
  private clock = 0;
  private style: RayStyle = { width: 6, rank: 1, deep: 0xff3425, tint: 0xffa05a, ramp: 0, hits: false, light: 1 };
  private readonly spot: Point = { x: 0, y: 0 };

  constructor(private readonly layers: Layers, private readonly atlas: Atlas) {}

  clear(): void { this.off = 9; this.on = this.power = 0; this.drawn = false; for (const g of this.ghosts) g.age = 9; }

  draw(gun: Point, x: number, y: number, dt: number, style: RayStyle): void {
    const angle = Math.atan2(x - gun.x, gun.y - y), before = Math.atan2(this.to.x - this.from.x, this.from.y - this.to.y);
    if (this.off > 0.1) { this.on = 0; this.angle = angle; if (this.power < 0.05) this.glowX = (gun.x + x) / 2; }
    else if (Math.abs(angle - before) > 0.05) {
      const g = this.ghosts[this.next]!;
      this.next = (this.next + 1) % this.ghosts.length;
      g.x0 = this.from.x; g.y0 = this.from.y; g.x1 = this.to.x; g.y1 = this.to.y; g.age = 0;
    }
    // Found burning in a paused run: it already stands.
    if (!this.on && !dt) { this.on = 1; this.power = 0.75; }
    this.off = 0; this.drawn = true; this.on += dt; this.clock += dt;
    this.angle += (angle - this.angle) * (1 - Math.exp(-15 * dt));
    this.from.x = gun.x; this.from.y = gun.y; this.to.x = x; this.to.y = y;
    this.style = style;
    const { width: w, rank, deep, tint, ramp, hits, light, stage = 0 } = style, { fx, foeLight } = this.layers, shown = fx.strength ?? 1, { soft, glow, flare } = this.atlas;
    const d = Math.hypot(x - gun.x, y - gun.y) || 1, reach = clamp(this.on / RISE, 0.08, 1), t = this.clock;
    // It opens from a needle, a little too far, and settles.
    const age = Math.max(0, this.on - RISE), open = this.on < RISE ? 0.3 : 1 - 0.7 * Math.exp(-16 * age) + 0.28 * Math.exp(-9 * age) * Math.sin(Math.min(age * 20, Math.PI));
    const parts = clamp(Math.round(d / (light < 0.8 ? 64 : 34)), 6, 30), { spot } = this;

    let px = gun.x, py = gun.y, pw = w * 0.75 * open;
    for (let i = 1; i <= parts; i++) {
      const own = style.rainbow ? drift(t * 1.2 - (i / parts) * 4) : 0;
      const f = (i / parts) * reach, wide = w * open * (0.78 + 0.44 * flow(f * d * 0.018 - t * 15 + 400)) * (i === parts && reach < 1 ? 0.2 : 1);
      this.at(f);
      fx.line(soft, px, py, spot.x, spot.y, pw * 3.1, wide * 3.1, own || deep, 0.4 * light, 0.4 * light);
      fx.line(soft, px, py, spot.x, spot.y, pw * 1.5, wide * 1.5, own || deep, light, light);
      fx.line(soft, px, py, spot.x, spot.y, pw * 0.85, wide * 0.85, own || tint, 0.75 * light, 0.75 * light);
      fx.line(soft, px, py, spot.x, spot.y, pw * 0.34, wide * 0.34, WHITE, 0.9 * light, 0.9 * light);
      px = spot.x; py = spot.y; pw = wide;
    }
    // Threads wind around it, one more with every level. In front of the beam they shine, behind it they are dim.
    const threads = light < 0.8 ? 1 : Math.min(4, rank), coil = Math.min(26, Math.round(d / 26));
    for (let k = 0; k < threads; k++) {
      let qx = 0, qy = 0, last = 0;
      for (let i = 0; i <= coil; i++) {
        const f = (i / coil) * reach, turn = f * d * 0.02 - t * 13 + (k * Math.PI * 2) / threads, front = Math.cos(turn);
        const side = Math.sin(turn) * (w * 0.95 + 4) * open * Math.min(1, f * 9);
        this.at(f);
        const x1 = spot.x + side * Math.cos(this.angle), y1 = spot.y + side * Math.sin(this.angle), a = (front > 0 ? 0.35 + 0.65 * front : 0.15) * light;
        if (i) fx.line(soft, qx, qy, x1, y1, 4, 4, k % 2 && rank > 2 ? 0xffe39a : tint, last, a);
        qx = x1; qy = y1; last = a;
      }
    }
    // Pulses run up inside, and embers peel off and stay behind.
    for (let i = 0; i < (light < 0.8 ? 3 : 7); i++) {
      const f = (t * 1.9 + i * 0.381) % 1, g = Math.min(1, f + 46 / d);
      if (g > reach) continue;
      this.at(f); const ax = spot.x, ay = spot.y; this.at(g);
      fx.line(soft, ax, ay, spot.x, spot.y, 1, w * 0.62, WHITE, 0, 0.75 * light);
    }
    for (let i = 0; i < (light < 0.8 ? 6 + stage : 12 + stage * 5); i++) {
      const c = t * 1.5 + i * 0.618, n = Math.floor(c), p = c - n, f = noise((n * 31 + i * 7) & 1023) * reach, side = noise((n * 17 + i * 13) & 1023) - 0.5;
      this.at(f);
      const out = Math.sign(side) * (w * 0.6 + (10 + 46 * Math.abs(side)) * p), a = (1 - p) * Math.min(1, p * 8) * light;
      fx.sprite(glow, spot.x + out, spot.y - 14 * p, 0.05 + 0.08 * (1 - p), 0.05 + 0.08 * (1 - p), 0, i % 3 ? tint : WHITE, a);
    }

    // From S on, long sparks are torn out of the beam and shoot ahead of it. Mythic ones are stars.
    if (stage > 1 && light >= 0.8) for (let i = 0; i < stage * 3; i++) {
      const c = t * 2.3 + i * 0.382, n = Math.floor(c), p = c - n, side = noise((n * 23 + i * 5) & 1023) < 0.5 ? -1 : 1, f = noise((n * 13 + i * 19) & 1023) * 0.8 * reach + 0.2 * p;
      if (f > reach) continue;
      this.at(f);
      const out = side * (w * 0.7 + 34 * p), x1 = spot.x + out, y1 = spot.y - 30 * p, a = (1 - p) * Math.min(1, p * 7) * light, own = style.rainbow ? drift(t + i * 0.7) : i % 3 ? tint : WHITE;
      if (stage === 6 && !(i % 3)) fx.sprite(this.atlas.star, x1, y1, 0.75, 0.75, c * 3, own, a);
      else fx.line(soft, x1 - side * 9, y1 + 17, x1, y1, 0, 3.6, own, 0, a);
    }

    fx.sprite(glow, gun.x, gun.y, 0.34 + w / 40, 0.34 + w / 40, 0, tint, 0.9 * light);
    fx.sprite(flare, gun.x, gun.y, 0.5 + 0.1 * flow(t * 8), 0.5 + 0.1 * flow(t * 8 + 50), this.angle, WHITE, 0.55 * light);
    if (hits && reach === 1) {
      // The machine glows where it burns, and light runs off to both sides.
      foeLight.sprite(glow, x, y, 0.3 + w / 36, 0.3 + w / 36, 0, tint, 0.75 * light * shown);
      fx.sprite(flare, x, y, 0.45 + ramp * 0.35, 0.45 + ramp * 0.35, t * 1.2, 0xffe9d8, light);
      for (let i = 0; i < 6 + stage; i++) {
        const c = t * 5 + i * 0.37, n = Math.floor(c), p = c - n, side = i % 2 ? 1 : -1, long = (16 + 26 * noise((n + i * 91) & 1023)) * p;
        const ex = x + side * long, ey = y + 5 + 24 * p * p - 7 * p;
        fx.line(soft, x + side * long * 0.55, y + 5 + 7 * p * p - 4 * p, ex, ey, 1, 3.4 * (1 - p), i % 3 ? tint : WHITE, 0, (1 - p) * light);
      }
    }
  }

  /** A place on the beam. It leaves along the barrel and soon lies on the straight line of its damage, so it never seems to miss. */
  private at(f: number): void {
    const { from, to, spot } = this, dx = to.x - from.x, dy = to.y - from.y, d = Math.hypot(dx, dy) || 1, bend = Math.min(BEND, d * 0.6), s = f * d;
    const off = s < bend ? clamp(this.angle - Math.atan2(dx, -dy), -0.7, 0.7) * s * (1 - s / bend) ** 2 : 0;
    spot.x = from.x + dx * f - (dy / d) * off;
    spot.y = from.y + dy * f + (dx / d) * off;
  }

  /** Once a frame, whether it burns or not: what it left behind, and its light on the city. */
  after(dt: number): void {
    const { fx, under } = this.layers, { soft, glow } = this.atlas, { from, to, style, spot } = this, { deep, tint, width: w, light } = style;
    for (const g of this.ghosts) {
      if (g.age >= LINGER) continue;
      const a = (1 - g.age / LINGER) ** 2 * light;
      fx.line(soft, g.x0, g.y0, g.x1, g.y1, w * 0.5, w * 1.5, deep, 0.15 * a, 0.5 * a);
      fx.line(soft, g.x0, g.y0, g.x1, g.y1, 1, w * 0.35, tint, 0, 0.7 * a);
      g.age += dt;
    }
    if (!this.drawn) {
      this.off += dt; this.clock += dt;
      if (this.off < FADE) {
        // It thins to a thread, and the thread tears into sinking embers.
        const p = this.off / FADE, thin = Math.max(0, 1 - p * 2.4);
        if (thin > 0) { fx.line(soft, from.x, from.y, to.x, to.y, w * 0.8 * thin, w * thin, deep, thin * light, thin * light); fx.line(soft, from.x, from.y, to.x, to.y, 2, 2.5, WHITE, thin * light, thin * light); }
        for (let i = 0; i < 22; i++) {
          this.at((i + noise(i * 7)) / 22);
          const a = Math.min(1, p * 5) * Math.max(0, 1 - p * (1 + 0.5 * noise(i * 3))) * light, size = 0.05 + 0.05 * noise(i * 5);
          fx.sprite(glow, spot.x + (noise(i * 11) - 0.5) * 34 * p, spot.y + 26 * p * p - 6 * p, size, size, 0, i % 4 ? tint : WHITE, a);
        }
      }
    }
    // The smoke, the houses and the deck take its colour.
    const goal = this.drawn ? 0.75 + 0.25 * style.ramp : 0;
    this.power += (goal - this.power) * (1 - Math.exp(-(goal ? 9 : 4) * dt));
    this.glowX += ((from.x + to.x) / 2 - this.glowX) * (1 - Math.exp(-6 * dt));
    if (this.power > 0.01) {
      const p = this.power * light * (fx.strength ?? 1), x = this.glowX, lean = x - from.x;
      under.sprite(glow, from.x + lean * 0.3, from.y - 40, 5.4, 4.6, 0, deep === 0xff3425 || deep === 0xff5a47 ? 0xff7a34 : deep, 0.6 * p);
      under.sprite(glow, x, from.y - 330, 4.2, 6.2, 0, deep, 0.36 * p);
      under.sprite(glow, from.x, from.y + 125, 6.4, 1.1, 0, tint, 0.6 * p);
    }
    this.drawn = false;
  }
}
