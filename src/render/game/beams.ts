import type { SimState, WeaponState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { WEAPONS } from '../../data/weapons';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import type { Enemies } from './enemies';
import { weaponNumber } from './shots';
import { BLUE, clamp, extent, ICE, type Layers, lerp, noise, RED, settings, WORLD } from './paint';

const SIDES = [-1, 1] as const;
const JET = WEAPONS.find((w) => w.id === 'scorch-jet'), JET_REACH = JET?.range ?? 330;
const TONGUES = 76;
const LASER = WEAPONS.find(w => w.id === 'lance-laser')!.ranks[0]!.stats['dps']!;
const CRYO = WEAPONS.find(w => w.id === 'cryo-beam')!.ranks[0]!.stats['dps']!;

interface Muzzle { readonly x: number; readonly y: number }
/** How far a point lies from the line between two others. */
const beside = (a: Muzzle, b: Muzzle, x: number, y: number) => {
  const dx = b.x - a.x, dy = b.y - a.y, f = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(x - a.x - dx * f, y - a.y - dy * f);
};

export class Beams {
  private roots = 0;
  private sparkIn = 0;
  /** How hard the gun is burning, for its light. */
  heat = 0;
  /** The flames: 0 out, 1 burning, and where each points. */
  private readonly cones = Array.from({ length: 8 }, () => ({ flame: 0, at: -Math.PI / 2, target: 0, lit: false }));
  /** Half the angle of a cone, and how many there are, from gear and cards. */
  half = 0.4;
  jets = 1;
  /** How much further the flame reaches than usual. */
  far = 0;
  tier = 0;
  private laser = 0;
  private frost = 0;
  calm = false;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects) {}

  sizeFrom(state: Readonly<SimState>): void {
    this.tier = state.config.gunTier;
    this.laser = Math.sqrt(weaponNumber(state, 'lance-laser', 'dps') / LASER);
    this.frost = Math.sqrt(weaponNumber(state, 'cryo-beam', 'dps') / CRYO);
    this.far = weaponNumber(state, 'scorch-jet', 'far');
    this.half = Math.acos(Math.min(1, weaponNumber(state, 'scorch-jet', 'cone') || 0.92));
    this.jets = Math.max(1, weaponNumber(state, 'scorch-jet', 'beams'));
  }

  clear(): void { this.heat = 0; for (const cone of this.cones) cone.flame = 0; }

  draw(weapons: readonly WeaponState[], enemies: Enemies, gun: Muzzle, time: number, dt: number, partnerSlot = -1, partner = false): void {
    this.heat = this.roots = 0;
    if (this.calm) time = 0;
    this.sparkIn -= dt;
    for (const cone of this.cones) cone.lit = false;
    const spark = !this.calm && this.sparkIn <= 0;
    if (spark) this.sparkIn = 0.05;
    for (let i = 0; i < weapons.length; i++) {
      if ((i === partnerSlot) !== partner) continue;
      const w = weapons[i]!;
      if (w.weapon === 'scorch-jet') { if (w.targets.length) this.point(w, enemies, dt); continue; }
      if (w.weapon !== 'lance-laser' && w.weapon !== 'cryo-beam') continue;
      // A beam from his back or his hip stays thin, so the main gun is what you see.
      const damage = w.weapon === 'lance-laser' ? this.laser : this.frost;
      const { end } = w, size = (i ? 0.58 : 0.82 + 0.09 * this.tier) * clamp(damage || 1, 0.8, 1.6);
      if (end) {
        // The rules stop at the field's edge. The sky goes on.
        const from = TUNING.gun, k = w.targets.length || end.y > 2 ? 1 : (from.y + extent.sky + 30) / Math.max(1, from.y - end.y);
        this.lance(gun, from.x + (end.x - from.x) * k, from.y + (end.y - from.y) * k, w.ramp, time, spark, w.targets.length > 0, size);
        this.heat = Math.max(this.heat, 0.45 + w.ramp * 0.55);
      }
      let aimed = !!end;
      for (const id of w.targets) {
        const e = enemies.find(id);
        // The aimed beam is drawn already. The others split off to enemies beside it.
        if (!e || e.dead) continue;
        if (aimed && end && beside(TUNING.gun, end, e.x, e.y) <= e.size + 8.5) continue;
        aimed = false;
        if (w.weapon === 'lance-laser') {
          this.lance(gun, e.x, e.y, w.ramp, time, spark, true, size);
          this.heat = Math.max(this.heat, 0.45 + w.ramp * 0.55);
        } else {
          this.cryo(gun, e.x, e.y, time + id, spark, size);
          this.heat = Math.max(this.heat, 0.35);
        }
      }
    }
    for (const cone of this.cones) {
      cone.flame = clamp(cone.flame + (cone.lit ? dt * 7 : -dt * 4), 0, 1);
      if (cone.flame > 0) this.scorch(gun, time, spark, cone.flame, cone.at);
    }
  }

  /** The sim lists each primary target followed by everyone inside its cone. */
  private point(w: WeaponState, enemies: Enemies, dt: number): void {
    for (let n = 0; n < this.cones.length; n++) {
      const cone = this.cones[n]!;
      let at = cone.at;
      if (n < this.jets) for (const id of w.targets) {
        const e = enemies.find(id);
        if (!e || e.dead) continue;
        const dx = e.x - TUNING.gun.x, dy = e.y - TUNING.gun.y, a = Math.atan2(dy, dx);
        if (!this.covered(n, a)) { cone.lit = true; at = a; break; }
      }
      if (!cone.lit) break;
      cone.target = at;
      const delta = at - cone.at;
      cone.at += Math.atan2(Math.sin(delta), Math.cos(delta)) * (cone.flame > 0.05 && !this.calm ? Math.min(1, dt * 14) : 1);
      this.heat = Math.max(this.heat, 0.8);
    }
  }

  private covered(n: number, a: number): boolean {
    for (let k = 0; k < n; k++) if (Math.cos(a - this.cones[k]!.target) >= Math.cos(this.half)) return true;
    return false;
  }

  /** A roaring wedge: white at the muzzle, orange tongues, then red and smoke where its reach ends. */
  private scorch(gun: Muzzle, time: number, spark: boolean, burn: number, jet: number): void {
    const { fx, trails, shots } = this.layers, { soft, glow, flame, smoke } = this.atlas, reach = JET_REACH + this.far, half = this.half;
    const c = Math.cos(jet), s = Math.sin(jet);
    trails.sprite(glow, gun.x + c * reach * 0.55, gun.y + s * reach * 0.55, reach / 62, reach / 62, 0, 0xff5a1e, 0.5 * burn);
    // The body of the flame: a filled wedge under the tongues, so it reads as one jet.
    const roar = (this.calm ? 0.85 : 0.85 + 0.08 * Math.sin(time * 10)) * burn;
    this.root(gun, c * reach, s * reach, time, 0xffb04a, burn);
    this.wedge(gun, jet, half * 0.95, reach, 0xff4a14, 0.75 * roar);
    this.wedge(gun, jet, half * 0.62, reach * 0.86, 0xff8a2a, 0.8 * roar);
    this.wedge(gun, jet, half * 0.3, reach * 0.62, 0xffe0a0, 0.95 * burn);
    const tongues = this.effects.quiet ? 30 : this.jets > 2 ? 48 : TONGUES;
    for (let i = 0; i < tongues; i++) {
      const life = time * (1.5 + noise(i) * 0.7) + noise(i + 40), f = life % 1, turn = Math.floor(life);
      const lean = (noise(i * 3 + turn * 7) - 0.5) * 2, a = jet + lean * half * (0.45 + 0.55 * f), far = (0.04 + 0.96 * f) * reach;
      const x = gun.x + Math.cos(a) * far, y = gun.y + Math.sin(a) * far - f * f * 14, size = lerp(0.4, 2.1, f) * (0.75 + noise(i + 9) * 0.5);
      const tint = f < 0.2 ? 0xffe8a0 : f < 0.42 ? 0xffa23a : f < 0.72 ? 0xff6420 : 0xc22a16, alpha = Math.min(1, f * 7) * (f < 0.6 ? 1 : (1 - f) / 0.4) * burn;
      if (!this.effects.quiet && i % 5 === 0 && f > 0.5) shots.sprite(smoke, x, y - 12, size * 0.9, size * 0.9, i + time, 0x2a1a18, alpha * 0.6 * settings.effects);
      fx.sprite(flame, x, y, size * 0.95, size * 1.2, a + Math.PI / 2 + Math.sin(time * 17 + i) * 0.25, tint, alpha * 0.46);
    }
    fx.line(soft, gun.x, gun.y, gun.x + c * reach * 0.5, gun.y + s * reach * 0.5, 7, 46, 0xffa03c, 0.9 * burn, 0);
    fx.line(soft, gun.x, gun.y, gun.x + c * reach * 0.3, gun.y + s * reach * 0.3, 6, 18, 0xfff3cf, burn, 0);
    fx.sprite(glow, gun.x, gun.y, 0.45, 0.45, 0, 0xffc36a, burn);
    if (spark && burn > 0.5) this.effects.jet(gun.x + c * 40, gun.y + s * 40, 2, 900, 0.42, 4, 0xffb04a, jet, half * 1.8);
  }

  private wedge(gun: Muzzle, jet: number, half: number, reach: number, tint: number, alpha: number): void {
    const l = jet - half, r = jet + half, dx = Math.sin(jet) * 5, dy = Math.cos(jet) * 5;
    this.layers.fx.quad(this.atlas.solid, gun.x + dx, gun.y - dy, gun.x - dx, gun.y + dy,
      gun.x + Math.cos(r) * reach, gun.y + Math.sin(r) * reach, gun.x + Math.cos(l) * reach, gun.y + Math.sin(l) * reach, tint, alpha, 0);
  }

  /** Share the glint across split beams. Keep the travelling highlights on the first few. */
  private root(gun: Muzzle, dx: number, dy: number, time: number, tint: number, alpha: number): void {
    if (this.calm || this.roots >= 3) return;
    const { fx } = this.layers, { glow, flare } = this.atlas;
    if (!this.roots++) {
      fx.sprite(glow, gun.x, gun.y, 0.82, 0.82, 0, tint, 0.82 * alpha);
      fx.sprite(flare, gun.x, gun.y, 0.95, 0.64, time * 2.6, 0xfff8ef, alpha);
    }
    const angle = Math.atan2(dy, dx);
    for (let i = 0; i < 2; i++) {
      const f = (time * 1.12 + i / 2) % 1;
      fx.sprite(glow, gun.x + dx * f, gun.y + dy * f, 1.15, 0.33, angle, tint,
        alpha * Math.min(1, f * 10, (1 - f) * 8));
    }
  }

  private lance(gun: Muzzle, x: number, y: number, ramp: number, time: number, spark: boolean, hits: boolean, size: number): void {
    const { fx } = this.layers, { soft, glow, flare } = this.atlas;
    const w = size * WORLD * lerp(6, 17, ramp) * (this.calm ? 1 : 1 + Math.sin(time * 11) * 0.1), hot = lerp(0.62, 1, ramp);
    fx.line(soft, gun.x, gun.y, x, y, w * 2.6, w * 3.2, RED, 0.42 * hot, 0.5 * hot);
    fx.line(soft, gun.x, gun.y, x, y, w * 1.25, w * 1.4, RED, hot, hot);
    fx.line(soft, gun.x, gun.y, x, y, w * 0.55, w * 0.62, 0xffe2d2, 1, 1);
    this.root(gun, x - gun.x, y - gun.y, time, 0xffa07a, hot);
    fx.sprite(glow, gun.x, gun.y, 0.3 + w / 34, 0.3 + w / 34, 0, RED, 0.9);
    if (!hits) return;
    fx.sprite(glow, x, y, 0.35 + w / 22, 0.35 + w / 22, 0, RED, 0.9);
    fx.sprite(flare, x, y, 0.3 + ramp * 0.5, 0.3 + ramp * 0.5, time * 5, 0xffe9d8, 1);
    if (spark) this.effects.burst(x, y, ramp > 0.5 ? 3 : 1, 150 + ramp * 120, 0.26, 2.4 + ramp * 1.4, 0xff8a5c);
  }

  /** Two strands that wind round each other: told from the laser by shape, not only by colour. */
  private cryo(gun: Muzzle, x: number, y: number, time: number, spark: boolean, size: number): void {
    const { fx } = this.layers, { soft, glow } = this.atlas, dx = x - gun.x, dy = y - gun.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    this.root(gun, dx, dy, time, ICE, 0.9);
    if (!this.calm) size *= 1 + 0.08 * Math.sin(time * 7);
    const nx = -dy / d, ny = dx / d, parts = 14;
    fx.line(soft, gun.x, gun.y, x, y, 13 * WORLD * size, 17 * WORLD * size, 0x3f9fff, 0.36, 0.32);
    fx.line(soft, gun.x, gun.y, x, y, 2 * size, 2.4 * size, ICE, 0.5, 0.5);
    for (const side of SIDES) {
      let px = gun.x, py = gun.y;
      for (let i = 1; i <= parts; i++) {
        const f = i / parts, bend = Math.sin(f * d * 0.045 - time * 15) * 5.5 * WORLD * size * side * Math.min(1, (1 - f) * 6);
        const qx = gun.x + dx * f + nx * bend, qy = gun.y + dy * f + ny * bend;
        fx.line(soft, px, py, qx, qy, 2.4 * size, 2.4 * size, 0x86cdf5, 0.62, 0.62);
        px = qx; py = qy;
      }
    }
    fx.sprite(glow, gun.x, gun.y, 0.3, 0.3, 0, BLUE, 0.8);
    fx.sprite(glow, x, y, 0.5, 0.5, 0, 0x7fd0ff, 0.85);
    if (spark && Math.random() < 0.6) this.effects.burst(x, y, 1, 70, 0.4, 2.6, ICE);
  }
}
