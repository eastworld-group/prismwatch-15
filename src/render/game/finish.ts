import type { GunBuild, ItemTier, RunConfig, SetId, WeaponState } from '../../contracts';
import { WEAPONS } from '../../data/weapons';
import { SET_DEFS } from '../../data/items';
import { SIGNATURES } from '../../data/signatures';
import type { Atlas } from './atlas';
import { Dress, drift, type Flying, GOLDEN, type Palette, paletteOf, type Stage, stageOf } from './dress';
import type { Layers, Painter } from './paint';

// Measured in field units, screen milliseconds and opacity. Shared with the
// inspection sheet, item frames, reveal and comparison studio.
export const FINISH = {
  1: { width: 4,  radius: 11, light: .35, edge: 'iron',   ms: 620,  shot: 'Soft spark',                     frame: 'Iron rim' },
  2: { width: 6,  radius: 14, light: .44, edge: 'steel',  ms: 720,  shot: 'Brighter spark',                 frame: 'Polished rim' },
  3: { width: 8,  radius: 17, light: .54, edge: 'colour', ms: 810,  shot: 'Coloured trail',                 frame: 'Coloured rim' },
  4: { width: 10, radius: 20, light: .63, edge: 'bright', ms: 890,  shot: 'Bright trail and impact ring',   frame: 'Bright inner rim' },
  5: { width: 12, radius: 23, light: .7,  edge: 'twin',   ms: 960,  shot: 'Gold muzzle and twin colours',   frame: 'Double rim' },
  6: { width: 14, radius: 26, light: .76, edge: 'glint',  ms: 1150, shot: 'Twin fins and trail glints',     frame: 'Slow silver glint' },
  7: { width: 17, radius: 31, light: .84, edge: 'gold',   ms: 1650, shot: 'Gold trail and finishing hit',   frame: 'Sweeping gold light' },
  8: { width: 20, radius: 37, light: .91, edge: 'ember',  ms: 2100, shot: 'Embers and a family crest',      frame: 'Glowing amber edge' },
  9: { width: 23, radius: 44, light: 1,   edge: 'cosmic', ms: 2600, shot: 'Orbiting stars and a starburst', frame: 'Starlit cosmic edge' },
} as const;

const GOLD = 0xffc34b, PEARL = 0xfff6df, SKY = 0x80edff, IRIS = 0xbb80ff;
const MOTIF = {
  rook: 'shock', juno: 'flare', nix: 'swirl', hive: 'cell', isla: 'frost', bram: 'corona', cosmo: 'ring',
} as const;
const ACCENT = {
  rook: 0xffdf84, juno: 0xffae5f, nix: 0x81cdff, hive: 0xd6ff75, isla: 0xcfb4ff, bram: 0xff8848, cosmo: 0x7effcf,
};
const colours = { red: 1, green: 2, blue: 4, yellow: 3, cyan: 6, magenta: 5 };
const mask = new Map(WEAPONS.map(w => [w.id, colours[w.colour]]));
const twins = new Map(SET_DEFS.map(s => [s.id, s.weapons[s.builds[2].swap ? 0 : 1]]));
const LIMIT = 10;

/** One per battle. Trail, beam and arc passes draw from the same allowance.
 * Costs at most five strips/stamps per path and nine per impact. */
export class WeaponLight {
  private set: SetId = 'rook';
  private tier: ItemTier = 1;
  private build: GunBuild = 0;
  private twin = -1;
  private colours = 0;
  private quiet = false;
  private time = 0;
  private calm = false;
  private paths = 0;
  private hits = 0;
  private readonly pulses = Array.from({ length: LIMIT }, () => ({ age: 1, x: 0, y: 0 }));

