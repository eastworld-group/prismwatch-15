import type { EnemyPool } from '../../contracts/sim';
import type { EntityId } from '../../contracts/ids';
import { bodyShare, ELITE, ENEMIES, FALLS, FOES, isShut } from '../../data/enemies';
import { LOCK_SIZE, type Atlas, type PicName } from './atlas';
import { PAINTED, RADIUS, SHAPES, type EnemyShape } from './drawEnemies';
import type { Effects } from './effects';
import { DOME, Folds, machineDeath } from './foeEffects';
import { CLOSE, Fallers } from './fallers';
import { grid, fine } from './pixels';
import { bubbleOf, coatOf, fallerOf, looksOf, machineBody, machineOf, machinePicture, outline, pictureOf, scorch, slanted, ticked, type Machine } from './pixelFoes';
import { AMBER, clamp, extent, FILL, ICE, type Layers, noise, type Pic, RED, TINT, WHITE } from './paint';
import { STAND_IN_FOE } from './standIns';
import { TUNING } from '../../data/tuning';

const DART = SHAPES.indexOf('dart'), SCOUT = SHAPES.indexOf('scout'), SWARMER = SHAPES.indexOf('swarmer'), HULK = SHAPES.indexOf('hulk'), WARDEN = SHAPES.indexOf('warden'), MENDER = SHAPES.indexOf('mender'), WEAVER = SHAPES.indexOf('weaver'), BOMBER = SHAPES.indexOf('bomber');
const KEG = SHAPES.indexOf('keg'), SKIPPER = SHAPES.indexOf('skipper'), BLINKER = SHAPES.indexOf('blinker'), PARASOL = SHAPES.indexOf('parasol'), LODESTONE = SHAPES.indexOf('lodestone'), CARRIER = SHAPES.indexOf('carrier');
const kindOf = (id: string) => ENEMIES.findIndex((e) => e.id === id), DRUMMER = kindOf('drummer'), SHUTTER = kindOf('shutter');
/** Those that change while they live. */
const CHANGE = ENEMIES.map(({ id }) => id === 'nest-egg' || id === 'ragpicker' || id === 'crawler');
/** Drawings nearly fill the circle that can be hit, and nothing is drawn smaller than a phone can show. */
const DRAWN = 0.95, SMALLEST = 10;
/** Seconds of game time in which an enemy drops through the sky above the field. */
const DROP = 0.9, DIVE = 1.5;
/** A Shutter that is closed, while there is no picture of that. */
const SHADE = 0x241d2c;
/** Seconds a bomber waits between shots. For the look only. */
const FUSE = 3;

/** How each shape moves and burns: sway speed, sway angle, engine light, spark colour. */
const LOOK: Readonly<Record<EnemyShape, readonly [number, number, number, number]>> = {
  warhead: [0, 0, 0xff8a3a, 0xffa04a], dart: [0, 0, 0xff8a3a, 0xffa04a],
  scout: [2.4, 0.07, 0xb67aff, 0xff8a5c], swarmer: [11, 0.24, 0xff9a4a, 0xffa84a], hulk: [2.4, 0.025, 0xb67aff, 0xff7a4a], warden: [1.8, 0.03, 0x5aa0ff, 0x9fd0ff],
  splitter: [3.1, 0.09, 0xffd24a, 0xffe07a], mender: [2, 0, 0xff7ac0, 0xffa8d6], weaver: [2.4, 0, 0x4af0d0, 0x8affe4], bomber: [1.6, 0.03, 0xff8a4a, 0xff8a3c],
  keg: [5, 0.12, 0xff8231, 0xff973a], skipper: [6, 0, 0xffb63a, 0xffd962], blinker: [3, 0.09, 0xde7aff, 0xc4baff],
  parasol: [2.6, 0.22, 0x4aeaea, 0xaafaff], lodestone: [4, 0.12, 0x669fff, 0xa1dfff], carrier: [2, 0.045, 0xffb763, 0xff934a],
};
const LOOKS = SHAPES.map((s) => LOOK[s]);
/** Tints for sparks and scrap light, by shape. */
export const BLOOD: readonly number[] = LOOKS.map((l) => l[3]);

