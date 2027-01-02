import type { WeaponId } from '../../contracts/ids';
import { PROJECTILE_KINDS, type ProjectilePool, type WeaponState } from '../../contracts/sim';
import { FORM_NAMES } from '../../data/words';
import { WEAPONS } from '../../data/weapons';
import type { Atlas } from './atlas';
import { AMBER, BLUE, GREEN, ICE, LIGHT, RED, WHITE, type Layers, type Painter, settings } from './paint';
import { pale } from './dress';
import { Lettering } from './text';

const names = new Map(Object.entries(FORM_NAMES).map(([id, list]) => [id, list.map(name => name.toUpperCase())]));
const scenes = new WeakMap<Painter, Forms>();
/** One budget and one announcement across the robot, partner and all their shots. */
export function formsFor(atlas: Atlas, layers: Layers): Forms {
  let forms = scenes.get(layers.fx);
  if (!forms) scenes.set(layers.fx, forms = new Forms(atlas, layers));
  return forms;
}

type Live = ProjectilePool & { source?: Uint16Array; secondary?: Uint8Array; aimX?: Float64Array; aimY?: Float64Array };
const sources: Partial<Record<typeof PROJECTILE_KINDS[number], WeaponId>> = {
  slug: 'popgun', missile: 'seeker-missiles', queen: 'seeker-missiles', blade: 'buzz-blade',
  rocket: 'siege-rocket', boulder: 'siege-rocket', charge: 'gravity-charge', wave: 'sonic-horn', ring: 'ray-gun',
};
const kinds = PROJECTILE_KINDS.map(k => sources[k]);
const sides = [-1, 1] as const;

const LASER_WIDTH = [8, 14, 23, 34] as const;

export class Forms {
  readonly ranks: Partial<Record<WeaponId, number>> = {};
  private readonly slots: WeaponId[] = [];
  private readonly pending: Partial<Record<WeaponId, boolean>> = {};
  private readonly letters: Lettering;
  private label = '';
  private left = 0;
  private flareX = 0;
  private flareY = 0;
  private cooldown = 0;
  private shield = 0;
  private shotRoom = 0;
  private beamRoom = 0;
  private beamLoad = 0;
  private wheels = 0;
  private jets = 0;
  private readonly hits = Array.from({ length: 3 }, () => ({ age: 1, x: 0, y: 0, tint: 0, rank: 1 }));
  private hitRoom = 0;
  private light = 1;
  /** How bright effects may be in this crowd. */
  get level(): number { return this.light; }
  /** The main beam is drawn elsewhere. The next ones still have to know that it is there. */
  lead(): void { this.beamLoad++; }
  private calm = false;

  constructor(private readonly a: Atlas, private readonly l: Layers) {
    this.letters = new Lettering(a);
  }

  clear(): void {
    for (const id of this.slots) { this.ranks[id] = 0; this.pending[id] = false; }
    this.slots.length = this.left = this.cooldown = this.shield = 0;
    for (const h of this.hits) h.age = 1;
  }

  sizeFrom(state: { readonly weapons: readonly Pick<WeaponState, 'weapon' | 'rank'>[] }): void {
    this.slots.length = 0;
    for (const w of state.weapons) {
      const old = this.ranks[w.weapon];
      if (old && old < w.rank) this.pending[w.weapon] = true;
      this.ranks[w.weapon] = w.rank;
      this.slots.push(w.weapon);
    }
  }

  // Shots opens the frame before either beam bank, arcs and hit flashes.
  begin(dt: number, calm: boolean, busy: boolean): void {
    this.calm = calm;
    this.light = busy ? 0.67 : calm ? 0.82 : 1;
    // 44 shot accents + 44 extra beam quads + 9 hit quads + 8 shield
    // quads + 14 glyphs + 1 flare. Jets replace a larger particle pass.
    this.shotRoom = busy ? 24 : 44;
    this.beamLoad = this.jets = this.wheels = 0;
    this.beamRoom = busy ? 28 : 44;
    this.hitRoom = busy ? 1 : 3;
    for (const h of this.hits) {
      if (h.age >= 0.18) continue;
      h.age += dt;
      const f = Math.min(1, h.age / 0.18), k = h.rank * (calm ? 0.075 : 0.04 + 0.06 * f);
      const alpha = this.light * (calm ? 0.38 : 0.83) * (1 - f);
      this.l.fx.sprite(this.a.ring, h.x, h.y, k, k, 0, h.tint, alpha);
      this.l.fx.sprite(this.a.flare, h.x, h.y, k * 4, k * 3, 0.6, WHITE, alpha);
      if (h.rank === 4) this.l.fx.sprite(this.a.shock, h.x, h.y, k * 1.3, k * 1.3, 0, h.tint, alpha * 0.65);
    }
    this.left -= dt;
    if (this.left > 0.62 && !calm && settings.flashes) {
      const f = (this.left - 0.62) / 0.22;
      this.l.fx.sprite(this.a.flare, this.flareX, this.flareY, 2 - f, 1.5 - f, 0.4, 0xffeab5, f * this.light);
    }
    this.shield -= dt;
    if (this.left > 0) this.letters.write(this.l.marks, this.label, 152, 778, 1.05, 0xffedac, Math.min(1, this.left * 5), true);
  }

