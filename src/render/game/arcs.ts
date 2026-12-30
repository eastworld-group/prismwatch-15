import { TUNING } from '../../data/tuning';
import type { WeaponLight } from './finish';
import { formsFor } from './forms';
import { CLOUDS, STORM, thunderhead, wears, zeus } from './elements';
import type { SimState } from '../../contracts/sim';
import type { Atlas } from './atlas';
import { clamp, extent, GREEN, type Layers, noise, settings, WHITE, WORLD } from './paint';

const SIDES = [-1, 1] as const;
/** Never more than about two flashes in the clouds each second. */
export const SKY_REST = 0.5;
const SLOTS = 120;
export const LIGHTNING = 0, RAIL = 1, STRIKE = 2, STATIC = 3, TRACER = 4;
/** Seconds between two jumps of a bolt. */
const JUMP = 0.035;
const LIFE = [0.34, 0.62, 0.7, 0.5, 0.42] as const;

export interface TracerHead { x: number; y: number; angle: number }
const travel = (f: number) => Math.min(1, f * 3);

interface Arc { handheld: boolean; primary: boolean; kind: number; x0: number; y0: number; x1: number; y1: number; tint: number; age: number; life: number; seed: number; width: number }

/** Lines that appear at once and fade: lightning, rail shots and boss blows. A fixed pool, the oldest is reused. */
export class Arcs {
  private readonly slots: Arc[] = Array.from({ length: SLOTS }, () => ({ handheld: false, primary: false, kind: 0, x0: 0, y0: 0, x1: 0, y1: 0, tint: 0, age: 1, life: 0, seed: 0, width: 1 }));
  private lead?: Arc;
  private readonly head: TracerHead = { x: 0, y: 0, angle: 0 };
  private next = 0;
  private live = 0;
  private seed = 0;
  private lastTick = -1;
  private endX = 0;
  private endY = 0;
  private jump = 0;
  /** Which colour the lightning has now. A jump keeps the colour of its bolt. */
  private hue = -1;
  /** The full Swarm set: a thunderstorm stands over the city. */
  private storm = false;
  /** Lightning is his main weapon. As a second weapon it stays thin and green, so that the main one is what you see. */
  private lord = true;
  private rolled = 0;
  private clock = 0;
  private bang = 0;
  /** Real seconds until the sky may strike again. At ×4 the clouds would flicker without it. */
  private rest = 0;
  private bangAt = 270;
  private bangTint: number = STORM[0];
  /** The light of all strikes on the city: it comes softly, goes slowly and never flickers. */
  private day = 0;
  private dayGoal = 0;
  /** Its place and its colour glide after the last strike. */
  private dayAt = 270;
  private dayGoalAt = 270;
  private dayTint: number = STORM[0];
  private readonly dayRgb = [0, 0, 0];
  calm = false;