/** What the picture remembers about one enemy, found by its id and never by its slot. */
export interface EnemyView {
  id: EntityId;
  /** Its place in ENEMIES. `shape` is only the older drawing it borrows. */
  foe: number;
  shape: number;
  elite: boolean;
  boss: boolean;
  /** Real radius in field units. */
  size: number;
  /** Where it is drawn. Beams and blasts go here. */
  x: number;
  y: number;
  turn: number;
  /** 1 just after a hit, then falls to 0. */
  flash: number;
  /** It glows in the colour of what hits it, from 1 down to 0. */
  heat: number;
  hot: number;
  /** How deep in ice it stands, 0 to 1. It grows while something slows it and melts afterwards. */
  chill: number;
  /** Eases towards the lock state, so brackets snap on without popping. */
  lock: number;
  /** It falls on the city by itself, and whether it is a dart. */
  falls: boolean;
  small: boolean;
  /** Not a missile but a meteor or a piece of one: 1 when it burns, 2 for ice. */
  stone: 0 | 1 | 2;
  /** The last place its smoke was laid. */
  trailX: number;
  trailY: number;
  /** Game time it was first seen, or -9 when it did not come from the sky. */
  born: number;
  /** Start of the bomber glow, blinker clock or carrier drop. */
  fuse: number;
  /** The largest shield seen, and whether it is up. */
  shield: number;
  dead: boolean;
  seen: number;
  body: Pic;
  /** Its pixel sprite, or null while the older drawing is used. */
  pixel: Machine | null;
  /** Which way it slides: -1, 0 or 1, for the lean of its picture. */
  lean: number;
  /** What `pictureOf` made its picture and size from: its timer, or whether something is in front of it. */
  form: number;
  /** A Shutter that is closed now. */
  shut: boolean;
  /** Health it has lost. */
  missing: number;
}

export class Enemies {
  private readonly views = new Map<EntityId, EnemyView>();
  private readonly spare: EnemyView[] = [];
  private readonly menders: EnemyView[] = [];
  private readonly hurt: EnemyView[] = [];
  private frame = 0;
  private now = 0;
  /** Runs with the pictures, not with the rules: a battle at four times the speed does not flap four times as fast. */
  private clock = 0;
  /** How many were locked in the last frame. */
  private litCount = 0;
  private readonly folds = new Folds();
  private readonly fallers: Fallers;
  private readonly bodies: readonly (readonly Pic[])[];
  private readonly halos: readonly Pic[];
  private readonly rims: readonly Pic[];
  private readonly locks: readonly Pic[];
  /** Which coat the common machines wear, and what falls between them. */
  private coat = '';
  private looks = looksOf(6);
  /** The colour of the sky, on what is still far up. */
  haze = WHITE;
  /** Hears of every shield that has just been shot away. */
  onShieldBreak: ((view: EnemyView) => void) | null = null;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {
    this.bodies = SHAPES.map((s) => [0, 1, 2].map((d) => atlas[`${s}${d}` as PicName]!));
    this.halos = SHAPES.map((s) => atlas[`halo-${s}`]);
    this.rims = SHAPES.map((s) => atlas[`rim-${s}`]);
    this.fallers = new Fallers(atlas, layers);
    this.locks = [atlas.lock0, atlas.lock1, atlas.lock2, atlas.lock3];
  }

  /** Goes to the part of the journey where this stage lies. */
  dressFor(stage: number): void { this.coat = coatOf(stage); this.looks = looksOf(stage); }

  clear(): void {
    this.views.clear();
    this.fallers.clear(); this.folds.clear();
    this.litCount = 0;
  }

  find(id: EntityId): EnemyView | undefined {
    return this.views.get(id);
  }

  /** Cull whole labels instead of leaving stray digits around a silhouette.
   * Use the last drawn positions, including the approach through extra sky. */
  coversLabel(x: number, y: number, w: number, h: number): boolean {
    for (const v of this.views.values()) {
      if (v.dead || v.boss) continue;
      const halfHeight = v.pixel ? v.body.h * grid.unit / 2 : v.size;
      if (Math.abs(y - v.y) > h + halfHeight + 3) continue;
      const halfWidth = v.pixel ? v.body.w * grid.unit / 2 : v.size;
      if (Math.abs(x - v.x) < w + halfWidth + 3) return true;
    }
    return false;
  }

  /** Something is Locked. */
  get locked(): boolean { return this.litCount > 0; }

  scaleOf(v: EnemyView): number {
    return Math.max(SMALLEST, v.size * DRAWN) / (RADIUS[SHAPES[v.shape]!] * PAINTED);
  }

