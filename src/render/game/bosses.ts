import { BOSS_NOTICE } from '../../data/arrival';
import { duelOf } from '../../data/duel';
import { jawWarning } from './jaw';
import type { BossAttackDef, BossDef } from '../../contracts/content';
import type { SimEvent } from '../../contracts/events';
import { FIELD_H, FIELD_W, type BossId, type EntityId } from '../../contracts/ids';
import type { BossState, SimState } from '../../contracts/sim';
import { BOSSES, movesOf } from '../../data';
import { TUNING } from '../../data/tuning';
import { BOSS, bossName } from '../../data/bosses';
import { angleTo } from './aim';
import type { Arcs } from './arcs';
import { STATIC, STRIKE } from './arcs';
import { SMALL_FONT, type Atlas } from './atlas';
import type { Effects } from './effects';
import type { Enemies } from './enemies';
import { AMBER, clamp, extent, type Layers, lerp, RED, settings, WHITE } from './paint';
import { type Pose, Rig } from './rig';
import { BEAT, bossPicture, paintPixelBoss, soot, ticked } from './pixelFoes';
import { snap as toGrid, sprite } from './pixels';
import { BOSS_TINT, ease, paintBoss } from './rigs';
import { Traits } from './traits';
import type { Lettering } from './text';
import { Shout, TapFeedback, Warnings } from './warnings';

export const bossDefs: BossDef[] = [...BOSSES];
const BRIGHT_RED = 0xff6a4a;
/** The atlas is in field units. Keep small labels at 12 CSS px, or 14 with Large text. */
/** How high a boss hangs while it rests. */
const REST = 207;
/** From this radius on a boss moves like something heavy. */
const HEAVY = 96;
/** Seconds a stopped part stays dark. */
const RUINED = 6;
const labelScale = (base: number) => Math.max(base, 12 / (SMALL_FONT * extent.pixels)) * (settings.largeText ? 14 / 12 : 1);
const words = (id: string) => id.replace(/-/g, ' ').toUpperCase();
const attackOf = (boss: BossId, id: string): BossAttackDef | undefined => {
  const def = bossDefs.find((d) => d.id === boss);
  return def && movesOf(def).find((a) => a.id === id);
};

/** Which way round this warning was laid out: -1 is mirrored. The battle picks the side when a warning begins and keeps it, even if the boss falls below half its health before the end. */
export function facing(now: BossState, x: number, y: number): 1 | -1 {
  const attack = now.attack, marks = attack && attackOf(now.boss, attack.id)?.marks;
  if (!attack || !marks || !now.second) return now.second ? -1 : 1;
  const size = now.mini ? BOSS.miniSize : 1, progress = attack.tick / attack.warnTicks, near = (a: number, b: number) => Math.abs(a - b) < 0.5;
  const fits = (side: number) => attack.marks.length === marks.length && attack.marks.every((mark, i) => {
    const m = marks[i]!, to = m.to ?? m;
    return near(mark.x, x + (m.x + (to.x - m.x) * progress) * side * size) && near(mark.y, y + (m.y + (to.y - m.y) * progress) * size)
      && (mark.path ?? []).every((p, k) => k === 0 || near(p.x - mark.x, m.path![k - 1]!.x * side * size));
  });
  return fits(1) && !fits(-1) ? 1 : -1;
}

/** Seconds: the name card, the burning before the end, and the end itself. */
const CARD = BOSS_NOTICE, BURN = 1.25, END = 3.4;

/** What the boss asks of the rest of the picture. */
export interface Stage {
  wash(tint: number, force: number): void;
  hold(seconds: number): void;
  alarm(force: number): void;
}

export class Bosses {
  readonly traits: Traits;
  private readonly rig: Rig;
  private readonly warnings: Warnings;
  private readonly shout: Shout;
  private readonly taps: TapFeedback;
  private move: BossDef['move'];
  private vx = 0;
  private vy = 0;
  private escape = -1;
  private loss = -1;
  private fromX = 0;
  private fromY = 0;
  private healthLeft = '';
  private readonly pose: Pose = { t: 0, attack: null, wind: 0, strike: 0, stun: 0, second: 0, flip: 1, health: 1, shut: 0, sunk: 0, count: 0, turn: 1, drift: 0, aim: 0, marks: [], beat: 0, lean: 0, heavy: false };
  /** Real seconds for the figure: at four times the speed it does not flap four times as fast. */
  private clock = 0;
  /** The step it is in, and what shook or pushed it when that step began. */
  private step = -1;
  private ox = 0;
  private oy = 0;
  private boss: BossId | null = null;
  private id: EntityId = 0;
  private name = '';
  private attack = '';
  private attackId: string | null = null;
  private card = 9;
  private end = -1;
  private bang = false;
  private next = 0;
  /** A knock from a stopped attack, in units, and the tilt that comes with it. */
  private knock = 0;
  private roll = 0;
  private under = 69;
  /** Parts the player stopped, seen from the middle of the boss: they stay dark and smoke for a while. */
  private readonly broken: { x: number; y: number; left: number; puff: number }[] = [];
  /** A short jolt away from the finger. */
  private jerk = 0;
  private jerkX = 1;
  private trail = 1;
  private barIn = 0;
  /** It shows its second pose on the name card, until its first warning. */
  private posing = false;
  private radius = 90;
  private sinceStop = 9;
  private caption = 0;
  private counter = false;

  coversLabel(x: number, y: number, w: number, h: number): boolean {
    return !!this.boss && Math.abs(x - this.rig.x) < w + this.radius * 1.5 &&
      Math.abs(y - this.rig.y) < h + this.radius * 1.25;
  }

