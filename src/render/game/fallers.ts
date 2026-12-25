import { TUNING } from '../../data/tuning';
import type { Atlas } from './atlas';
import type { EnemyView } from './enemies';
import { clamp, type Layers, lerp, noise, WHITE } from './paint';

/** All the smoke there can be. When it runs out the oldest puff is used again, so trails get shorter and never slower. */
export const PUFFS = 640;
/** From this share of the way down a missile turns red, and the place where it will land is marked. */
export const CLOSE = 0.66;
/** Smoke of a warhead and of a dart: seconds it stays, width at the start and the end, and room between two puffs. */
const TRAIL = { warhead: { life: 7, from: 7.5, to: 30, gap: 10, alpha: 0.6 }, dart: { life: 2.6, from: 3.8, to: 13, gap: 9, alpha: 0.5 } } as const;

/** A meteor smokes little. It leaves a broken trail of sparks that shrink and go out. */
const SPARKS = { life: 1.3, from: 9, to: 2, gap: 13, alpha: 0.95 } as const;
/** By what a stone is made of: its fire, the hottest part of it, and its sparks. */
const FIRES = [[0xff6a1e, 0xffd27a, 0xffa040], [0x4fb0ff, 0xe4faff, 0xbfeaff]] as const;

/** The shapes its flame jumps between, about ten times a second: how wide and how long. */
const FLAMES = [[1, 1], [0.78, 1.3], [1.18, 0.76]] as const;

interface Puff { x: number; y: number; turn: number; age: number; life: number; from: number; to: number; alpha: number; seed: number; /** The colour of a spark, or 0 for smoke. */ tint: number }