  /** A bolt was born here. The closest bomber fired it, so its glow starts again. */
  fired(x: number, y: number): void {
    let best: EnemyView | null = null, near = 60 * 60;
    for (const v of this.views.values()) {
      const d = (v.x - x) * (v.x - x) + (v.y - y) * (v.y - y);
      if (v.shape === BOMBER && d < near) { best = v; near = d; }
    }
    if (best) { best.fuse = this.now; best.flash = 0.7; }
  }

  /** Foe events give a position, not an id. Match it before reading the new pool. */
  signal(kind: 'carrier', x: number, y: number, time: number): void {
    let best: EnemyView | undefined, near = Infinity;
    for (const v of this.views.values()) {
      if (v.dead || SHAPES[v.shape] !== kind) continue;
      const d = (v.x - x) ** 2 + (v.y - y) ** 2;
      if (d < near) { best = v; near = d; }
    }
    if (!best) return;
    best.fuse = time;
  }

  die(v: EnemyView, fx: Effects): void {
    if (v.chill > 0.3) fx.thaw(v.x, v.y, v.size);
    const scale = this.scaleOf(v);
    // The folding parasol is an older drawing. All other endings fit the sprites as well.
    if ((!v.pixel || SHAPES[v.shape] !== 'parasol') && machineDeath(v, scale, fx, this.atlas, this.layers, this.folds) && !v.elite) return;
    fx.death(v.x, v.y, v.size, v.elite, v.body, v.pixel ? grid.unit : scale, v.pixel ? 0 : v.turn, BLOOD[v.shape] ?? AMBER);
  }

  private meet(pool: EnemyPool, i: number, time: number, boss: boolean): EnemyView {
    const v = this.spare.pop() ?? { id: 0, foe: 0, shape: 0, elite: false, boss: false, size: 0, x: 0, y: 0, turn: 0, flash: 0, chill: 0, heat: 0, hot: 0, lock: 0, falls: false, small: false, stone: 0, trailX: 0, trailY: 0, born: 0, fuse: 0, shield: 0, dead: false, seen: 0, body: this.bodies[0]![0]!, pixel: null, lean: 0, form: 0, shut: false, missing: 0 };
    const def = ENEMIES[pool.kind[i]!], falls = FALLS[pool.kind[i]!];
    v.seen = -1; v.id = pool.id[i]!; v.foe = pool.kind[i]!; v.elite = pool.elite[i] === 1; v.boss = boss; v.size = (def?.radius ?? 15) * (v.elite ? ELITE.radius : 1);
    // Anything without a drawing borrows the closest one by size.
    const named = SHAPES.indexOf((def && STAND_IN_FOE[def.id] ? STAND_IN_FOE[def.id] : def?.id) as EnemyShape);
    v.shape = named >= 0 ? named : v.size > 20 ? HULK : v.size < 11 ? SWARMER : SCOUT;
    v.falls = !!falls; v.small = v.shape === DART;
    v.flash = v.heat = v.chill = v.lock = v.shield = 0; v.dead = false; v.fuse = v.shape === CARRIER ? -9 : time; v.trailX = v.trailY = 0;
    v.turn = falls ? Math.atan2(-pool.vx[i]!, (def!.speed * falls[0]) / 60) : 0;
    v.pixel = null; v.shut = false; v.stone = 0;
    if (!boss) this.dress(v, pool, i);
    v.born = pool.y[i]! < 40 ? time : -9;
    this.views.set(v.id, v);
    return v;
  }

  /** The picture and the size it has now. */
  private dress(v: EnemyView, pool: EnemyPool, i: number): void {
    const kind = pool.kind[i]!, def = ENEMIES[kind], timer = pool.timer[i]!, id = def?.id ?? '', stone = id === 'meteor' || (v.small && timer < 0);
    const name = v.falls ? fallerOf(id, timer, this.looks, v.id) : pictureOf(id, timer, pool.link[i]!);
    v.stone = !stone ? 0 : this.looks.stones[0] === 'ice-comet' ? 2 : 1;
    v.form = id === 'crawler' ? Number(pool.link[i]! > 0) : timer;
    v.size = (def?.radius ?? 15) * bodyShare(kind, timer) * (v.elite ? ELITE.radius : 1);
    v.pixel = machineOf(name, this.coat, v.elite) ?? (name === id ? null : machineOf(id, this.coat, v.elite))
      // A meteor without a picture is a large warhead.
      ?? (id === 'meteor' ? machineOf('warhead', this.coat, true) : null);
  }