  get numberX(): number {
    return this.rig.x + (this.rig.x < FIELD_W / 2 ? 1 : -1) * (this.radius * 1.4 + 44);
  }
  /** 1, or less for the small boss in the middle of a stage. */
  private size = 1;
  private smoke = 0;
  /** The last warning and where its marks were drawn, for the moment it gets through. */
  private last: BossState['attack'] = null;
  private lastX = 0;
  private lastY = 0;
  private faces = 0;
  /** -1 from the first warning below half health on: the battle mirrors its targets then. A sprite turns round at once with them, the older drawing swings round. */
  private side = 1;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects, private readonly arcs: Arcs, private readonly text: Lettering, private readonly stage: Stage) {
    this.rig = new Rig(atlas, layers);
    this.rig.crash = (x, y) => {
      effects.pop(atlas.glow, x, y, 1.7, 3, 0.4, AMBER, 0.85);
      effects.pop(atlas.smoke, x, y, 0.9, 2.4, 0.85, 0x282432, 0.94);
      effects.jet(x, y, 10, 250, 0.48, 5, AMBER, -Math.PI / 2, 2.3);
    };
    this.traits = new Traits(this.rig, effects);
    this.warnings = new Warnings(atlas, layers, effects);
    this.warnings.onDone = () => stage.hold(0.05);
    this.taps = new TapFeedback(this.warnings, text);
    this.shout = new Shout(atlas, layers, text);
  }

  clear(): void {
    this.boss = null; this.id = 0; this.card = 9; this.end = -1; this.barIn = 0; this.attackId = null; this.knock = this.roll = this.caption = 0; this.sinceStop = 9;
    this.escape = this.loss = -1;
    this.warnings.clear(); this.shout.clear(); this.taps.clear();
  }

  /** The enemy the usual enemy drawing must leave out. */
  idOf(state: Readonly<SimState>): EntityId { return state.boss?.id ?? (state.phase === 'lost' ? this.id : 0); }

  /** True while a boss is dying, so nothing else steals the moment. */
  get ending(): boolean { return this.end >= 0 || this.escape >= 0; }

  /** The lower edge of the HUD in screen units. It hangs lower on phones with a notch. */
  private measure(): number {
    const hud = typeof document === 'undefined' ? null : document.querySelector('.pw-console');
    return hud?.getBoundingClientRect().bottom || 69;
  }

  private meet(boss: BossId, id: EntityId, y: number, small: boolean): void {
    this.boss = boss; this.id = id; this.name = bossName(boss).toUpperCase(); this.end = -1; this.trail = 0; this.barIn = 0; this.knock = this.roll = this.caption = 0; this.sinceStop = 9; this.smoke = 0; this.attackId = null; this.faces = 0; this.side = 1; this.posing = false;
    const def = bossDefs.find(d => d.id === boss);
    this.card = 9; this.escape = -1; this.move = def?.move; this.vx = this.vy = 0;
    this.under = this.measure(); this.broken.length = 0;
    this.taps.clear(); this.warnings.clear(); this.shout.clear();
    this.traits.reset(small ? undefined : def?.traits);
    this.size = small ? BOSS.miniSize : 1; this.radius = (def?.radius ?? 90) * this.size;
    Object.assign(this.pose, { attack: null, wind: 0, strike: 0, stun: 0, second: 0, flip: 1, health: 1, shut: 0, sunk: 0, count: 0, turn: 1, drift: 0, lean: 0, heavy: !small && this.radius >= HEAVY });
    this.pose.jaw = undefined;
    this.step = -1;
    this.rig.apart = this.rig.heat = this.rig.flash = this.rig.rotation = 0;
    this.rig.scale = this.size; this.rig.begin(); this.rig.x = 270; this.rig.y = y; this.rig.shade = WHITE;
  }

  /** The pixel sprite, or the older drawing while there is none. */
  private body(boss: BossId, calm: boolean): void {
    const { pose } = this, warned = pose.attack !== null;
    const picture = bossPicture({
      t: this.clock, heavy: pose.heavy, second: pose.second > 0.5, warned, waits: warned && pose.marks.some((m) => m.share < 1),
      strikes: pose.strike > 0.3 || (this.posing && this.card > 0.3 && this.card < 1.2), stun: pose.stun,
      // The pieces it bursts into come from one picture.
      still: calm || this.rig.apart > 0,
    });
    if (!paintPixelBoss(boss, this.rig, pose, calm, picture)) paintBoss(boss, this.rig, pose);
  }

  /** Puts a sprite where it flies, pushed aside by whole pixels that change only from step to step. It is never turned or stretched: `tilt` moves its head. */
  private stand(x: number, y: number, dx: number, dy: number, tilt: number): void {
    const { rig, pose } = this, step = Math.floor(this.clock * BEAT);
    if (step !== this.step) { this.step = step; this.ox = toGrid(dx); this.oy = toGrid(dy); pose.lean = clamp(Math.round(tilt * 14), -4, 4); }
    rig.x = x + this.ox; rig.y = y + this.oy; rig.rotation = 0; rig.scale = this.size;
  }

  get small(): boolean { return this.size < 1; }

  /** The small one comes along with the wave, without a card. */
  start(boss: BossId, id: EntityId, small: boolean): void {
    this.meet(boss, id, -200, small);
    if (small) return;
    this.card = 0; this.posing = true;
  }

  warning(duel = false): void {
    this.card = CARD;
    this.shout.clear();
    this.posing = false;
    if (duel) return;
    this.effects.pop(this.atlas.ring, this.rig.x, this.rig.y, 2.6, 1.2, 0.4, 0xff7a1e, 0.9, 0.2);
  }

  tap(e: Extract<SimEvent, { kind: 'boss-tap' }>, calm: boolean): void {
    const { x, y } = e, tint = e.amount === 0 ? 0x70fff1 : e.on === 'spot' ? AMBER : 0xff7566;
    if (e.amount === 0) {
      // Feedback sits below the control, leaving its remaining count unobscured.
      this.effects.pop(this.atlas.ring, x, y, 0.66, calm ? 0.68 : 0.92, 0.16, tint, 0.85, 0.06, this.layers.marks);
      if (!calm && e.combo === 3) this.effects.shatter(x, y, 10, 270, 0.64, tint, this.layers.warn);
      return;
    }
    this.taps.tap(e);
    this.effects.pop(this.atlas.ring, x, y, 0.32, calm ? 0.54 : 1.1, 0.3, tint, 1, 0.08, this.layers.warn);
    if (!calm) { this.effects.shatter(x, y, 6, 335, 0.58, 0xffd896, this.layers.warn); this.effects.squares(x, y, 9, 300, 0xffe9a0, this.layers.warn); }
    this.jerk = 1; this.jerkX = x > this.rig.x ? -1 : 1; this.step = -1;
  }

  combo(step: 0 | 1 | 2): void {
    const tint = this.taps.prize(step);
    this.shout.say(['NICE', 'SUPER', 'MEGA'][step]!, clamp(this.rig.y + this.radius + 180, 450, 610), tint, 0.78);
    this.stage.wash(tint, 0.56 + step * 0.18);
  }

  overheat(): void {
    this.card = CARD;
    this.shout.say('OVERHEATED', 490, 0xff8956, 1.15);
    this.stage.wash(RED, 0.7);
  }

  half(): void {
    const { effects, atlas, rig } = this, tint = this.boss ? BOSS_TINT[this.boss] : RED;
    this.stage.wash(tint, 0.6); this.stage.hold(0.08);
    this.roll = 1;
    effects.scrap(rig.x, rig.y, 26, 420, 2.6); effects.burst(rig.x, rig.y, 50, 760, 0.9, 7, tint);
    effects.pop(atlas.shock, rig.x, rig.y, 0.8, 5, 0.55, tint, 1, 0.2); effects.pop(atlas.glow, rig.x, rig.y, 3, 7, 0.5, 0xffe2b0, 1, 0.2);
    for (let i = 0; i < 7; i++) effects.pop(atlas.smoke, rig.x + (Math.random() - 0.5) * 170, rig.y + (Math.random() - 0.5) * 120, 1.2, 3.4, 1.2, 0x2a2630, 0.8, 0.1, this.layers.ground, i, 0, i * 0.05);
  }

  /** Stopped or not, this is the loudest moment of a fight. */
  struck(id: string, stopped: boolean, x: number, y: number, calm = false, counter = false): void {
    const { effects, atlas, rig, stage } = this, at = this.warnings.centre() ?? { x, y };
    this.posing = false;
    if (this.pose.jaw) {
      const tint = stopped ? 0x6effd4 : 0xff872d, atY = stopped ? y + 44 : 860;
      this.caption = stopped ? 0.72 : 0;
      this.counter = false;
      if (!calm) {
        effects.pop(atlas.glow, x, atY, 1, 3, 0.42, tint, 0.82, 0.1);
        effects.jet(x, atY, 18, 430, 0.56, 5, tint, -Math.PI / 2, 2.5);
        effects.scrap(x, atY, 9, 330, 1.2);
      }
      return;
    }
    if (stopped) {
      this.pose.strike = 0;
      this.ruin();
      this.counter = counter;
      if (counter && !calm) {
        // A short return stroke, from the completed mark to the hull.
        this.arcs.add(STRIKE, at.x, at.y, x, y, 0x66ffee, 0.7);
        effects.pop(atlas.ring, x, y, .3, 1.5, .28, 0x66ffee, .9, .05);
      }
      const repeat = !counter && this.sinceStop < 3;
      this.sinceStop = 0;
      if (repeat) {
        if (!calm) effects.pop(atlas.star, rig.x, rig.y + this.radius + 12, 0.65, 0.3, 0.18, AMBER, 0.75, 0, this.layers.marks);
        return;
      }
      this.caption = 0.55;
      if (!calm) { this.knock = 0.35; this.roll = at.x > rig.x ? -0.35 : 0.35; }
      return;
    }
    const attack = this.boss ? attackOf(this.boss, id) : undefined, hit = attack?.hit ?? { damage: 1 };
    this.pose.strike = 1;
    this.warnings.missed(this.last, this.lastX, this.lastY);
    if (hit.damage) {
      const to = clamp(lerp(attack?.rule === 'part' ? 2 * rig.x - at.x : at.x, 270, 0.35), 60, FIELD_W - 60);
      // A pot pours from its lip, on the other side of the mark that holds it back.
      const from = attack?.rule === 'part' ? rig.x + (rig.x - at.x) * 0.45 : at.x;
      this.arcs.add(STRIKE, from, at.y, to, 884, this.boss ? BOSS_TINT[this.boss] : RED, 1);
      effects.pop(atlas.shock, to, 880, 0.6, 4.6, 0.6, 0xff6a3a, 1, 0.2); effects.pop(atlas.glow, to, 880, 2, 6, 0.5, 0xff8a4a, 1, 0.2);
      effects.jet(to, 876, 44, 900, 0.8, 7, 0xffa04a, -Math.PI / 2, 2.4); effects.scrap(to, 870, 16, 480, 1.6);
      for (let i = 0; i < 5; i++) effects.pop(atlas.smoke, to + (i - 2) * 46, 880 - (i % 2) * 20, 1, 3.6, 1.3, 0x241c22, 0.85, 0.15, this.layers.ground, i, 0, i * 0.04);
      stage.alarm(1); stage.hold(0.07);
    }
    // These do not hurt the city, so the picture has to say what they did.
    const { foes, foeLight, ground } = this.layers;
    if (hit.heal) {
      effects.pop(atlas.ring, rig.x, rig.y, 5, 1, 0.45, 0xff8acb, 1, 0.5, foeLight); effects.pop(atlas.ring, rig.x, rig.y, 7, 1.1, 0.7, 0xff8acb, 1, 0.5, foeLight); effects.pop(atlas.glow, rig.x, rig.y, 7, 3, 0.9, 0xff5ab0, 1, 0.4, foeLight);
      for (let i = 0; i < 16; i++) effects.pop(atlas.plus, rig.x + (Math.random() - 0.5) * 230, rig.y + (Math.random() - 0.5) * 160, 0.8, 3.4, 0.9, 0xffc0e2, 1, 0.5, foes, 0, 0, i * 0.03);
    }
    if (hit.shield) {
      const full = (this.radius + 24) / 80;
      effects.pop(atlas.ring, rig.x, rig.y, 0.3, full, 1, 0x8fd0ff, 1, 0.5, foes); effects.pop(atlas.shock, rig.x, rig.y, 0.3, full * 1.3, 0.8, 0x6ab8ff, 1, 0.4, foeLight); effects.pop(atlas.glow, rig.x, rig.y, 1, 6, 0.8, 0x4a98ff, 1, 0.4, foeLight);
      for (let i = 0; i < 14; i++) { const a = i * 0.449, d = this.radius + 12; effects.pop(atlas.cell, rig.x + Math.cos(a) * d, rig.y + Math.sin(a) * d, 0.2, 1.1, 0.8, 0xa8dcff, 1, 0.5, foeLight, 0, 0, i * 0.025); }
    }
    if (hit.spawn) {
      const mouths = this.warnings.places();
      for (const m of mouths.length ? mouths : [at]) {
        effects.pop(atlas.glow, m.x, m.y, 1.5, 5, 0.7, 0xff8a3a, 1, 0.3, foeLight); effects.pop(atlas.shock, m.x, m.y, 0.2, 1.8, 0.6, 0xffb45a, 1, 0.3, foeLight); effects.pop(atlas.flare, m.x, m.y, 1, 2.4, 0.3, 0xffe2b0, 1, 0.3, foeLight);
        effects.jet(m.x, m.y, 22, 620, 0.8, 7, 0xffb45a, Math.PI / 2, 2.2);
        for (let i = 0; i < 4; i++) effects.pop(atlas.smoke, m.x + (i - 1.5) * 26, m.y + 10 + i * 9, 0.8, 2.6, 1.1, 0x6a5058, 0.8, 0.15, ground, i, 0, i * 0.05);
      }
    }
    if (hit.jamTicks) for (let i = 0; i < 5; i++) this.arcs.add(STATIC, at.x + (i - 2) * 30, at.y, 230 + i * 24, 800 + (i % 2) * 40, 0xb4e6ff, 1.2);
    if (hit.tangleTicks) for (let i = 0; i < 6; i++) this.arcs.add(STATIC, at.x + (i - 2.5) * 34, at.y, 214 + i * 28, 806 + (i % 2) * 36, 0xe6a8ff, 1.4);
    if (!hit.damage) {
      stage.wash(hit.heal ? 0xff5ab0 : hit.shield ? 0x4a98ff : hit.tangleTicks ? 0xc26cf0 : 0xff5a2a, 0.6);
      this.shout.say(hit.heal ? 'REPAIRED' : hit.shield ? 'SHIELDED' : hit.spawn ? 'REINFORCED' : hit.tangleTicks ? 'TANGLED' : 'JAMMED', clamp(rig.y + this.radius + 118, 330, 560), 0xff8a6a, 0.9);
    }
  }

  /** The biggest explosion in the game. */
  die(x: number, y: number): void {
    if (this.end >= 0) return;
    this.card = CARD; this.escape = -1; this.shout.clear();
    this.end = this.small ? BURN : 0; this.bang = false; this.next = 0;
    this.rig.x = x; this.rig.y = y;
    this.warnings.clear();
    if (this.small) return;
    this.stage.hold(0.14); this.stage.wash(WHITE, 0.6);
  }

  draw(state: Readonly<SimState>, enemies: Enemies, time: number, dt: number, calm = false): void {
    const { rig, pose, boss: known } = this, now = state.boss;
    pose.beat = this.clock += dt;
    if (state.phase === 'lost') { this.defeat(state, dt, calm); return; }
    if (!now && known && this.small && !this.ending) {
      if (state.phase === 'won') this.die(rig.x, rig.y);
      else this.leave(known, rig.x, rig.y);
    }
    if (this.escape >= 0 && known) { this.fly(known, dt, calm); return; }
    this.sinceStop += dt;
    this.caption = Math.max(0, this.caption - dt);
    pose.t = time;
    if (now && now.id !== this.id && this.end < 0) {
      this.meet(now.boss, now.id, 0, now.mini);
      if (now.second && !now.attack) this.side = -1;
      if (dt === 0) this.barIn = 1;
    }
    const seen = now && now.id === this.id ? enemies.find(now.id) : undefined;
    if (now && (seen || dt === 0) && this.end < 0) {
      const pool = state.enemies;
      let slot = -1;
      for (let i = 0; i < pool.count; i++) if (pool.id[i] === now.id) { slot = i; break; }
      // Continue opens paused, before the first enemy positions have been drawn.
      if (slot < 0 && !seen) return;
      const position = seen ?? { x: pool.x[slot]!, y: pool.y[slot]!, flash: 0 };
      const share = slot < 0 ? 0 : clamp(pool.hp[slot]! / (pool.maxHp[slot]! || 1), 0, 1), cold = slot >= 0 && pool.slow[slot]! < 0.98, shield = slot < 0 ? 0 : pool.shield[slot]!;
      const attack = now.attack, stunned = now.stunned > 0;
      if (attack && attack.id !== this.attackId) { this.attack = (attackOf(now.boss, attack.id)?.name ?? words(attack.id)).toUpperCase(); const side = facing(now, slot < 0 ? position.x : pool.x[slot]!, slot < 0 ? position.y : pool.y[slot]!); this.faces = side === this.side || dt === 0 || sprite(`boss/${now.boss}`) ? 0 : 1; this.side = side; }
      if (attack) { this.card = CARD; this.last = attack; this.posing = false; }
      pose.jaw = now.duel ? now : undefined;
      if (now.duel && now.boss === 'hail-cabinet') {
        this.name = now.second ? 'HAIL CABINET  II' : 'HAIL CABINET';
        if (attack?.marks.length === 3) this.attack = 'WHITEOUT';
      }
      this.attackId = attack?.id ?? null;
      pose.attack = this.attackId; pose.wind = attack ? clamp(attack.tick / attack.warnTicks, 0, 1) : ease(pose.wind, 0, dt, 9);
      pose.strike = Math.max(0, pose.strike - dt * 2.2); pose.stun = ease(pose.stun, stunned ? 1 : 0, dt, 8); pose.health = share;
      pose.second = now.second ? 1 : 0; pose.flip = clamp(pose.flip + (now.second ? -dt : dt) * 2.4, -1, 1);
      pose.drift = slot < 0 ? 0 : ease(pose.drift, clamp((pool.x[slot]! - pool.prevX[slot]!) * 0.9, -1, 1), dt, 4); pose.aim = angleTo(state.aim.x, state.aim.y);
      const px = slot < 0 ? position.x : pool.x[slot]!, py = slot < 0 ? position.y : pool.y[slot]!;
      const snap = this.traits.snap(now.trait, state.tick, px, py, calm);
      const x = snap ? px : position.x, y = snap ? py : position.y;
      this.motion(slot < 0 || snap ? 0 : px - pool.prevX[slot]!, slot < 0 || snap ? 0 : py - pool.prevY[slot]!, dt, calm);
      this.place(attack, px, py);
      this.faces = Math.max(0, this.faces - dt * 1.8); pose.turn = this.side * Math.cos(this.faces * Math.PI);
      this.knock = ease(this.knock, 0, dt, 5); this.roll = ease(this.roll, 0, dt, 3.4);
      const pixel = sprite(`boss/${now.boss}`) !== null, own = pixel ? this.clock : time;
      let dx = 0, dy = Math.sin(own * 1.7) * 4 - this.knock * 30 + pose.stun * 9;
      if (!calm && this.jerk > 0.3) { dx += this.jerkX * 4; dy -= 3; }
      this.jerk = Math.max(0, this.jerk - dt * 7);
      const lean = calm ? 0 : pose.drift * (this.move === 'dash' ? 0.2 : 0.11) + clamp(this.vy * 0.018, -0.08, 0.08);
      const tilt = lean + this.roll * 0.24 + pose.stun * Math.sin(own * 2.6) * 0.05;
      if (now.duel) { rig.x = x; rig.y = y; rig.rotation = 0; rig.scale = 1; }
      else if (pixel) this.stand(x, y, dx, dy, tilt);
      else { rig.x = x + dx; rig.y = y + dy; rig.rotation = tilt; rig.scale = this.size * (1 + this.knock * 0.05); }
      rig.flash = Math.max(position.flash * (attack ? 0.14 : 0.3), this.jerk);
      rig.shade = pose.stun > 0.5 ? 0xb9c0da : cold ? 0xc4e6ff : WHITE;
      const tint = now.last ? RED : BOSS_TINT[now.boss];
      rig.heat = 0;
      if (now.last) {
        const heat = calm ? 0.8 : 0.8 + 0.2 * Math.sin(time * 7);
        rig.heat = heat * 0.16;
        this.layers.ground.sprite(this.atlas.solid, 270, (FIELD_H - extent.sky) / 2, 76, (FIELD_H + extent.sky + 48) / 8, 0, now.duel && now.boss === 'hail-cabinet' ? 0x113890 : 0x9a110f, heat * 0.34);
        this.layers.under.sprite(this.atlas.glow, rig.x, rig.y, 3.5, 3.1, 0, 0xff4818, heat * 0.64);
      }
      this.layers.under.sprite(this.atlas.glow, rig.x, rig.y, this.radius / 21, this.radius / 26, 0, pose.stun > 0.5 ? AMBER : tint, (pixel ? 0.1 : 0.4) + pose.second * 0.2 + pose.stun * 0.3);
      this.traits.draw(state, pose, this.radius, shield, dt, calm);
      rig.begin(); this.body(now.boss, calm); this.ruins(time, dt, calm);
      this.wounds(now.last ? 0 : share, time, dt);
      if (pose.stun > 0.05) this.stars(time, pose.stun);
      if (this.caption > 0 && !attack) {
        this.text.write(this.layers.marks, now.duel ? duelOf(now.boss)!.blocked : this.counter ? 'COUNTER!' : 'STOPPED!', clamp(rig.x, 90, FIELD_W - 90), rig.y + this.radius + (now.duel ? 74 : 26), labelScale(1), this.counter ? 0x78ffed : 0xffe07a, Math.min(1, this.caption / 0.18), true);
      }
      this.lastX = x - px; this.lastY = y - py;
      if (this.small) this.tag(share, dt); else if (!now.duel || this.card >= CARD) this.bar(share, stunned, !!attack && (!attack.tap || attack.tap.open), time, dt, now.trait.learned, calm, now.last);
      if (now.duel) jawWarning(rig, this.text, now);
      else this.warnings.draw(now, state.aim, rig.x, rig.y, this.radius, x, x - px, y - py, time, dt, calm);
    } else if (this.end >= 0 && known) this.finale(known, dt, calm);
    else if (!now) { this.boss = null; this.id = 0; }
    if (now || this.ending) this.taps.draw(this.layers.warn, now?.combo, rig.x, rig.y + this.radius + 70, dt, calm);
    this.entrance(dt, now?.duel ? duelOf(now.boss)?.part : undefined);
    if (now?.attack) this.shout.clear();
    this.shout.draw(dt);
  }

  /** Where the marks are, seen from the middle of the boss. */
  private place(attack: BossState['attack'], x: number, y: number): void {
    const { marks } = this.pose;
    marks.length = attack?.marks.length ?? 0;
    for (let i = 0; i < marks.length; i++) {
      const from = attack!.marks[i]!, to = (marks[i] ??= { x: 0, y: 0, share: 0, open: true });
      to.x = (from.x - x) / this.size; to.y = (from.y - y) / this.size; to.share = clamp(from.lit / from.need, 0, 1); to.open = from.open;
    }
  }

  private motion(vx: number, vy: number, dt: number, calm: boolean): void {
    if (!dt) return;
    if (!calm) {
      if (this.move === 'dash' && Math.abs(this.vx) > 1 && Math.abs(vx) < Math.abs(this.vx) * 0.55) {
        this.roll = -Math.sign(this.vx) * 0.9;
      }
      if (this.move === 'stomp' && this.vy > 0.6 && vy < this.vy * 0.4) {
        this.knock = -0.35;
      }
    }
    this.vx = vx; this.vy = vy;
  }

  leave(boss: BossId, x: number, y: number): void {
    if (!this.boss) this.meet(boss, 0, y, true);
    this.escape = 0; this.fromX = x; this.fromY = y; this.card = CARD;
    this.pose.attack = null; this.pose.wind = 0;
    this.warnings.clear(); this.shout.say('GOT AWAY', 430, 0xffde96, 1.18);
  }

  private fly(boss: BossId, dt: number, calm: boolean): void {
    this.escape += dt;
    const t = this.escape, { rig, pose, atlas, layers } = this;
    const turn = Math.min(1, t / 0.42), lift = clamp((t - 0.28) / 0.88, 0, 1);
    const side = this.fromX > 270 ? -1 : 1;
    rig.x = this.fromX + side * lift * lift * 110;
    rig.y = lerp(this.fromY, -extent.sky - 170, lift * lift) + Math.sin(turn * Math.PI) * 16;
    if (sprite(`boss/${boss}`)) { rig.rotation = 0; pose.lean = calm ? 0 : side * Math.round(lift * 4); }
    else rig.rotation = side * (calm ? 0.15 : turn * (Math.PI * 2 + 0.17));
    pose.turn = Math.cos(turn * Math.PI); pose.t += dt;
    rig.begin(); this.body(boss, calm);
    if (lift > 0) for (const dir of [-1, 1]) {
      const x = rig.x + dir * 26, y = rig.y + 45;
      layers.foeLight.sprite(atlas.flame, x, y + 29, 0.85, 2.4, Math.PI, 0xff963a, 1);
      layers.foeLight.sprite(atlas.glow, x, y, 1.4, 2, 0, 0xffcd78, 1);
      if (!calm && dt > 0) this.effects.jet(x, y, 2, 430, 0.36, 4, AMBER, Math.PI / 2, 0.6);
    }
    this.shout.draw(dt);
    if (t >= 1.25) { this.escape = -1; this.boss = null; this.id = 0; }
  }

  private defeat(state: Readonly<SimState>, dt: number, calm: boolean): void {
    const { rig, pose, atlas, layers, text } = this, { boss, enemies } = state;
    if (this.loss < 0) {
      this.loss = 0; this.healthLeft = ''; this.shout.clear(); this.warnings.clear();
      const i = boss ? enemies.id.indexOf(boss.id) : -1;
      if (boss && i >= 0) {
        if (!this.boss) this.meet(boss.boss, boss.id, enemies.y[i]!, boss.mini);
        this.fromX = enemies.x[i]!; this.fromY = enemies.y[i]!;
        this.healthLeft = 'BOSS HP ' + Math.ceil(enemies.hp[i]!) + ' LEFT';
        if (pose.strike <= 0) this.arcs.add(STRIKE, this.fromX, this.fromY, 270, 884, RED, 1);
      }
    }
    this.loss += dt;
    const t = this.loss, wall = TUNING.baseLine;
    if (this.healthLeft && boss && t < 2.25) {
      const pixel = sprite(`boss/${boss.boss}`) !== null, own = pixel ? ticked(t) : t;
      const rise = clamp((t - 1.06) / 1.1, 0, 1);
      pose.t += dt; pose.strike = Math.max(0, 1 - own * 3); pose.lean = 0; pose.attack = null; pose.wind = 0;
      rig.x = this.fromX;
      rig.y = lerp(this.fromY, -extent.sky - 240, rise * rise) + 38 * pose.strike;
      rig.rotation = 0; rig.flash = 0;
      rig.begin(); this.body(boss.boss, calm);
    }
    // Each bank goes dark just behind the short travelling along the wall.
    for (let i = 0; i < 15; i++) {
      const x = i * 36 + 18, age = t - 0.16 - i * 0.06, lit = clamp(1 - age * 14, 0, 1);
      layers.ground.quad(atlas.solid, x - 18, 696, x + 18, 696, x + 18, 843, x - 18, 843, 0x050916, 0, (1 - lit) * 0.84);
      layers.ground.sprite(atlas.solid, x, 911, 4.5, 17, 0, 0x050916, (1 - lit) * 0.84);
      if (lit > 0) {
        layers.under.sprite(atlas.glow, x, wall, 1, 0.64, 0, 0xff5531, lit);
        layers.foes.sprite(atlas.solid, x, wall, 3.7, 0.48, 0, 0xffd799, lit);
      }
      if (!calm && age >= 0 && age < dt) this.effects.jet(x, wall, 7, 210, 0.46, 4, AMBER, -Math.PI / 2, 1.8);
    }
    const a = clamp((t - 1.02) * 3.5, 0, 1);
    if (!a) return;
    layers.warn.sprite(atlas.disc, 270, 468, 5.6, 1.5, 0, 0x080e17, a * 0.83);
    text.write(layers.warn, 'THE CITY FELL', 270, 450 + 14 * (1 - a), Math.min(1.15, 490 / text.width('THE CITY FELL', 1)), 0xffbc82, a);
    if (this.healthLeft) text.write(layers.warn, this.healthLeft, 270, 506, labelScale(1.4), 0xffead8, a, true, 1);
  }

  /** Smoke and fire where it has been hurt. */
  /** Every part of the stopped move breaks. */
  private ruin(): void {
    if (!this.boss || !sprite(`boss/${this.boss}`)) return;
    for (const m of this.last?.marks ?? []) this.broken.push({ x: m.x + this.lastX - this.rig.x, y: m.y + this.lastY - this.rig.y, left: RUINED, puff: 0 });
    if (this.broken.length > 4) this.broken.splice(0, this.broken.length - 4);
  }

  private ruins(time: number, dt: number, calm: boolean): void {
    for (const b of this.broken) {
      const x = this.rig.x + b.x, y = this.rig.y + b.y;
      b.left -= dt; b.puff -= dt;
      soot(this.layers.bodies, this.atlas.solid, x, y, time, clamp(b.left, 0, 1));
      if (b.puff > 0 || dt === 0 || calm) continue;
      b.puff = 0.34;
      this.effects.pop(this.atlas.smoke, x, y - 6, 0.25, 1, 0.9, 0x2c2830, 0.6, 0.05, this.layers.ground, time);
    }
    while (this.broken.length && this.broken[0]!.left <= 0) this.broken.shift();
  }

  private wounds(share: number, time: number, dt: number): void {
    const { rig, effects, atlas, radius } = this, chimney = this.boss === 'kilnback';
    this.smoke -= dt;
    if (this.smoke > 0 || dt === 0) return;
    this.smoke = share < 0.3 ? 0.07 : share < 0.78 ? 0.16 : 0.3;
    if (chimney) effects.pop(atlas.smoke, rig.x + (Math.random() - 0.5) * 16, rig.y - 118 * this.size, 0.5, 1.9, 1.3, 0x3a2e30, 0.75, 0.05, this.layers.ground, time);
    if (share > 0.78) return;
    const a = Math.floor(Math.random() * (share < 0.3 ? 5 : 2)) * 2.4 + 0.6, x = rig.x + Math.cos(a) * radius * 0.55, y = rig.y + Math.sin(a) * radius * 0.4;
    effects.pop(atlas.smoke, x, y, 0.3, 1.3, 0.9, 0x2c2830, 0.7, 0.05, this.layers.ground, time);
    effects.pop(atlas.flame, x, y - 6, 0.7, 0.3, 0.3, 0xff8a3a, 0.95, 0.2, this.layers.foeLight);
    if (share < 0.3) effects.burst(x, y, 2, 240, 0.4, 4, 0xffb04a);
  }

  private stars(time: number, on: number): void {
    for (let i = 0; i < 5; i++) {
      const a = time * 3.4 + i * 1.2566, x = this.rig.x + Math.cos(a) * 74 * this.size, y = this.rig.y - this.radius - 6 + Math.sin(a) * 15 * this.size, near = 1 + Math.sin(a) * 0.3;
      this.layers.foes.sprite(this.atlas.star, x, y, near * on * 1.15, near * on * 1.15, time * 4, 0xffe07a, on);
    }
  }

  /** The small boss carries its name and its health with it. */
  private tag(share: number, dt: number): void {
    const { marks } = this.layers, { solid } = this.atlas, wide = 104, size = labelScale(0.78);
    const edge = Math.max(70, (this.text.width(this.name, size, true) + this.name.length * 0.6) / 2 + 8);
    const x = clamp(this.rig.x, edge, FIELD_W - edge), y = this.rig.y - this.radius - 30;
    this.trail = Math.max(share, this.trail - dt * 0.3);
    marks.sprite(solid, x, y, (wide + 5) / 8, 12 / 8, 0, 0x05070d, 0.92); marks.sprite(solid, x, y, wide / 8, 7 / 8, 0, 0x3a2029, 1);
    for (const [part, tint] of [[this.trail, 0xffe9c8], [share, 0xe8632a]] as const) if (part > 0.01) marks.sprite(solid, x - (wide * (1 - part)) / 2, y, (wide * part) / 8, 7 / 8, 0, tint, 1);
    this.text.write(marks, this.name, x, y - 8 - 9 * size, size, 0xf4ead2, 1, true, 0.6);
  }

  /** Its name and health in one bar right under the HUD, clear of its face. While it winds up, the move takes the place of the name and a red line under it runs out. */
  private bar(share: number, stunned: boolean, warned: boolean, time: number, dt: number, learned: BossState['trait']['learned'], calm: boolean, hot: boolean): void {
    const { warn } = this.layers, { solid } = this.atlas, width = 372;
    this.barIn = Math.min(1, this.barIn + dt * 1.4);
    this.trail = Math.max(share, this.trail - dt * 0.16);
    const size = labelScale(0.95), high = 17, top = this.under / extent.pixels + 8 + high / 2 - extent.sky, reach = this.radius * 1.45;
    // A short screen has no room above its head, so there the bar hangs below it.
    const y = top + 24 > REST - reach ? REST + reach + 85 : top, a = this.barIn, fill = this.barIn * width;
    const tint = stunned ? 0xffd24a : this.pose.second > 0.5 ? 0xe8283c : 0xe8632a;
    warn.sprite(solid, 270, y, (width + 6) / 8, (high + 6) / 8, 0, 0x05070d, 0.92 * a); warn.sprite(solid, 270, y, width / 8, high / 8, 0, 0x3a2029, a);
    const strip = (part: number, colour: number, alpha: number) => { const w = fill * part; if (w > 0.5) warn.sprite(solid, 270 - width / 2 + w / 2, y, w / 8, high / 8, 0, colour, alpha); };
    strip(this.trail, 0xffe9c8, a); strip(share, this.pose.jaw ? tint : stunned && calm ? BRIGHT_RED : stunned && Math.sin(time * 20) > 0 ? WHITE : tint, a);
    warn.sprite(solid, 270, y, 2.4 / 8, (high + 6) / 8, 0, 0x05070d, a);
    if (hot) {
      const edge = 270 - width / 2, burn = fill * share;
      warn.line(this.atlas.soft, edge, y, edge + burn, y, 34, 34, 0xff6714, 0.9 * a, a);
      for (let i = 0; i < 9; i++) {
        const h = calm ? 0.55 : 0.6 + 0.25 * Math.sin(time * 13 + i * 4);
        warn.sprite(this.atlas.flame, edge + burn * (i + 0.5) / 9, y - h * 12, 0.44, h, 0, i % 2 ? 0xffd159 : 0xff6926, a);
      }
    }
    if (learned) this.traits.badge(learned, y, a);
    const note = warned ? this.attack : stunned ? this.pose.jaw ? 'EXPOSED' : 'STAGGERED' : '', colour = warned ? 0xffe3b8 : WHITE;
    if (warned) {
      const left = 1 - this.pose.wind, w = Math.round(((width + 6) * left) / 4) * 4, line = y + high / 2 + 8;
      warn.sprite(solid, 270, line, (width + 6) / 8, 8 / 8, 0, 0x05070d, 0.92 * a);
      if (w) warn.sprite(solid, 270, line, w / 8, 4 / 8, 0, left < 0.34 ? 0xff4935 : 0xffdc82, a);
    }
    this.text.write(warn, note || this.name, 270, y, size, note ? colour : 0xf4ead2, a, true, 1.2);
  }

  /** Its name on a strip of hazard tape. The fight goes on behind it. */
  private entrance(dt: number, target?: string): void {
    if (this.card >= CARD || !this.boss) return;
    const { marks } = this.layers, { solid, soft } = this.atlas, t = this.card, come = clamp(t / 0.18, 0, 1), go = clamp((CARD - t) / 0.22, 0, 1), a = Math.min(come, go), y = target ? 470 : 575, tall = 83, tint = BOSS_TINT[this.boss];
    this.card += dt;
    marks.sprite(solid, 270, y, 70, (tall * 2) / 8, 0, 0x05070d, 0.86 * a);
    for (const side of [-1, 1]) {
      const edge = y + side * tall;
      marks.sprite(solid, 270, edge, 70, 9 / 8, 0, 0x14100c, a);
      for (let i = -1; i < 20; i++) { const x = i * 30; marks.quad(solid, x, edge + 4.5, x + 7, edge - 4.5, x + 21, edge - 4.5, x + 14, edge + 4.5, AMBER, a, a); }
    }
    this.layers.foeLight.line(soft, -20, y, 560, y, 150, 150, tint, 0.35 * a, 0.35 * a);
    // The alert clears before the first playable gesture, including on slow frames.
    const finale = this.boss === 'hail-cabinet' && target;
    for (const x of [62,478]) {
      marks.line(solid,x,y-69,x+18,y-38,4,4,AMBER,a,a);
      marks.line(solid,x,y-69,x-18,y-38,4,4,AMBER,a,a);
      marks.line(solid,x-18,y-38,x+18,y-38,4,4,AMBER,a,a);
      marks.sprite(solid,x,y-54,.48,1.12,0,AMBER,a);
      marks.sprite(solid,x,y-45,.48,.48,0,AMBER,a);
    }
    this.text.write(marks, 'WARNING', 270, y - 51, labelScale(1), target ? AMBER : BRIGHT_RED, a, true, 4);
    const headline = finale ? 'CHAPTER BOSS' : 'BOSS FIGHT';
    const size = Math.min(1.02, 390 / this.text.width(headline, 1));
    this.text.write(marks, headline, 270, y - 14, size, 0xffedbd, a);
    const nameSize = Math.min(labelScale(1.04), 490 / this.text.width(this.name, 1, true));
    this.text.write(marks, this.name, 270, y + 18, nameSize, 0xffbb61, a, true, 0.6);
    if (target) this.text.write(marks,'BREAK THE ' + target.toUpperCase(),270,y+55,.94,0x91fff4,a,true);
  }

  private finale(boss: BossId, dt: number, calm: boolean): void {
    const { rig, pose, effects, atlas, layers, stage, radius } = this, tint = BOSS_TINT[boss];
    this.end += dt; this.next -= dt; pose.attack = null; pose.wind = 0; pose.strike = 0;
    const t = this.end;
    if (t < BURN) {
      const f = t / BURN;
      // It burns from inside, and light breaks out of it.
      const pixel = sprite(`boss/${boss}`) !== null;
      rig.heat = f * f * 0.9; rig.flash = 0; rig.rotation = pixel ? 0 : f * 0.08; rig.shade = WHITE;
      const x = rig.x, y = rig.y;
      rig.y += f * 16;
      pose.t += t * 2; pose.beat = this.clock * 2; pose.lean = Math.round(f * 3);
      layers.under.sprite(atlas.glow, x, y, 4 + f * 5, 4 + f * 5, 0, tint, 0.5 + f * 0.5);
      rig.begin(); this.body(boss, calm);
      for (let i = 0; i < 9; i++) { const a = i * 0.698 + t * 0.5 + (i % 2) * 0.3, long = (90 + 520 * f) * clamp(f * 9 - i * 0.8, 0, 1); if (long > 90) layers.foeLight.line(atlas.soft, x, y, x + Math.cos(a) * long, y + Math.sin(a) * long, 12, 60 * f + 10, i % 3 ? 0xffd9a0 : tint, 0.95, 0); }
      layers.foeLight.sprite(atlas.glow, x, y, 1 + f * 4, 1 + f * 4, 0, 0xffe6c0, f);
      rig.x = x; rig.y = y;
      if (this.next <= 0) {
        this.next = lerp(0.13, 0.05, f);
        const bx = x + (Math.random() - 0.5) * radius * 2.4, by = y + (Math.random() - 0.5) * radius * 1.5;
        effects.pop(atlas.glow, bx, by, 0.8, 2.6, 0.3, 0xffa04a, 1, 0.2); effects.pop(atlas.glow, bx, by, 0.5, 1.2, 0.16, WHITE, 1, 0.3); effects.pop(atlas.smoke, bx, by, 0.8, 2.6, 0.9, 0x2a2630, 0.8, 0.1, layers.ground, bx);
        effects.burst(bx, by, 9, 420, 0.5, 5, 0xffb45a); effects.scrap(bx, by, 3, 300, 1.6);
      }
      return;
    }
    if (!this.bang && this.small) {
      this.bang = true; rig.heat = 0;
      effects.pop(atlas.shock, rig.x, rig.y, 0.4, 3.2, 0.5, tint, 1, 0.15); effects.pop(atlas.glow, rig.x, rig.y, 1.6, 4.4, 0.5, 0xffe2b0, 1, 0.2); effects.burst(rig.x, rig.y, 46, 640, 1, 6, tint); effects.scrap(rig.x, rig.y, 18, 420, 2);
      for (let i = 0; i < 6; i++) effects.pop(atlas.smoke, rig.x + Math.cos(i * 1.05) * radius * 0.7, rig.y + Math.sin(i * 1.05) * radius * 0.7, 0.8, 2.6, 1.2, 0x2a2430, 0.8, 0.1, layers.ground, i);
    }
    if (!this.bang) {
      this.bang = true; rig.heat = 0; rig.rotation = 0;
      stage.wash(0xffc890, 0.8); stage.hold(0.12);
      const { x, y } = rig, { fx, ground } = layers;
      for (const [to, life, colour, wait] of [[11, 1.1, WHITE, 0], [8, 1.3, tint, 0.09], [6, 1.5, 0xffb45a, 0.2]] as const) effects.pop(atlas.shock, x, y, 0.6, to, life, colour, 1, 0.12, fx, 0, 0, wait);
      effects.pop(atlas.ring, x, y, 0.5, 8, 1, WHITE, 1, 0.1); effects.pop(atlas.glow, x, y, 4, 11, 1.1, tint, 0.9, 0.12); effects.pop(atlas.glow, x, y, 3, 6, 0.6, 0xfff0d6, 0.9, 0.25); effects.pop(atlas.flare, x, y, 6, 14, 0.5, WHITE, 1, 0.2);
      effects.burst(x, y, 110, 1150, 1.6, 8, tint); effects.burst(x, y, 70, 560, 2, 7, AMBER); effects.scrap(x, y, 46, 620, 2.8);
      for (let i = 0; i < 16; i++) { const a = i * 0.785 + (i > 7 ? 0.4 : 0), d = radius * (i > 7 ? 1.7 : 0.8); effects.pop(atlas.smoke, x + Math.cos(a) * d, y + Math.sin(a) * d, 1.6, 5, 2, 0x2a2430, 0.85, 0.1, ground, a, 0, i * 0.02); effects.pop(atlas.glow, x + Math.cos(a) * d, y + Math.sin(a) * d, 1, 3.4, 0.5, i % 2 ? 0xffa04a : tint, 1, 0.2, fx, 0, 0, 0.08 + i * 0.045); }
      this.shout.say('DESTROYED', 430, 0xffe07a, 1.8);
    }
    const after = t - BURN;
    rig.apart = after + 0.02; rig.begin(); this.body(boss, calm);
    if (this.small && after < 1.25) this.text.write(layers.warn, 'DESTROYED', 270, 400, labelScale(1.6), 0xffe07a, Math.min(1, after * 8, (1.25 - after) * 4), true, 2);
    // Embers rain on the city.
    if (this.next <= 0 && after < 1.6 && !this.small) { this.next = 0.045; effects.jet(rig.x + (Math.random() - 0.5) * 420, rig.y + Math.random() * 240, 2, 420, 1.2, 5, Math.random() < 0.5 ? AMBER : tint, Math.PI / 2, 0.8); }
    if (!this.small) layers.under.sprite(atlas.glow, 270, FIELD_H - 100, 9, 4, 0, 0xffa04a, 0.7 * clamp(1.4 - after, 0, 1));
    if (t >= END) { this.end = -1; this.boss = null; this.id = 0; rig.apart = 0; }
  }
}
