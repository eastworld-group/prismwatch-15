import { pale } from './dress';
import type { WeaponLight } from './finish';
import { iceStream, wears } from './elements';
import { formsFor } from './forms';
import { Ray } from './ray';
import type { SimState, WeaponState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { COMBAT, WEAPONS } from '../../data/weapons';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import type { Enemies } from './enemies';
import { weaponNumber } from './shots';
import { clamp, extent, ICE, type Layers, lerp, RED, WHITE, WORLD } from './paint';

/** The crystal of the Ice set splits white light, so every beam has its own cold colour. */
const PRISM = [0x4fc3ff, 0x9d8bff, 0x54f0dc, 0xd58bff] as const;
const JET = WEAPONS.find((w) => w.id === 'scorch-jet'), JET_REACH = JET?.range ?? 330;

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
  private splits = 0;
  private main = false;
  private fireMain = false;
  private sparkIn = 0;
  /** A boss is about to strike: ice stays a thin row of crystals. */
  quiet = false;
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
  private rank = 1;
  private fireRank = 1;
  private readonly coal = Array.from({length: 4}, () => ({x:0, y:0, life:0, tint:0}));
  private laser = 0;
  /** Half the width of the giant beam at the first level, or 0. */
  private wide = 0;
  /** A better laser is thicker, too. */
  private grow = 1;
  private frost = 0;
  /** The Ice set: its lasers are prism light. */
  private prism = false;
  private colours = 0;
  /** The full Ice set: the lasers are streams of ice. */
  private icy = false;
  private streams = 0;
  calm = false;
  private step = 0;
  private first = false;
  /** Made with the first beam: helpers and most weapons never need one. */
  private ray?: Ray;

  private readonly forms;
  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Pick<Effects, 'burst'>, private readonly light?: WeaponLight) { this.forms = formsFor(atlas, layers); }

  sizeFrom(state: Readonly<SimState>): void {
    this.tier = state.config.gunTier;
    this.prism = state.config.robot === 'isla';
    this.icy = wears(state, 'zero');
    this.laser = Math.sqrt(weaponNumber(state, 'lance-laser', 'dps') / LASER);
    this.wide = weaponNumber(state, 'lance-laser', 'wide');
    this.grow = 1 + 0.06 * Math.max(0, state.config.gunTier - 1);
    this.frost = Math.sqrt(weaponNumber(state, 'cryo-beam', 'dps') / CRYO);
    this.far = weaponNumber(state, 'scorch-jet', 'far');
    this.half = Math.acos(Math.min(1, weaponNumber(state, 'scorch-jet', 'cone') || 0.92));
    this.jets = Math.max(1, weaponNumber(state, 'scorch-jet', 'beams'));
  }

  clear(): void { this.heat = 0; this.ray?.clear(); for (const c of this.coal) c.life = 0; for (const cone of this.cones) cone.flame = 0; }

  draw(weapons: readonly WeaponState[], enemies: Enemies, gun: Muzzle, time: number, dt: number, partnerSlot = -1, partner = false, boss?: SimState['boss']): void {
    this.heat = this.roots = this.splits = this.colours = this.streams = 0;
    if (this.calm) time = 0;
    this.step = dt;
    this.sparkIn -= dt;
    for (const c of this.coal) {
      if (c.life <= 0) continue;
      const fade = c.life / .52;
      c.life -= dt;
      this.layers.ground.sprite(this.atlas.glow,c.x,c.y,.9,.26,0,c.tint,fade*.8);
      this.layers.fx.sprite(this.atlas.flame,c.x,c.y-9*fade,.4,.5*fade,0,c.tint,fade);
      if (!this.calm) this.layers.ground.sprite(this.atlas.smoke,c.x,c.y-38*(1-fade),.68,.8,0,0x6f5c62,fade*.6);
    }
    for (const cone of this.cones) cone.lit = false;
    const spark = !this.calm && this.sparkIn <= 0;
    if (spark) this.sparkIn = 0.05;
    for (let i = 0; i < weapons.length; i++) {
      if ((i === partnerSlot) !== partner) continue;
      const w = weapons[i]!;
      if (w.weapon === 'shield-pylon') this.forms.pylon(w, gun.x, gun.y);
      this.main = !!this.light?.owns(i);
      this.first = !i && !partner;
      this.rank = w.rank;
      if (w.weapon === 'scorch-jet') { this.fireMain = this.main; this.fireRank = w.rank; if (w.targets.length) this.point(w, enemies, dt, spark); continue; }
      if (w.weapon !== 'lance-laser' && w.weapon !== 'cryo-beam') continue;
      // A beam from his back or his hip stays thin, so the main gun is what you see.
      const damage = w.weapon === 'lance-laser' ? this.laser : this.frost;
      const { end } = w, size = (i ? 0.58 : 0.82 + 0.09 * this.tier) * clamp(damage || 1, 0.8, 1.6);
      if (end) {
        // The rules stop at the field's edge. The sky goes on.
        const from = TUNING.gun, giant = !i && this.wide > 0, k = (w.targets.length && !giant) || end.y > 2 ? 1 : (from.y + extent.sky + 30) / Math.max(1, from.y - end.y);
        const x = from.x + (end.x - from.x) * k, y = from.y + (end.y - from.y) * k;
        if (giant) this.giant(gun, x, y, w.ramp, time);
        else this.lance(gun, x, y, w.ramp, time, spark, w.targets.length > 0, size);
        this.heat = Math.max(this.heat, 0.45 + w.ramp * 0.55);
      }
      let aimed = !!end;
      for (const id of w.targets) {
        const e = enemies.find(id);
        // The aimed beam is drawn already. The others split off to enemies beside it.
        if (!e || e.dead) continue;
        if (aimed && end && beside(TUNING.gun, end, e.x, e.y) <= e.size + 0.5 + (i || !this.wide ? COMBAT.beamEdge : this.wide * COMBAT.giant.grow[w.rank - 1]!)) continue;
        aimed = false;
        if (w.weapon === 'lance-laser') {
          const dx = e.x - gun.x, dy = e.y - gun.y;
          const scale = w.rank === 4 ? Math.max(1, 1100 / Math.max(1, Math.hypot(dx, dy))) : 1;
          this.lance(gun, gun.x + dx * scale, gun.y + dy * scale, w.ramp, time, spark, true, size);
          this.heat = Math.max(this.heat, 0.45 + w.ramp * 0.55);
        } else {
          this.cryo(gun, e.x, e.y, this.calm ? 0 : time + id, spark, size);
          this.heat = Math.max(this.heat, 0.35);
        }
      }
    }
    const main = weapons[0];
    // The sim targets a distant boss only when the main jet has no nearby
    // prey. Read that decision directly. No extra projectile or splash hits.
    if (!partner && boss && main?.weapon === 'scorch-jet' && main.targets[0] === boss.id) {
      const enemy = enemies.find(boss.id);
      if (enemy && !enemy.dead) {
        const mark = boss.duel && boss.attack?.marks.find(m => m.lit < m.need);
        this.fireballs(gun,mark || enemy,time,spark);
      }
    }
    if (this.calm) this.ray?.clear();
    else this.ray?.after(dt);
    for (const cone of this.cones) {
      cone.flame = clamp(cone.flame + (cone.lit ? dt * 7 : -dt * 4), 0, 1);
      if (cone.flame > 0) this.scorch(gun, time, cone.flame, cone.at);
    }
  }

  /** Split away from the last third of the cone. An impact and a trail at
   * the same time read as sustained fire even on a phone dropping frames. */
  private fireballs(gun: Muzzle, target: Muzzle, time: number, spark: boolean) {
    const dx = target.x-gun.x, dy = target.y-gun.y, distance = Math.hypot(dx,dy);
    const reach = JET_REACH + this.far;
    if (distance <= reach) return;
    const start = reach*.68/distance, turn = Math.atan2(dy,dx);
    const tint = this.tier >= 8 ? 0x39baff : this.tier >= 5 ? 0xff490c : 0xff921e;
    const { fx } = this.layers, { flame, glow, soft } = this.atlas;
    const count = Math.min(6,Math.ceil((distance-reach*.68)/90));
    for (let i=0;i<count;i++) {
      const phase = (i + (this.calm ? .5 : (time*4)%1))/count;
      const f = start+(1-start)*phase;
      const x = gun.x+dx*f, y = gun.y+dy*f;
      const tail = 39/distance;
      fx.line(soft,x-dx*tail,y-dy*tail,x,y,1,13,tint,0,.8);
      fx.sprite(glow,x,y,.85,.85,0,tint,.75);
      fx.sprite(flame,x,y,.58,.84,turn-Math.PI/2,tint,.95);
      fx.sprite(glow,x,y,.33,.33,0,0xfff7c4,1);
    }
    fx.sprite(glow,target.x,target.y,1.12,1.12,0,tint,.6);
    if (spark) this.effects.burst(target.x,target.y,2,115,.32,2.3,tint);
  }

  /** The sim lists each primary target followed by everyone inside its cone. */
  private point(w: WeaponState, enemies: Enemies, dt: number, spark: boolean): void {
    for (let n = 0; n < this.cones.length; n++) {
      const cone = this.cones[n]!;
      let at = cone.at;
      if (n < this.jets) for (const id of w.targets) {
        const e = enemies.find(id);
        if (!e || e.dead) continue;
        const dx = e.x - TUNING.gun.x, dy = e.y - TUNING.gun.y, a = Math.atan2(dy, dx);
        if (this.covered(n, a)) continue;
        cone.lit = true;
        at = a;
        const tint = this.fireMain && this.tier >= 8 ? 0x53dfff : 0xff7621;
        const c = this.coal[n];
        if (c) { c.x = e.x; c.y = e.y + 12; c.tint = tint; c.life = .52; }
        if (spark && n < 2) this.effects.burst(e.x,e.y,2,90,.28,2,tint);
        break;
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

  // The faint fan shows where it burns. The fire itself is one tight stream down the middle.
  private scorch(gun: Muzzle, time: number, burn: number, jet: number): void {
    const reach = JET_REACH + this.far;
    const tier = this.fireMain ? this.tier : 0;
    const hue = tier >= 9 ? 0x348cff : tier >= 8 ? 0x32baff : tier >= 5 ? 0xff4010 : tier >= 4 ? 0xff8420 : 0;
    this.wedge(gun, jet, this.half, reach, hue || 0xff4a14, 0.05 * burn);
    if (this.fireMain) {
      const d = reach * .56;
      this.light?.trail(gun.x + Math.cos(jet) * d, gun.y + Math.sin(jet) * d, jet + Math.PI / 2, d, burn);
      this.light?.along(gun.x, gun.y, gun.x + Math.cos(jet) * reach * 0.9, gun.y + Math.sin(jet) * reach * 0.9, 24, 0xffc070, burn, false);
    }
    this.forms.jet(this.fireRank, gun.x, gun.y, jet, this.half, reach, burn, time, hue, tier >= 5 && tier < 8);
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
      const f = (time * .48 + i / 2) % 1;
      fx.sprite(glow, gun.x + dx * f, gun.y + dy * f, 1.15, 0.33, angle, tint,
        alpha * Math.min(1, f * 10, (1 - f) * 8));
    }
  }

  /** The colour a tier gives to the main beam, or 0 for its own. */
  private get hue(): number { return this.main && this.light && this.light.stage >= 2 ? this.light.hue(0, this.splits) : 0; }

  private accent(gun: Muzzle, x: number, y: number) {
    if (!this.main) return;
    const dx = x - gun.x, dy = y - gun.y, d = Math.hypot(dx, dy), f = Math.min(.71, 220 / (d || 1));
    this.light?.trail(gun.x + dx * f, gun.y + dy * f, Math.atan2(dx, -dy), d * f, 1, Math.min(70, d * (1 - f)));
  }

  private giant(gun: Muzzle, x: number, y: number, ramp: number, time: number): void {
    this.accent(gun, x, y);
    this.splits++;
    // Its square end must never show at the side of the picture.
    const dx = x - gun.x, dy = y - gun.y, far = 1 + 140 / (Math.hypot(dx, dy) || 1);
    this.forms.giant(this.rank, gun.x, gun.y, gun.x + dx * far, gun.y + dy * far, time, ramp, this.wide * COMBAT.giant.grow[this.rank - 1]!, this.hue);
    if (this.main) this.light?.along(gun.x, gun.y, x, y, this.wide * 0.8, 0xffa53a, 1, false);
  }

  private lance(gun: Muzzle, x: number, y: number, ramp: number, time: number, spark: boolean, hits: boolean, size: number): void {
    this.accent(gun, x, y);
    if (this.icy) { this.ice('lance-laser', gun, x, y, time, size, spark && hits); return; }
    const hue = this.hue, mythic = !!hue && this.light?.stage === 6, prism = mythic ? hue : this.prism ? PRISM[this.colours++ % PRISM.length]! : 0, red = hue || prism || RED;
    // The beam out of his hands. Those that split off it, and every other one, stay thin and plain.
    if (this.first && !this.calm && !this.splits) {
      this.splits++;
      this.forms.fire('lance-laser', this.rank, gun.x, gun.y); this.forms.lead();
      const width = this.grow * (this.rank > 1 ? 4 + this.rank * 5 : Math.min(12, size * WORLD * lerp(8, 11, ramp))) * (1 + 0.06 * (this.main ? this.light?.stage ?? 0 : 0));
      (this.ray ??= new Ray(this.layers, this.atlas)).draw(gun, x, y, this.step, { width, rank: this.rank, deep: this.main && this.light?.stage === 4 ? 0xff9a1f : red, tint: hue ? pale(hue) : prism ? WHITE : 0xffa05a, ramp, hits, light: this.forms.level, rainbow: mythic, stage: this.main ? this.light?.stage ?? 0 : 0 });
      if (this.main) this.light?.along(gun.x, gun.y, x, y, width, hue ? pale(hue) : prism || 0xffb27a);
      if (hits && spark) this.effects.burst(x, y, ramp > 0.5 ? 3 : 1, 150 + ramp * 120, 0.26, 2.4 + ramp * 1.4, prism || 0xff8a5c);
      return;
    }
    if (this.rank > 1) return this.forms.beam('lance-laser', this.rank, gun.x, gun.y, x, y, time, (0.85 + ramp * 0.23) * Math.min(1.2, size), hits, hue || prism, this.grow);
    if (this.calm) time = 0;
    const { fx } = this.layers, { soft, glow, flare } = this.atlas;
    const split = this.splits++, alpha = split === 0 ? 1 : split < 3 ? .73 : .46;
    const w = (split ? 1 : this.grow) * Math.min(split ? 4 : 7, size * WORLD * lerp(3.5, 6.2, ramp)), hot = lerp(0.62, 1, ramp) * alpha;
    fx.line(soft, gun.x, gun.y, x, y, w * 2.6, w * 3.2, red, 0.42 * hot, 0.5 * hot);
    fx.line(soft, gun.x, gun.y, x, y, w * 1.25, w * 1.4, red, hot, hot);
    fx.line(soft, gun.x, gun.y, x, y, w * 0.55, w * 0.62, prism ? 0xffffff : 0xffe2d2, alpha, alpha);
    this.root(gun, x - gun.x, y - gun.y, time, prism || 0xffa07a, hot);
    if (!split) fx.sprite(glow, gun.x, gun.y, 0.3 + w / 34, 0.3 + w / 34, 0, red, 0.9);
    if (!hits || split > 2) return;
    fx.sprite(glow, x, y, 0.35 + w / 22, 0.35 + w / 22, 0, red, 0.9);
    fx.sprite(flare, x, y, 0.3 + ramp * 0.5, 0.3 + ramp * 0.5, time * 1.2, 0xffe9d8, alpha);
    if (!this.calm && spark) this.effects.burst(x, y, ramp > 0.5 ? 3 : 1, 150 + ramp * 120, 0.26, 2.4 + ramp * 1.4, prism || 0xff8a5c);
  }

  /** Cold is solid: it throws ice. */
  private cryo(gun: Muzzle, x: number, y: number, time: number, spark: boolean, size: number): void {
    this.accent(gun, x, y);
    this.ice('cryo-beam', gun, x, y, time, Math.min(1.15, size), spark);
  }

  private ice(weapon: 'cryo-beam' | 'lance-laser', gun: Muzzle, x: number, y: number, time: number, size: number, spark: boolean): void {
    // Ice as a second weapon stays a thin row of crystals, so that the main weapon is what you see.
    const order = this.streams++;
    if (!order) this.forms.fire(weapon, this.rank, gun.x, gun.y);
    iceStream(this.layers, this.atlas, gun.x, gun.y, x, y, this.calm ? 0 : time, this.rank, clamp(size, 0.8, 1.2), (this.main || this.first) && !this.quiet ? order : order + 1, weapon === 'cryo-beam' || this.rank > 2, this.calm || this.streams > 6 ? 0.7 : 1, this.hue, this.main && this.light?.stage === 5);
    if (!order && this.main) this.light?.along(gun.x, gun.y, x, y, 16, ICE, 1, false);
    if (spark && !this.calm && order < 3) this.effects.burst(x, y, 1, 120, 0.36, 2.8, ICE);
  }
}