  /** What the newer machines do, for as long as it lasts: the beat of a Drummer, those it drives on, and a bubble. */
  private tricks(v: EnemyView, pool: EnemyPool, i: number, x: number, y: number, beat: number, calm: boolean): void {
    const { atlas, layers } = this;
    if (pool.kind[i] === DRUMMER && y > 0) {
      // One ring runs out to where its beat reaches, once a beat.
      const f = calm ? 1 : (pool.timer[i]! % FOES.drummer.beat) / FOES.drummer.beat, k = FOES.drummer.radius * (0.2 + 0.8 * f) / 80;
      layers.ground.sprite(atlas.ring, x, y, k, k, 0, AMBER, calm ? 0.25 : 0.55 * (1 - f * 0.7));
    }
    if (pool.drummed[i]) layers.under.line(atlas.soft, x, y - v.size * 3, x, y - v.size * 0.5, v.size * 0.2, v.size * 0.9, AMBER, 0, 0.6);
    if (!pool.wrap[i]) return;
    const reach = v.size * 1.25 + 4, drawn = bubbleOf(reach), { unit } = grid, bob = calm ? 0 : Math.round(Math.sin(beat * 3 + v.id));
    if (drawn) layers.foes.sprite(drawn.slants[0]!, fine(x), fine(y) + bob * unit, unit, unit, 0, WHITE, 0.95);
    else {
      layers.foes.sprite(atlas.disc, x, y + bob, reach / 80, reach / 80, 0, 0xa8e8ff, 0.2);
      layers.foes.sprite(atlas.ring, x, y + bob, reach / 80, reach / 80, 0, 0xd8f6ff, 0.95);
    }
  }

