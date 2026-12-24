import { SCARF } from '../../art/pixel/scarf';
import type Phaser from 'phaser';
import { SPRITES } from '../../art/pixel/manifest';
import { strikes, throwsIt } from '../../art/pixel/looks';
import { lenses, mouth, opal, OPAL_LIGHT, pieces, POSES, REST, trail, type Move, type Piece } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';
import type { Phase, PowerState, ProjectilePool } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { JOIN } from './aim';
import type { Atlas } from './atlas';
import { FILL, TINT, WHITE, type Pic } from './paint';
import { flipped, grid, loadSheet, slice, snap, sprite, stamp } from './pixels';
import { QuadLayer } from './quads';
import { type Robot, STAND } from './robot';
import { BLADE, BOULDER, CHARGE, MISSILE, QUEEN, RING, ROCKET, SLUG, WAVE } from './shots';

/** He looks the other way only when the aim has clearly crossed over, in radians. */
const TURN = 0.16;
/** Switch at 28 degrees, with a six-degree band in which the last choice wins. */
const RADIANS = Math.PI / 180, AIM = 28, BAND = 3, MIN_HOLD = 0.15;
/** How long the pose of a shot holds. */
const SHOT = 2 / POSES;
/** Shots closer together than this make him rattle, and before slower ones than `CALM` he gets ready for `WIND` seconds. */
const RAPID = 0.22, CALM = 0.45, WIND = 0.17;
/** A throw leaves the hand empty a little longer. In rapid volleys give him time to refill it. */
const EMPTY = 0.26, FULL = 0.5;

interface Pictures {
  rest: PixelSprite;
  fire: PixelSprite | null;
  raised: PixelSprite | null;
  follow: PixelSprite | null;
}

/** All the battle sheets, including any loose scarves. */
export function sheetsOf(name: string | null): string[] {
  const sheets = new Set<string>();
  if (name) for (const suffix of ['', '!', '^', '^!']) {
    const look = SPRITES[name + suffix];
    if (look) sheets.add(look.sheet);
    if (look?.scarf) sheets.add(SCARF);
  }
  return [...sheets];
}

/** Only the first stretch of a shot is displaced. Remember the barrel at release, so turning
 * or bringing the hand back cannot pull a projectile sideways once it is in flight. */
const HAND = new Set([SLUG, BLADE, BOULDER, MISSILE, QUEEN, ROCKET, CHARGE, RING, WAVE]);
type LivePool = ProjectilePool & { readonly source?: Uint16Array; readonly secondary?: Uint8Array; readonly previewWidth?: Float32Array };
interface Shift { dx: number; dy: number }
interface Origin extends Shift { start: number; seen: number }

class Launches {
  private readonly origins = new Map<number, Origin>();
  private frame = 0;
  private readonly shift: Shift = { dx: 0, dy: 0 };
  private positions?: Pick<ProjectilePool, 'x' | 'y' | 'prevX' | 'prevY'>;

  constructor(private readonly muzzle: { x: number; y: number }) {}

  clear(): void { this.origins.clear(); }

  private offset(id: number, x: number, y: number): Shift | undefined {
    const distance = Math.hypot(x - TUNING.gun.x, y - TUNING.gun.y);
    let origin = this.origins.get(id);
    if (!origin) {
      // A restored run can start with shots already far from the barrel.
      if (distance > JOIN / 2) return;
      origin = { dx: this.muzzle.x - x, dy: this.muzzle.y - y, start: distance, seen: this.frame };
      this.origins.set(id, origin);
    }
    origin.seen = this.frame;
    // A returning blade must not acquire a new origin on the way back.
    if (distance >= JOIN) origin.start = JOIN;
    if (origin.start === JOIN) return;
    const remaining = Math.min(1, (JOIN - distance) / (JOIN - origin.start));
    this.shift.dx = origin.dx * remaining;
    this.shift.dy = origin.dy * remaining;
    return this.shift;
  }

