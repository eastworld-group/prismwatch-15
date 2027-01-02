import type { Outfit } from '../../contracts/view';
import { accentsFor, dressed, tailor } from '../../art/pixel/wardrobe';
import { picture, sheetFile } from '../../art/pixel/files';
import { registerCanvas } from '../artTextures';
import { knotOf, SCARF } from '../../art/pixel/scarf';
import type Phaser from 'phaser';
import { bodies, RocketMotion, ROCKET_SHEET, ROCKET_START } from '../../art/pixel/rocketStart';
import { SPRITES } from '../../art/pixel/manifest';
import { gripOf, strikes, throwsIt } from '../../art/pixel/looks';
import { gripWidth, lenses, mouth, opalAt, OPAL_LIGHT, pieces, POSES, REST, posture, trail, type Move, type Piece } from '../../art/pixel/pose';
import type { PixelSprite } from '../../art/pixel/types';
import type { Phase, PowerState, ProjectilePool, WeaponState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { JOIN } from './aim';
import { clothOf, MOST, Rig, STILL, type Bend, type Spot } from '../../art/pixel/rig';
import type { Atlas } from './atlas';
import { AMBER, BLUE, FILL, GREEN, ICE, RED, TINT, WHITE, type Layers, type Pic } from './paint';
import { grid, loadSheet, setSheet, sheetKey, slice, snap, sprite, stamp } from './pixels';
import { QuadLayer } from './quads';
import { type Robot, STAND } from './robot';
import { BLADE, BOULDER, CHARGE, MISSILE, QUEEN, RING, ROCKET, SLUG, WAVE } from './shots';

/** He looks the other way only when the aim has clearly crossed over, in radians. */
const TURN = 0.16;
/** Switch at 28 degrees, with a six-degree band in which the last choice wins. */
const RADIANS = Math.PI / 180, AIM = 28, BAND = 3, MIN_HOLD = 0.15;
/** How long the pose of a shot holds. */
const SHOT = 2 / POSES;
/** Shots closer together than this share a brace, and before slower ones than `CALM` he gets ready for `WIND` seconds. */
const RAPID = 0.33, CALM = 0.45, WIND = 0.21;
/** At ×4 great shots follow each other quickly. He jumps with one of them, then stays on his feet for `LANDED` seconds.
 * With auto aim at ×4 the target changes many times a second. The barrel follows each one, but he himself turns around calmly:
 * after `STEADY` seconds for a target nearly above him, sooner for one far to the side. A turn takes `SPIN` seconds. */
const LANDED = 2, STEADY = 0.9, SPIN = 0.13, GAZE = 6;
/** A throw leaves the hand empty a little longer. */
const EMPTY = 0.26;

interface Pictures {
  rest: PixelSprite;
  fire: PixelSprite | null;
  raised: PixelSprite | null;
  follow: PixelSprite | null;
}

/** All the battle sheets, including any loose scarves. */
export function sheetsOf(name: string | null): string[] {
  if (name === ROCKET_START) return [ROCKET_SHEET];
  const sheets = new Set<string>();
  if (name) for (const suffix of ['', '!', '^', '^!']) {
    const look = SPRITES[name + suffix];
    if (look) sheets.add(look.sheet);
    if (look?.scarf) sheets.add(SCARF);
  }
  return [...sheets];
}

// Gear is baked once into the active suit, retaining the five different masks.
async function rocketSuit(scene: Phaser.Scene, gear: Outfit['items']): Promise<string> {
  if (typeof document === 'undefined' || !(gear.helmet || gear.pack || gear.armour || gear.glove || gear.core)) return ROCKET_SHEET;
  const sheet = scene.textures.exists(sheetKey('rocket-a')) ? 'rocket-b' : 'rocket-a';
  const [source, icons] = await Promise.all([picture(sheetFile(ROCKET_SHEET)!), picture(sheetFile('menu-items')!)]).catch(() => []);
  if (!source || !icons || scene.textures.exists(sheetKey(sheet))) return ROCKET_SHEET;
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  bodies.forEach(({ lens, belt, glove }, i) => {
    const x = i % 5 * 80, y = Math.floor(i / 5) * 80;
    const part = tailor({ sheet, box: [x, y, 80, 80], pivot: [40, 80], lens, belt }, source, icons, gear, glove);
    ctx.clearRect(x, y, 80, 80);
    ctx.drawImage(part, x, y);
  });
  registerCanvas(scene, sheetKey(sheet), canvas).setFilter(1);
  setSheet(sheet, canvas.width, canvas.height);
  return sheet;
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

/** Follows a goal without overshooting, equally fast at any frame rate. */
const toward = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
/** A weight on a spring. */
class Spring {
  at = 0; speed = 0;
  constructor(private readonly stiff: number, private readonly damp: number) {}
  step(goal: number, dt: number): number {
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 120) {
      const t = Math.min(left, 1 / 120);
      this.speed += ((goal - this.at) * this.stiff - this.speed * this.damp) * t;
      this.at += this.speed * t;
    }
    return this.at;
  }
  rest(at = 0): void { this.at = at; this.speed = 0; }
}

/** Drawings with a piece missing: here the middle of the launcher. The raised drawing kicks instead. */
const TORN = new Set(['rusty/rook^!']);

/** Rusty as one drawing at a time. `posture` says what he does, twelve times a second. The net of `Rig` carries him there smoothly. */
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
  private fired = false;
  private phase?: Phase;
  private finish = 0;
  private pivoting = false;
  private sideAge = 9;
  private airborne = false;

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
    this.due = remaining > 0 && remaining <= WIND;
    move.charging = charging;
  }

  /** Seconds the hand of a thrower stays empty. */
  private empty = 0;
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
  private readonly anchor = {} as Piece;
  private readonly parts: Piece[] = [];
  private readonly at = { x: 0, y: 0 };
  /** Every cut of his pictures is made once: by sheet, then by place, height and side. */
  private readonly cuts = new Map<string, Map<number, Pic>>();
  private readonly layer: QuadLayer;
  private readonly rigs = new Map<PixelSprite, Rig>();
  private rig!: Rig;
  private readonly bend: Bend = { ...STILL };
  private readonly spot: Spot = { x: 0, y: 0 };
  private readonly still: Move = { ...REST };
  /** The head comes late, the barrel jumps back and the coat swings on. */
  private readonly headX = new Spring(260, 17); private readonly headY = new Spring(320, 19);
  private readonly recoil = new Spring(420, 25); private readonly sway = new Spring(90, 9);
  private gaze = 0;
  private settled = false;
  /** From -1, looking left, to 1. In between he is turning around. */
  private side = 1;
  private spin = 1;

  get stepped(): boolean { return !!this.rocket; }
  private rocket?: RocketMotion;
  private steam = 0;

  private readonly lights = new Map<PixelSprite, ReturnType<typeof accentsFor>>();
  private release?: () => void;

  static async load(scene: Phaser.Scene, name: string, atlas: Atlas, atlasKey: string, calm: () => boolean, shimmers = false, gear?: Outfit['items']): Promise<PixelRusty | null> {
    const sheets = sheetsOf(name);
    const loaded = await Promise.all(sheets.map((sheet) => loadSheet(scene, sheet)));
    if (name === ROCKET_START) {
      if (!loaded[0]) return null;
      const sheet = gear ? await rocketSuit(scene, gear) : ROCKET_SHEET;
      const pictures = { rest: SPRITES[name]!, fire: null, raised: null, follow: null };
      const actor = new PixelRusty(scene, 0, pictures, false, false, atlas, atlasKey, calm, false, sheet);
      if (sheet !== ROCKET_SHEET) actor.release = () => scene.textures.remove(sheetKey(sheet));
      return actor;
    }
    const have = (sheet: string) => loaded[sheets.indexOf(sheet)];
    const get = (suffix: string) => {
      if (TORN.has(name + suffix)) return null;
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
    const actor = new PixelRusty(scene, clothOf(name), pictures, throwsIt(name), strikes(name) || !!pictures.raised?.wind, atlas, atlasKey, calm, shimmers);
    for (const pose of poses) {
      const picture = pictures[pose];
      if (picture) actor.lights.set(picture, accentsFor(originals[pose]!, key ? gear : undefined));
    }
    if (key) actor.release = () => scene.textures.remove(key);
    return actor;
  }

  private constructor(scene: Phaser.Scene, private readonly cloth: 0 | 1 | 2, private readonly pictures: Pictures, private readonly throws: boolean, private readonly strikes: boolean, private readonly atlas: Atlas, atlasKey: string, private readonly calm: () => boolean, private readonly shimmers: boolean, private readonly rocketSheet?: string) {
    if (rocketSheet) this.rocket = new RocketMotion();
    this.layer = new QuadLayer(scene, atlasKey, rocketSheet ? 8 : 1200, 6, false);
    this.draw(0, 0, 0, 0, 'combat');
    this.settled = false;
    this.raised = null;
    this.phase = undefined;
  }

  destroy(): void { this.layer.destroy(); this.release?.(); }
  clear(): void {
    this.launches.clear();
    if (this.rocket) this.rocket = new RocketMotion();
    const { move } = this;
    this.turn = this.lit = this.empty = 0;
    this.beat = this.gap = this.blink = 9;
    Object.assign(move, REST);
    move.beamAge = move.burstAge = move.winding = move.arrival = this.charge = 0;
    this.phase = undefined;
    this.finish = 0;
    this.facing = 1;
    this.sideAge = 9;
    this.fired = this.pivoting = move.skill = move.turning = move.cleared = false;
    move.released = this.flash = this.strong = this.landed = 9;
    this.untilPose = 0;
    this.due = move.charging = false;
    this.before = 0;
    this.raised = null;
    this.held = 0;
    this.gaze = this.clock = 0; this.settled = false; this.side = this.sweep = this.spin = 1;
    Object.assign(this.bend, STILL);
    for (const s of [this.headX, this.headY, this.recoil, this.sway]) s.rest();
  }
  /** Comes just before `shoot` when it is the weapon in his hands that fires. Only that one gives him his rhythm and leaves his hand. */
  main(): void {
    const { move } = this;
    if (this.beat > 0) {
      this.before = this.gap; this.gap = this.beat; this.beat = 0;
      if (!move.rapid) move.burstAge = 0;
      move.rapid = this.gap < RAPID;
    }
    if (this.throws) this.empty = EMPTY;
  }
  shoot(force = 1): void {
    const { move } = this;
    // A second weapon does not make a strong kick smaller.
    if (move.since > 0.05 || force > move.force) move.force = force;
    move.since = 0;
    this.fired = true;
    this.rocket?.fire(force > 2.4);
    this.lit = this.strong < 0.34 ? Math.max(this.lit, 0.52) : 1;
    this.flash = 0;
    if (this.strong >= 0.34 && (force >= 1.5 || move.action === 'launcher')) this.strong = 0;
    if (force > 2.4 && move.leap > LANDED && (!move.rapid || this.beat > 0)) {
      move.leap = 0; move.skill = false;
    }
  }
  launch(heavy: boolean): void { this.shoot(heavy ? 1.6 : 0.8); }
  skill(): void {
    const { move } = this, jump = move.leap > LANDED;
    this.shoot(2.8);
    if (jump) { move.leap = 0; move.skill = true; }
  }
  flinch(force: number): void { this.rocket?.duck(); this.move.hurt = Math.max(this.move.hurt, 0.75 + force * 0.25); }

  /** Select once per frame. Recoil, light and the muzzle all use this same picture. */
  private picture(aim: number, phase: Phase, move: Move): PixelSprite {
    const { pictures: { rest, fire, raised, follow } } = this;
    move.up = false;
    if (phase !== 'combat') {
      if (phase === 'lost' || move.calm || this.throws || this.strikes) return rest;
      move.up = !!raised;
      return raised ?? rest;
    }
    if (this.throws || this.strikes) {
      if (move.calm) return rest;
      // The smith lifts the hammer overhead before the blow. Its foot is in the fire picture.
      if (this.strikes && fire && gripOf(fire)) {
        if (move.rapid || this.beat < .34) return fire;
        if (move.ready && (move.winding ?? 0) >= 1 / POSES && follow) return follow;
        return rest;
      }
      if (this.throws ? this.empty > 0 || move.rapid : this.beat < SHOT) {
        const age = this.throws ? EMPTY - this.empty : this.beat;
        return (move.rapid || age < SHOT) && follow ? follow : fire ?? rest;
      }
      return (move.ready || move.charging && move.since >= SHOT) && raised ? raised : rest;
    }

    const angle = Math.abs(aim) / RADIANS;
    if (this.raised === null) { this.raised = angle < AIM; this.held = 0; }
    else if (this.held >= MIN_HOLD && (this.raised ? angle > AIM + BAND : angle < AIM - BAND)) {
      this.raised = !this.raised;
      this.held = 0;
    }
    const hold = move.action === 'launcher' ? 3 / POSES : SHOT;
    const firing = !move.calm && (move.beam || move.rapid || move.since < hold || move.leap < .4);
    // With just the raised rest, kick that drawing. Never swap angles just to get a firing pose.
    if (this.raised && raised) {
      move.up = true;
      return firing && follow ? follow : raised;
    }
    return firing && fire ? fire : rest;
  }

  draw(time: number, dt: number, aim: number, heat: number, phase: Phase, alert = false): void {
    const { layer, parts, move: live } = this, won = phase === 'won', lost = phase === 'lost', combat = phase === 'combat';
    const move = this.sample, fresh = this.fired, changed = phase !== this.phase;
    const beam = combat && heat > .1, ignition = beam && !live.beam;
    const trigger = fresh && (!live.rapid || !move.rapid || live.leap === 0 || move.turning);
    this.fired = false;
    const lone = trigger && this.gap > STEADY;
    this.gaze = !this.settled || lone ? aim : toward(this.gaze, aim, GAZE, dt);
    this.finish = changed ? 0 : this.finish + dt;
    live.alert = alert;
    live.calm = this.calm();
    live.time = won || lost ? this.finish : time;
    live.cleared = phase === 'draft';
    live.cheer = won ? 1 : 0;
    live.slump = lost ? Math.min(1, .06 + this.finish * 1.25) : 0;
    if (this.phase === undefined && (fresh || beam)) live.arrival = 9;
    live.arrival = combat && !live.calm ? (live.arrival ?? 9) + dt : 9;
    if (!fresh) live.since += dt;
    if (!fresh || live.leap !== 0) live.leap += dt;
    this.beat += dt; this.blink += dt;
    if (!fresh) this.flash += dt;
    this.strong += dt;
    if (this.empty > 0) this.empty -= dt;
    const ending = (live.rapid && this.beat > RAPID + .04) || (!beam && live.beam);
    if (ending) {
      live.rapid = false;
      live.released = 0;
      if (!fresh) live.force = 0;
    } else live.released = (live.released ?? 9) + dt;
    if (live.rapid) live.burstAge = (live.burstAge ?? 0) + dt;
    if (ignition) { this.flash = 0; live.beamAge = 0; }
    else if (beam) live.beamAge = (live.beamAge ?? 0) + dt;
    live.beam = beam;
    live.ready = combat && !beam && !live.rapid && !fresh && this.beat > .29 && (this.due ||
      (this.gap > CALM && this.gap < 4 && Math.abs(this.gap - this.before) < .15 &&
        this.beat > this.gap - WIND && this.beat < this.gap + .1));
    live.winding = live.ready || live.charging ? (live.winding ?? 0) + dt : 0;
    this.charge = Math.min(1, live.winding * 6);
    live.hurt *= Math.exp(-6 * dt);
    this.lit = live.calm ? 0 : Math.max(heat * .65, this.lit * Math.exp(-9 * dt), this.charge * .45);
    if (this.rocket && this.rocketSheet) {
      this.phase = phase;
      this.turn = aim;
      const frame = this.rocket.sample(dt, aim, phase, live.ready, !!live.charging, live.calm);
      const { unit } = grid, x = this.x0 = snap(STAND.x), y = this.y0 = snap(STAND.y);
      layer.clear();
      for (const part of frame.layers) {
        const pic = this.cut(this.rocketSheet, part.x, part.y, part.w, part.h);
        stamp(layer, pic, x + part.dx * unit, y + part.dy * unit, this.shade);
      }
      this.steam = frame.steam;
      this.muzzle.x = x + (frame.muzzle[0] + .5) * unit;
      this.muzzle.y = y + (frame.muzzle[1] + .5) * unit;
      return;
    }
    this.untilPose -= dt;
    this.held += dt;
    this.sideAge += dt;
    // Keep a continuous volley on its own clock, but never hold a winding picture over release.
    if (!this.heldLook || changed || trigger || ignition || live.calm !== move.calm || this.untilPose <= 1e-6) {
      const previous = this.raised;
      Object.assign(move, live);
      this.heldLook = this.picture(aim, phase, move);
      move.boots = this.pictures.rest;
      const faces = this.heldLook.faces ?? -1;
      const gaze = this.gaze, target = Math.abs(gaze) > TURN && combat ? (Math.sign(gaze) === faces ? 1 : -1) : this.facing;
      const wait = Math.max(MIN_HOLD, STEADY * (1 - Math.max(0, Math.abs(gaze) - TURN) / 0.5));
      move.turning = false;
      if (target !== this.facing && (this.sideAge >= wait || changed)) {
        // Gather over both feet for one beat. A live trigger always wins.
        if (!this.pivoting && !fresh && !ignition && !changed && !move.calm && previous === this.raised) {
          move.turning = this.pivoting = true;
        } else {
          move.turning = !this.pivoting && !fresh && !ignition && !changed && !move.calm;
          this.facing = target;
          // The shot of a slow weapon must already leave on the new side.
          this.spin = lone ? 0.85 : 0;
          this.pivoting = false;
          this.sideAge = 0;
        }
      } else this.pivoting = false;
      const active = beam || live.rapid || live.since < .7 || live.ready || live.charging ||
        live.leap < 1 || live.released < .34 || live.hurt > .08 || move.turning || won || lost;
      if (!active) this.untilPose = 0;
      else if (trigger || ignition || changed) this.untilPose = 1 / POSES;
      else this.untilPose = Math.max(1 / 15, 1 / POSES + this.untilPose);
      const pose = posture(this.heldLook, move);
      this.airborne = pose.hop > 0;
      this.landed = pose.landed;
      pieces(this.heldLook, move, 1, parts);
    } else this.landed += dt;
    this.phase = phase;
    const look = this.heldLook;
    this.turn = aim;
    this.glide(look, aim, dt, fresh, beam);
    const { unit } = grid, x0 = this.x0 = snap(STAND.x), y0 = this.y0 = snap(STAND.y);
    layer.clear();
    if (this.airborne) trail(look, move, 1, this.dot);

    const red = !move.calm && move.hurt > 0.5, tint = red ? 0xff9c8c : lost && move.slump > 0.5 ? 0xb4b4c4 : this.lit > 0.2 ? WHITE : this.shade;
    this.body(look, tint, 1, TINT);
    // The light of his own shot falls on what is near the barrel.
    if (!red && combat && this.lit > 0.03 && !move.calm) this.body(look, this.colour, 0.42 * this.lit, FILL, true);
    // Over him, but not over his scarf.
    if (this.shimmers && !lost) this.body(look, null, OPAL_LIGHT, FILL);
    if (this.soon) { if (this.blink > 8) this.blink = 0; } else if (this.blink < 8 && this.blink > 0.5) this.blink = 9;
    if (!lost && !move.calm && (this.blink < 0.16 || (this.blink > 0.28 && this.blink < 0.44))) lenses(look, this.still, 1, this.mark);
    if (!lost && !red && !move.calm && !this.soon && this.blink > 0.5) this.lights.get(look)?.(this.anchor, time, this.mark);
    this.rig.at(this.at.x, this.at.y, this.bend, this.spot);
    this.muzzle.x = x0 + this.spot.x * this.sweep * unit;
    this.muzzle.y = y0 + this.spot.y * unit;
  }

  /** Everything between two poses: the chest glides, the head follows it, the barrel kicks and turns, the coat swings on. */
  private glide(look: PixelSprite, aim: number, dt: number, fresh: boolean, beam: boolean): void {
    const { bend: b, sample: move } = this, { calm } = move;
    const base = move.boots ? look.box[3]! : look.pivot[1]!;
    let rig = this.rigs.get(look);
    if (!rig) this.rigs.set(look, rig = new Rig(look, base, this.cloth, !this.throws && !this.strikes));
    this.rig = rig;
    this.still.boots = move.boots;
    mouth(look, this.still, this.at);
    const anchor = this.anchor;
    anchor.dx = -look.pivot[0]!; anchor.dy = -base;
    if (calm) {
      Object.assign(b, STILL);
      this.spin = 1; this.side = this.sweep = this.facing; this.settled = true;
      for (const s of [this.headX, this.headY, this.recoil, this.sway]) s.rest();
      return;
    }
    const pose = posture(look, move), first = !this.settled, rate = pose.hop || b.hop > 0.5 ? 34 : 24;
    this.settled = true;
    if (first) { this.spin = 1; this.recoil.rest(); }
    const lean = b.lean, down = b.down - b.hop, go = (from: number, to: number, k = rate) => first ? to : toward(from, to, k, dt);
    b.down = go(b.down, pose.down); b.lean = go(b.lean, pose.lean); b.hip = go(b.hip, pose.hip); b.hop = go(b.hop, pose.hop, 38);
    if (b.hop < 0.05) b.hop = 0;
    const still = move.slump > 0.05;
    const time = move.slump > 0.05 || move.cheer ? this.finish : this.clock += dt;
    // One breath takes three seconds. In a fight it is shorter.
    b.breath = still ? 0 : 0.55 + 0.55 * Math.sin(time * (move.alert ? 3 : 2.1));
    const pushX = first ? 0 : (b.lean - lean) / Math.max(dt, 1 / 240), pushY = first ? 0 : (b.down - b.hop - down) / Math.max(dt, 1 / 240);
    const limit = (v: number, most: number) => Math.max(-most, Math.min(most, v));
    b.headX = limit(this.headX.step(limit(-pushX * 0.024, 1.6), dt), MOST.head);
    b.headY = limit(this.headY.step(limit(-pushY * 0.02, 1.5), dt), MOST.head);
    b.nod = limit(b.headX * 0.035 + (still ? 0.1 * (look.faces ?? -1) * move.slump : 0), MOST.nod);

    if (fresh) {
      // In a quick volley each shot pushes less, so that he works and does not tremble.
      const most = move.rapid ? 2 : move.action === 'launcher' ? MOST.kick : 3;
      this.recoil.at = Math.max(this.recoil.at, Math.min(most, 1 + move.force * (move.rapid ? 0.6 : 1.3)));
      this.recoil.speed = 0;
    }
    b.kick = this.recoil.step(beam ? 1 + 0.4 * Math.sin(this.clock * 7) : 0, dt);
    // First he turns from the hips, then the barrel does the rest. He follows a jumping aim softly; the beam itself is exact.
    const rests = move.slump > 0.05 || move.cheer || move.cleared, wanted = rests ? 0 : aim * this.facing - (rig.barrel ?? 0);
    b.tilt = go(b.tilt, rig.barrel === null ? limit(wanted * 0.4, 0.12) : limit(wanted * 0.75, MOST.tilt), 11);
    b.swing = go(b.swing, rig.barrel === null ? 0 : limit(wanted - b.tilt, MOST.swing), 13);

    // Wind of a shot, of a jump or of a turn lifts the coat. Then it swings back past its rest.
    b.sway = limit(this.sway.step(pose.gust * 0.55 + limit(-pushY * 0.03, 2.5) + (this.spin < 1 ? 2 : 0), dt), MOST.sway);
    b.wave += dt * (4.2 + Math.min(4, Math.abs(b.sway)) * 1.1);
    this.spin = Math.min(1, this.spin + dt / SPIN);
    const t = this.spin, turn = 2 * t * t * (3 - 2 * t) - 1;
    // Seen from the edge he would be thinner than paper, so that moment is left out.
    this.side = this.facing * (Math.abs(turn) < 0.55 ? 0.55 * (turn < 0 ? -1 : 1) : turn);
    this.sweep = this.facing * turn;
  }
  private clock = 0;
  /** The turn without that left-out moment. The beam follows it, so it swings over and never jumps. */
  private sweep = 1;

  /** The whole figure through its net. `tint` null: the colours of opal. `near`: only what the barrel lights. */
  private body(look: PixelSprite, tint: number | null, alpha: number, mode: number, near = false): void {
    const { rig, bend, parts, sample: move, at } = this, [bx, by, , h] = look.box as [number, number, number, number];
    const tail = parts[0]!;
    if (tail.sheet === SCARF && tint !== null && !near) {
      // It hangs on his neck and goes wherever that goes.
      const pose = posture(look, move), x = tail.dx - pose.lean, y = tail.dy - pose.down + pose.hop, knot = knotOf(look, 1);
      const nx = knot.x - look.pivot[0]!, ny = knot.y - (this.still.boots ? h : look.pivot[1]!);
      rig.at(nx, ny, bend, this.spot);
      this.rect(tail.sheet, tail.x, tail.y, tail.w, tail.h, x + this.spot.x - nx, y + this.spot.y - ny, tint, alpha, mode);
    }
    rig.bend(bend);
    for (const c of rig.cells) {
      const p = rig.points[c.a]!;
      const a = near ? alpha * Math.max(0, 1 - Math.hypot(p.x + 2.5 - at.x, p.y + 2.5 - at.y) / 38) : alpha;
      if (a <= 0.01) continue;
      this.quad(look.sheet, bx + c.x, by + c.y, c.w, c.h, rig.moved[c.a]!, rig.moved[c.b]!, rig.moved[c.c]!, rig.moved[c.d]!,
        tint ?? opalAt(c.y, move.time), a, mode);
    }
    if (near) return;
    // The same pair of boots through a kick, however the drawings differ. A weapon on the floor belongs to its own drawing.
    const from = rig.boots, pair = this.planted(look), held = pair === look ? 0 : gripWidth(look), trim = pair === look ? 0 : gripWidth(pair);
    const [ax, ay, aw, ah] = pair.box as [number, number, number, number], colour = tint ?? opalAt(from, move.time);
    if (held) this.rect(look.sheet, bx, by + from, held, h - from, -look.pivot[0]!, from - h - bend.hop, colour, alpha, mode);
    this.rect(pair.sheet, ax + trim, ay + ah - (h - from), aw - trim, h - from, trim - pair.pivot[0]!, (pair === look && !this.still.boots ? h - look.pivot[1]! : 0) + from - h - bend.hop, colour, alpha, mode);
  }

  private planted(look: PixelSprite): PixelSprite {
    const boots = this.still.boots, tip = look.muzzle?.[1] ?? 0;
    return boots && boots.sheet === look.sheet && !(look.wind && tip >= (look.belt ?? 0)) && (gripWidth(look) || tip < look.box[3]! - 9) ? boots : look;
  }

  private readonly corners: Spot[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0 }));
  private rect(sheet: string, x: number, y: number, w: number, h: number, dx: number, dy: number, tint: number, alpha: number, mode: number): void {
    const [a, b, c, d] = this.corners as [Spot, Spot, Spot, Spot];
    a.x = b.x = dx; c.x = d.x = dx + w; a.y = d.y = dy; b.y = c.y = dy + h;
    this.quad(sheet, x, y, w, h, a, b, c, d, tint, alpha, mode);
  }
  private quad(sheet: string, x: number, y: number, w: number, h: number, a: Spot, b: Spot, c: Spot, d: Spot, tint: number, alpha: number, mode: number): void {
    const { unit } = grid, k = this.side * unit, { x0, y0 } = this;
    this.layer.quad(this.cut(sheet, x, y, w, h), x0 + a.x * k, y0 + a.y * unit, x0 + b.x * k, y0 + b.y * unit,
      x0 + c.x * k, y0 + c.y * unit, x0 + d.x * k, y0 + d.y * unit, tint, alpha, alpha, mode);
  }

  light({ fx, under }: Layers): void {
    if (this.move.calm) return;
    const { glow, ring, soft, flare } = this.atlas, { x, y } = this.muzzle, colour = this.colour;
    const a = this.turn, dx = Math.sin(a), dy = -Math.cos(a), kind = this.move.action;
    if (this.steam) {
      const t = this.steam, size = .055 + .024 * t;
      under.sprite(glow, this.x0 + (20 + t * 3) * grid.unit, this.y0 - (49 + t * 5) * grid.unit,
        size, size, 0, WHITE, .42 - .1 * t);
    }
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

  private cut(name: string, x: number, y: number, w: number, h: number): Pic {
    let sheet = this.cuts.get(name);
    if (!sheet) this.cuts.set(name, sheet = new Map<number, Pic>());
    const key = ((y * 4096 + x) * 512 + h) * 512 + w;
    let pic = sheet.get(key);
    if (!pic) sheet.set(key, pic = slice(name, x, y, w, h));
    return pic;
  }

  /** A light on his body goes with the part it lies on. */
  private readonly mark = (x: number, y: number, w: number, h: number, tint: number): void => {
    this.rig.at(x + w / 2, y + h / 2, this.bend, this.spot);
    const { solid } = this.atlas, { unit } = grid;
    this.layer.sprite(solid, this.x0 + this.spot.x * this.side * unit, this.y0 + this.spot.y * unit, (w * unit * Math.abs(this.side)) / solid.w, (h * unit) / solid.h, 0, tint, 1, FILL);
  };

  private readonly dot = (x: number, y: number, w: number, h: number, tint: number): void => {
    const { unit } = grid, { solid } = this.atlas, left = Math.round(this.facing > 0 ? x : -x - w), top = Math.round(y);
    this.layer.sprite(solid, this.x0 + (left + w / 2) * unit, this.y0 + (top + h / 2) * unit, (w * unit) / solid.w, (h * unit) / solid.h, 0, tint, 1, FILL);
  };
}