  /** Reads the pool and draws it. `flash` is how white a hit turns an enemy. The boss is only followed: it has its own drawing. */
  draw(pool: EnemyPool, alpha: number, time: number, dt: number, flash: number, boss: EntityId = 0, calm = false, fast = false): void {
    const frame = ++this.frame, { views, layers, atlas, menders, hurt } = this;
    const crowded = pool.count > 220, pulse = 0.75 + Math.sin(time * 7) * 0.25;
    // Brackets on a whole crowd would hide it, so they get fainter as they multiply.
    const mark = 0.85 * (this.litCount > 10 ? Math.max(0.38, 1 - (this.litCount - 10) / 60) : 1);
    // A new run starts its clock again.
    const step = clamp(time - this.now, 0, 0.2);
    this.fallers.draw(step, fast);
    this.folds.draw(dt, atlas, layers);
    this.litCount = 0; this.now = time; this.clock += dt;
    const beat = ticked(this.clock);
    menders.length = hurt.length = 0;
    for (let i = 0; i < pool.count; i++) {
      const id = pool.id[i]!, px = pool.prevX[i]!, py = pool.prevY[i]!;
      let x = pool.x[i]!, y = pool.y[i]!, v = views.get(id);
      const still = Math.abs(y - py) < 0.01;
      if (v) {
        // A known id carries its own last position. Anything that jumped far was moved by a rule, not by walking.
        if (Math.abs(x - px) + Math.abs(y - py) < 40) { x = px + (x - px) * alpha; y = py + (y - py) * alpha; }
      } else v = this.meet(pool, i, time, id === boss);
      const kind = pool.kind[i]!;
      if (CHANGE[kind] && !v.boss && v.form !== (pool.link[i]! > 0 ? 1 : pool.timer[i]!)) this.dress(v, pool, i);
      v.shut = kind === SHUTTER && isShut(pool.timer[i]!);
      const fresh = 1 - (time - v.born) / (v.boss ? 1.5 : v.falls ? DIVE : DROP), drop = fresh > 0 && extent.sky > 0 ? fresh * fresh * (v.falls ? 1 : fresh) * (extent.sky + (v.boss ? 60 : 30)) : 0;
      // How it moved in the last tick. The nose of a missile follows its path.
      const vx = pool.x[i]! - px, vy = pool.y[i]! - py;
      if (v.falls && (vy > 0.01 || pool.timer[i]! > 0)) v.turn = Math.atan2(-vx, vy);
      if (drop > 0) { y -= drop; if (v.falls) x += Math.tan(v.turn) * drop; }
      if (v.shape === SKIPPER && v.seen === frame - 1 && pool.slow[i]! > 0.01) {
        const travel = x - v.x;
        v.turn += Math.abs(travel) > 0.01 ? clamp(travel / v.size, -0.9, 0.9) : step * 2;
      }
      v.lean = vx > 0.35 ? 1 : vx < -0.35 ? -1 : 0;
      v.seen = frame; v.x = x; v.y = y;
      const lit = pool.lit[i] === 1;
      if (v.boss) { v.flash = Math.max(0, v.flash - dt * 9); continue; }

      const s = v.shape, look = LOOKS[s]!, slow = pool.slow[i]!, frozen = slow <= 0.01, cold = slow < 0.98, health = pool.hp[i]! / (pool.maxHp[i]! || 1);
      const wobble = frozen ? 0 : Math.sin((v.pixel ? beat : time) * look[0] + id * 1.7);
      if (v.falls) { if (v.trailX === 0) { v.trailX = x; v.trailY = y; } }
      else if (s === WEAVER) v.turn += (clamp((pool.x[i]! - px) * -0.42, -0.75, 0.75) - v.turn) * Math.min(1, dt * 9);
      else if (s !== SKIPPER) v.turn = s === MENDER ? (frozen ? v.turn : time * 0.8 + id) : wobble * look[1];
      let scale = this.scaleOf(v) * (1 + v.flash * 0.12);
      const turn = v.turn, body = v.body = this.bodies[s]![health < 0.34 ? 2 : health < 0.7 ? 1 : 0]!;

      const share = v.falls ? clamp(y / TUNING.baseLine, 0, 1) : 0;
      if (v.falls) this.fallers.fly(v, share, vx, vy, time, frozen, calm ? 0 : this.clock);
      else if (drop > 4) layers.under.line(atlas.soft, x, y - Math.min(190, drop * 0.9) - v.size, x, y, v.size * 0.3, v.size * 1.5, look[2], 0, 0.75);
      v.heat = Math.max(0, v.heat - dt * 3.4);
      v.chill = clamp(v.chill + (cold ? dt * (frozen ? 6 : 1.8) : -dt * 1.5), 0, 1);
      if (v.pixel) this.stand(v, v.pixel, x, y, health, slow, wobble, share, flash, calm, crowded, pulse);
      if (s === PARASOL) layers.ground.sprite(atlas.canopy, x, y, DOME / 80, DOME / 80, time * 0.22, 0x74fff3, 0.42 + 0.12 * wobble);
      if (v.pixel) { /* Its light is part of `stand`. */ } else if (v.elite) {
        layers.under.sprite(this.halos[s]!, x, y, scale * 1.06, scale * 1.06, turn, cold ? ICE : 0xff7a3a, 0.65 + pulse * 0.35);
        layers.under.sprite(atlas.glow, x, y, v.size / 26, v.size / 26, 0, RED, 0.28 * pulse);
      } else if (!v.falls && (!crowded || s === HULK)) {
        layers.under.sprite(atlas.glow, x, y - v.size * 0.8, v.size / 58, v.size / 34, 0, cold ? ICE : look[2], 0.5 + wobble * 0.1);
      }
      if (s === BOMBER) {
        if (!still || frozen) v.fuse = Math.max(v.fuse, time - FUSE * 0.2);
        const heat = clamp((time - v.fuse) / FUSE, 0, 1);
        if (still && heat > 0.25) {
          const hot = (heat - 0.25) / 0.75, blink = hot > 0.75 ? 0.6 + 0.4 * Math.sin(time * 40) : 1, by = y + v.size * 0.4;
          scale *= 1 + hot * 0.05 * blink;
          layers.foeLight.sprite(atlas.glow, x, by, 0.2 + hot * (v.size / 24), 0.2 + hot * (v.size / 24), 0, 0xff6a2a, hot * blink);
          layers.foeLight.sprite(atlas.flare, x, by, hot * 0.9, hot * 0.9, time * 2, 0xffe2b0, hot * hot * blink);
          // It aims: a thin line down to where the bolt will go.
          layers.foes.line(atlas.soft, x, by + 8, x, by + 8 + hot * 90, 3, 1, 0xff5a3a, hot * 0.8, 0);
        }
      }
      let squash = 1, opacity = 1;
      if (v.pixel) {
        const { unit } = grid, { w, h } = v.pixel;
        if (s === KEG) layers.foeLight.sprite(atlas.star, x + w * 0.2 * unit, y - h * 0.42 * unit, 0.8, 0.8, time * 3, frozen ? ICE : 0xffdb59, frozen ? 0.3 : 0.7 + 0.3 * Math.sin(time * 27 + id));
        else if (s === CARRIER) layers.foeLight.sprite(atlas.glow, x, y + h * 0.2 * unit, 0.9, 0.7, 0, AMBER, clamp(1.4 - (time - v.fuse) * 1.4, 0, 1));
        else if (s === LODESTONE && !frozen) layers.foeLight.sprite(atlas.poleArc, x, y + h * 0.5 * unit, 0.8, 0.8 + 0.3 * Math.sin(time * 23 + id), 0, WHITE, 0.9);
        else if (s === BLINKER && !frozen && FOES.blinker.ticks - pool.timer[i]! < 33) layers.foeLight.sprite(atlas.ring, x, y, 0.3, 0.3, 0, 0xf0caff, 0.7);
      } else if (s === KEG) {
        squash += 0.07 * wobble;
        const r = scale * RADIUS.keg * PAINTED, cos = Math.cos(turn), sin = Math.sin(turn);
        const wx = r * 0.75 / squash, wy = -r * 1.625 * squash;
        const hot = frozen ? 0.3 : 0.8 + 0.25 * Math.sin(time * 27 + id);
        layers.foeLight.sprite(atlas.star, x + wx * cos - wy * sin, y + wx * sin + wy * cos, hot, hot, time * 3, frozen ? ICE : 0xffdb59, 1);
      } else if (s === SKIPPER) {
        squash += 0.17 * wobble;
      } else if (s === BLINKER && !frozen) {
        const left = (FOES.blinker.ticks - pool.timer[i]!) / 60;
        if (left < 0.55) {
          opacity = calm ? 0.75 : 0.63 + 0.32 * Math.sin(left * 27);
          layers.foeLight.sprite(atlas.ring, x, y, left * 0.54, left * 0.54, 0, 0xf0caff, 0.7);
        }
      } else if (s === LODESTONE && !frozen) {
        const k = scale * RADIUS.lodestone * PAINTED / 24, arc = calm ? 1 : 0.8 + 0.32 * Math.sin(time * 23 + id);
        layers.foeLight.sprite(atlas.poleArc, x - Math.sin(turn) * 25 * k, y + Math.cos(turn) * 25 * k, k, k * arc, turn, WHITE, 0.9);
      } else if (s === CARRIER) {
        squash += 0.055 * wobble;
        const age = time - v.fuse, open = clamp(Math.min(age * 7 + 0.35, (1 - age) * 3), 0, 1);
        const k = scale * RADIUS.carrier * PAINTED / 24, offset = (6 + open * 7) * k, down = (19 + open * 4) * k * squash;
        const cos = Math.cos(turn), sin = Math.sin(turn);
        for (let side = -1; side <= 1; side += 2) {
          const dx = side * offset;
          layers.foes.sprite(atlas.bayDoor, x + cos * dx - sin * down, y + sin * dx + cos * down, k, k, turn - side * open * 1.18, cold ? ICE : WHITE, 1);
        }
        if (open > 0) layers.foeLight.sprite(atlas.glow, x, y + down, k * 0.7, k * 0.7, 0, AMBER, open);
      }
      if (!v.pixel) {
      const sx = scale / squash, sy = scale * squash;
      layers.bodies.sprite(body, x, y, sx, sy, turn, WHITE, opacity, TINT);
      if (cold) layers.bodies.sprite(body, x, y, sx, sy, turn, frozen ? 0xd6f4ff : 0x4fb4ff, frozen ? 0.66 : clamp(0.24 + (1 - slow) * 0.34, 0, 0.55), FILL);
      if (v.elite || cold) layers.bodies.sprite(this.rims[s]!, x, y, sx, sy, turn, v.elite ? 0xff9933 : ICE, v.elite ? opacity : 0.85);
      if (share > CLOSE && !cold) layers.bodies.sprite(body, x, y, sx, sy, turn, 0xff3a22, 0.2, FILL);
      if (v.shut) layers.bodies.sprite(body, x, y, sx, sy, turn, SHADE, 0.6, FILL);
      if (v.flash > 0.02) layers.bodies.sprite(body, x, y, sx, sy, turn, WHITE, v.flash * flash, FILL);
      }

      this.tricks(v, pool, i, x, y, beat, calm);
      const shield = pool.shield[i]!;
      if (shield > 0) {
        v.shield = Math.max(v.shield, shield);
        const share = shield / v.shield, k = ((v.size + 7) / 40) * (1 + v.flash * 0.06);
        if (s === WARDEN) layers.foes.sprite(atlas.shield, x, y, k, k, wobble * 0.12, v.flash > 0.4 ? WHITE : 0x86c6ff, 0.42 + 0.58 * share);
        else layers.foes.sprite(atlas.ring, x, y, (v.size + 7) / 80, (v.size + 7) / 80, 0, 0x86c6ff, 0.4 + 0.5 * share);
      } else if (v.shield > 0) { v.shield = 0; this.onShieldBreak?.(v); }
      v.flash = Math.max(0, v.flash - dt * 11);

      if (s === MENDER && !frozen) menders.push(v);
      v.missing = pool.maxHp[i]! - pool.hp[i]!;
      if (v.missing > 0) hurt.push(v);
      if (lit) this.litCount++;
      v.lock = lit ? Math.min(1, v.lock + dt * 9) : Math.max(0, v.lock - dt * 12);
      if (v.lock > 0) {
        const reach = Math.max(SMALLEST, v.size) + 3.5, pick = reach < 20 ? 0 : reach < 29 ? 1 : reach < 44 ? 2 : 3;
        const size = (reach / LOCK_SIZE[pick]!) * (1.55 - v.lock * 0.55) * (1 + Math.sin(time * 9 + id) * 0.025);
        layers.marks.sprite(this.locks[pick]!, x, y, size, size, 0, 0xc6e8ff, v.lock * mark);
      }
      const top = y - v.size * (v.falls ? 1.9 : s === BLINKER ? 1.5 : s === SKIPPER ? 1.35 : 1);
      const crown = Math.max(0.58, v.size / 32);
      if (v.elite) layers.foes.sprite(atlas.crest, x, top - crown * 5, crown, crown, 0, WHITE, 1);
      const bar = top - (v.elite ? crown * 19 + 7 : 0);
      if (y >= TUNING.baseLine * 0.75) {
        // Steady, outlined downward triangle above the machine and its health bar.
        const tip = bar - 6;
        layers.warn.line(atlas.solid, x, tip - 15, x, tip + 2, 24, 1, 0x160e19, 1, 1);
        layers.warn.line(atlas.solid, x, tip - 13, x, tip - 2, 16, 1, RED, 1, 1);
      }
      if (v.elite) this.bar(x, bar, v.size * 1.9, health);
    }
    for (let i = 0; i < menders.length && i < 12; i++) this.tether(menders[i]!, time);
    for (const [id, v] of views) if (v.seen !== frame) {
      views.delete(id);
      this.spare.push(v);
    }
  }