  /** A drawing view only. Leave the live pool, shoulder racks, wall guns and partner alone. */
  shots(pool: LivePool): ProjectilePool {
    for (const [id, origin] of this.origins) if (origin.seen !== this.frame) this.origins.delete(id);
    this.frame++;
    if (!pool.count || !pool.source || pool.previewWidth) return pool;
    const n = pool.capacity;
    if (this.positions?.x.length !== n) this.positions = {
      x: new Float64Array(n), y: new Float64Array(n), prevX: new Float64Array(n), prevY: new Float64Array(n),
    };
    const { x, y, prevX, prevY } = this.positions;
    for (let i = 0; i < pool.count; i++) {
      x[i] = pool.x[i]!; y[i] = pool.y[i]!; prevX[i] = pool.prevX[i]!; prevY[i] = pool.prevY[i]!;
      if (pool.source[i] !== 0 || pool.secondary?.[i] || !HAND.has(pool.kind[i]!)) continue;
      if ((pool.kind[i] === RING || pool.kind[i] === WAVE) && !pool.size?.[i]) continue;
      const off = this.offset(pool.id[i]!, x[i]!, y[i]!);
      if (!off) continue;
      x[i]! += off.dx; y[i]! += off.dy; prevX[i]! += off.dx; prevY[i]! += off.dy;
    }
    return { ...pool, ...this.positions };
  }

  power(power: PowerState): PowerState {
    if (!power.flights.length) return power;
    const flights = power.flights.map((f) => {
      const off = !f.back && this.offset(f.id, f.prevX, f.prevY);
      return off ? { ...f, x: f.x + off.dx, y: f.y + off.dy, prevX: f.prevX + off.dx, prevY: f.prevY + off.dy } : f;
    });
    return { ...power, flights };
  }
}

/** Rusty as one sprite of true pixels. All he does is a row of clear poses in whole sprite pixels, see `posture`. */
export class PixelRusty {
  readonly muzzle = { x: 0, y: 0 };
  readonly launches = new Launches(this.muzzle);
  turn = 0;
  /** The weapons he carries besides are part of the picture. */
  readonly mounts: Pick<Robot['mounts'], 'carry' | 'clear'> = { carry() {}, clear() {} };
  /** Which way he looks: 1 as he is drawn, -1 mirrored. */
  facing = 1;
  /** Light on him from his own shots, 0 to 1. */
  lit = 0;
  /** The colour of the world's shadows, laid over him very lightly. */
  shade = WHITE;
  /** True for the last moment before his skill is ready: his lenses blink. */
  soon = false;
  private readonly move: Move = { ...REST };
  /** Seconds the hand of a thrower stays empty, and seconds since it was. */
  private empty = 0;
  private full = 9;
  /** Which angle he has settled on, and for how long. */
  private raised: boolean | null = null;
  private held = 0;
  /** The rhythm of the weapon he wears: seconds since its last shot, between the last two, and between the two before. */
  private beat = 9;
  private gap = 9;
  private before = 0;
  private blink = 9;
  private x0 = 0;
  private y0 = 0;
  private part: Piece | null = null;
  private readonly parts: Piece[] = [];
  private readonly at = { x: 0, y: 0 };
  /** Every cut of his pictures is made once: by sheet, then by place, height and side. */
  private readonly cuts = new Map<string, Map<number, Pic>>();
  private readonly layer: QuadLayer;

  static async load(scene: Phaser.Scene, name: string, atlas: Atlas, atlasKey: string, calm: () => boolean, shimmers = false): Promise<PixelRusty | null> {
    const sheets = sheetsOf(name);
    const loaded = await Promise.all(sheets.map((sheet) => loadSheet(scene, sheet)));
    const have = (sheet: string) => loaded[sheets.indexOf(sheet)];
    const get = (suffix: string) => {
      const s = sprite(name + suffix);
      return s && have(s.sheet) && (!s.scarf || have(SCARF)) ? s : null;
    };
    const rest = get('');
    if (!rest) return null;
    const pictures = { rest, fire: get('!'), raised: get('^'), follow: get('^!') };
    return new PixelRusty(scene, pictures, throwsIt(name), strikes(name) || !!pictures.raised?.wind, atlas, atlasKey, calm, shimmers);
  }