  private readonly dresses: Dress;
  /** What the tier of the main weapon does to its shot. */
  stage: Stage = 0;
  /** Missiles are all the same size in the rules. Better ones are drawn a little larger, up to A. */
  grow = 1;
  private palette: Palette = paletteOf(undefined);
  /** His gun fires the one big missile: its blast is an event, not a puff. */
  heavy = false;
  private dressed = 0;
  /** False between the waves and under a warning of a boss. */
  private adorned = false;
  private clock = 0;

  constructor(private readonly a: Atlas, private readonly layers: Layers) { this.dresses = new Dress(layers, a); }

  /** From S on the light itself changes: two deeper colours, gold at SSS, then those of its family. `at` shifts it, so that neighbours differ. */
  hue(own: number, at = 0): number { return this.stage === 6 ? drift(this.clock + at * 0.4, this.palette) : this.stage === 5 ? this.palette.dark[0] : this.stage === 4 ? GOLDEN : this.stage >= 2 ? this.palette.rise[this.stage - 2]! : own; }

  /** The brighter second colour of its light. */
  get shine(): number { return this.stage === 6 ? this.palette.drift[2] : this.stage === 5 ? this.palette.dark[1] : 0xffd98a; }

  along(x0: number, y0: number, x1: number, y1: number, width: number, own: number, light = 1, dark = true): void {
    if (this.stage) this.dresses.along(this.stage, x0, y0, x1, y1, width, this.calm ? 0.2 : this.clock, own, light, dark, this.adorned);
  }

  /** The first shots of a frame get everything, a crowd behind them stays simple. */
  dress(kind: Flying, x: number, y: number, turn: number, age: number, id: number, size: number, own: number, light: number): void {
    if (this.dressed <= 0) return;
    this.dressed--;
    this.dresses.flying(kind, this.stage, x, y, turn, age, id, size, own, this.clock, light, this.calm);
  }

  clear() { for (const p of this.pulses) p.age = 1; }

  begin(config: Pick<RunConfig, 'robot' | 'gunBuild' | 'gunTier' | 'barrelTier'>, weapons: readonly WeaponState[],
    count: number, time: number, calm: boolean, fast: boolean, warning: boolean) {
    const tier = config.barrelTier ?? config.gunTier;
    this.paths = this.hits = this.dressed = 0;
    this.stage = 0;
    this.grow = 1;
    this.adorned = false;
    this.heavy = weapons[0]?.weapon === 'siege-rocket' && !config.gunBuild;
    this.clock = calm ? 0 : time;
    if (!tier || config.robot === 'rusty') { this.clear(); return; }
    // Its colours stay between the waves and under a warning. Only the ornaments make room.
    this.stage = stageOf(tier);
    this.dresses.wear(this.stage, this.palette = paletteOf(weapons[0]?.weapon));
    this.calm = calm;
    this.set = config.robot;
    this.build = config.gunBuild ?? 0;
    this.tier = tier;
    this.twin = -1;
    this.colours = weapons[0] ? mask.get(weapons[0].weapon) ?? 0 : 0;
    if (this.build === 2) {
      const other = twins.get(this.set);
      for (let i = 1; i < weapons.length; i++) if (weapons[i]!.weapon === other) {
        this.twin = i;
        this.colours |= mask.get(other) ?? 0;
        break;
      }
    }
    if (warning) { this.clear(); return; }
    this.time = calm ? 0 : time;
    this.calm = calm;
    this.adorned = true;
    this.quiet = fast || count > 32;
    this.grow = 0.94 + 0.05 * Math.min(3, tier - 1);
    this.dressed = count > 60 ? 6 : 12;
    this.paths = this.quiet ? 8 : 24;
    this.hits = this.quiet ? 2 : 5;
  }

  owns(slot: number) { return (this.paths > 0 || this.stage > 0) && (slot === 0 || (slot >= 0 && slot === this.twin)); }