  /** One machine as a sprite of true pixels: upright, on the pixels of the screen, bobbing by whole sprite pixels. */
  private stand(v: EnemyView, m: Machine, x: number, y: number, health: number, slow: number, wobble: number, share: number, flash: number, calm: boolean, crowded: boolean, pulse: number): void {
    const { atlas, layers: { bodies, under } } = this, { unit } = grid, cold = slow < 0.98, frozen = slow <= 0.01, look = LOOKS[v.shape]!;
    // The second picture stands on the same point as the first. On a Shutter it is the closed one and no movement. What has none moves by its parts.
    // Missiles lean the way they fly. Stones tumble, half as fast as machines move.
    const leans = v.falls && m.slants.length > 1, still = frozen || calm, shows = v.foe === SHUTTER ? v.shut : machinePicture(this.clock * (v.falls ? 0.5 : 1), v.id, still) === 1, second = !leans && m.moved && shows ? m.moved : null, first = v.body = leans ? slanted(m, v.turn) : m.slants[0]!, pic = second ?? first, bob = v.falls || still ? 0 : Math.round(wobble * (v.shape === SKIPPER ? 2.4 : 1.2)) * unit, px = fine(x), py = fine(y) + bob;
    const move = still || v.falls || m.moved ? undefined : m.move, step = move ? Math.floor(this.clock * 6 + v.id) : 0, bx = second ? px + m.ox * unit : px, by = second ? py + m.oy * unit : py;
    const body = (tint: number, alpha: number, mode: number) => machineBody(bodies, m, pic, bx, by, step, v.lean, tint, alpha, mode);
    if (v.elite) { under.sprite(atlas.glow, x, y, v.size / 26, v.size / 26, 0, RED, 0.28 * pulse + 0.1); outline(bodies, pic, bx, by, cold ? ICE : 0xffa033, 1); }
    else if (cold) outline(bodies, pic, bx, by, ICE, 0.9);
    else if (!v.falls && !crowded) under.sprite(atlas.glow, x, y - v.size * 0.8, v.size / 58, v.size / 34, 0, look[2], 0.4 + wobble * 0.1);
    // High up it still wears the colour of the sky.
    const far = v.falls ? 0 : clamp(1 - (y + extent.sky - 40) / 170, 0, 1);
    body(WHITE, 1, TINT);
    if (far > 0.02) body(this.haze, far * 0.5, FILL);
    if (v.shut && !second) body(SHADE, 0.6, FILL);
    if (health < 0.7 && !crowded) scorch(bodies, atlas, px, py, first.w, first.h, v.id, health < 0.34 ? 4 : 2);
    if (cold) body(frozen ? 0xd6f4ff : 0x4fb4ff, frozen ? 0.62 : clamp(0.24 + (1 - slow) * 0.34, 0, 0.55), FILL);
    else if (share > CLOSE && v.stone !== 2) body(0xff3a22, 0.2, FILL);
    if (v.heat > 0.03 && !crowded) {
      body(v.hot, v.heat * (calm ? 0.2 : 0.42), FILL);
      if (!calm) this.layers.foeLight.sprite(atlas.glow, x, y, v.size / 26, v.size / 26, 0, v.hot, 0.6 * v.heat);
    }
    if (v.flash > 0.02) body(WHITE, v.flash * flash * 1.5, FILL);
    if (v.chill > 0.08 && !crowded) this.ice(v, x, y);
  }