/** What makes a falling missile frightening: fire, a trail that stays in the sky, a glow that grows, and a mark where it will land. */
export class Fallers {
  private readonly puffs: Puff[] = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, turn: 0, age: 1, life: 0, from: 0, to: 0, alpha: 0, seed: 0, tint: 0 }));
  private next = 0;
  /** Missiles in this frame and the last. Many of them lay thinner trails, so each still gets a long one. */
  private fast = false;
  private flying = 0;
  private before = 0;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  clear(): void { for (const p of this.puffs) p.life = 0; }

  /** Smoke hangs in the sky after its missile is gone. Call it before the missiles, so new smoke lies on top. */
  draw(dt: number, fast = false): void {
    this.fast = fast;
    const { ground, under } = this.layers, { smoke, spark } = this.atlas;
    this.before = this.flying; this.flying = 0;
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[(this.next + i) % PUFFS]!;
      if (p.age >= p.life) continue;
      const f = p.age / p.life;
      if (p.tint) {
        const size = lerp(p.from, p.to, f) * (0.5 + p.seed) / 10;
        under.sprite(spark, p.x, p.y, size, size, 0, p.tint, p.alpha * (1 - f * f));
        p.age += dt;
        continue;
      }
      const wide = lerp(p.from, p.to, 1 - (1 - f) * (1 - f)), hot = p.age < 0.22;
      // The wind takes it slowly, not all of it the same way.
      const x = p.x + p.age * p.age * (0.5 + p.seed * 0.9), y = p.y - p.age * (p.seed - 0.3) * 5;
      ground.sprite(smoke, x, y, wide / 40, Math.max(wide, 30) / 40, p.turn, hot ? 0xffb98a : 0xaab3c2, p.alpha * (1 - f) * Math.min(1, 0.3 + p.age * 9));
      p.age += dt;
    }
  }

  /** `share` is how much of the way down it has come, `vx` and `vy` how it moves now, `clock` real seconds for the flame. */
  fly(v: EnemyView, share: number, vx: number, vy: number, time: number, cold: boolean, clock = 0): void {
    if (v.stone) { this.stone(v, share, vx, vy, time, cold, clock); return; }
    const { under, foeLight } = this.layers, { flame, glow, spark } = this.atlas, look = v.small ? TRAIL.dart : TRAIL.warhead, r = v.size;
    // The nose is at the bottom of the drawing.
    const dx = -Math.sin(v.turn), dy = Math.cos(v.turn), tail = r * 1.55, tx = v.x - dx * tail, ty = v.y - dy * tail;
    this.flying++;
    this.smoke(v, tx, ty, look);
    if (cold) return;
    const flick = 0.85 + 0.15 * Math.sin(time * 61 + v.id * 2), burn = (0.75 + share * 0.75) * flick, k = r / 11, [wide, long] = FLAMES[clock ? Math.floor(clock * 10 + v.id * 1.7) % 3 : 0]!;
    const jet = (across: number, back: number, tint: number, alpha: number) => under.sprite(flame, tx - dx * back * 20, ty - dy * back * 20, across, back, v.turn, tint, alpha);
    under.sprite(glow, v.x, v.y, k * (0.7 + share * 1.5), k * (0.7 + share * 1.5), 0, share > CLOSE ? 0xff3a1e : 0xff7a2e, 0.35 + share * 0.55);
    // Hot air wraps it like a comet.
    under.sprite(flame, v.x - dx * r * 0.7, v.y - dy * r * 0.7, k * (0.55 + share * 0.55), k * (0.85 + share * 0.75) * flick, v.turn, share > CLOSE ? 0xff4a22 : 0xff7a30, 0.18 + share * 0.6);
    jet(0.36 * k * wide, 0.8 * k * long * (0.75 + share * 0.75), 0xff6a22, 0.95);
    jet(0.2 * k * wide, 0.5 * k * long * (0.75 + share * 0.75), 0xffe6b0, 1);
    under.sprite(glow, tx, ty, 0.34 * k * burn, 0.34 * k * burn, 0, 0xffd08a, 1);
    // Air burns at its nose.
    foeLight.sprite(spark, v.x + dx * r * 1.6, v.y + dy * r * 1.6, k * (0.4 + share * 0.8), k * (0.4 + share * 0.8), 0, 0xffb070, 0.25 + share * 0.6);
    if (share > CLOSE && vy > 0) this.mark(v.x + (vx / vy) * (TUNING.baseLine - v.y), (share - CLOSE) / (1 - CLOSE), k);
  }

  /** A meteor has no engine: a short and wide coat of fire wraps its lower front, and it loses sparks behind it. */
  private stone(v: EnemyView, share: number, vx: number, vy: number, time: number, cold: boolean, clock: number): void {
    const { under, foeLight } = this.layers, { flame, glow } = this.atlas, r = v.size, k = r / 11, [fire, hot, sparks] = FIRES[v.stone === 2 ? 1 : 0];
    const dx = -Math.sin(v.turn), dy = Math.cos(v.turn), [wide, long] = FLAMES[clock ? Math.floor(clock * 10 + v.id * 1.7) % 3 : 0]!, across = lerp(1, wide, 0.4), tall = lerp(1, long, 0.5), heat = 0.85 + share * 0.3;
    this.smoke(v, v.x - dx * r * 0.8, v.y - dy * r * 0.8, SPARKS, sparks, r * 0.9);
    if (cold) return;
    // The round end of the flame is its front.
    const coat = (at: number, w: number, h: number, tint: number, alpha: number) => under.sprite(flame, v.x + dx * r * at, v.y + dy * r * at, (r * w) / 26, (r * h) / 50, v.turn, tint, alpha);
    under.sprite(glow, v.x + dx * r * 0.4, v.y + dy * r * 0.4, k * heat, k * heat, 0, fire, 0.3 + share * 0.5);
    coat(0.45, 3.5 * across * heat, 2.9 * tall * heat, fire, 0.95);
    coat(0.62, 2.9 * across * heat, 2 * tall * heat, hot, 0.95);
    // The air glows right in front of it.
    foeLight.sprite(glow, v.x + dx * r * 0.95, v.y + dy * r * 0.95, 0.42 * k * heat, 0.2 * k * heat, v.turn, hot, 0.35 + share * 0.4 + 0.1 * Math.sin(time * 40 + v.id));
    if (share > CLOSE && vy > 0) this.mark(v.x + (vx / vy) * (TUNING.baseLine - v.y), (share - CLOSE) / (1 - CLOSE), k);
  }

  private smoke(v: EnemyView, x: number, y: number, look: (typeof TRAIL)[keyof typeof TRAIL] | typeof SPARKS, tint = 0, spread = 1.6): void {
    const dx = x - v.trailX, dy = y - v.trailY, d = Math.sqrt(dx * dx + dy * dy);
    // A smoke puff spans at least 30 units along the flight path. At 4×
    // space them further apart without shortening trails or thinning sparks.
    const gap = look.gap * Math.max(this.fast && !tint ? 1.6 : 1, this.before / 20);
    if (d < gap) return;
    const n = Math.min(8, Math.floor(d / gap)), k = v.elite ? 1.5 : 1;
    for (let i = 1; i <= n; i++) {
      const p = this.puffs[this.next]!, seed = noise(this.next * 3 + v.id);
      this.next = (this.next + 1) % PUFFS;
      p.x = v.trailX + (dx * i) / n + (seed - 0.5) * spread; p.y = v.trailY + (dy * i) / n; p.turn = v.turn; p.age = 0; p.life = look.life * (0.75 + seed * 0.4); p.from = look.from * k; p.to = look.to * k * (0.75 + seed * 0.5); p.alpha = look.alpha; p.seed = seed; p.tint = tint;
    }
    v.trailX = x; v.trailY = y;
  }

  /** A flat ring on the city that closes as the missile comes down. */
  private mark(x: number, near: number, k: number): void {
    const { foes, foeLight } = this.layers, { ring, glow, soft } = this.atlas, y = TUNING.baseLine + 6;
    if (x < -10 || x > 550) return;
    const a = clamp(near * 5, 0, 1), wide = lerp(0.42, 0.17, near) * k;
    foes.sprite(ring, x, y, wide, wide * 0.4, 0, 0xff3a26, a);
    foes.sprite(ring, x, y, 0.13 * k, 0.05 * k, 0, 0xffd0c0, a);
    foes.line(soft, x, y - 20 * k, x, y - 3, 1.4, 3, 0xff4a30, 0, a);
    foeLight.sprite(glow, x, y, 0.5 * k, 0.2 * k, 0, 0xff3a20, a * 0.8);
    if (near > 0.8) foeLight.sprite(glow, x, y, 0.2 * k, 0.1 * k, 0, WHITE, (near - 0.8) * 4);
  }
}