  /** Says the name of a new form when it is first used. */
  fire(id: WeaponId, rank: number, x: number, y: number, rock = false): void {
    if (this.left > 0 || !this.pending[id]) return;
    this.pending[id] = false;
    this.label = names.get(rock ? 'boulder' : id)![rank - 1]!;
    this.flareX = x; this.flareY = y;
    this.left = 0.84;
  }

  /** Hit events combine every source of one colour on the same target. */
  impact(x: number, y: number, tint: number): void {
    if (!this.hitRoom) return;
    let r = 1;
    for (const w of WEAPONS) {
      const base = LIGHT[w.colour];
      if (base === tint || (tint === LIGHT['yellow'] && base !== BLUE) ||
          (tint === LIGHT['cyan'] && base !== RED) || (tint === LIGHT['magenta'] && base !== GREEN)) {
        r = Math.max(r, this.ranks[w.id] || 1);
      }
    }
    if (r < 2) return;
    for (const h of this.hits) if (h.age >= 0.18) {
      this.hitRoom--;
      h.age = 0; h.x = x; h.y = y; h.tint = tint; h.rank = r;
      break;
    }
  }

  pylon(w: WeaponState, x: number, y: number): void {
    if (w.cooldown > this.cooldown) { this.shield = 0.8; this.fire(w.weapon, w.rank, x, y); }
    this.cooldown = w.cooldown;
    if (this.shield > 0) this.wall(w.rank, x, y, Math.min(1, this.shield * 3));
  }

  wall(r: number, x: number, y: number, alpha: number): void {
    for (let i = 0; i < r; i++) {
      const dx = (i - (r - 1) / 2) * 41, cy = y - 30 + Math.abs(dx) * 0.15;
      this.l.fx.sprite(this.a.cell, x + dx, cy, 0.86, 0.86, 0, r === 4 ? WHITE : ICE, alpha);
      this.l.fx.sprite(r < 3 ? this.a.glow : r === 3 ? this.a.frost : this.a.crystal, x + dx, cy, r < 3 ? 0.7 : r === 3 ? 0.24 : 0.6, r < 3 ? 0.65 : r === 3 ? 0.24 : 0.39, 0, BLUE, alpha);
    }
  }

