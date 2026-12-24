import { GROUND_KINDS, type GroundPool } from '../../contracts/sim';
import { COMBAT } from '../../data/weapons';
import { drawBit } from './pixels';
import type { Atlas } from './atlas';
import { arc, clamp, GREEN, ICE, type Layers, noise, settings, WHITE, WORLD } from './paint';

const FIRE = GROUND_KINDS.indexOf('fire'), FROST = GROUND_KINDS.indexOf('frost'), PULL = GROUND_KINDS.indexOf('pull');

/** Burning, frozen, pulling and mined patches. Decorative patches recede as the field fills. */
export class Ground {
  private readonly still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

  // Splash events have no weapon id. Remember the sites drawn on the previous frame.
  private fields: number[] = [];
  private next: number[] = [];

  atField(x: number, y: number): boolean {
    for (let i = 0; i < this.fields.length; i += 2) {
      if (this.fields[i] === x && this.fields[i + 1] === y) return true;
    }
    return false;
  }

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  draw(pool: GroundPool, time: number, strength = 1): void {
    this.next.length = 0;
    const busy = strength < 0.6, scale = 0.62 + strength * 0.38;
    for (let i = 0; i < pool.count; i++) {
      // Slots move when one ends, so a patch is known by its place.
      const x = pool.x[i]!, y = pool.y[i]!, r = pool.radius[i]!, left = pool.remaining[i]!, kind = pool.kind[i]!, seed = Math.floor(x * 3 + y * 7);
      const fade = clamp((left - 5) / 36, 0, 1) * strength * 0.72;
      if (kind === FIRE) this.fire(x, y, r * scale, seed, time, fade, busy);
      else if (kind === FROST) this.frost(x, y, r * scale, seed, time, fade);
      else if (kind === PULL || (left <= COMBAT.echoTicks && this.atField(x, y))) {
        this.next.push(x, y);
        this.field(x, y, r, time, strength, kind !== PULL);
      }
      else this.mine(x, y, r * scale, seed, time, fade);
    }
    const previous = this.fields; this.fields = this.next; this.next = previous;
  }

  private fire(x: number, y: number, r: number, seed: number, time: number, fade: number, busy: boolean): void {
    const { ground, trails, under } = this.layers, { disc, glow, flame, ring } = this.atlas;
    ground.sprite(disc, x, y, r / 84, r / 84, 0, 0x2a0a06, 0.5 * fade);
    under.sprite(ring, x, y, r / 80, r / 80, 0, 0xff6a2a, 0.6 * fade);
    under.sprite(glow, x, y, r / 40, r / 40, 0, 0xff5a1e, 0.32 * fade);
    const n = busy ? 3 : 6;
    for (let k = 0; k < n; k++) {
      const a = noise(seed + k) * 6.283, d = Math.sqrt(noise(seed + k * 5 + 1)) * r * 0.8, beat = time * (2.2 + noise(k + seed) * 1.4) + noise(k * 9 + seed), f = beat % 1;
      const size = (0.32 + r / 195) * (0.6 + 0.6 * Math.sin(f * Math.PI)), fx = x + Math.cos(a) * d, fy = y + Math.sin(a) * d - f * 13;
      trails.sprite(flame, fx, fy, size, size * (1.1 + 0.3 * f), Math.sin(time * 9 + k) * 0.16, f < 0.45 ? 0xffb347 : 0xff6a2a, Math.sin(f * Math.PI) * 0.68 * fade);
    }
  }

  private frost(x: number, y: number, r: number, seed: number, time: number, fade: number): void {
    const { ground, trails } = this.layers, { disc, frost, star } = this.atlas;
    ground.sprite(disc, x, y, r / 82, r / 82, 0, 0x0c3a5a, 0.55 * fade);
    ground.sprite(frost, x, y, r / 78, r / 78, seed, ICE, 0.8 * fade);
    for (let k = 0; k < 4; k++) {
      const f = (time * 0.8 + k / 4) % 1, a = noise(seed + k + Math.floor(time * 0.8 + k / 4)) * 6.283, d = r * 0.75 * noise(seed + k * 3);
      trails.sprite(star, x + Math.cos(a) * d, y + Math.sin(a) * d, 0.7 * Math.sin(f * Math.PI), 0.7 * Math.sin(f * Math.PI), f * 2, WHITE, fade);
    }
  }

  private field(x: number, y: number, r: number, time: number, strength: number, echo: boolean): void {
    const { fx, under } = this.layers, { glow, soft, ring } = this.atlas;
    const k = r / 80, violet = 0xb18aff, mint = 0x81ffbd;
    const light = (echo ? 0.38 : 0.8) * strength;
    fx.sprite(ring, x, y, k, k, 0, mint, light * 0.65);
    under.sprite(ring, x, y, k * 0.94, k * 0.94, 0, violet, light * 0.5);
    under.sprite(glow, x, y, k * 1.6, k * 1.6, 0, violet, light * 0.32);
    if (echo) return;
    const count = strength < 0.6 ? 4 : 8;
    for (let i = 0; i < count; i++) {
      const t = ((this.still?.matches ? 0 : time * 1.8) + noise(i + 1)) % 1;
      const dx = (2 * (i + 0.5) / count - 1) * r, px = x + dx;
      const span = Math.sqrt(r * r - dx * dx), py = y + (0.6 - t) * span;
      under.line(soft, px, py, px, py - span * 0.44, 1, 3, i % 2 ? mint : violet, 0, light * Math.sin(t * Math.PI));
    }
  }

  private mine(x: number, y: number, r: number, seed: number, time: number, fade: number): void {
    const { ground, shots, trails } = this.layers, { solid, mine, glow } = this.atlas, bob = Math.sin(time * 2.4 + seed) * 2;
    for (let i = 0; i < 12; i++) { const a = i * 0.5236 + time * 0.4; arc(ground, solid, x, y, r - 1.5, r, a, a + 0.26, 1, GREEN, 0.34 * fade); }
    if (drawBit(shots, 'mine', x, y, time, !!this.still?.matches || !settings.flashes)) return;
    shots.sprite(mine, x, y + bob, WORLD, WORLD, time * 0.6 + seed, WHITE, 1);
    trails.sprite(glow, x, y + bob, 0.26, 0.26, 0, GREEN, fade);
  }
}