  private constructor(scene: Phaser.Scene, private readonly pictures: Pictures, private readonly throws: boolean, private readonly strikes: boolean, private readonly atlas: Atlas, atlasKey: string, private readonly calm: () => boolean, private readonly shimmers: boolean) {
    this.layer = new QuadLayer(scene, atlasKey, 200, 6, false);
    this.draw(0, 0, 0, 0, 'combat');
    this.raised = null;
  }

  destroy(): void { this.layer.destroy(); }
  clear(): void {
    this.launches.clear();
    const { move } = this;
    move.cheer = move.slump = move.hurt = move.force = this.turn = this.lit = this.empty = 0;
    move.since = move.leap = this.full = this.beat = this.gap = this.blink = 9;
    this.before = 0;
    move.rapid = move.up = false;
    this.raised = null;
    this.held = 0;
  }
  /** Comes just before `shoot` when it is the weapon in his hands that fires. Only that one gives him his rhythm and leaves his hand. */
  main(): void {
    const { move } = this;
    if (this.beat > 0.02) { this.before = this.gap; this.gap = this.beat; this.beat = 0; move.rapid = this.gap < RAPID; }
    if (this.throws && this.empty <= 0 && (this.gap > CALM || this.full > FULL)) { this.empty = EMPTY; this.full = 0; }
  }
  shoot(force = 1): void {
    const { move } = this;
    // A second weapon does not make a strong kick smaller.
    if (move.since > 0.05 || force > move.force) move.force = force;
    move.since = 0;
    this.lit = 1;
    if (force > 2.4) move.leap = 0;
  }
  launch(heavy: boolean): void { this.shoot(heavy ? 1.6 : 0.8); }
  skill(): void { this.shoot(2.8); }
  flinch(force: number): void { this.move.hurt = Math.max(this.move.hurt, 0.75 + force * 0.25); }

  /** Select once per frame. Recoil, light and the muzzle all use this same picture. */
  private picture(aim: number, dt: number, phase: Phase): PixelSprite {
    const { move, pictures: { rest, fire, raised, follow } } = this;
    const frame = Math.floor(move.time * POSES + 1e-6);
    move.up = false;
    if (phase !== 'combat') {
      const joy = phase === 'won' && !move.calm && !this.throws && move.cheer > 0.5 && frame % 8 < 6;
      return joy && fire ? fire : rest;
    }
    if (this.throws || this.strikes) {
      if (move.calm) return rest;
      const releasing = this.throws ? this.empty > 0 : this.beat < SHOT;
      if (releasing) {
        const age = this.throws ? EMPTY - this.empty : this.beat;
        return age < SHOT && follow ? follow : fire ?? rest;
      }
      return move.ready && raised ? raised : rest;
    }

    const angle = Math.abs(aim) / RADIANS;
    this.held += dt;
    if (this.raised === null) { this.raised = angle < AIM; this.held = 0; }
    else if (this.held >= MIN_HOLD && (this.raised ? angle > AIM + BAND : angle < AIM - BAND)) {
      this.raised = !this.raised;
      this.held = 0;
    }
    const firing = !move.calm && (move.beam || (move.rapid ? frame % 2 === 1 : move.since < SHOT) || move.leap < 0.4);
    // With just the raised rest, kick that drawing. Never swap angles just to get a firing pose.
    if (this.raised && raised) {
      move.up = true;
      return firing && follow ? follow : raised;
    }
    return firing && fire ? fire : rest;
  }