  private readonly forms;
  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly light?: WeaponLight) { this.forms = formsFor(atlas, layers); }

  sizeFrom(state: Readonly<SimState>): void {
    const [main] = state.weapons;
    this.lord = main?.weapon === 'arc-coil';
    this.storm = this.lord && (main!.rank === 4 || wears(state, 'order'));
    // Stormcaller throws lightning too, as its second half.
    this.lord ||= state.config.robot === 'hive' && state.config.gunBuild === 2;
  }

  clear(): void { this.day = this.dayGoal = this.rolled = this.bang = this.rest = 0; this.hue = -1; this.storm = false; this.lead = undefined; this.lastTick = -1; for (const s of this.slots) s.life = 0; }

  /** Read before draw advances the pool. The accent rides the actual gold
   * needle only while moving, never a relay, return or speculative path. */
  get tracerHead(): TracerHead | undefined {
    const s = this.lead;
    if (this.calm || !s || s.age <= 0) return;
    const f = travel(s.age / s.life);
    if (f >= 1) return;
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
    this.head.x = s.x0 + f * dx;
    this.head.y = s.y0 + f * dy;
    this.head.angle = Math.atan2(dx, -dy);
    return this.head;
  }

  /** A new bolt starts at a muzzle. Each jump starts where the last one ended. */
  lightning(tick: number, x: number, y: number, toX: number, toY: number, tint: number, muzzle: boolean, handheld = false): void {
    const follows = !muzzle && tick === this.lastTick && x === this.endX && y === this.endY;
    this.jump = follows ? this.jump + 1 : muzzle ? 0 : 1;
    this.endX = toX; this.endY = toY;
    const own = tint === GREEN, strikes = muzzle && tick !== this.lastTick;
    this.lastTick = tick;
    if (own && this.lord) {
      if (muzzle) this.hue++;
      tint = STORM[Math.max(0, this.hue) % (this.storm ? STORM.length : clamp(this.forms.ranks['arc-coil'] || 1, 1, STORM.length))]!;
      // As in nature: light blue is common, white is hotter, then blue, violet, gold and red. Green and pink are the rarest and belong to Mythic.
      if (this.light?.stage === 1) tint = STORM[3];
      else if (this.light && this.light.stage >= 2) tint = this.light.hue(tint, this.hue);
    }
    // In a storm the sky answers: a bolt from the clouds on the same machine.
    if (own && strikes && this.storm && !this.calm && this.rest <= 0) {
      this.rest = SKY_REST; this.bang = 1; this.bangAt = toX; this.bangTint = tint;
      this.add(LIGHTNING, clamp(toX + (noise(this.seed) - 0.5) * 170, 20, 520), CLOUDS + 8 - extent.sky, toX, toY, tint, WORLD * 2.3, true);
    }
    this.add(LIGHTNING, x, y, toX, toY, tint, WORLD * (0.4 + 1.55 / (1 + 0.55 * this.jump)), muzzle, handheld, this.calm ? 0 : this.jump * JUMP);
    if (muzzle && own && this.lord && !this.calm) {
      this.dayGoal = 1; this.dayTint = tint; this.dayGoalAt = toX;
      if (this.day < 0.03) { this.dayAt = toX; for (let i = 0; i < 3; i++) this.dayRgb[i] = (tint >> (16 - 8 * i)) & 255; }
    }
  }

  add(kind: number, x0: number, y0: number, x1: number, y1: number, tint: number, width = WORLD, primary = false, handheld = false, wait = 0): void {
    const s = this.slots[this.next]!;
    this.next = (this.next + 1) % SLOTS;
    if (s === this.lead) this.lead = undefined;
    // Keep just the first outbound tracer of a volley, even across pool wrap.
    if (kind === TRACER && primary && this.lead?.age !== 0) this.lead = s;
    if (kind === RAIL && y1 <= 2 && y1 < y0) {
      // The rules stop at the field's edge. The sky goes on.
      const k = (y0 + extent.sky + 30) / Math.max(1, y0 - y1);
      x1 = x0 + (x1 - x0) * k; y1 = y0 + (y1 - y0) * k;
    }
    s.handheld = handheld; s.primary = primary; s.kind = kind; s.x0 = x0; s.y0 = y0; s.x1 = x1; s.y1 = y1; s.tint = tint; s.age = -wait; s.life = LIFE[kind]!; s.width = width; s.seed = (this.seed = (this.seed + 17) % 4001);
  }

  draw(dt: number, quiet = false, fast = false, real = dt): void {
    this.rest -= real;
    this.rolled = clamp(this.rolled + (this.storm ? dt : -dt) * 0.8, 0, 1);
    if (this.rolled > 0) {
      this.clock += this.calm ? 0 : Math.min(dt, 0.05);
      // A soft glow inside the clouds, never a flash over the whole picture.
      thunderhead(this.layers, this.atlas, this.clock, this.rolled, settings.flashes ? this.bang : this.bang * 0.35, this.bangTint, this.bangAt);
      this.bang = Math.max(0, this.bang - dt * 2.4);
    }
    if (this.calm) this.day = this.dayGoal = 0;
    else {
      this.day += (this.dayGoal - this.day) * (1 - Math.exp(-(this.dayGoal > this.day ? 16 : 3.2) * dt));
      this.dayGoal = Math.max(0, this.dayGoal - dt * 5);
      if (this.day > 0.02) {
        const { under, fx } = this.layers, { glow } = this.atlas, a = this.day * (settings.flashes ? 1 : 0.4) * (fx.strength ?? 1), ease = 1 - Math.exp(-3 * dt), rgb = this.dayRgb;
        this.dayAt += (this.dayGoalAt - this.dayAt) * ease;
        for (let i = 0; i < 3; i++) rgb[i]! += (((this.dayTint >> (16 - 8 * i)) & 255) - rgb[i]!) * ease;
        const tint = (Math.round(rgb[0]!) << 16) | (Math.round(rgb[1]!) << 8) | Math.round(rgb[2]!);
        under.sprite(glow, 270 + (this.dayAt - 270) * 0.4, 640, 5.8, 4.4, 0, tint, 0.5 * a);
        under.sprite(glow, this.dayAt, 330, 6, 6, 0, tint, 0.34 * a);
        under.sprite(glow, 270, TUNING.gun.y + 100, 5.6, 0.8, 0, tint, 0.55 * a);
      }
    }
    // Light on light turns white. Two bolts shine in full, every further one is dimmer and simpler.
    let shown = 0;
    const busy = this.live > 26;
    this.live = 0;
    for (const s of this.slots) {
      if (s.age >= s.life) continue;
      this.live++;
      if (s.age < 0) { s.age += fast ? dt * 1.5 : dt; continue; }
      const f = s.age / s.life;
      const id = s.kind === RAIL ? 'rail-driver' : 'arc-coil', rank = this.forms.ranks[id];
      if (s.handheld) {
        const dx = s.x1 - s.x0, dy = s.y1 - s.y0;
        this.light?.trail(s.x1, s.y1, Math.atan2(dx, -dy), Math.hypot(dx, dy), 1 - f);
      }
      if (s.kind === TRACER) this.tracer(s, f);
      // At ×4 several bonus rays can land in one frame. Keep the line of
      // fire, without repeatedly lighting up the whole height of the screen.
      else if (s.kind === RAIL && !rank && (fast || this.calm)) {
        const a = (1 - f) ** 3, w = s.width;
        this.layers.fx.line(this.atlas.soft, s.x0, s.y0, s.x1, s.y1, 20 * w, 20 * w, s.tint, 0.48 * a, 0.48 * a);
        this.layers.fx.line(this.atlas.soft, s.x0, s.y0, s.x1, s.y1, 5 * w, 5 * w, WHITE, 0.66 * a, 0.66 * a);
      } else if (rank && s.kind === RAIL) {
        this.forms.beam(id, rank, s.x0, s.y0, s.x1, s.y1, f, (1 - f) * (1 - f), false, s.tint);
      } else if (s.kind === LIGHTNING) {
        const level = rank || 1, nth = s.primary ? shown++ : 0, crowded = s.primary ? nth > 1 || !this.lord : busy || quiet;
        const bright = s.primary ? 1 / (1 + 0.55 * Math.max(0, nth - 1)) : quiet ? 0.5 : 0.85, drawn = this.lord ? s : { ...s, width: s.width * 0.62 };
        if (s.primary && !s.age) this.forms.fire(id, level, s.x0, s.y0);
        // Better lightning is a braid: a thinner strand of another colour winds along with every level.
        if (s.primary && !crowded) for (let i = 1; i < Math.min(3, level); i++) {
          const own = STORM.indexOf(s.tint as typeof STORM[number]);
          zeus(this.layers.fx, this.atlas, { ...s, seed: s.seed + i * 71, width: s.width * 0.5, tint: own < 0 ? s.tint : STORM[(own + i) % level]! }, f, level, false, true, this.calm, bright);
        }
        zeus(this.layers.fx, this.atlas, drawn, f, level, s.primary, crowded, this.calm, bright);
      } else if (s.kind === RAIL) this.rail(s, f);
      else if (s.kind === STRIKE) this.strike(s, f);
      else this.bolt(s, f, busy);
      s.age += fast && s.kind === LIGHTNING ? dt * 1.5 : dt;
    }
  }

  /** A fast gold needle out, a cool return at Mythic. The impact stays fixed
   * while the tail catches up. Keep warning targets visible through the line. */
  private tracer(s: Arc, f: number) {
    const { fx } = this.layers, { glow, soft, star } = this.atlas;
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0, head = this.calm ? 1 : travel(f);
    const tail = this.calm ? 0 : f * f, x = s.x0 + head * dx, y = s.y0 + head * dy;
    const a = (1 - f) * (this.calm ? 0.42 : 0.85), w = s.width;
    const backX = s.x0 + tail * dx, backY = s.y0 + tail * dy;
    fx.line(soft, backX, backY, x, y, 2 * w, 12 * w, s.tint, 0, a);
    fx.line(soft, backX, backY, x, y, w, 3 * w, WHITE, a * 0.38, a);
    if (!this.calm) {
      fx.sprite(glow, x, y, w * 0.55, w * 0.55, 0, s.tint, a);
      fx.sprite(star, x, y, w * 0.32, w * 0.32, f * 2, WHITE, a);
    }
  }

  /** One branching silhouette for the whole discharge. */
  private bolt(s: Arc, f: number, busy: boolean): void {
    const { fx, foeLight } = this.layers, { soft, glow, flare } = this.atlas, on = s.kind === STATIC ? foeLight : fx;
    const dx = s.x1 - s.x0, dy = s.y1 - s.y0, d = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / d, ny = dx / d;
    const parts = clamp(Math.round(d / (busy ? 34 : 19)), 2, 16), wide = clamp(d * 0.17, 5, 26), shape = s.seed;
    const alpha = (f < 0.55 ? 1 : 1 - (f - 0.55) / 0.45) * (this.calm ? 0.7 : 1), w = s.width * (1 - f * 0.4);
    let px = s.x0, py = s.y0;
    const fork = parts > 4 ? 1 + Math.floor(noise(shape) * (parts - 2)) : -1;
    for (let i = 1; i <= parts; i++) {
      const g = i / parts, off = i === parts ? 0 : (noise(shape + i) - 0.5) * 2 * wide * Math.min(1, g * 4, (1 - g) * 4);
      const qx = s.x0 + dx * g + nx * off, qy = s.y0 + dy * g + ny * off;
      if (!busy) on.line(soft, px, py, qx, qy, 17 * w, 17 * w, s.tint, 0.5 * alpha, 0.5 * alpha);
      on.line(soft, px, py, qx, qy, 6.5 * w, 6.5 * w, s.tint, alpha, alpha);
      on.line(soft, px, py, qx, qy, 2.8 * w, 2.8 * w, WHITE, alpha, alpha);
      if (i === fork && !busy) {
        const side = noise(shape + 30) < 0.5 ? -1 : 1, bx = qx + dx * 0.09 + nx * side * wide * 1.3, by = qy + dy * 0.09 + ny * side * wide * 1.3;
        const ex = bx + dx * 0.1 + nx * side * wide * 0.4, ey = by + dy * 0.1 + ny * side * wide * 0.4;
        on.line(soft, qx, qy, bx, by, 5 * w, 4 * w, s.tint, alpha, alpha * 0.8); on.line(soft, bx, by, ex, ey, 4 * w, 1.5, s.tint, alpha * 0.8, 0);
      }
      px = qx; py = qy;
    }
    on.sprite(glow, s.x1, s.y1, 0.5 * w, 0.5 * w, 0, s.tint, alpha);
    if (!this.calm && f < 0.4) on.sprite(flare, s.x1, s.y1, 0.75 * w, 0.75 * w, shape, WHITE, alpha);
  }

  /** A white slash the length of the sky, then a green scar with two threads that unwind from it. */
  private rail(s: Arc, f: number): void {
    const { fx } = this.layers, { soft, glow } = this.atlas, dx = s.x1 - s.x0, dy = s.y1 - s.y0, d = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / d, ny = dx / d, slash = Math.max(0, 1 - f / 0.28), fade = (1 - f) * (1 - f), w = s.width;
    fx.line(soft, s.x0, s.y0, s.x1, s.y1, (15 + 9 * slash) * w, (15 + 11 * slash) * w, s.tint, 0.9 * fade, 0.8 * fade);
    fx.line(soft, s.x0, s.y0, s.x1, s.y1, (4 + 4 * slash) * w, (4 + 5 * slash) * w, 0xe6ffee, Math.min(1, fade * 1.6), Math.min(1, fade * 1.3));
    if (slash > 0) { fx.sprite(glow, s.x0, s.y0, 2.6 * slash, 2.6 * slash, 0, s.tint, slash); fx.line(soft, s.x0, s.y0, s.x1, s.y1, 5 * w, 6 * w, WHITE, slash, slash); }
    const parts = Math.min(34, Math.round(d / 30)), grow = (3 + 15 * Math.sqrt(f)) * w;
    for (const side of SIDES) {
      let px = s.x0, py = s.y0;
      for (let i = 1; i <= parts; i++) {
        const g = i / parts, off = Math.sin(g * d * 0.05 + f * 3) * grow * side, qx = s.x0 + dx * g + nx * off, qy = s.y0 + dy * g + ny * off;
        fx.line(soft, px, py, qx, qy, 5 * w, 5 * w, 0x9dffb8, fade, fade);
        px = qx; py = qy;
      }
    }
  }

  /** A boss's blow on the city: thick, red, and over everything but the warnings. */
  private strike(s: Arc, f: number): void {
    const { foeLight, shots } = this.layers, { soft, glow } = this.atlas, w = s.width * (f < 0.12 ? f / 0.12 : (1 - f) / 0.88);
    shots.line(soft, s.x0, s.y0, s.x1, s.y1, 120 * w, 170 * w, 0x2a0408, 0.6 * (1 - f), 0.6 * (1 - f));
    foeLight.line(soft, s.x0, s.y0, s.x1, s.y1, 110 * w, 160 * w, s.tint, 0.9, 0.9);
    foeLight.line(soft, s.x0, s.y0, s.x1, s.y1, 48 * w, 74 * w, 0xffb070, 1, 1);
    foeLight.line(soft, s.x0, s.y0, s.x1, s.y1, 20 * w, 30 * w, WHITE, 1, 1);
    foeLight.sprite(glow, s.x1, s.y1, 5 * w, 3 * w, 0, s.tint, 1); foeLight.sprite(glow, s.x0, s.y0, 2 * w, 2 * w, 0, 0xffc08a, 1);
  }
}