  /** Ice grows on the side the shots come from, one spike after the other, until it stands in a crust of it. */
  private ice(v: EnemyView, x: number, y: number): void {
    const { atlas, layers: { foes, foeLight } } = this, k = clamp(v.size / 24, 0.4, 1.5), spikes = v.size < 12 ? 3 : 6;
    foeLight.sprite(atlas.glow, x, y, v.size / 34, v.size / 34, 0, ICE, 0.3 * v.chill);
    for (let i = 0; i < spikes; i++) {
      const grown = clamp(v.chill * (spikes + 1) - i, 0, 1);
      if (!grown) break;
      // From the bottom outwards to both sides, each a little different.
      const at = Math.PI + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.62 + (noise(v.id * 3 + i * 7) - 0.5) * 0.4, tall = k * (0.62 + 0.3 * noise(v.id + i * 5)) * (0.4 + 0.6 * grown), r = v.size * 0.72 + 6 * tall;
      foes.sprite(atlas.icicle, x + Math.sin(at) * r, y - Math.cos(at) * r, tall, tall, at, WHITE, 0.95 * grown);
    }
  }

  /** A pink line to the one it heals, with crosses running along it. The same choice as in the rules: the most health lost, within reach. */
  private tether(m: EnemyView, time: number): void {
    const { foes, foeLight } = this.layers, { soft, plus, glow } = this.atlas;
    let best: EnemyView | null = null, most = 0;
    for (const v of this.hurt) {
      if (v === m) continue;
      const d = (v.x - m.x) * (v.x - m.x) + (v.y - m.y) * (v.y - m.y);
      if (d <= FOES.healRadius * FOES.healRadius && (v.missing > most || (v.missing === most && best && v.id < best.id))) { best = v; most = v.missing; }
    }
    foeLight.sprite(glow, m.x, m.y, 0.42, 0.42, 0, 0xff7ac0, 0.5 + 0.2 * Math.sin(time * 5 + m.id));
    if (!best) return;
    const dx = best.x - m.x, dy = best.y - m.y;
    foes.line(soft, m.x, m.y, best.x, best.y, 9, 9, 0x5a1240, 0.55, 0.55);
    foes.line(soft, m.x, m.y, best.x, best.y, 4.5, 4.5, 0xff8acb, 0.95, 0.95);
    for (let i = 0; i < 3; i++) {
      const f = (time * 1.1 + i / 3) % 1;
      foes.sprite(plus, m.x + dx * f, m.y + dy * f, 0.65, 0.65, 0, 0xffd6ec, 1);
    }
    foeLight.sprite(glow, best.x, best.y, best.size / 30, best.size / 30, 0, 0xff7ac0, 0.32);
  }

  private bar(x: number, y: number, width: number, share: number): void {
    const { solid } = this.atlas, { marks } = this.layers, w = width * clamp(share, 0, 1);
    marks.sprite(solid, x, y, (width + 4) / 8, 7.5 / 8, 0, 0x060d16, 0.9);
    marks.sprite(solid, x, y, width / 8, 3.5 / 8, 0, 0x3a2a30, 1);
    if (w > 0.5) marks.sprite(solid, x - (width - w) / 2, y, w / 8, 3.5 / 8, 0, share < 0.34 ? RED : AMBER, 1);
  }
}
