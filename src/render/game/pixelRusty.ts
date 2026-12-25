import type { Outfit } from '../../contracts/view';
import { accentsFor, dressed, tailor } from '../../art/pixel/wardrobe';
import { picture, sheetFile } from '../../art/pixel/files';
import { registerCanvas } from '../artTextures';
import { SCARF } from '../../art/pixel/scarf';
import type Phaser from 'phaser';
import { SPRITES } from '../../art/pixel/manifest';
import { strikes, throwsIt } from '../../art/pixel/looks';
import { lenses, mouth, opal, OPAL_LIGHT, pieces, POSES, REST, posture, type Move, type Piece } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';
import type { Phase, PowerState, ProjectilePool, WeaponState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { JOIN } from './aim';
import type { Atlas } from './atlas';
import { AMBER, BLUE, FILL, GREEN, ICE, RED, TINT, WHITE, type Layers, type Pic } from './paint';
import { flipped, grid, loadSheet, setSheet, sheetKey, slice, snap, sprite, stamp } from './pixels';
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
  private readonly spare: Origin[] = [];
  private readonly view = {} as LivePool;
  private readonly powerView = {} as PowerState;
  private readonly flights: PowerState['flights'] = [];
  private readonly copies: PowerState['flights'] = [];
  private readonly expire = (origin: Origin, id: number): void => {
    if (origin.seen === this.frame) return;
    this.origins.delete(id);
    this.spare.push(origin);
  };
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
      origin = this.spare.pop() ?? { dx: 0, dy: 0, start: 0, seen: 0 };
      origin.dx = this.muzzle.x - x; origin.dy = this.muzzle.y - y; origin.start = distance;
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
    this.origins.forEach(this.expire);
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
    return Object.assign(this.view, pool, this.positions);
  }

  power(power: PowerState): PowerState {
    if (!power.flights.length) return power;
    const { flights, copies } = this;
    flights.length = power.flights.length;
    for (let i = 0; i < flights.length; i++) {
      const f = power.flights[i]!, off = !f.back && this.offset(f.id, f.prevX, f.prevY);
      if (!off) { flights[i] = f; continue; }
      const copy = Object.assign(copies[i] ??= { ...f }, f);
      copy.x += off.dx; copy.y += off.dy; copy.prevX += off.dx; copy.prevY += off.dy;
      flights[i] = copy;
    }
    Object.assign(this.powerView, power);
    this.powerView.flights = flights;
    return this.powerView;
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
  // Only the held sample is allowed to change the picture, joints and scarf.
  private readonly sample: Move = { ...REST };
  private heldLook?: PixelSprite;
  private untilPose = 0;
  private due = false;
  private colour = AMBER;
  private flash = 9;
  private strong = 9;
  private charge = 0;
  private landed = 9;
  private drift = 0;

  /** A hammer can fire the same projectile as a saw. The drawing determines the swing. */
  prepare(w: WeaponState | undefined, speed: number, charging: boolean): void {
    const { move } = this, id = w?.weapon;
    move.action = this.throws ? 'throw' : this.strikes ? 'hammer' :
      id === 'lance-laser' ? 'laser' : id === 'cryo-beam' ? 'ice' : id === 'scorch-jet' ? 'flame' :
      id === 'arc-coil' ? 'lightning' : id === 'sonic-horn' ? 'sound' :
      id === 'siege-rocket' || id === 'seeker-missiles' ? 'launcher' : 'shot';
    this.colour = id === 'lance-laser' || id === 'siege-rocket' ? RED : id === 'cryo-beam' ? ICE :
      id === 'arc-coil' || id === 'seeker-missiles' || id === 'ray-gun' || id === 'rail-driver' ? GREEN :
      id === 'scorch-jet' || id === 'popgun' ? AMBER : BLUE;
    const left = w?.cooldown ?? 0;
    const remaining = left / (60 * speed);
    this.due = remaining > 0 && remaining <= WIND && (move.ready || remaining >= 1 / POSES);
    move.charging = charging;
  }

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

  private readonly lights = new Map<PixelSprite, ReturnType<typeof accentsFor>>();
  private release?: () => void;

  static async load(scene: Phaser.Scene, name: string, atlas: Atlas, atlasKey: string, calm: () => boolean, shimmers = false, gear?: Outfit['items']): Promise<PixelRusty | null> {
    const sheets = sheetsOf(name);
    const loaded = await Promise.all(sheets.map((sheet) => loadSheet(scene, sheet)));
    const have = (sheet: string) => loaded[sheets.indexOf(sheet)];
    const get = (suffix: string) => {
      const s = sprite(name + suffix);
      return s && have(s.sheet) && (!s.scarf || have(SCARF)) ? s : null;
    };
    const rest = get('');
    if (!rest) return null;
    const pictures: Pictures = { rest, fire: get('!'), raised: get('^'), follow: get('^!') };
    // Pack only this weapon's four poses. The previous actor owns the other
    // texture until the scene swaps them, including on repeated equipment changes.
    const originals = { ...pictures }, poses = Object.keys(pictures) as (keyof Pictures)[];
    let key = '';
    if (gear && dressed(gear) && typeof document !== 'undefined') {
      const sheet = scene.textures.exists(sheetKey('suit-a')) ? 'suit-b' : 'suit-a';
      const [source, icons] = await Promise.all([picture(sheetFile(rest.sheet)!), picture(sheetFile('menu-items')!)]).catch(() => []);
      if (source && icons && !scene.textures.exists(sheetKey(sheet))) {
        const canvas = document.createElement('canvas');
        canvas.width = poses.reduce((n, k) => n + (pictures[k]?.box[2] ?? 0) + 2, 0);
        canvas.height = Math.max(...poses.map(k => pictures[k]?.box[3] ?? 0)) + 2;
        const ctx = canvas.getContext('2d')!;
        let x = 1;
        for (const pose of poses) {
          const s = pictures[pose];
          if (!s) continue;
          const part = tailor(s, source, icons, gear);
          ctx.drawImage(part, x, 1);
          pictures[pose] = { ...s, sheet, box: [x, 1, part.width, part.height] };
          x += part.width + 2;
        }
        key = sheetKey(sheet);
        registerCanvas(scene, key, canvas).setFilter(1);
        setSheet(sheet, canvas.width, canvas.height);
      }
    }
    const actor = new PixelRusty(scene, pictures, throwsIt(name), strikes(name) || !!pictures.raised?.wind, atlas, atlasKey, calm, shimmers);
    for (const pose of poses) {
      const picture = pictures[pose];
      if (picture) actor.lights.set(picture, accentsFor(originals[pose]!, key ? gear : undefined));
    }
    if (key) actor.release = () => scene.textures.remove(key);
    return actor;
  }

  private constructor(scene: Phaser.Scene, private readonly pictures: Pictures, private readonly throws: boolean, private readonly strikes: boolean, private readonly atlas: Atlas, atlasKey: string, private readonly calm: () => boolean, private readonly shimmers: boolean) {
    this.layer = new QuadLayer(scene, atlasKey, 200, 6, false);
    this.draw(0, 0, 0, 0, 'combat');
    this.raised = null;
  }

  destroy(): void { this.layer.destroy(); this.release?.(); }
  clear(): void {
    this.launches.clear();
    const { move } = this;
    this.turn = this.lit = this.empty = 0;
    this.full = this.beat = this.gap = this.blink = 9;
    Object.assign(move, REST);
    move.beamAge = move.drift = this.drift = this.charge = 0;
    move.released = this.flash = this.strong = this.landed = 9;
    this.untilPose = 0;
    this.due = move.charging = false;
    this.before = 0;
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
    this.lit = this.strong < 0.34 ? Math.max(this.lit, 0.52) : 1;
    this.flash = 0;
    if (this.strong >= 0.34 && (force >= 1.5 || move.action === 'launcher')) this.strong = 0;
    if (force > 2.4) move.leap = 0;
  }
  launch(heavy: boolean): void { this.shoot(heavy ? 1.6 : 0.8); }
  skill(): void { this.shoot(2.8); }
  flinch(force: number): void { this.move.hurt = Math.max(this.move.hurt, 0.75 + force * 0.25); }

  /** Select once per frame. Recoil, light and the muzzle all use this same picture. */
  private picture(aim: number, phase: Phase, move: Move): PixelSprite {
    const { pictures: { rest, fire, raised, follow } } = this;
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
      return (move.ready || move.charging) && raised ? raised : rest;
    }

    const angle = Math.abs(aim) / RADIANS;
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
    const { layer, parts, move: live } = this, won = phase === 'won', lost = phase === 'lost', combat = phase === 'combat';
    live.alert = alert;
    live.calm = this.calm();
    live.time = time;
    live.since += dt; live.leap += dt; this.beat += dt; this.blink += dt;
    this.flash += dt; this.strong += dt;
    if (this.empty > 0) this.empty -= dt; else this.full += dt;
    if (this.beat > RAPID * 1.5) live.rapid = false;
    this.drift = Math.max(0, Math.min(2, this.drift + (live.rapid && this.beat < RAPID ? 4 : -7) * dt));
    live.drift = this.drift;
    const beam = combat && heat > 0.1;
    if (beam && !live.beam) { this.flash = 0; live.beamAge = 0; }
    else if (beam) live.beamAge = (live.beamAge ?? 0) + dt;
    if (!beam && live.beam) { live.released = 0; live.force = 0; live.rapid = false; }
    else live.released = (live.released ?? 9) + dt;
    live.beam = beam;
    live.ready = combat && !beam && this.beat > 0.29 && (this.due || (this.gap > CALM && this.gap < 4 &&
      Math.abs(this.gap - this.before) < 0.15 && this.beat > this.gap - WIND && this.beat < this.gap + 0.1));
    this.charge = live.ready || live.charging ? Math.min(1, this.charge + dt * 6) : 0;
    live.cheer += ((won ? 1 : 0) - live.cheer) * (1 - Math.exp(-7 * dt));
    live.slump += ((lost ? 1 : 0) - live.slump) * (1 - Math.exp(-3.2 * dt));
    live.hurt *= Math.exp(-7 * dt);
    this.lit = live.calm ? 0 : Math.max(heat * 0.65, this.lit * Math.exp(-9 * dt), this.charge * 0.45);
    const move = this.sample;
    if (this.untilPose > 0) this.untilPose -= dt;
    // Hold the last winding pose until release, so a throw never launches behind him.
    const winding = move.ready && live.ready && !live.charging;
    this.held += dt;
    if (!this.heldLook || (!winding && this.untilPose <= 1e-6) || live.calm !== move.calm || !combat) {
      Object.assign(move, live);
      // A shot arriving between samples still gets its full first frame.
      if (live.since < 1 / POSES && !live.rapid) move.since = 0;
      this.heldLook = this.picture(aim, phase, move);
      move.boots = move.up && this.pictures.raised ? this.pictures.raised : this.pictures.rest;
      const faces = this.heldLook.faces ?? -1;
      if (Math.abs(aim) > TURN && !lost) this.facing = Math.sign(aim) === faces ? 1 : -1;
      const active = beam || live.since < 0.65 || live.ready || live.charging || live.leap < 0.7 || live.released < 0.3;
      this.untilPose = combat && active ? Math.max(1 / 15, 1 / POSES + this.untilPose) : 0;
      this.landed = posture(this.heldLook, move).landed;
    } else this.landed += dt;
    const look = this.heldLook;
    this.turn = aim;
    const { unit } = grid, { facing } = this, x0 = this.x0 = snap(STAND.x), y0 = this.y0 = snap(STAND.y);
    pieces(look, move, 1, parts);
    layer.clear();

    const red = !move.calm && move.hurt > 0.5, tint = red ? 0xff9c8c : lost && move.slump > 0.5 ? 0xb4b4c4 : this.lit > 0.2 ? WHITE : this.shade;
    for (const p of parts) stamp(layer, this.cut(p, p.y, p.h), x0 + (facing > 0 ? p.dx : -p.dx - p.w) * unit, y0 + p.dy * unit, tint, 1, TINT);
    // A translucent cut of just the barrel side, aligned to the very same torso pixels.
    const body = parts[parts.length - 1]!;
    if (!red && combat && this.lit > 0.03 && !move.calm) {
      const band = Math.ceil(body.w / 5);
      for (let i = 0; i < 4; i++) {
        const left = (look.faces ?? -1) > 0 ? body.w - (i + 1) * band : i * band;
        const dx = body.dx + left;
        stamp(layer, this.cut(body, body.y, body.h, left, band), x0 + (facing > 0 ? dx : -dx - band) * unit,
          y0 + body.dy * unit, this.colour, (0.34 - i * 0.085) * this.lit, FILL);
      }
    }
    // Over him, but not over his scarf.
    if (this.shimmers && !lost) for (const p of parts) if (p.sheet !== SCARF && p.w > 6) { this.part = p; opal(p.y, p.h, move.calm ? 0 : time, 1, this.gleam); }
    if (this.soon) { if (this.blink > 8) this.blink = 0; } else if (this.blink < 8 && this.blink > 0.5) this.blink = 9;
    if (!lost && !move.calm && (this.blink < 0.16 || (this.blink > 0.28 && this.blink < 0.44))) lenses(look, move, 1, this.dot);
    if (!lost && !red && !move.calm && !this.soon && this.blink > 0.5) this.lights.get(look)?.(body, time, this.dot);
    mouth(look, move, this.at);
    this.muzzle.x = x0 + this.at.x * facing * unit;
    this.muzzle.y = y0 + this.at.y * unit;
  }

  light({ fx, under }: Layers): void {
    if (this.move.calm) return;
    const { glow, ring, soft, flare } = this.atlas, { x, y } = this.muzzle, colour = this.colour;
    const a = this.turn, dx = Math.sin(a), dy = -Math.cos(a), kind = this.move.action;
    if (this.lit > 0.01) under.sprite(glow, this.x0 + dx * 12, this.y0, 1.55, 0.34, 0, colour, this.lit * 0.57);
    if (this.landed < 0.28) {
      const t = this.landed / 0.28;
      under.sprite(ring, this.x0, this.y0, 0.38 + t * 0.54, 0.08 + t * 0.14, 0, colour, 0.76 * (1 - t));
    }
    if (this.charge) fx.sprite(glow, x, y, 0.2 + this.charge * 0.4, 0.2 + this.charge * 0.4, 0, colour, this.charge);
    if (this.strong < 0.19) {
      const t = this.strong / 0.19;
      fx.sprite(ring, x, y, 0.09 + t * 0.43, 0.09 + t * 0.43, 0, colour, (1 - t) * 0.85);
    }
    const fade = (1 - this.flash / 0.14) * (this.gap < 0.34 && this.move.leap > 0.14 ? 0.55 : 1);
    if (fade <= 0) return;
    const length = (kind === 'launcher' ? 52 : 36) * (0.55 + fade * 0.45);
    fx.sprite(glow, x, y, 0.7, 0.7, 0, colour, fade);
    if (kind === 'sound') {
      const scale = 0.12 + (1 - fade) * 0.24;
      fx.sprite(ring, x, y, scale, scale * 0.68, a, ICE, fade);
    } else {
      fx.line(soft, x, y, x + dx * length, y + dy * length, 19, 0, colour, fade, 0);
      fx.line(soft, x, y, x + dx * length, y + dy * length, 8, 0, WHITE, fade, 0.25 * fade);
      if (kind === 'lightning') {
        for (let side = -1; side <= 1; side += 2) {
          const bx = x + dx * 14 - dy * side * 11, by = y + dy * 14 + dx * side * 11;
          fx.line(soft, x, y, bx, by, 6, 4, WHITE, fade, fade);
          fx.line(soft, bx, by, bx + dx * 22 + dy * side * 4, by + dy * 22 - dx * side * 4, 4, 0, colour, fade, 0);
        }
      } else if (kind !== 'launcher') fx.sprite(flare, x, y, 0.85, 0.85, a, WHITE, fade);
    }
  }

  private cut(p: Piece, y: number, h: number, left = 0, width = p.w): Pic {
    let sheet = this.cuts.get(p.sheet);
    if (!sheet) this.cuts.set(p.sheet, sheet = new Map<number, Pic>());
    const flip = this.facing < 0, key = (((y * 4096 + p.x + left) * 512 + h) * 512 + width) * 2 + (flip ? 1 : 0);
    let pic = sheet.get(key);
    if (!pic) { pic = slice(p.sheet, p.x + left, y, width, h); sheet.set(key, pic = flip ? flipped(pic) : pic); }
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
