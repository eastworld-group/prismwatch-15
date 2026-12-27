import type { WeaponLight } from './finish';
import { formsFor } from './forms';
import type { Point } from '../../contracts/art';
import type { EntityId, WeaponId } from '../../contracts/ids';
import { PROJECTILE_KINDS, type ProjectilePool, type SimState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { CARDS } from '../../data/cards';
import { COMBAT, WEAPONS } from '../../data/weapons';
import type { CardEffect } from '../../contracts/content';
import { JOIN } from './aim';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import { AMBER, arc, BLUE, GREEN, type Layers, type Pic, WHITE, WORLD } from './paint';

export const CHARGE = PROJECTILE_KINDS.indexOf('charge'), DRONE = PROJECTILE_KINDS.indexOf('drone'), BOLT = PROJECTILE_KINDS.indexOf('bolt'), SLUG = PROJECTILE_KINDS.indexOf('slug'), BLADE = PROJECTILE_KINDS.indexOf('blade'), BOULDER = PROJECTILE_KINDS.indexOf('boulder'), ROCKET = PROJECTILE_KINDS.indexOf('rocket');

export const MISSILE = PROJECTILE_KINDS.indexOf('missile'), MINI = PROJECTILE_KINDS.indexOf('mini-missile'), QUEEN = PROJECTILE_KINDS.indexOf('queen'), BOUNCE = PROJECTILE_KINDS.indexOf('bounce'), RING = PROJECTILE_KINDS.indexOf('ring'), WAVE = PROJECTILE_KINDS.indexOf('wave');
export const swarm = (kind: number) => kind === MISSILE || kind === MINI || kind === QUEEN;

/** Rings and waves wait at the gun without a size until their turn comes. */
const front = (kind: number) => kind === RING || kind === WAVE;

export const bladePic = (atlas: Atlas, across: number): Pic => across >= 80 ? atlas.saw : across >= 49 ? atlas.cutter : atlas.blade;
/** A stronger rocket burns longer and bursts wider. The rocket itself stays small. */
export const rocketScale = (radius: number): number => Math.min(1.2, 0.8 + radius / 500);

// The live sim exposes the firing slot. Staged previews have only kind and position.
type SourcedPool = ProjectilePool & { readonly source?: Uint16Array; readonly previewWidth?: Float32Array };
const PARTNER_KIND: Partial<Record<WeaponId, number>> = {
  'seeker-missiles': PROJECTILE_KINDS.indexOf('missile'), 'siege-rocket': PROJECTILE_KINDS.indexOf('rocket'),
  'gravity-charge': CHARGE, 'buzz-blade': BLADE, 'ray-gun': RING, 'sonic-horn': WAVE,
};

function fromPartner(pool: SourcedPool, i: number, slot: number, weapon: WeaponId): boolean {
  if (pool.kind[i] !== PARTNER_KIND[weapon] && !(pool.kind[i] === QUEEN && weapon === 'seeker-missiles')) return false;
  if (pool.source) return pool.source[i] === slot;
  const origin = pool.kind[i] === BLADE || front(pool.kind[i]!) ? TUNING.gun : TUNING.racks[0]!;
  return Math.abs(pool.prevX[i]! - origin.x) < 65 && Math.abs(pool.prevY[i]! - origin.y) < 65;
}

/** Strokes for all rings of light together in the effects layer, less what waves of sound need. The rest stays free for everything else that glows. */
const RING_LINES = 3400, WAVE_LINES = 36, FEWEST = 1200;
/** How finely one ring is drawn while this many are on their way: a lot of them share the room there is. */
export function ringLook(size: number, rings: number, waves = 0): { readonly parts: number; readonly lines: 1 | 2 } {
  const fine = size > 90 ? 40 : 28, room = Math.max(FEWEST, RING_LINES - waves * WAVE_LINES) / Math.max(1, rings);
  // Two lines as long as they still look round, then a single one.
  const lines = room >= 40 ? 2 : 1;
  return { parts: Math.max(12, Math.min(fine, Math.floor(room / lines))), lines };
}

const POINTS = 12;
/** Trails that may go on glowing after their missile is gone. */
const EMBERS = 120;
const FADE = 0.14;

/** Trail look by projectile kind. `gap` is the distance between two remembered points. */
const LOOK = [
  { gap: 11, width: 8, tint: GREEN, hot: 0xd9ffe0, flame: 0.34 },
  { gap: 6, width: 4.5, tint: 0x9af5b4, hot: 0xeafff0, flame: 0.2 },
  { gap: 11, width: 13, tint: 0xff7a3c, hot: 0xffe2b0, flame: 0.62 },
  { gap: 9, width: 10, tint: 0x9c80ff, hot: 0x9affcc, flame: 0.7 },
  { gap: 5, width: 3.6, tint: 0x8dffae, hot: 0xd9ffe0, flame: 0.24 },
  { gap: 7, width: 9, tint: 0xff3a2a, hot: 0xff8a5a, flame: 0.5 },
  { gap: 9, width: 9, tint: AMBER, hot: 0xfff0c0, flame: 0.3 },
  { gap: 9, width: 0, tint: BLUE, hot: 0xd6f1ff, flame: 0 },
  { gap: 12, width: 34, tint: 0xc98a4a, hot: 0xffd9a0, flame: 0 },
  { gap: 6, width: 7, tint: AMBER, hot: 0xfffbd6, flame: 0 },
  { gap: 12, width: 14, tint: GREEN, hot: 0xd9ffe0, flame: 0.4 },
  { gap: 14, width: 0, tint: 0x5dff9e, hot: 0xe9fff2, flame: 0 },
  { gap: 14, width: 0, tint: BLUE, hot: 0xe4f6ff, flame: 0 },
] as const;

const DEFS = new Map(WEAPONS.map((w) => [w.id, w])), CARD = new Map(CARDS.map((c) => [c.id, c.effect]));
const ROCKET_RADIUS = DEFS.get('siege-rocket')!.ranks[0]!.stats['splash']!;
const GRAVITY = DEFS.get('gravity-charge')!.ranks[0]!.stats['splash']!;
/** One number of a weapon as the rules use it now, with everything from gear and cards: all additions first, then the factors. */
export function weaponNumber({ weapons, config, cards }: Readonly<SimState>, weapon: WeaponId, key: string): number {
  const held = weapons.find((w) => w.weapon === weapon);
  if (!held) return 0;
  let sum = DEFS.get(weapon)!.ranks[held.rank - 1]?.stats[key] ?? 0, mul = 1;
  const add = (e: CardEffect): void => {
    if (e.kind === 'all') e.effects.forEach(add);
    else if (e.kind === 'weapon' && e.weapon === weapon) { sum += e.add?.[key] ?? 0; mul *= e.mul?.[key] ?? 1; }
  };
  config.effects.forEach(add);
  for (const id of cards) { const e = CARD.get(id); if (e) add(e); }
  return sum * mul;
}

interface ShotView { lift: number; startX: number; startY: number; id: EntityId; target: EntityId; kind: number; x: number; y: number; turn: number; age: number; fade: number; /** From the robot's gun, not from the wall. */ own: boolean; partner: boolean; /** Of the partner, but still waiting at the gun. */ waits: boolean; offsetX: number; offsetY: number; n: number; head: number; readonly tx: Float32Array; readonly ty: Float32Array }

/** What he shoots stays smooth and glowing. Only figures are drawn in pixels. */
export class Shots {
  // Reindex the previous frame by id. The sim swaps slots as shots land.
  private readonly heads = new Int32Array(TUNING.maxProjectiles);
  private readonly next = new Int32Array(TUNING.maxProjectiles);
  private readonly views: (ShotView | undefined)[] = new Array(TUNING.maxProjectiles);
  private readonly live: ShotView[] = new Array(TUNING.maxProjectiles);
  private count = 0;
  private readonly embers: ShotView[] = new Array(EMBERS);
  private fading = 0;
  private readonly spare: ShotView[] = Array.from({ length: TUNING.maxProjectiles + EMBERS }, () => ({
    lift: 1, startX: 0, startY: 0, id: 0, target: 0, kind: 0, x: 0, y: 0, turn: 0, age: 0, fade: 1, own: false, partner: false, waits: false,
    offsetX: 0, offsetY: 0, n: 0, head: 0, tx: new Float32Array(POINTS), ty: new Float32Array(POINTS),
  }));
  private readonly bodies: readonly Pic[];
  blade = 48;
  roll = 96;
  splash = ROCKET_RADIUS;
  gravity = GRAVITY;
  quiet = false;
  /** Rings of light and waves of sound on their way in this frame. */
  private rings = 0;
  private waves = 0;
  calm = false;
  // Working copy of one trail, tail first.
  private readonly px = new Float32Array(POINTS + 1);
  private readonly py = new Float32Array(POINTS + 1);

  private readonly forms;
  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects?: Effects, private readonly light?: WeaponLight) {
    this.forms = formsFor(atlas, layers);
    this.bodies = PROJECTILE_KINDS.map((k) => k === 'bounce' ? atlas.slug : k === 'queen' ? atlas.missile : k === 'wave' ? atlas.shock : atlas[k]);
  }

  sizeFrom(state: Readonly<SimState>): void {
    this.forms.sizeFrom(state);
    this.blade = weaponNumber(state, 'buzz-blade', 'width') || 48;
    this.roll = weaponNumber(state, 'siege-rocket', 'roll') || 96;
    this.splash = weaponNumber(state, 'siege-rocket', 'splash') || ROCKET_RADIUS;
    this.gravity = weaponNumber(state, 'gravity-charge', 'splash') || GRAVITY;
  }

  clear(): void {
    this.forms.clear();
    for (let i = 0; i < this.count; i++) this.spare.push(this.live[i]!);
    for (let i = 0; i < this.fading; i++) this.spare.push(this.embers[i]!);
    this.fading = this.count = 0;
  }

  get tracked(): number {
    return this.count;
  }

  private match(pool: ProjectilePool): void {
    const { heads, next, views } = this;
    heads.fill(-1);
    for (let i = 0; i < pool.count; i++) {
      const key = pool.id[i]! % heads.length;
      next[i] = heads[key]!;
      heads[key] = i;
      views[i] = undefined;
    }
    for (let i = 0; i < this.count; i++) {
      const v = this.live[i]!;
      let slot = heads[v.id % heads.length]!;
      while (slot >= 0 && pool.id[slot] !== v.id) slot = next[slot]!;
      if (slot >= 0) { views[slot] = v; continue; }
      if (swarm(v.kind)) this.effects?.missile(v.x, v.y, v.target, v.kind === QUEEN);
      if (this.fading < EMBERS && v.kind !== BOUNCE && v.kind !== BLADE && v.kind !== RING && v.kind !== WAVE) this.embers[this.fading++] = v;
      else this.spare.push(v);
    }
    this.count = pool.count;
  }

  draw(pool: ProjectilePool, alpha: number, dt: number, launched: (x: number, y: number, kind: number, partner?: boolean) => void, muzzle?: Point, partnerSlot = -1, partnerMuzzle?: Point, partnerWeapon?: WeaponId, screenDt = dt): void {
    this.forms.begin(dt, this.calm, this.quiet || pool.count > 40);
    this.match(pool);
    let bursts = 0;
    const { views, layers, atlas } = this, { source, previewWidth } = pool as SourcedPool;
    this.rings = this.waves = 0;
    if (!this.quiet) for (let i = 0; i < pool.count; i++) if (pool.size?.[i]) { this.rings += Number(pool.kind[i] === RING); this.waves += Number(pool.kind[i] === WAVE); }
    // Keep the whole trail history for turns and speed changes. Sample it
    // more sparsely at 4×, including trails left by the last volley.
    const step = pool.count > 380 ? 3 : pool.count > 160 ? 2 : 1;
    const friendlyStep = this.quiet ? (pool.count + this.fading > 60 ? 3 : 2) : step;
    // Many trails lie on top of each other and add up, so each one gets dimmer.
    const light = pool.count > 60 ? Math.max(0.42, 1 - (pool.count - 60) / 260) : 1;
    for (let i = 0; i < pool.count; i++) {
      const id = pool.id[i]!, px = pool.prevX[i]!, py = pool.prevY[i]!, vx = pool.vx[i]!, vy = pool.vy[i]!;
      let x = pool.x[i]!, y = pool.y[i]!, v = views[i], fresh = false;
      if (v) {
        if (Math.abs(x - px) + Math.abs(y - py) < 90) { x = px + (x - px) * alpha; y = py + (y - py) * alpha; }
      } else {
        v = this.spare.pop()!;
        v.id = id; v.kind = pool.kind[i]!; v.n = v.head = 0; v.age = v.turn = 0; v.fade = 1;
        v.own = source ? source[i] === 0 : Math.abs((x - TUNING.gun.x) * vy - (y - TUNING.gun.y) * vx) < 14 * Math.hypot(vx, vy);
        v.partner = v.waits = false;
        if (partnerMuzzle && partnerWeapon && fromPartner(pool, i, partnerSlot, partnerWeapon)) {
          v.waits = true;
        } else if (v.kind !== BOUNCE && !previewWidth && dt > 0) launched(x, y, v.kind);
        fresh = true;
      }
      // It leaves the helper when it first shows, and several fronts of one shot do so one after the other.
      if (v.waits && partnerMuzzle && (!front(v.kind) || pool.size?.[i])) {
        v.waits = false; v.partner = true; v.age = 0;
        v.offsetX = partnerMuzzle.x - x;
        v.offsetY = partnerMuzzle.y - y;
        launched(partnerMuzzle.x, partnerMuzzle.y, v.kind, true);
      }
      if (v.partner) {
        // Freeze the launch offset, even if the robot turns before this shot rejoins the sim.
        const remaining = Math.max(0, 1 - v.age / 0.1);
        x += v.offsetX * remaining * remaining;
        y += v.offsetY * remaining * remaining;
      } else if (!previewWidth && (v.kind === SLUG || v.kind === BLADE || v.kind === BOULDER || v.kind === MISSILE || v.kind === QUEEN) && v.own && muzzle) {
        const dx = x - TUNING.gun.x, dy = y - TUNING.gun.y, off = 1 - Math.sqrt(dx * dx + dy * dy) / JOIN;
        if (off > 0) { x += (muzzle.x - TUNING.gun.x) * off; y += (muzzle.y - TUNING.gun.y) * off; }
      }
      // Bend just the first fraction of a second. The trail samples the drawn path too.
      if (fresh) {
        const missile = v.kind === MISSILE || v.kind === QUEEN || v.kind === ROCKET;
        v.lift = missile && !this.calm && !previewWidth && !v.partner && source && source[i]! < 0x8000 &&
          Math.abs(y - TUNING.gun.y) < 100 && Math.abs(x - TUNING.gun.x) < 155 ? 0 : 1;
        v.startX = x; v.startY = y;
      }
      if (v.lift < 1 && !this.calm) {
        const t = v.lift, travel = t * (2 - t), pop = 4 * t * (1 - t) * (1 - t);
        x = v.startX + (x - v.startX) * travel;
        y = v.startY + (y - v.startY) * travel - 12 * pop;
        if (bursts++ < 6 && t < 0.7) {
          layers.fx.line(atlas.soft, v.startX, v.startY, v.startX, v.startY - 28, 13, 0, 0xffebac, 0.85 - t, 0);
          layers.fx.sprite(atlas.glow, v.startX, v.startY, 0.44, 0.44, 0, 0xffaf54, 0.7 - t);
        }
        v.lift += screenDt / 0.13;
      }
      if (fresh) this.remember(v, x, y);
      this.live[i] = v; v.target = pool.target[i]!; v.x = x; v.y = y; v.age += dt;
      if (vx !== 0 || vy !== 0) v.turn = Math.atan2(vy, vx) + Math.PI / 2;
      const look = LOOK[v.kind]!, last = (v.head + POINTS - 1) % POINTS, dx = x - v.tx[last]!, dy = y - v.ty[last]!;
      if (dx * dx + dy * dy >= look.gap * look.gap * WORLD * WORLD) this.remember(v, x, y);

      const body = this.bodies[v.kind]!, width = previewWidth?.[i] || (v.kind === BLADE || v.kind === BOULDER ? pool.size?.[i] || undefined : undefined);
      if (this.light?.owns(source?.[i] ?? (v.own ? 0 : -1)) && !v.partner && !v.waits && v.kind !== BOLT &&
          (!front(v.kind) || pool.size?.[i])) {
        const back = Math.min(v.n, POINTS), j = (v.head + POINTS - back) % POINTS;
        const ux = x - v.tx[j]!, uy = y - v.ty[j]!;
        // Come out from under the back edge of wide blades and boulders.
        const d = Math.hypot(ux, uy), inset = Math.min(d * .62, (width ?? 0) * .44), f = inset / (d || 1);
        this.light.trail(x - ux * f, y - uy * f, Math.atan2(ux, -uy), d - inset, light);
      }
      this.trail(v, 1, v.kind === BOLT ? step : friendlyStep, light);
      if (this.forms.shot(pool, i, x, y, v.turn, v.age, width || pool.size?.[i] || (v.kind === BLADE ? this.blade : v.kind === BOULDER ? this.roll : 0), fresh)) continue;
      const flick = this.calm ? 1 : 0.88 + 0.12 * Math.sin(v.age * 4 + id);
      if (swarm(v.kind) || v.kind === ROCKET) {
        const heavy = v.kind === ROCKET, big = v.kind === QUEEN;
        // Wall guns have their own blasts and never inherit the handheld rocket's size.
        const wall = source && source[i]! >= WEAPONS.length;
        const size = heavy && !wall ? rocketScale(width || this.splash) : v.kind === MINI ? 0.52 : big ? WORLD * 1.5 : WORLD;
        const flame = size * flick, back = size * 19;
        const bx = x - Math.sin(v.turn) * back, by = y + Math.cos(v.turn) * back;
        if (heavy) {
          layers.trails.sprite(atlas.flame, bx, by, 0.5 * size, 0.4 * flame, v.turn + Math.PI, 0xffad35, 1);
          layers.trails.sprite(atlas.glow, bx, by, 0.28 * flame, 0.47 * flame, v.turn, 0xfff7b0, 0.92);
        } else layers.trails.sprite(atlas.glow, bx, by, look.flame * 0.62 * flame, look.flame * flame, v.turn, look.hot, 0.95);
        layers.shots.sprite(body, x, y, size, size, v.turn, WHITE, 1);
      } else if (v.kind === BOUNCE) {
        const tx = x - Math.sin(v.turn) * 34, ty = y + Math.cos(v.turn) * 34;
        layers.trails.line(atlas.soft, tx, ty, x, y, 3, 16, 0xff8d2c, 0, 1);
        layers.trails.line(atlas.soft, tx, ty, x, y, 1, 7, look.hot, 0, 1);
        layers.shots.sprite(body, x, y, 0.95, 0.95, (this.calm ? 0 : v.age * 4) + id, WHITE, 1);
        layers.fx.sprite(atlas.glow, x, y, 0.45, 0.45, 0, AMBER, 0.78);
      } else if (v.kind === RING || v.kind === WAVE) {
        const size = previewWidth?.[i] || (pool.size?.[i] ?? 0);
        if (size && v.kind === RING) this.ring(v, x, y, size, light);
        else if (size) this.wave(v, x, y, size, light);
      } else if (v.kind === BOLT) {
        // Hostile: over every weapon effect, and never faded.
        const beat = 1 + 0.12 * Math.sin(v.age * 26 + id);
        layers.foeLight.sprite(atlas.glow, x, y, 0.5 * beat, 0.5 * beat, 0, 0xff3a2a, 0.8);
        layers.foes.sprite(body, x, y, beat * WORLD, beat * WORLD, v.turn, WHITE, 1);
      } else if (v.kind === BLADE) {
        // Its path is straight, so its trail is one streak: long when it is fast, gone where it turns round.
        const across = width || this.blade, k = across / 48, speed = Math.hypot(vx, vy) || 1, tail = Math.min(110, speed * 4.5), tx = x - (vx / speed) * tail, ty = y - (vy / speed) * tail, spin = (this.calm ? 0 : v.age * 5) + id;
        layers.trails.line(atlas.soft, tx, ty, x, y, 26 * k, 62 * k, look.tint, 0, 0.8); layers.trails.line(atlas.soft, tx, ty, x, y, 14 * k, 30 * k, look.hot, 0, 0.6);
        layers.trails.sprite(atlas.glow, x, y, 0.95 * k, 0.95 * k, 0, look.tint, 0.7);
        layers.shots.sprite(bladePic(atlas, across), x, y, k, k, spin, WHITE, 1);
        layers.fx.sprite(atlas.ring, x, y, 0.3 * k, 0.3 * k, 0, look.hot, 0.6);
      } else if (v.kind === BOULDER) {
        // It rolls the way it goes,.
        const across = width || this.roll, k = across / 96, side = vx < 0 ? -1 : 1;
        layers.shots.sprite(across >= 86 ? atlas.armouredRock : body, x, y, k, k, this.calm ? 0 : side * v.age * 7, WHITE, 1);
      } else if (v.kind === CHARGE) {
        const k = Math.min(1.6, this.gravity / GRAVITY);
        layers.trails.sprite(atlas.glow, x, y, k, k, 0, 0xb18aff, 0.72);
        layers.fx.sprite(atlas.glow, x, y, 0.48 * k, 0.48 * k, 0, GREEN, 1);
        layers.fx.sprite(atlas.ring, x, y, 0.28 * k, 0.1 * k, -0.35, 0x91ffca, 0.96);
        layers.fx.sprite(atlas.star, x, y, 0.66 * k, 0.66 * k, 0, WHITE, 0.95);
      } else {
        const back = body.h * 0.46 * WORLD, bx = x - Math.sin(v.turn) * back, by = y + Math.cos(v.turn) * back;
        layers.trails.sprite(atlas.glow, bx, by, look.flame * 0.62 * WORLD * flick, look.flame * WORLD * flick, v.turn, look.hot, 0.95);
        const bank = v.kind === DRONE ? Math.sin(v.age * 9 + id) * 0.25 : 0;
        layers.shots.sprite(body, x, y, WORLD, WORLD, v.turn + bank, WHITE, 1);
      }
    }
    let kept = 0;
    for (let i = 0; i < this.fading; i++) {
      const v = this.embers[i]!;
      v.fade -= dt / FADE;
      if (v.fade <= 0) { this.spare.push(v); continue; }
      this.trail(v, v.fade, v.kind === BOLT ? step : friendlyStep, light);
      this.embers[kept++] = v;
    }
    this.fading = kept;
  }

  /** A hoop of green light: a sharp bright line in a soft glow, with two sparks running round it. */
  private ring(v: ShotView, x: number, y: number, size: number, light: number): void {
    if (this.quiet) {
      const scale = size / 72;
      this.layers.fx.sprite(this.atlas.rayFront, x, y, scale, scale, 0, WHITE, 1);
      return;
    }
    const { atlas, layers } = this, look = LOOK[RING]!, beat = this.calm ? 1 : 1 + 0.05 * Math.sin(v.age * 3 + v.id);
    const { parts, lines } = ringLook(size, this.rings, this.waves), line = 2.6 + size * 0.018, soft = line * 4.6 * beat;
    layers.trails.sprite(atlas.glow, x, y, size / 34, size / 34, 0, look.tint, 0.16 * light);
    arc(layers.trails, atlas.solid, x, y, size - soft, size, 0, Math.PI * 2, parts, look.tint, 0.2 * light);
    if (lines > 1) arc(layers.fx, atlas.solid, x, y, size - line * 1.9, size + line * 1.1, 0, Math.PI * 2, parts, look.tint, 0.75);
    arc(layers.fx, atlas.solid, x, y, size - line * 0.7, size + line * 0.3, 0, Math.PI * 2, parts, look.hot, 1);
    if (lines < 2) return;
    for (let i = 0; i < 2; i++) { const at = (this.calm ? 0 : v.age * 9) + v.id + i * Math.PI; layers.fx.sprite(atlas.glow, x + Math.cos(at) * size, y + Math.sin(at) * size, 0.3, 0.3, 0, look.hot, 0.95); }
  }

  /** Curved lines of sound, the first one bright, the others following it. */
  private wave(v: ShotView, x: number, y: number, size: number, light: number): void {
    const { solid } = this.atlas, look = LOOK[WAVE]!, dx = Math.sin(v.turn), dy = -Math.cos(v.turn), n = this.quiet ? 6 : 9;
    for (let line = this.quiet ? 1 : 3; line >= 0; line--) {
      const reach = size * (1 - line * 0.09), back = line * 13, half = (line ? 2.6 - line * 0.5 : 4.2) + (this.calm ? 0 : Math.sin(v.age * 4 - line * 1.4));
      const on = line ? this.layers.trails : this.layers.fx, alpha = line ? (0.8 - line * 0.18) * light : 0.95;
      const baked = this.quiet && !line, strip = baked ? this.atlas.waveFront : solid;
      let px = 0, py = 0, ph = 0;
      for (let i = -n; i <= n; i++) {
        const f = i / n, across = f * reach, behind = back + COMBAT.waveCurve * across * across / size, h = half * (1 - 0.75 * f * f);
        const cx = x - dy * across - dx * behind, cy = y + dx * across - dy * behind;
        if (i > -n) {
          on.quad(strip, px + dx * ph, py + dy * ph, px - dx * ph, py - dy * ph, cx - dx * h, cy - dy * h, cx + dx * h, cy + dy * h, baked ? WHITE : look.tint, alpha, alpha);
          if (!line && !baked) on.quad(solid, px + dx * ph * 0.4, py + dy * ph * 0.4, px - dx * ph * 0.4, py - dy * ph * 0.4, cx - dx * h * 0.4, cy - dy * h * 0.4, cx + dx * h * 0.4, cy + dy * h * 0.4, look.hot, 1, 1);
        }
        px = cx; py = cy; ph = h;
      }
    }
  }

  private remember(v: ShotView, x: number, y: number): void {
    v.tx[v.head] = x; v.ty[v.head] = y;
    v.head = (v.head + 1) % POINTS;
    if (v.n < POINTS) v.n++;
  }

  /** One ribbon from tail to nose. Neighbouring pieces share their corners, so curves show no gaps. */
  private trail(v: ShotView, fade: number, step: number, light: number): void {
    if (v.kind === BLADE || v.kind === BOUNCE || v.kind === RING || v.kind === WAVE) return;
    const { px, py } = this, { soft } = this.atlas, trails = v.kind === BOLT ? this.layers.foeLight : this.layers.trails, look = LOOK[v.kind]!;
    let n = 0;
    for (let k = v.n; k > 0; k -= step) {
      const at = (v.head + POINTS - k) % POINTS;
      px[n] = v.tx[at]!; py[n] = v.ty[at]!; n++;
    }
    // A just-remembered position is already the nose. Appending it again
    // costs a degenerate quad and collapses the normal at the endpoint.
    if (px[n - 1] !== Math.fround(v.x) || py[n - 1] !== Math.fround(v.y)) {
      px[n] = v.x; py[n] = v.y; n++;
    }
    if (n < 2) return;
    let lx = 0, ly = 0, la = 0;
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i + 1 : i, dx = px[b]! - px[a]!, dy = py[b]! - py[a]!, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = i / (n - 1), half = look.width * WORLD * (0.22 + 0.78 * f) * (0.5 + fade * 0.5), alpha = f * (0.35 + f * 0.65) * fade * light;
      const nx = (dy / d) * half, ny = (-dx / d) * half, x = px[i]!, y = py[i]!;
      if (i > 0) trails.quad(soft, px[i - 1]! + lx, py[i - 1]! + ly, px[i - 1]! - lx, py[i - 1]! - ly, x - nx, y - ny, x + nx, y + ny, look.tint, la, alpha);
      lx = nx; ly = ny; la = alpha;
    }
  }
}