  flash(x: number, y: number, turn: number, age: number) {
    if (!this.paths || age >= .23) return;
    const { tier, set, a, layers: { fx } } = this, look = FINISH[tier];
    const k = look.radius / 32, light = look.light * Math.min(1, (.23 - age) / .15);
    const tint = tier < 3 ? PEARL : SIGNATURES[set].tint;
    fx.sprite(a.glow, x, y, k, k, turn, tint, light);
    if (tier >= 3) fx.sprite(a.flare, x, y, k, k * .56, turn, tint, light);
    if (tier >= 4) fx.sprite(a.shock, x, y, k * .31, k * .23, turn, tier >= 5 ? GOLD : tint, light);
  }

  /** Local taper on the last stretch, never a second full-length laser. `nose`: on a beam the light runs out to a point again. */
  trail(x: number, y: number, turn: number, length: number, opacity = 1, nose = 0) {
    if (!this.paths || length < 2) return;
    this.paths--;
    const { tier, set, a, layers: { trails, fx } } = this, look = FINISH[tier];
    const dx = Math.sin(turn), dy = -Math.cos(turn), d = Math.min(length, 38 + look.width * 3);
    const tx = x - dx * d, ty = y - dy * d, w = look.width;
    const tint = tier < 3 ? PEARL : SIGNATURES[set].tint, light = look.light * opacity * (this.quiet ? .58 : .9);
    const streak = (on: Painter, side: number, end: number, hue: number) => {
      const ox = -dy * side, oy = dx * side;
      on.line(a.soft, tx + ox, ty + oy, x + ox, y + oy, 0, end, hue, 0, light);
      if (nose) on.line(a.soft, x + ox, y + oy, x + ox * .3 + dx * nose, y + oy * .3 + dy * nose, end, 0, hue, light, 0);
    };
    streak(trails, 0, w, tint);
    if (tier < 5) return;
    const side = w * .36, edge = this.quiet && tier === 9 ? SKY : tier >= 7 ? GOLD : ACCENT[set];
    streak(fx, side, tier >= 7 ? 6 : 4, edge);
    if (tier < 6 || this.quiet) return;
    streak(fx, -side, 4, tier >= 9 ? SKY : edge);
    if (tier < 8) return;
    const crest = a[MOTIF[set]], size = w * 1.45;
    fx.sprite(crest, x - dx * d * .36, y - dy * d * .36, size / crest.w,
      size / crest.h * (set === 'cosmo' ? .43 : 1), turn + this.build * .46 + this.time * .55, ACCENT[set], light);
    if (tier === 9) fx.sprite(a.star, tx + dx * d * .35 + dy * 10, ty + dy * d * .35 - dx * 10,
      19 / a.star.w, 19 / a.star.h, this.time * .4, IRIS, light);
  }

  /** Shared hit events contain a position, but no firing slot. Coalesce
   * sustained contacts and overlapping splash hits before drawing the rim. */
  hit(x: number, y: number, colour?: keyof typeof colours, phase = 0) {
    if (!this.hits || (colour && !(colours[colour] & this.colours))) return;
    let free;
    for (const p of this.pulses) {
      if (p.age >= 1) free = p;
      else if ((p.x - x) ** 2 + (p.y - y) ** 2 < 36 * 36) return;
    }
    if (free) { this.hits--; free.age = phase; free.x = x; free.y = y; }
  }