  draw(time: number, dt: number, aim: number, heat: number, phase: Phase, alert = false): void {
    const { layer, parts, move } = this, won = phase === 'won', lost = phase === 'lost', combat = phase === 'combat';
    move.alert = alert;
    move.time = time;
    move.calm = this.calm();
    move.since += dt; move.leap += dt; this.beat += dt; this.blink += dt;
    if (this.empty > 0) this.empty -= dt; else this.full += dt;
    if (this.beat > RAPID * 1.5) move.rapid = false;
    move.beam = heat > 0.1;
    move.ready = combat && this.gap > CALM && this.gap < 4 && Math.abs(this.gap - this.before) < 0.15 && this.beat > this.gap - WIND && this.beat < this.gap + 0.1;
    move.cheer += ((won ? 1 : 0) - move.cheer) * (1 - Math.exp(-7 * dt));
    move.slump += ((lost ? 1 : 0) - move.slump) * (1 - Math.exp(-3.2 * dt));
    move.hurt *= Math.exp(-7 * dt);
    this.lit = Math.max(heat, this.lit * Math.exp(-9 * dt));
    const look = this.picture(aim, dt, phase), faces = look.faces ?? -1;
    this.turn = aim;
    if (Math.abs(aim) > TURN && !lost) this.facing = Math.sign(aim) === faces ? 1 : -1;
    const { unit } = grid, { facing } = this, x0 = this.x0 = snap(STAND.x), y0 = this.y0 = snap(STAND.y);
    pieces(look, move, 1, parts);
    layer.clear();
    trail(look, move, 1, this.dot);
    const red = move.hurt > 0.5, tint = red ? 0xff9c8c : lost && move.slump > 0.5 ? 0xb4b4c4 : this.lit > 0.2 ? WHITE : this.shade;
    for (const p of parts) stamp(layer, this.cut(p, p.y, p.h), x0 + (facing > 0 ? p.dx : -p.dx - p.w) * unit, y0 + p.dy * unit, tint, 1, TINT);
    // Over him, but not over his scarf.
    if (this.shimmers && !lost) for (const p of parts) if (p.sheet !== SCARF && p.w > 6) { this.part = p; opal(p.y, p.h, move.calm ? 0 : time, 1, this.gleam); }
    if (this.soon) { if (this.blink > 8) this.blink = 0; } else if (this.blink < 8 && this.blink > 0.5) this.blink = 9;
    if (!lost && !move.calm && (this.blink < 0.16 || (this.blink > 0.28 && this.blink < 0.44))) lenses(look, move, 1, this.dot);
    mouth(look, move, this.at);
    this.muzzle.x = x0 + this.at.x * facing * unit;
    this.muzzle.y = y0 + this.at.y * unit;
  }

  private cut(p: Piece, y: number, h: number): Pic {
    let sheet = this.cuts.get(p.sheet);
    if (!sheet) this.cuts.set(p.sheet, sheet = new Map<number, Pic>());
    const flip = this.facing < 0, key = ((y * 4096 + p.x) * 512 + h) * 2 + (flip ? 1 : 0);
    let pic = sheet.get(key);
    if (!pic) { pic = slice(p.sheet, p.x, y, p.w, h); sheet.set(key, pic = flip ? flipped(pic) : pic); }
    return pic;
  }

  private readonly gleam = (y: number, h: number, light: number): void => {
    const p = this.part!, { unit } = grid;
    stamp(this.layer, this.cut(p, y, h), this.x0 + (this.facing > 0 ? p.dx : -p.dx - p.w) * unit, this.y0 + (p.dy + y - p.y) * unit, light, OPAL_LIGHT, FILL);
  };

  private readonly dot = (x: number, y: number, w: number, h: number, tint: number): void => {
    const { unit } = grid, { solid } = this.atlas, left = Math.round(this.facing > 0 ? x : -x - w), top = Math.round(y);
    this.layer.sprite(solid, this.x0 + (left + w / 2) * unit, this.y0 + (top + h / 2) * unit, (w * unit) / solid.w, (h * unit) / solid.h, 0, tint, 1, FILL);
  };
}