  /** Outer strands share the muzzle and contact, even on short partner shots. */
  beam(id: WeaponId, r: number, x: number, y: number, tx: number, ty: number, time: number, strength: number, hit: boolean, tint = 0, grow = 1): void {
    this.fire(id, r, x, y);
    const frost = id === 'cryo-beam', bolt = id === 'arc-coil', rail = id === 'rail-driver';
    const colour = tint || (frost ? 0x369bff : rail || bolt ? GREEN : 0xff3425);
    const { fx } = this.l, { soft, glow, flare, ring } = this.a;
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
    const mega = r === 4, lance = id === 'lance-laser', count = mega || lance ? 1 : r, segments = bolt ? (this.light < 0.8 ? 4 : 7) : count === 1 ? 1 : 3;
    // Charge only the difference from the original pass, including its endpoint sprites.
    const replaced = frost ? 32 : bolt ? 5 : rail ? (d >= 75 ? 8 : 2) : hit ? 9 : 7;
    const cost = Math.max(0, 2 * segments * count + (mega ? 5 : frost ? count : 1) + (hit ? 3 : 0) - replaced);
    // Share one bright mantle between the gun, helper and lingering rails.
    // A fading stroke consumes only its remaining light, not a whole new beam.
    const power = Math.min(1, strength), load = this.beamLoad;
    this.beamLoad += power;
    const busy = this.light < 0.8, accent = load < (busy ? 1 : 2);
    const attenuation = 1 / (1 + load * (busy ? 0.72 : 0.42));
    const alpha = this.light * power * attenuation;
    const scale = Math.max(0.56, Math.min(1.22, strength) * Math.sqrt(attenuation)) * (busy ? 0.83 : 1);
    if (cost > this.beamRoom && (r === 2 || r === 3) && replaced >= count * 2) {
      // One tapered strip per strand. Save the two outer joins even under load.
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * Math.min(d * 0.1, 15);
        const mx = x + dx * 0.5 + nx * offset, my = y + dy * 0.5 + ny * offset;
        fx.line(soft, x, y, mx, my, 4, 9, colour, alpha, alpha);
        fx.line(soft, mx, my, tx, ty, 9, 4, colour, alpha, alpha);
      }
      return;
    }
    if (cost > this.beamRoom) {
      fx.line(soft, x, y, tx, ty, 6 + 3 * r, 5 + 3 * r, colour, alpha, alpha);
      fx.line(soft, x, y, tx, ty, r + 2, r + 2, WHITE, alpha, alpha);
      return;
    }
    this.beamRoom -= cost;
    // A laser never turns into several lines: the main one gets thicker, those that split off stay thin.
    const laser = (load < 0.5 ? LASER_WIDTH[r - 1]! : 3 + r * 2.2) * grow;
    const width = (lance ? laser : mega ? (accent ? 17 : 12) : 6 + r * 1.35) * scale, phase = this.calm ? 0.45 : time % 1;
    for (let i = 0; i < count; i++) {
      const lane = (i - (count - 1) / 2) * Math.min(d * 0.13, bolt ? 27 : frost ? 22 : 10);
      let px = x, py = y;
      for (let j = 1; j <= segments; j++) {
        const f = j === segments ? 1 : bolt ? (j + (j % 2 ? 0.19 : -0.16)) / segments : j === 1 ? 0.14 : 0.86;
        const bend = bolt ? (j % 2 ? 1 : -1) * (j % 3 ? 0.54 : 1.25) * Math.min(14, d * 0.07) : 0;
        const off = j === segments ? 0 : lane + bend;
        const qx = x + dx * f + nx * off, qy = y + dy * f + ny * off;
        const w = width * (frost ? 1.5 - 0.72 * f : 1 - f * 0.1);
        fx.line(soft, px, py, qx, qy, w, w * 0.94, colour, alpha, alpha);
        fx.line(soft, px, py, qx, qy, w * 0.39, w * 0.32, WHITE, alpha, alpha);
        px = qx; py = qy;
      }
      if (frost && !mega) fx.sprite(this.a.shard, x + dx * 0.58 + nx * lane, y + dy * 0.58 + ny * lane, 0.8, 2, Math.atan2(dy, dx) + Math.PI / 2, ICE, alpha);
    }
    if (!accent) return;
    if (mega) {
      fx.line(soft, x, y, tx, ty, width * 1.65, width * 1.15, colour, alpha * 0.32, alpha * 0.19);
      for (const side of sides) {
        const f = (phase + (side > 0 ? 0.5 : 0)) % 1;
        fx.sprite(glow, x + dx * f, y + dy * f, 0.78, 1.35, Math.atan2(dy, dx) + Math.PI / 2, colour, alpha * Math.sin(f * Math.PI));
        fx.sprite(frost ? this.a.frost : ring, x + dx * f, y + dy * f, 0.41, frost ? 0.41 : 0.095, Math.atan2(dy, dx) + Math.PI / 2, frost ? ICE : WHITE, alpha * Math.sin(f * Math.PI));
      }
    } else if (!frost) fx.sprite(glow, x, y, 0.46, 0.46, 0, colour, alpha);
    if (hit) {
      const k = (0.24 + r * 0.19) * (busy ? 0.66 : 0.85);
      fx.sprite(glow, tx, ty, k, k, 0, colour, alpha);
      fx.sprite(flare, tx, ty, k * 1.6, k, 0.35, WHITE, alpha);
      fx.sprite(frost ? this.a.frost : ring, tx, ty, k * 0.39, k * 0.39, 0, colour, alpha);
    }
  }

  /** The main beam of a full Laser set. `half`: how far it reaches to each side in the rules, so what glows also burns. */
  giant(r: number, x: number, y: number, tx: number, ty: number, time: number, ramp: number, half: number, hue = 0): void {
    this.fire('lance-laser', r, x, y);
    this.beamLoad++;
    const { fx } = this.l, { soft, glow, flare } = this.a, gold = hue || 0xffa53a, deep = hue || 0xff2a1f;
    const dx = tx - x, dy = ty - y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, turn = Math.atan2(dy, dx) + Math.PI / 2;
    const t = this.calm ? 0.3 : time, light = Math.min(1, 0.5 + this.light * 0.5), full = half * 2 * (0.94 + ramp * 0.06), neck = Math.min(d, 60 + half * 1.6);
    // It fans out of the gun, then opens a little more on its way out of the picture.
    const nx = x + ux * neck, ny = y + uy * neck, open = 1.22;
    const layer = (width: number, tint: number, alpha: number) => {
      fx.line(soft, x, y, nx, ny, width * 0.3, width, tint, alpha, alpha);
      fx.line(soft, nx, ny, tx, ty, width, width * open, tint, alpha, alpha);
    };
    layer(full * 2, deep, 0.32 * light);
    layer(full * 1.3, deep, 0.95 * light);
    layer(full * 0.9, gold, 0.8 * light);
    layer(full * 0.42, WHITE, light);
    // Light streams up in lanes of its own speed, brightest in the middle.
    const streams = this.light < 0.8 ? 6 : 12;
    for (let i = 0; i < streams; i++) {
      const lane = ((i * 5) % streams) / (streams - 1) - 0.5, f = (t * (1.1 + (i % 3) * 0.3) + i * 0.618) % 1.15 - 0.15, g = Math.min(1, f + 0.15);
      if (g <= 0.02) continue;
      const at = Math.max(0, f), wide = (v: number) => lane * full * 1.06 * Math.min(1, 0.3 + 0.7 * v * d / neck) * (1 + (open - 1) * v), a = Math.min(1, g * 5, (1.05 - f) * 5) * light;
      fx.line(soft, x + dx * at - uy * wide(at), y + dy * at + ux * wide(at), x + dx * g - uy * wide(g), y + dy * g + ux * wide(g), 1, 7 - Math.abs(lane) * 5, 0xffeec2, 0, a);
    }
    // A flat burst at the gun, wider than it is high.
    fx.sprite(glow, x, y, full / 26, full / 70, turn, deep, 0.8 * light);
    fx.sprite(flare, x, y, full / 34, full / 70, turn, 0xffe2b0, light);
  }

  jet(r: number, x: number, y: number, angle: number, half: number, reach: number, burn: number, time: number, hue = 0, molten = false): void {
    this.fire('scorch-jet', r, x, y);
    const count = r === 4 ? 5 : r, alpha = burn * this.light * (r === 4 ? 0.76 : 1) / (1 + this.jets++ * 0.42);
    for (let i = 0; i < count; i++) {
      const side = i - (count - 1) / 2, at = angle + side * half * (r === 2 ? 1.08 : r === 3 ? 0.78 : 0.42);
      const length = reach * (1 - Math.abs(side) * 0.08), dx = Math.cos(at) * length, dy = Math.sin(at) * length;
      const width = Math.min(62, length * half * (r === 1 ? 0.62 : r === 4 ? 0.4 : 0.36)), sx = -Math.sin(at), sy = Math.cos(at);
      const ember = hue || 0xff5a14, t = this.calm ? 0.3 : time;
      // Whatever its colour, fire is hotter inside: gold in every red flame, near white in a blue one.
      const hot = !hue || (hue >> 16) > (hue & 255) ? AMBER : pale(hue);
      // A pressed stream: narrow at the nozzle, dense all the way, with a white-hot rod inside.
      this.l.fx.line(this.a.soft, x, y, x + dx * 0.55, y + dy * 0.55, 12, width * 1.15, ember, alpha * 0.8, alpha * 0.7);
      this.l.fx.line(this.a.soft, x + dx * 0.55, y + dy * 0.55, x + dx, y + dy, width * 1.15, 2, ember, alpha * 0.7, 0);
      this.l.fx.line(this.a.soft, x, y, x + dx * 0.5, y + dy * 0.5, 7, width * 0.52, hot, alpha, alpha * 0.8);
      this.l.fx.line(this.a.soft, x + dx * 0.5, y + dy * 0.5, x + dx * 0.88, y + dy * 0.88, width * 0.52, 1, hot, alpha * 0.8, 0);
      this.l.fx.line(this.a.soft, x, y, x + dx * 0.55, y + dy * 0.55, 6, width * 0.2, 0xfffbe6, alpha, 0);
      // Licks of flame race out along it and curl off at its edges.
      const licks = r === 1 ? 10 : r === 2 ? 6 : 4;
      for (let j = 0; j < licks; j++) {
        const g = (t * 2.3 + j / licks + i * 0.37) % 1, off = (j % 2 ? 1 : -1) * width * (0.12 + (j % 3) * 0.06 + 0.3 * g), big = width * (0.4 + 0.62 * g);
        this.l.fx.sprite(this.a.flame, x + dx * g * 0.92 + sx * off, y + dy * g * 0.92 + sy * off, big / 32, big * 2.1 / 52, at + Math.PI / 2 + (j % 2 ? 0.34 : -0.34) * g, g > 0.55 ? ember : hot === AMBER ? 0xff9a2e : hue, alpha * Math.min(1, g * 5, (1 - g) * 2.6));
      }
      // A broken rim follows the stream. Bound the extra particles across split jets.
      if (this.jets <= 2 && i === 0) for (let n = 0; n < 6; n++) {
        const g = (t * 1.7 + n * .37) % 1;
        const curve = Math.sin(g * 8 + n) * .22 + (n % 2 ? .44 : -.44);
        const f = .4 + .56*g, drift = width * curve * f;
        const u = x + dx * f + sx * drift, v = y + dy * f + sy * drift;
        const fade = alpha * Math.sin(g * Math.PI);
        this.l.fx.line(this.a.soft,u,v,u+dx*.04,v+dy*.04,3,1,hot,fade,0);
        if (n % 2) this.l.ground.sprite(this.a.smoke,u,v-9*g,.6+g,.5+g,at,0x534348,.44*fade);
      }
      // Dark, molten fire: two black veins roll up inside, and the glow is left at their edges.
      if (molten) for (let k = 0; k < 2; k++) {
        let px = x, py = y, pw = 2, pa = 0;
        for (let j = 1; j <= 7; j++) {
          const g = j / 7, off = Math.sin(g * 6 - (this.calm ? 0 : time * 9) + k * 3.1) * width * 0.3 * g + (k - 0.5) * width * 0.5 * Math.min(1, g * 1.6);
          const qx = x + dx * g * 0.92 - Math.sin(at) * off, qy = y + dy * g * 0.92 + Math.cos(at) * off, w = width * 0.24 * Math.sin(Math.PI * Math.min(1, g * 0.8 + 0.15)), a = 0.7 * burn * (1 - g * 0.75);
          this.l.bodies.line(this.a.soft, px, py, qx, qy, pw, w, 0x190403, pa, a);
          px = qx; py = qy; pw = w; pa = a;
        }
      }
    }
  }

  shot(pool: Live, index: number, x: number, y: number, turn: number, age: number, size: number, fresh: boolean, hue = 0): boolean {
    const kind = pool.kind[index]!, id = kinds[kind], slot = pool.source?.[index];
    if (!id || pool.secondary?.[index] || (slot !== undefined && this.slots[slot] !== id)) return false;
    const r = this.ranks[id];
    if (!r || r === 1 || (!size && (id === 'ray-gun' || id === 'sonic-horn'))) return false;
    const rock = PROJECTILE_KINDS[kind] === 'boulder';
    if (fresh || id === 'ray-gun' || id === 'sonic-horn') this.fire(id, r, x, y, rock);
    const distance = pool.aimX && pool.aimY ? Math.hypot(pool.aimX[index]! - x, pool.aimY[index]! - y) : 100;
    return this.flight(id, r, x, y, turn, age, size, Math.min(1, distance / 82, age * 12), rock, hue);
  }

  /** Returns true only when the form supplies its own body. */
  flight(id: WeaponId, r: number, x: number, y: number, turn: number, age: number, size: number, spread: number, rock: boolean, hue = 0): boolean {
    const { fx, shots, trails } = this.l, { glow, soft, ring, flare, corona } = this.a;
    const c = Math.cos(turn), s = Math.sin(turn), mega = r === 4, light = this.light, t = this.calm ? 0 : age;
    const rocket = id === 'siege-rocket', bomb = rocket && mega && !rock;
    if (bomb) shots.sprite(this.a.voltBomb, x, y, 1, 1, t * 3, WHITE, 1);
    const cost = mega ? 10 : r === 2 ? 4 : 6;
    if (this.shotRoom < cost) return bomb;
    this.shotRoom -= cost;
    if (id === 'seeker-missiles' || (rocket && !rock)) {
      const tint = hue || (bomb ? BLUE : rocket ? 0xff742a : GREEN);
      const wings = bomb || (rocket && r === 2) ? 0 : mega ? 4 : r - 1;
      for (let i = 0; i < wings; i++) {
        const side = (i % 2 ? -1 : 1) * (i < 2 ? 1 : 1.8), off = side * 16 * spread;
        const back = (r === 2 ? 3 : i < 2 ? 15 : 33) * spread;
        const bx = x + c * off - s * back, by = y + s * off + c * back;
        trails.line(soft, bx - s * 65, by + c * 65, bx, by, 0, 11, tint, 0, light);
        shots.sprite(rocket ? this.a.rocket : this.a.missile, bx, by, 0.61, 0.61, turn, WHITE, spread);
      }
      const length = 40 + 17 * r;
      trails.line(soft, x - s * length, y + c * length, x, y, 0, mega ? 29 : 17, tint, 0, light);
      trails.line(soft, x - s * length * 0.8, y + c * length * 0.8, x, y, 0, mega ? 11 : 6, WHITE, 0, light);
      if (bomb || (rocket && r === 2)) {
        fx.sprite(bomb ? corona : this.a.flame, x - s * (bomb ? 0 : 40), y + c * (bomb ? 0 : 40), bomb ? 0.35 : 1.55, bomb ? 0.35 : 2.2, bomb ? t * 3 : turn + Math.PI, tint, light);
        if (bomb) for (const side of sides) fx.sprite(ring, x, y, 0.39, 0.13, side * (0.7 + t * 2), ICE, light);
      }
      return bomb;
    }
    // Rocks, planets and black holes are drawn whole, level and all, in elements.ts.
    if (rock || id === 'ray-gun' || id === 'gravity-charge') return false;
    const blade = id === 'buzz-blade', wave = id === 'sonic-horn', tint = hue || (id === 'popgun' ? AMBER : BLUE);
    const radius = wave ? size : blade ? Math.min(72, size / 2) : 9 + r * 2;
    const length = wave ? 24 + 13 * r : r * 30;
    for (let i = 0; i < r; i++) {
      const off = (i / (r - 1) - 0.5) * radius * 1.6, back = wave ? 0.42 * off * off / size : 0;
      const bx = x + c * off - s * back, by = y + s * off + c * back;
      trails.line(soft, bx - s * length, by + c * length, bx, by, 0, mega ? 14 : 9, tint, 0, light);
      if (mega) fx.sprite(glow, bx, by, wave ? 0.34 : 0.19, 0.5, turn, WHITE, light);
      else if (wave || id === 'popgun') fx.sprite(this.a.shard, bx, by, wave ? 0.86 : 0.42, wave ? r * 0.62 : r * 0.35, turn, hue || (wave ? ICE : AMBER), light);
    }
    if (blade) {
      const k = radius / 80;
      if (r === 3) for (const side of sides) {
        const offset = radius * side * 1.22;
        fx.sprite(this.a.shard, x + c * offset - s * 12, y + s * offset + c * 12, 1.18, 2.45, turn - side * 0.55, hue || ICE, light);
      }
      // Several big blades start at the same spot. Only the first shines in full, so that the blade itself stays visible.
      const shine = mega ? light * 0.6 / (1 + 1.5 * this.wheels++) : light;
      if (mega && this.wheels > 3) return false;
      fx.sprite(r === 2 ? ring : mega ? corona : this.a.swirl, x, y, k * (mega ? 1.5 : r === 2 ? 1.55 : 1.15), k * (mega ? 1.5 : r === 2 ? 1.55 : 1.15), t * 5, tint, shine);
      if (mega) fx.sprite(flare, x, y, k * 2, k * 2, t * 3, WHITE, shine * 0.5);
    }
    return false;
  }
}

export function impactForm(on: Painter, x: number, y: number, tint: number): void {
  scenes.get(on)?.impact(x, y, tint);
}