  drawHits(dt: number) {
    const { a, tier, set, layers: { fx } } = this, look = FINISH[tier];
    let room = this.quiet ? 4 : LIMIT;
    for (const p of this.pulses) {
      if (p.age >= 1) continue;
      const f = p.age, x = p.x, y = p.y;
      p.age += dt / (.16 + look.radius * .005);
      if (room-- <= 0) continue;
      const phase = this.calm ? .45 : f, r = look.radius * (.64 + .56 * phase);
      const alpha = look.light * (1 - f * f) * (this.quiet || this.calm ? .58 : .91);
      const tint = tier < 3 ? PEARL : SIGNATURES[set].tint;
      fx.sprite(a.glow, x, y, r / 31, r / 31, 0, tint, alpha);
      if (this.quiet && tier >= 8) {
        const mark = tier === 9 ? a.star : a[MOTIF[set]];
        fx.sprite(mark, x, y, r * 2.2 / mark.w, r * 2.2 / mark.h, phase * .55, tier === 9 ? SKY : PEARL, alpha);
      } else if (tier >= 4) fx.sprite(a.ring, x, y, r / 80, r / 80, 0, tint, alpha);
      if (tier >= 5 && !this.quiet) fx.sprite(a.flare, x, y, r / 34, r / 54, this.build * .52, ACCENT[set], alpha);
      if (tier < 7) continue;
      const finish = r * (1.58 - phase * .54) / 80;
      fx.sprite(a.shock, x, y, finish, finish, 0, GOLD, alpha * Math.sin(phase * Math.PI));
      if (tier < 8 || this.quiet) continue;
      const crest = a[MOTIF[set]];
      fx.sprite(crest, x, y, r * 2.2 / crest.w, r * (set === 'cosmo' ? .9 : 2.2) / crest.h,
        this.build * .64 + phase * .55, tier === 9 ? IRIS : PEARL, alpha);
      if (tier < 9) continue;
      // Crossed light, as fine as a real star, and two small ones that fly off.
      const turn = .5 - phase * .3, out = r * (.7 + phase * .75);
      fx.sprite(a.flare, x, y, r / 15, r / 62, turn, SKY, alpha);
      fx.sprite(a.flare, x, y, r / 21, r / 70, turn + Math.PI / 2, PEARL, alpha);
      for (let side = -1; side <= 1; side += 2) fx.sprite(a.star, x + Math.cos(turn + .8) * out * side, y + Math.sin(turn + .8) * out * side,
        15 / a.star.w, 15 / a.star.h, phase, IRIS, alpha);
    }
  }

  /** The stationary halo sits below the aim, enemies and the hero. */
  aura(on: Painter, cx: number, cy: number, x: number, y: number, strength: number) {
    const { tier, a, time } = this;
    if (tier < 7 || !this.paths) return;
    const cosmic = tier === 9, breath = .86 + .14 * Math.sin(time * 1.5);
    on.sprite(a.glow, x, y, tier === 7 ? .85 : 1.1, tier === 7 ? .85 : 1.1, 0,
      cosmic ? SKY : GOLD, strength * (tier === 7 ? .72 : .8 * breath));
    on.sprite(a.glow, cx, cy, tier === 7 ? 1.7 : 2.4, tier === 7 ? 1.5 : 2.2, 0, cosmic ? IRIS : 0xff922e, (tier === 7 ? .34 : .8) * strength * breath);
    if (tier === 7) return;
    if (cosmic) {
      // Two clouds of light that drift round each other, and a thin orbit.
      const u = Math.cos(time * .3) * 26, v = Math.sin(time * .3) * 18;
      on.sprite(a.glow, cx + u, cy - 14 + v, 1.5, 1.2, 0, SKY, .42 * strength);
      on.sprite(a.ring, cx, cy, .86, .64, -.32, SKY, .5 * strength);
    } else on.sprite(a.ring, cx, cy, .8 + .02 * breath, .8 + .02 * breath, 0, GOLD, .3 * strength);
    for (let i = 0; i < 3; i++) {
      const t = time * .48 + i * 2.0944;
      if (cosmic) {
        const u = Math.cos(t) * 69, v = Math.sin(t) * 51;
        on.sprite(a.star, cx + u * .95 + v * .315, cy - u * .315 + v * .95, 18 / a.star.w, 18 / a.star.h,
          t, i ? SKY : PEARL, strength * .93);
      } else {
        const f = (time * .28 + i * .32 + .15) % 1;
        on.sprite(a.spark, cx + (i === 1 ? 48 : -49) + Math.sin(t) * 7, cy + 41 - f * 88, .75, 1.15, 0,
          GOLD, strength * Math.sin(f * Math.PI));
      }
    }
  }
}
