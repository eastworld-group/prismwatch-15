import { district } from '../../data/tour';
import { wardrobeKey } from '../../art/pixel/wardrobe';
import { WeaponLight } from './finish';
import { drawMuzzle } from './muzzle';
import { SIGNATURES } from '../../data/signatures';
import { registerCanvas } from '../artTextures';
import Phaser from 'phaser';
import { getHelperArt } from '../../art/steam/helpers';
import { inTime, picture, worldFile } from '../../art/pixel/files';
import { worldOf } from '../../art/pixel/looks';
import type { World } from '../../art/pixel/types';
import type { CharacterArt } from '../../contracts/art';
import type { SimEvent } from '../../contracts/events';
import { FIELD_H, FIELD_W, type BossId } from '../../contracts/ids';
import type { Phase } from '../../contracts/sim';
import type { Outfit, RenderFrame } from '../../contracts/view';
import { ROADS } from '../../data/roads';
import { STAGES } from '../../data/stages';
import { TUNING } from '../../data/tuning';
import { Arcs, RAIL, TRACER } from './arcs';
import { Aim, angleTo, JOIN } from './aim';
import { loadBosses, loadEnemies, makeAtlas, type Atlas } from './atlas';
import { Barrier, crest } from './barrier';
import { Beams } from './beams';
import { Boost } from './boost';
import { Bosses, type Stage } from './bosses';
import { paintCity } from './city';
import { Daylight, lampOf } from './daylight';
import { LIGHTS_TOP, LOOKS, OVERSCAN, PAINT_TOP, SKY_MAX, type LookName } from './skies';
import { Effects } from './effects';
import { Enemies } from './enemies';
import { foeEffect } from './foeEffects';
import { Ground } from './ground';
import { Marvels } from './legends';
import { Banner, DamageNumbers } from './numbers';
import { AMBER, BLUE, clamp, extent, GREEN, ICE, type Layers, LIGHT, RED, settings, WHITE, WORLD } from './paint';
import { floorShadow, loadBossSheets } from './pixelFoes';
import { fine, keepBosses, loadSheet, setGrid } from './pixels';
import { PixelRusty, sheetsOf } from './pixelRusty';
import { FAMILY as FAMILY_TINT, Power } from './power';
import { makeMarks } from './pixelMarks';
import { QuadLayer } from './quads';
import { Helper } from './helper';
import { PixelHelper } from './pixelHelper';
import { Robot, STAND } from './robot';
import { Scars } from './scars';
import { BLADE, BOLT, BOULDER, CHARGE, DRONE, QUEEN, RING, ROCKET, Shots, SLUG, swarm, WAVE } from './shots';
import { Cores, SKILL_TINT, Skills } from './skills';
import { Lettering } from './text';
import { Turrets } from './turrets';

const HEART = { x: STAND.x, y: STAND.y - 45 };
// Leave the raised launcher and its muzzle clear of the charge arc.
const RAISED = { x: STAND.x, y: STAND.y - 79 };
const ATLAS = 'battle-atlas';
/** How long the picture is held when an elite dies. */
const HIT_STOP = 0.06;
const HIT_STOP_GAP = 0.5;
/** How long the battle waits for the picture of its world, in milliseconds. */
const GRACE = 1200;
type GunEvent = Extract<SimEvent, { kind: 'fire' | 'arc' | 'power-fire' }>;
const FIREWORKS = [RED, GREEN, 0x5ab8ff, AMBER];
/** White with a little of a colour in it, to lay over sprites. */
const lay = (tint: number, share: number) => [16, 8, 0].reduce((sum, at) => sum | (Math.round(255 - (255 - ((tint >> at) & 255)) * share) << at), 0);
/** Most layers of full-screen light at once. */
const SCREENS = 5;

export interface BattleHooks {
  /** Asks for the state to draw. Called once per screen frame, also while the picture is held. */
  frame(seconds: number): RenderFrame | null;
  ready(): void;
  failed(error: unknown): void;
}
/** Everything that has to be loaded for one battle. */
export interface Costume {
  readonly art: CharacterArt; readonly key: string; readonly look: LookName; readonly partner: Outfit['partner'];
  /** His pixel sprite, or null for the older drawing. */
  readonly gear?: Outfit['items'];
  readonly rusty: string | null;
  /** With the shimmer of a Mythic weapon over him. */
  readonly opal?: boolean;
  /** Decides the world behind the fight. Null keeps the one that is there. */
  readonly stage: number | null;
}

/** Draws one battle. It reads the frame it is given and keeps only what it needs to look alive. */
export class BattleScene extends Phaser.Scene {
  private layers!: Record<keyof Layers, QuadLayer>;
  private all!: QuadLayer[];
  private atlas!: Atlas;
  private enemies!: Enemies;
  private shots!: Shots;
  private finish!: WeaponLight;
  private mainArc = false;
  private boost!: Boost;
  private barrel = -1;
  private effects!: Effects;
  private beams!: Beams;
  private aim!: Aim;
  private scars!: Scars;
  private arcs!: Arcs;
  private ground!: Ground;
  private marvels!: Marvels;
  private barrier!: Barrier;
  private skills!: Skills;
  private power!: Power;
  private cores!: Cores;
  private bosses!: Bosses;
  private numbers!: DamageNumbers;
  /** Cards and ranks at the last look at the build. */
  private counted = -1;
  private words!: Lettering;
  private roadAge = 9;
  private roadName = '';
  private roadTint = WHITE;
  private banner!: Banner;
  private robot!: Robot | PixelRusty;
  private world: Phaser.GameObjects.Image | null = null;
  private place: World | null = null;
  /** The world asked for last. A picture of another one comes too late. */
  private bound = '';
  private asked: Costume | null = null;
  private partner: Helper | PixelHelper | null = null;
  private partnerKey = '';
  private partnerSlot = -1;
  private partnerTarget = 0;
  private partnerCooldown = 0;
  private entrance = 0;
  private partnerArc = false;
  private partnerBeams!: Beams;
  private turrets!: Turrets;
  private city: Phaser.GameObjects.Image | null = null;
  private windows: Phaser.GameObjects.Image | null = null;
  /** The look of the painted city that stands there now, or nothing. */
  private painted = '';
  private worn: { key: string; look: string } = { key: '', look: '' };
  private dressing: Promise<void> = Promise.resolve();
  private running = false;

  /** Seconds the picture has been alive. Stops while paused or held. */
  private clock = 0;
  private firedAt = -1;
  /** How fast the run really goes, in ticks per tick of x1. It sets how busy the picture may be. */
  private pace = 1;
  private lastTick = -1;
  private hold = 0;
  private sinceHold = 9;
  private waiting: SimEvent[] = [];
  private readonly gunEvents: GunEvent[] = [];
  private eliteDied = false;
  private alarm = 0;
  private wall = 0;
  private wash = 0;
  private strength = 1;
  private washTint = WHITE;
  private next = 0;
  /** The light of his shots on the city. */
  private daylight!: Daylight;
  /** 0 to 1: how fast things are dying now. It lights the city. */
  private streak = 0;
  /** 0 to 3: how far the sky has turned. */
  private threat = 0;
  /** 0 to 1: how much a boss darkens the world. */
  private gloom = 0;
  private fight = false;

  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** No full-screen flashes. */
  private get calm(): boolean { return this.still.matches || !settings.flashes; }
  /** Nothing jolts. Flashes may stay. */
  private get steady(): boolean { return this.calm || settings.steady; }

  constructor(private readonly first: Costume, private readonly ratio: number, private readonly hooks: BattleHooks) {
    super('battle');
  }

  create(): void {
    // Scene creation runs asynchronously, outside the Game constructor's try/catch.
    try { this.setup(); } catch (error) { this.hooks.failed(error); }
  }

  private setup(): void {
    this.cameras.main.setOrigin(0);
    this.measureSky();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.measureSky, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off(Phaser.Scale.Events.RESIZE, this.measureSky, this));
    this.atlas = makeAtlas(this, ATLAS, this.ratio);
    makeMarks(this);
    const layer = (capacity: number, depth: number, light: boolean) => new QuadLayer(this, ATLAS, capacity, depth, light);
    this.layers = {
      ground: layer(3000, 0.5, false), under: layer(2000, 1, true), trails: layer(6600, 3, true), shots: layer(900, 4, false),
      fx: layer(5200, 5, true), bodies: layer(3200, 5.2, false), foeLight: layer(1600, 5.4, true), foes: layer(1400, 5.5, false), marks: layer(1500, 7, false), screen: layer(SCREENS, 8, true), warn: layer(3000, 9, false),
    };
    this.all = Object.values(this.layers);
    const { atlas, layers } = this, words = new Lettering(atlas);
    this.enemies = new Enemies(atlas, layers);
    this.effects = new Effects(atlas, layers.fx, layers.ground, layers.marks);
    this.finish = new WeaponLight(atlas, layers);
    this.daylight = new Daylight(atlas, layers);
    this.shots = new Shots(atlas, layers, this.effects, this.finish);
    this.boost = new Boost(atlas, layers, words, HEART);
    this.beams = new Beams(atlas, layers, this.effects, this.finish);
    this.partnerBeams = new Beams(atlas, layers, this.effects);
    this.aim = new Aim(atlas, layers);
    this.scars = new Scars(atlas, layers);
    this.arcs = new Arcs(atlas, layers, this.finish);
    this.power = new Power(atlas, layers, this.effects, this.arcs);
    this.ground = new Ground(atlas, layers);
    this.marvels = new Marvels(atlas, layers);
    this.barrier = new Barrier(atlas, layers, this.effects);
    this.skills = new Skills(atlas, layers, this.effects, (tint, force) => this.flood(tint, force));
    this.cores = new Cores(atlas, layers, this.effects, () => { this.flood(AMBER, 0.35); });
    const stage: Stage = {
      wash: (tint, force) => this.flood(tint, force), alarm: (force) => { this.alarm = Math.max(this.alarm, force); this.wall = 1; },
      hold: (seconds) => { if (!this.calm) { this.hold = Math.max(this.hold, seconds); this.sinceHold = 0; } },
    };
    this.bosses = new Bosses(atlas, layers, this.effects, this.arcs, words, stage);
    this.numbers = new DamageNumbers(atlas, layers.bodies, (x, y, w, h) =>
      this.bosses.coversLabel(x, y, w, h) || this.enemies.coversLabel(x, y, w, h));
    this.words = words;
    this.banner = new Banner(atlas, layers.marks);
    this.turrets = new Turrets(this, this.ratio, atlas, layers, this.effects, layer(80, 4.5, false));
    this.enemies.onShieldBreak = (v) => { this.effects.shatter(v.x, v.y + v.size * 0.6, 9, 330, 0.9, 0x9fd4ff); this.effects.pop(atlas.ring, v.x, v.y, v.size / 80, v.size / 38, 0.3, 0x86c6ff, 1, 0.2); };
    this.dress(this.first, true).then(() => {
      this.running = true;
      this.hooks.ready();
    }).catch((error: unknown) => this.hooks.failed(error));
  }

  /**
   * Changes the robot, the sky, or neither. Calls wait for each other, but never for long for a picture: the battle opens with the older drawings.
   * `early`: nobody is looking yet and no stage is chosen, so there is no sky.
   */
  dress(next: Costume, early = false, again = false): Promise<void> {
    this.asked = next;
    const change = async () => {
      const sheets = ['battle', ...sheetsOf(next.rusty, next.gear)];
      // All at once, so a bad connection costs the wait once.
      const [ready] = await Promise.all(sheets.map((sheet) => loadSheet(this, sheet)));
      if (next.look !== this.worn.look) { loadEnemies(next.look); this.worn.look = next.look; }
      if (!early) {
        if (next.stage !== null) await this.travel(next.stage);
        if (!this.place) this.raise(next.look);
      }
      const suit = next.rusty ? `${next.rusty} ${next.gear ? wardrobeKey(next.gear) : ''}${next.opal ? ' opal' : ''}` : next.key;
      if (suit !== this.worn.key) {
        const pixel = next.rusty ? await PixelRusty.load(this, next.rusty, this.atlas, ATLAS, () => this.calm, next.opal, next.gear) : null;
        // The older drawing is there already if this one failed before.
        if (pixel || next.key !== this.worn.key) {
          const robot = pixel ?? await Robot.load(this, next.art, next.key, this.ratio);
          this.robot?.destroy();
          this.robot = robot;
          this.worn.key = pixel ? suit : next.key;
        }
      }
      const hero = next.partner, key = hero ? `partner-${hero.set}-${hero.rank}` : '', small = key && `pixel-${key}`;
      if (small !== this.partnerKey) {
        const pixel = hero ? await PixelHelper.load(this, hero.set, this.atlas, ATLAS) : null;
        if (pixel || key !== this.partnerKey) {
          const partner = pixel ?? (hero ? await Helper.load(this, getHelperArt(hero.set, hero.rank), key, this.ratio) : null);
          this.partner?.destroy();
          this.partner = partner;
          this.partnerKey = pixel ? small : key;
        }
      }
      this.light();
      // What was late is put on when it arrives, also in the middle of a fight.
      if (again || (ready && (!next.rusty || this.robot instanceof PixelRusty))) return;
      void Promise.all(sheets.map((sheet) => loadSheet(this, sheet, Infinity))).then((all) => {
        if (all.every(Boolean) && this.asked === next && this.sys.isActive()) return this.dress(next, early, true);
      }).catch(() => undefined);
    };
    // One that failed must not stop the next.
    return (this.dressing = this.dressing.catch(() => undefined).then(change));
  }

  private measureSky(): void {
    const zoom = this.scale.width / FIELD_W;
    this.cameras.main.setZoom(zoom);
    setGrid(zoom);
    extent.pixels = (Number.parseFloat(this.scale.canvas.style.width) || this.scale.width / (window.devicePixelRatio || 1)) / FIELD_W;
    extent.sky = clamp(this.scale.height / zoom - FIELD_H, 0, SKY_MAX);
    // Only viewport changes may move the camera. Combat stays anchored at every speed.
    this.cameras.main.setScroll(0, fine(-extent.sky));
    this.settle();
  }

  /** Goes to the world this stage plays in. Its picture gets a moment. After that the painted city stands in until it is there. */
  private async travel(stage: number): Promise<void> {
    const place = worldOf(stage), url = place && worldFile(place.image);
    this.bound = place && url ? place.image : '';
    if (place && url && this.place?.image !== place.image) await inTime(picture(url).then((image) => this.arrive(place, image, stage)), GRACE);
    // Rather the city than the world of another stage.
    if (this.place && this.place.image !== this.bound) this.leave();
  }

  private arrive(place: World, image: HTMLImageElement, stage: number): void {
    // Too late: he is somewhere else by now.
    if (this.bound !== place.image || this.place?.image === place.image || !this.sys.isActive()) return;
    this.leave();
    const key = `world-${place.image}`;
    this.textures.addImage(key, image);
    this.world = this.add.image(0, 0, key).setOrigin(0.5, 0).setDepth(0.3);
    this.place = place;
    this.raze();
    this.settle();
    this.light();
    // The next one while nobody waits.
    const next = worldOf(stage + 5), ahead = next && worldFile(next.image);
    if (ahead) window.setTimeout(() => { if (this.bound === place.image) void picture(ahead).catch(() => {}); }, 4000);
  }

  private leave(): void {
    if (!this.place) return;
    this.world?.destroy();
    this.world = null;
    this.textures.remove(`world-${this.place.image}`);
    this.place = null;
  }

  /** The painted city, for as long as there is no picture of the world. */
  private raise(look: Costume['look']): void {
    if (this.painted === look) return;
    this.raze();
    const key = `city-${look}`, lights = `lights-${look}`, painted = paintCity(look, this.ratio);
    registerCanvas(this, key, painted.city); registerCanvas(this, lights, painted.lights);
    this.city = this.add.image(-OVERSCAN, PAINT_TOP, key).setOrigin(0).setScale(1 / this.ratio).setDepth(0);
    this.windows = this.add.image(-OVERSCAN, LIGHTS_TOP, lights).setOrigin(0).setScale(1 / this.ratio).setDepth(0.2).setBlendMode(Phaser.BlendModes.ADD).setVisible(false);
    this.painted = look;
  }
  private raze(): void {
    if (!this.painted) return;
    this.city?.destroy(); this.windows?.destroy();
    this.city = this.windows = null;
    this.textures.remove(`city-${this.painted}`); this.textures.remove(`lights-${this.painted}`);
    this.painted = '';
  }

  /** The light of the place falls on everybody in it. */
  private light(): void {
    if (this.robot instanceof PixelRusty) this.robot.shade = this.place ? lay(this.place.shade, 0.1) : WHITE;
    if (this.enemies) this.enemies.haze = this.place ? lay(this.place.shade, 0.75) : 0x2b3c5e;
  }

  /** Lays the world so that its platform is under his soles and its sky reaches the top of the screen. */
  private settle(): void {
    if (!this.world || !this.place) return;
    const { width, height } = this.world, over = 14, need = Math.max((STAND.y + extent.sky + over) / this.place.floor, ((FIELD_W + over * 2) * height) / width);
    this.world.setScale(need / height).setPosition(FIELD_W / 2, STAND.y - need * this.place.floor);
  }

  reset(): void {
    if (!this.running) return;
    for (const part of [this.daylight, this.enemies, this.shots, this.finish, this.boost, this.effects, this.beams, this.scars, this.arcs, this.power, this.barrier, this.skills, this.cores, this.bosses, this.numbers, this.banner, this.robot]) part.clear();
    this.waiting.length = 0;
    this.partner?.clear();
    this.partnerBeams.clear();
    this.counted = -1;
    this.barrel = -1;
    this.partnerSlot = -1;
    this.partnerTarget = this.partnerCooldown = this.entrance = 0;
    this.partnerArc = false;
    this.strength = 1;
    this.roadAge = 9;
    this.firedAt = -1;
    this.hold = this.alarm = this.wash = this.wall = this.streak = 0;
    this.sinceHold = 9;
    this.lastTick = -1;
    this.met = 0;
    this.eliteDied = false;
  }

  /** Quads drawn in the last frame, for the test page. */
  get quads(): Record<string, number> {
    return Object.fromEntries(Object.entries(this.layers).map(([name, l]) => [name, l.used]));
  }

  override update(): void {
    // While the phone has taken the graphics away nothing is drawn, so the run waits too.
    if (!this.running || (this.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).contextLost) return;
    // Raw: Phaser's smoothed delta would make game time drift.
    const seconds = this.game.loop.rawDelta / 1000, frame = this.hooks.frame(seconds);
    // The picture never leaps, even if the tab slept.
    const still = frame?.paused || frame?.state.phase === 'draft';
    const dt = still ? 0 : Math.min(seconds, 0.05);
    if (this.hold > 0 && frame && !still) {
      this.hold -= dt;
      // The run goes on underneath. Its events wait, and the array they came in is not ours to keep.
      if (this.hold > 0) { for (const e of frame.events) this.waiting.push(e); return; }
    }
    this.sinceHold += dt;
    this.clock += dt;
    for (const l of this.all) l.clear();
    this.layers.trails.strength = this.layers.fx.strength = settings.effects;
    if (!frame) {
      this.enemies.clear(); this.shots.clear();
      this.effects.draw(dt);
      this.robot.draw(this.clock, dt, 0, 0, 'combat');
      return;
    }
    this.measure(frame, seconds);
    if (this.partner) {
      if (frame.state.tick > 20 || this.still.matches || frame.state.phase !== 'combat') this.entrance = 0;
      else this.entrance = Math.max(0, 1 - frame.state.tick / 20) ** 3;
      this.posePartner(frame, dt);
    }
    this.effects.beginFrame(this.pace, frame.state.ground.count, this.calm, frame.speed === 4 || !!frame.state.boss?.attack || frame.state.projectiles.count > 160);
    this.shots.quiet = this.effects.quiet;
    this.shots.calm = this.beams.calm = this.partnerBeams.calm = this.arcs.calm = this.calm;
    const { state } = frame, { robot } = this;
    this.finish.begin(state.config, state.weapons, state.projectiles.count, this.clock, this.calm,
      this.effects.quiet, !!state.boss?.attack || state.phase !== 'combat');
    const main = state.weapons[0];
    if (robot instanceof PixelRusty) robot.prepare(main, frame.speed, state.phase === 'combat' &&
      (state.power.windup > 0 || !!state.skill && state.skill.cooldown > 0 && state.skill.cooldown <= 9 * frame.speed));
    for (const e of this.waiting) this.read(e, frame);
    this.waiting.length = 0;
    for (const e of frame.events) this.read(e, frame);
    // Settle the whole volley (including the firing pose) before reading the muzzle even once.
    const beam = !!main && (!!main.end || (main.targets.length > 0 && (main.weapon === 'lance-laser' ||
      main.weapon === 'cryo-beam' || main.weapon === 'scorch-jet')));
    if (robot instanceof PixelRusty) {
      robot.soon = !!state.skill && state.skill.cooldown > 0 && state.skill.cooldown < 60;
      robot.draw(this.clock, dt, angleTo(state.aim.x, state.aim.y), beam ? 1 : 0, state.phase, state.enemies.count > 0);
    }
    for (const e of this.gunEvents) this.emitShot(e);
    this.gunEvents.length = 0;
    this.paint(frame, dt, beam);
    if (this.eliteDied && this.pace < 1.5 && this.sinceHold > HIT_STOP_GAP && !this.steady) { this.hold = HIT_STOP; this.sinceHold = 0; }
    this.eliteDied = false;
  }

  /** Pose before consuming flashes, so even the first volley starts at the turned barrel. */
  private posePartner({ state, events }: RenderFrame, dt: number): void {
    const partner = this.partner!, { config, weapons, enemies } = state;
    if (this.partnerSlot < 0) {
      const weapon = config.loadout[config.loadout.length - 1];
      for (let i = 1; i < weapons.length; i++) if (weapons[i]!.weapon === weapon) this.partnerSlot = i;
    }
    const slot = this.partnerSlot;
    for (const e of this.waiting) if (e.kind === 'fire' && e.slot === slot) this.partnerTarget = e.target;
    for (const e of events) if (e.kind === 'fire' && e.slot === slot) this.partnerTarget = e.target;
    const weapon = weapons[slot];
    // The pylon raises a barrier without emitting a fire event.
    if (weapon?.weapon === 'shield-pylon') {
      if (dt > 0 && weapon.cooldown > this.partnerCooldown) this.fire(weapon.weapon, partner);
      this.partnerCooldown = weapon.cooldown;
    }
    this.partnerTarget = weapon?.targets[0] ?? this.partnerTarget;
    let aim = partner.turn;
    if (this.partnerTarget) {
      const target = this.enemies.find(this.partnerTarget);
      if (target) aim = partner.angleTo(target.x, target.y);
      else {
        // First frame of a new target, before Enemies has built its view.
        const i = enemies.id.indexOf(this.partnerTarget);
        if (i >= 0 && i < enemies.count) aim = partner.angleTo(enemies.x[i]!, enemies.y[i]!);
        else this.partnerTarget = 0;
      }
    }
    partner.worried = state.phase === 'combat' && state.hp < state.maxHp * 0.3;
    partner.draw(this.clock, dt, aim, this.partnerBeams.heat, state.phase, this.entrance, this.calm);
  }

  private met = 0;
  /** The bosses of this stage, and the last two that nobody announced. The remains of one can still fall when the next comes. */
  private booked: readonly BossId[] = [];
  private extra: readonly BossId[] = [];
  private invite(ids: readonly BossId[]): void {
    keepBosses(this, [...this.booked, ...this.extra]);
    loadBosses(ids); void loadBossSheets(this, ids);
  }

  /** Paints the bosses of this stage before the first machine falls, so nothing stutters when they come. */
  private summon(stage: number, endless: boolean): void {
    const waves = endless ? [] : STAGES.find((s) => s.id === stage)?.waves ?? [];
    const ids = waves.flatMap((w) => [w.boss, w.mini].filter((id) => id !== undefined));
    this.booked = ids; this.extra = [];
    this.invite(ids);
    this.enemies.dressFor(stage);
    this.light();
  }

  /** `frame.speed` is what the player chose. The run can go slower than that, for example during a boss warning. */
  private measure({ state, speed, paused }: RenderFrame, seconds: number): void {
    const ran = state.tick - this.lastTick;
    if (this.lastTick < 0 || ran < 0) this.summon(state.config.stage, state.config.endless);
    // One that nobody announced: a nest, or Endless.
    if (state.boss && state.boss.id !== this.met) { this.met = state.boss.id; this.extra = [...this.extra, state.boss.boss].slice(-2); this.invite([state.boss.boss]); }
    if (this.lastTick < 0 || ran < 0) this.pace = speed;
    else if (!paused && state.phase === 'combat' && seconds > 0) this.pace += (Math.min(4, ran / (seconds * 60)) - this.pace) * 0.15;
    this.lastTick = state.tick;
  }

  /** Lights the rim for a moment. A weaker wave never cuts a stronger one short. */
  private flood(tint: number, force: number): void {
    if (force < this.wash) return;
    this.wash = force; this.washTint = tint;
  }

  private read(e: SimEvent, { state, speed }: RenderFrame): void {
    const { effects, robot, atlas, bosses } = this;
    switch (e.kind) {
      case 'hit': {
        const v = this.enemies.find(e.target), tint = LIGHT[e.colour] ?? WHITE;
        if (v) { v.flash = this.calm ? 0.25 : 1; v.heat = 1; v.hot = tint; }
        this.finish.hit(e.x, e.y, e.colour);
        effects.hit(e.x, e.y, tint, e.focused, e.target);
        if (!state.boss?.attack) {
          this.numbers.hit(e.target, v?.boss ? bosses.numberX : e.x, e.y - (v?.boss ? 0 : v?.size ?? 12), e.amount, e.focused, e.armoured, speed);
        }
        break;
      }
      case 'boost':
        if (e.on) this.boost.catch(e.boost, effects, this.calm);
        break;
      case 'bounce':
        effects.bounce(e.x, e.y, LIGHT[e.colour] ?? AMBER);
        break;
      case 'splash':
        if (this.ground.atField(e.x, e.y)) { effects.slam(e.x, e.y, e.radius); break; }
        if (this.finish.heavy && e.colour === 'red' && this.shots.landed(e.x, e.y)) {
          const tint = this.finish.hue(0xff7a2c);
          effects.warhead(e.x, e.y, e.radius, tint, this.finish.shine, this.finish.stage);
          if (!state.boss?.attack) this.daylight.ask(tint, 1, e.x);
        } else effects.splash(e.x, e.y, e.radius, LIGHT[e.colour] ?? WHITE);
        break;
      case 'tracer':
        if (e.relay) {
          const quiet = this.calm || !!state.boss?.attack;
          this.arcs.add(quiet ? TRACER : RAIL, e.fromX, e.fromY, e.x, e.y, SIGNATURES[e.set].tint, WORLD * (quiet ? 0.35 : 0.8));
          if (!quiet) effects.pop(atlas.star, e.fromX, e.fromY, 0.78, 0.08, 0.26, 0xffdd84, 0.84);
          break;
        }
        this.arcs.add(TRACER, e.fromX, e.fromY, e.x, e.y, e.back ? SIGNATURES[e.set].tint : 0xffcc59,
          WORLD * (state.boss?.attack ? 0.45 : 1), !e.back && !state.boss?.attack);
        break;
      case 'signature': {
        const tint = e.crown ? 0xffe38d : SIGNATURES[e.set].tint;
        const light = this.calm || !!state.boss?.attack;
        if (e.radius) {
          const r = e.radius / 80, pull = e.set === 'cosmo' && !e.finish;
          effects.pop(atlas.ring, e.x, e.y, pull ? r : r * 0.25, pull ? r * 0.25 : r, 0.42, tint, light ? 0.36 : 0.85, 0.3);
        } else if (e.set === 'hive') {
          this.arcs.lightning(e.tick, e.fromX, e.fromY, e.x, e.y, tint, false);
        } else {
          this.arcs.add(light ? TRACER : RAIL, e.fromX, e.fromY, e.x, e.y, tint, WORLD * (light ? 0.4 : e.finish ? 1 : 0.75));
        }
        if (!light && e.crown) {
          effects.pop(atlas.ring, e.x, e.y, 1.65, 0.34, 0.36, SIGNATURES[e.set].tint, 0.75);
          for (const side of [-1, 1]) for (const vertical of [-1, 1]) {
            effects.pop(atlas.star, e.x + side * 74, e.y + vertical * 74, 0.68, 0.04, 0.33, tint, 0.86);
          }
        }
        if (!light && e.finish) effects.pop(atlas.star, e.x, e.y, 0.85, 0.1, 0.32, tint, 0.82);
        break;
      }
      case 'arc': this.gunEvents.push(e); break;
      case 'foe': foeEffect(e, this.enemies, effects, atlas); break;
      case 'death': {
        const v = this.enemies.find(e.id);
        this.streak = Math.min(1, this.streak + (e.elite ? 0.25 : 0.045));
        if (v?.boss) { v.dead = true; if (bosses.small) bosses.die(e.x, e.y); break; }
        if (!v || v.dead) { effects.burst(e.x, e.y, 6, 200, 0.3, 4, AMBER); break; }
        v.dead = true;
        if (v.falls && !v.elite) { effects.airburst(v.x, v.y, v.size, 1 - clamp(v.y / TUNING.baseLine, 0, 1)); break; }
        this.enemies.die(v, effects);
        if (v.elite) { this.eliteDied = true; }
        break;
      }
      case 'fire':
        if (e.slot === 0) {
          this.firedAt = this.clock;
          const lamp = lampOf(e.weapon, state.config.robot === 'isla');
          if (lamp && !state.boss?.attack) this.daylight.ask(this.finish.hue(lamp[0]), lamp[1], state.aim.x);
        }
        if (robot instanceof PixelRusty && e.slot !== this.partnerSlot) {
          // Damage ticks of a steady beam are not repeated trigger pulls.
          if (e.slot === 0 && e.weapon !== 'lance-laser' && e.weapon !== 'cryo-beam' && e.weapon !== 'scorch-jet') {
            robot.main();
            this.kick(e.weapon, robot);
          }
        } else this.kick(e.weapon, this.partner && e.slot === this.partnerSlot ? this.partner : robot);
        this.gunEvents.push(e);
        break;
      case 'base-hit': {
        const force = clamp(e.amount / Math.max(1, state.maxHp) * 6, 0.15, 1);
        if (robot instanceof PixelRusty && robot.stepped) robot.flinch(force);
        this.alarm = Math.min(1, Math.max(this.alarm, 0.45 + force * 0.55));
        this.wall = 1;
        if (!e.enemy) { effects.sting(e.x, TUNING.baseLine); break; }
        effects.impact(e.x, TUNING.baseLine + 8, force);
        this.scars.hit(e.x, force);
        break;
      }
      case 'barrier':
        if (e.broke) { this.barrier.burst(); this.flood(BLUE, 0.6); } else { this.barrier.struck(e.x); }
        effects.airburst(e.x, crest(e.x), 9, 0.2);
        break;
      case 'skill':
        this.skills.start(e.skill, !!state.boss || this.calm);
        robot.skill();
        if (!state.boss && !this.calm) {
          effects.splash(e.x, e.y, e.radius, SKILL_TINT[e.skill]);
          effects.pop(atlas.shock, e.x, e.y, 0.3, e.radius / 60, 0.5, SKILL_TINT[e.skill], 1, 0.2);
        }
        break;
      case 'power-fire': robot.shoot(e.perfect ? 3.4 : 2.6); this.gunEvents.push(e); break;
      case 'power-hit': this.power.landed(e); break;
      case 'threat-pop': this.power.popped(e); break;
      case 'strike': this.power.struck(e); break;
      case 'family': this.flood(FAMILY_TINT[e.family], 0.8); effects.pop(atlas.shock, STAND.x, STAND.y - 55, 0.6, this.calm ? 2.4 : 9, 0.8, FAMILY_TINT[e.family], 1, 0.2); break;
      case 'core': this.cores.drop(e.x, e.y); break;
      case 'boss-start': { const small = state.boss?.mini ?? false; bosses.start(e.boss, e.id, small); this.banner.clear(); break; }
      case 'boss-trait':
        bosses.traits.event(e.trait, e.on, e.x, e.y, this.calm, (state.boss?.trait.count ?? 0) > 0);
        break;
      case 'road': {
        const road = ROADS.find(r => r.id === e.road);
        this.roadTint = road?.hard ? 0xffaa62 : 0x84e5ff;
        this.flood(this.roadTint, 0.52);
        break;
      }
      case 'road-paid':
        effects.pop(atlas.star, STAND.x, STAND.y - 55, 1, this.calm ? 1 : 2.4, 0.55, AMBER, 1, 0.2, this.layers.marks);
        if (!this.calm) effects.jet(STAND.x, STAND.y - 55, 9, 420, 0.55, 5, AMBER, -Math.PI / 2, 2.6);
        break;
      case 'boss-warning': bosses.warning(!!state.boss?.duel); break;
      case 'boss-attack': bosses.struck(e.attack, e.stopped, e.x, e.y, this.steady, e.counter); break;
      case 'boss-second': if (!state.boss?.duel) bosses.half(); break;
      case 'boss-tap': bosses.tap(e, this.calm); break;
      case 'boss-combo': bosses.combo(e.step); break;
      case 'boss-last': if (!state.boss?.duel) bosses.overheat(); break;
      case 'boss-leave': bosses.leave(e.boss, e.x, e.y); this.banner.clear(); this.roadAge = 9; break;
      case 'boss-death': bosses.die(e.x, e.y); this.streak = 1; break;
      case 'fusion': {
        const tint = LIGHT[e.colour] ?? WHITE, { calm } = this;
        this.flood(tint, 1);
        effects.pop(atlas.shock, STAND.x, STAND.y - 55, 0.6, calm ? 2.4 : 11, 0.8, tint, 1, 0.2);
        effects.pop(atlas.glow, STAND.x, STAND.y - 55, 2, calm ? 3 : 7, 0.7, tint, 1, 0.15);
        effects.burst(STAND.x, STAND.y - 55, 40, 900, 0.7, 7, tint);
        break;
      }
      case 'wave-start': {
        const road = state.road && e.wave >= state.road.from && e.wave <= state.road.until
          ? ROADS.find(r => r.id === state.road?.id) : undefined;
        this.roadAge = 0;
        const sector = state.config.revision17 && state.config.endless && e.wave % TUNING.waves === 1 ? district(e.wave) : undefined;
        this.roadName = (sector?.name ?? road?.name ?? '').toUpperCase();
        this.roadTint = road?.hard ? 0xffaa62 : 0x84e5ff;
        if (!state.boss) this.banner.show(e.wave);
        break;
      }
      default:
        break;
    }
  }

  private emitShot(e: GunEvent): void {
    const { robot } = this;
    switch (e.kind) {
      case 'fire':
        this.mainArc = e.weapon === 'arc-coil' && this.finish.owns(e.slot);
        this.partnerArc = e.slot === this.partnerSlot && (e.weapon === 'arc-coil' || e.weapon === 'rail-driver');
        this.fire(e.weapon, this.partner && e.slot === this.partnerSlot ? this.partner : robot);
        break;
      case 'power-fire': this.power.fired(e, robot.muzzle); break;
      case 'arc': {
        // The first segment immediately follows its fire event. Chain jumps keep their own origins.
        const muzzle = this.partnerArc && this.partner ? this.partner.muzzle : robot.muzzle;
        this.partnerArc = false;
        if (e.rail) {
          const tint = LIGHT[e.colour] ?? GREEN;
          // Rail pierces along the sim ray. Only bend its first stretch out of the helper's gun.
          const dx = e.to.x - e.from.x, dy = e.to.y - e.from.y;
          const join = muzzle === robot.muzzle ? 1 : JOIN / Math.hypot(dx, dy);
          if (join < 1) {
            const x = e.from.x + dx * join, y = e.from.y + dy * join;
            this.arcs.add(RAIL, muzzle.x, muzzle.y, x, y, tint);
            this.arcs.add(RAIL, x, y, e.to.x, e.to.y, tint);
          } else this.arcs.add(RAIL, muzzle.x, muzzle.y, e.to.x, e.to.y, tint);
        } else {
          const own = e.from.x === TUNING.gun.x && e.from.y === TUNING.gun.y, from = own ? muzzle : this.turrets.muzzleAt(e.from.x, e.from.y) ?? e.from;
          this.arcs.lightning(e.tick, from.x, from.y, e.to.x, e.to.y, LIGHT[e.colour] ?? WHITE, own || from !== e.from, own && this.mainArc);
          this.mainArc = false;
        }
        break;
      }
    }
  }

  private kick(weapon: string, robot: Robot | PixelRusty | Helper | PixelHelper): void {
    switch (weapon) {
      case 'popgun': robot.shoot(1.5); break;
      case 'lance-laser': case 'scorch-jet': robot.shoot(); break;
      case 'cryo-beam': robot.shoot(0.5); break;
      case 'rail-driver': robot.shoot(2.6); break;
      case 'buzz-blade': robot.shoot(1.6); break;
      case 'arc-coil': robot.shoot(0.6); break;
      case 'gravity-charge': robot.shoot(1.3); break;
      case 'ray-gun': robot.shoot(1.4); break;
      case 'sonic-horn': robot.shoot(2); break;
      case 'shield-pylon': break;
      default: robot.launch(weapon === 'siege-rocket');
    }
  }

  /** Every weapon has its own flash at the muzzle. What leaves the racks gets one in `launched`. */
  private fire(weapon: string, robot: Robot | PixelRusty | Helper | PixelHelper): void {
    if (robot instanceof PixelRusty) return;
    const { effects, atlas } = this, { x, y } = robot.muzzle, back = robot.turn + Math.PI / 2, W = WORLD;
    switch (weapon) {
      case 'popgun':
        effects.pop(atlas.star, x, y, 1.1 * W, 2 * W, 0.09, 0xfff0c0, 1, 0.4, undefined, Math.random() * 3); effects.pop(atlas.glow, x, y, 0.5 * W, 1 * W, 0.13, AMBER, 1, 0.2);
        break;
      case 'cryo-beam': effects.pop(atlas.star, x, y, 0.6 * W, 1.8 * W, 0.2, ICE, 1, 0.2); break;
      case 'rail-driver':
        effects.pop(atlas.flare, x, y, 1.6 * W, 4.2 * W, 0.16, WHITE, 1, 0.3); effects.pop(atlas.glow, x, y, 1.4 * W, 2.8 * W, 0.22, GREEN, 1, 0.2); effects.pop(atlas.shock, x, y, 0.2 * W, W, 0.3, 0xc9ffd8, 1, 0.2);
        effects.jet(x, y, 12, 560 * W, 0.35, 5 * W, GREEN, back, 2.2);
        break;
      case 'buzz-blade': effects.pop(atlas.star, x, y, 1.2 * W, 2.4 * W, 0.1, 0xe6f8ff, 1, 0.3, undefined, Math.random() * 3); effects.pop(atlas.glow, x, y, 0.6 * W, 1.4 * W, 0.16, BLUE, 1, 0.2); break;
      case 'arc-coil': effects.pop(atlas.star, x, y, 1.4 * W, 2.6 * W, 0.12, 0xd6ffe0, 1, 0.3, undefined, Math.random() * 3); effects.pop(atlas.glow, x, y, 0.6 * W, 1.2 * W, 0.16, GREEN, 1, 0.2); break;
      case 'gravity-charge': effects.pop(atlas.ring, x, y, 0.9 * W, 0.12 * W, 0.26, 0xffb45c, 1, 0.4); effects.pop(atlas.glow, x, y, 0.6 * W, 1.3 * W, 0.2, 0x9a5cff, 1, 0.2); break;
      case 'ray-gun': effects.pop(atlas.ring, x, y, 0.1, 0.7 * W, 0.22, 0x7dffc4, 1, 0.3); effects.pop(atlas.glow, x, y, 0.8 * W, 1.7 * W, 0.18, GREEN, 1, 0.2); effects.pop(atlas.star, x, y, W, 2 * W, 0.1, 0xe9fff2, 1, 0.3, undefined, Math.random() * 3); break;
      case 'sonic-horn': effects.pop(atlas.shock, x, y, 0.2, 1.1 * W, 0.28, BLUE, 1, 0.2); effects.pop(atlas.glow, x, y, 0.7 * W, 1.8 * W, 0.2, BLUE, 1, 0.2); break;
      case 'shield-pylon':
        if (robot === this.partner) { robot.shoot(); effects.pop(atlas.shock, x, y, 0.3, 2.4, 0.5, BLUE, 0.7, 0.1); }
        else effects.pop(atlas.shock, STAND.x, STAND.y - 40, 0.3, 2.4, 0.5, BLUE, 0.7, 0.1);
        break;
    }
  }

  private paint(frame: RenderFrame, dt: number, beam: boolean): void {
    const { state } = frame, { layers, atlas, effects, robot } = this, combat = state.phase === 'combat';
    // Animation in the field runs on game time, so a frozen run looks frozen.
    const field = (state.tick + frame.alpha) / 60;
    // Things that happen 4 times as often must also be over sooner.
    const quick = dt * (this.pace < 1.5 ? 1 : this.pace < 3 ? 1.3 : 1.7), { calm } = this;

    // Ease sustained light and patches so a volley cannot resize them in one frame.
    this.strength += (effects.strength - this.strength) * Math.min(1, dt * 10);
    const warning = state.boss?.attack;
    layers.trails.strength = layers.fx.strength = settings.effects * (0.4 + 0.6 * this.strength) * (warning ? 0.62 : 1);
    this.fight = state.boss !== null;
    this.threaten(state.wave, dt);
    this.glow(dt);
    if (combat && robot instanceof PixelRusty) robot.light(layers);
    this.skills.draw(state.skill, this.clock, dt);
    this.scars.draw(calm ? 0 : this.clock, dt);
    this.ground.draw(state.ground, field, this.strength);
    this.wallLine(state.hp / (state.maxHp || 1), dt);
    if (combat) this.finish.aura(layers.under, STAND.x, STAND.y - 55, robot.muzzle.x, robot.muzzle.y, layers.fx.strength);
    if (combat) this.aim.draw(state.aim, robot.muzzle, this.enemies.locked, !state.aim.auto || state.tick < state.aim.handUntil, state.weapons.some((w) => w.end), calm ? 0 : this.clock, dt);
    const boss = this.bosses.idOf(state);
    // Write first on the body layer so no number can cover a machine.
    // A normal blend preserves the gold edges even against a white beam core.
    if (combat && !warning && !frame.paused) {
      this.finish.flash(robot.muzzle.x, robot.muzzle.y, robot.turn, beam ? 0 : this.clock - this.firedAt);
      drawMuzzle(layers.bodies, atlas, state.config, robot.muzzle.x, robot.muzzle.y, robot.turn,
        beam ? 0 : this.clock - this.firedAt, this.clock, calm || settings.effects < 0.5, this.arcs.tracerHead, layers.fx.strength);
    }
    // Keep totals on a real-time clock, even when four ticks arrive per frame.
    if (warning) this.numbers.clear();
    else this.numbers.draw(dt, frame.speed, effects.quiet || this.strength < 0.5);
    // The boss is drawn from the last place its picture had, then its escort in front of it.
    this.bosses.draw(state, this.enemies, field, dt, this.steady);
    // Gear and cards change these numbers only between waves.
    const numbers = state.cards.length * 8 + state.weapons.reduce((n, w) => n + w.rank, 0);
    if (numbers !== this.counted) {
      this.counted = numbers;
      this.shots.sizeFrom(state);
      this.beams.sizeFrom(state);
      this.arcs.sizeFrom(state);
      if (this.partner) this.partnerBeams.sizeFrom(state);
    }
    this.enemies.draw(state.enemies, frame.alpha, field, quick, calm ? 0.08 : effects.quiet ? 0.14 : 0.25, boss, calm, frame.speed === 4);
    // A restored run opens paused with shots already in flight.
    const launch = frame.paused ? undefined : this.partner?.muzzle;
    const shots = robot instanceof PixelRusty ? robot.launches.shots(state.projectiles) : state.projectiles;
    this.shots.draw(shots, frame.alpha, quick, this.launched, shots === state.projectiles ? robot.muzzle : undefined, this.partnerSlot, launch, state.weapons[this.partnerSlot]?.weapon, dt);
    if (combat) {
      this.beams.quiet = !!warning;
      this.beams.draw(state.weapons, this.enemies, robot.muzzle, this.clock, dt, this.partnerSlot);
      if (this.partner) this.partnerBeams.draw(state.weapons, this.enemies, this.partner.muzzle, this.clock, dt, this.partnerSlot, true);
    } else this.beams.heat = this.partnerBeams.heat = 0;
    this.turrets.draw(state.turrets, state.config, this.enemies, state.phase, this.clock, quick);
    // While Rusty cheers over a small boss, the wave around him is only holding its breath.
    if (combat || frame.cheer) {
      const power = robot instanceof PixelRusty ? robot.launches.power(state.power) : state.power;
      this.power.draw(power, state.threats, robot.muzzle, robot instanceof PixelRusty && robot.stepped ? RAISED : HEART, frame.alpha, field, quick);
      this.boost.draw(state.boost, this.clock, dt, calm, !!state.boss);
    }
    this.finish.drawHits(dt);
    this.marvels.draw(state.marvels, frame.alpha, this.clock, calm, effects.quiet);
    this.arcs.draw(quick, effects.quiet, frame.speed === 4, dt);
    this.barrier.draw(state.barrier, state.skill?.id === 'bulwark' && state.skill.active > 0, this.clock, dt);
    this.cores.draw(this.clock, dt);
    if (!this.bosses.ending) this.aftermath(state.phase, dt);
    this.daylight.draw(dt, calm, !!warning);
    effects.draw(quick, dt);
    // The banner waits behind a card choice, so it is not missed.
    if (combat) {
      this.banner.draw(quick);
      if (this.roadAge < 1.5 && this.roadName && !state.boss) {
        const a = Math.min(1, this.roadAge / 0.16, (1.5 - this.roadAge) / 0.35);
        this.words.write(layers.marks, this.roadName, 270, 347, 1.1, this.roadTint, a, true, 2);
      }
      this.roadAge += quick;
    }

    if (state.phase !== 'draft') robot.mounts.carry(state.weapons, 1, this.partnerSlot, this.calm);
    if (!(robot instanceof PixelRusty)) robot.draw(this.clock, dt, angleTo(state.aim.x, state.aim.y), this.beams.heat, state.phase);

    const mid = (FIELD_H - extent.sky) / 2, tall = FIELD_H + extent.sky, rim = (tint: number, alpha: number) => layers.screen.sprite(atlas.edge, FIELD_W / 2, mid, (FIELD_W + 30) / atlas.edge.w, (tall + 30) / atlas.edge.h, 0, tint, alpha);
    if (this.alarm > 0) {
      if (!calm) rim(0xff2a1c, this.alarm * this.alarm * 0.75);
      this.alarm = Math.max(0, this.alarm - dt * 1.6);
    }
    if (this.wash > 0) {
      if (!calm) rim(this.washTint, this.wash * .28 * settings.effects);
      this.wash = Math.max(0, this.wash - dt * 2.5);
    }
  }

  /** The sky darkens over a run: another colour after wave 5 and again after wave 10, with fires behind the roofs. */
  private threaten(wave: number, dt: number): void {
    if (this.place) { this.dusk(this.place, dt); return; }
    const goal = clamp((wave - 1) / 5, 0, 2.8), { ground, under } = this.layers, { solid, soft } = this.atlas, [first, second] = LOOKS[this.worn.look as LookName].threats;
    this.threat = this.lastTick < 60 ? goal : this.threat + (goal - this.threat) * Math.min(1, dt * 0.7);
    const mid = (FIELD_H - extent.sky) / 2, tall = FIELD_H + extent.sky, a = clamp(this.threat - 0.6, 0, 1), b = clamp(this.threat - 1.6, 0, 1);
    if (a > 0) ground.sprite(solid, FIELD_W / 2, mid, (FIELD_W + 60) / 8, (tall + 60) / 8, 0, first, 0.26 * a * (1 - b * 0.6));
    if (b > 0) ground.sprite(solid, FIELD_W / 2, mid, (FIELD_W + 60) / 8, (tall + 60) / 8, 0, second, 0.36 * b);
    if (a > 0) under.line(soft, -20, 880, FIELD_W + 20, 880, 150 + 130 * b, 150 + 130 * b, 0xff6a30, (0.12 + 0.16 * b) * a, (0.12 + 0.16 * b) * a);
  }

  /** A bright sky is dimmed behind the fight, and every sky a little more while a boss is here. The platform keeps its light. */
  private dusk(place: World, dt: number): void {
    this.gloom += ((this.fight ? 0.2 : 0) - this.gloom) * Math.min(1, dt * 0.9);
    const { ground } = this.layers, { solid } = this.atlas, a = Math.min(0.6, place.dim + this.gloom), top = -extent.sky - 20, mid = FIELD_W / 2;
    if (a < 0.01) return;
    ground.line(solid, mid, top, mid, 560, FIELD_W + 40, FIELD_W + 40, 0x060c18, a, a);
    ground.line(solid, mid, 560, mid, 800, FIELD_W + 40, FIELD_W + 40, 0x060c18, a, 0);
  }

  /** The city answers a streak of kills: its windows light up and a warm glow climbs from the streets. */
  private glow(dt: number): void {
    this.streak = Math.max(0, this.streak - this.streak * dt * 0.9 - dt * 0.02);
    const s = this.streak, a = clamp((s - 0.12) / 0.75, 0, 1), { under } = this.layers, { soft, glow } = this.atlas;
    this.effects.wild = a;
    if (this.place || !this.windows) return;
    this.windows.setVisible(a > 0.01);
    if (a <= 0.01) return;
    const beat = 0.88 + 0.12 * Math.sin(this.clock * 9), tint = a > 0.8 ? 0xffd98a : AMBER;
    this.windows.setAlpha(a * beat).setTint(tint);
    under.line(soft, -20, 900, FIELD_W + 20, 900, 120 + 200 * a, 120 + 200 * a, 0xff8a3a, 0.42 * a * beat, 0.42 * a * beat);
    if (a > 0.45) for (let i = 0; i < 5; i++) under.sprite(glow, 54 + i * 108, 900, 1.5, 1.2 + (a - 0.45) * 5 * (0.7 + 0.3 * Math.sin(this.clock * 6 + i * 2)), 0, 0xffa04a, (a - 0.45) * 1.1);
  }

  /** The line enemies must not cross. It reddens as the base weakens and flares when it is hit. */
  private wallLine(health: number, dt: number): void {
    // A beaten base has no power left.
    if (health <= 0) return;
    const { under } = this.layers, { soft } = this.atlas, y = TUNING.baseLine, weak = health < 0.3;
    const tint = weak ? RED : health < 0.6 ? AMBER : 0x55d0d8;
    const glow = 0.3 + (weak ? 0.2 + 0.2 * Math.sin(this.clock * 7) : 0) + this.wall * 0.7;
    // On a painted platform it stays a thin quiet light behind him, and speaks up when the city is hit.
    const calm = this.place ? 0.55 : 1, line = this.wall > 0.3 ? 0xffd0c4 : tint, a = Math.min(1, (0.4 + glow) * calm + this.wall);
    under.line(soft, -20, y, FIELD_W + 20, y, (22 + this.wall * 40) * WORLD, (22 + this.wall * 40) * WORLD, this.wall > 0.3 ? RED : tint, glow * calm, glow * calm);
    under.line(soft, -20, y, FIELD_W + 20, y, 3 * WORLD, 3 * WORLD, line, a, a);
    if (this.place) this.stage();
    this.wall = Math.max(0, this.wall - dt * 3.2);
  }

  /** What stands on the platform touches it: a pool of light, and a hard shadow away from the main light of this world. */
  private stage(): void {
    const { place, robot, layers: { ground, under } } = this;
    if (!place || !(robot instanceof PixelRusty)) return;
    under.sprite(this.atlas.glow, STAND.x, STAND.y - 4, 2.1, 0.62, 0, place.light, this.calm ? 0.14 : 0.2);
    floorShadow(ground, this.atlas, STAND.x, STAND.y, 46, 0x05070f, 0.55, -(place.from[0] ?? 0));
  }

  private aftermath(phase: Phase, dt: number): void {
    if (phase !== 'won' || this.calm) { this.next = 0.25; return; }
    this.next -= dt;
    if (this.next > 0) return;
    this.next = 0.42;
    this.streak = 1;
    this.effects.firework(70 + Math.random() * 400, 120 + Math.random() * 380, FIREWORKS[Math.floor(Math.random() * FIREWORKS.length)]!);
  }

  private readonly launched = (x: number, y: number, kind: number, partner = false): void => {
    if (kind === BOLT) { this.enemies.fired(x, y); this.effects.pop(this.atlas.glow, x, y, 1.6, 0.4, 0.25, 0xff5a2a, 1, 0.2); return; }
    // Only what leaves the robot. Small missiles are born in the sky. A slug's flash comes with its shot.
    const hand = !partner && this.robot instanceof PixelRusty && Math.abs(x - this.robot.muzzle.x) < 0.01 && Math.abs(y - this.robot.muzzle.y) < 0.01;
    if (hand || (!partner && y < TUNING.gun.y - 40) || kind === SLUG || kind === BLADE || kind === BOULDER || kind === RING || kind === WAVE) return;
    const turret = partner ? null : this.turrets.muzzleAt(x, y);
    if (turret) { x = turret.x; y = turret.y; }
    if (!partner && !turret && this.robot instanceof PixelRusty && (swarm(kind) || kind === ROCKET)) return;
    if (!turret && swarm(kind)) {
      const mouth = partner && this.partner ? this.partner.muzzle : Math.abs(x - TUNING.gun.x) < 40 ? this.robot.muzzle : TUNING.racks[0]!;
      x = mouth.x + this.barrel * 9; y = mouth.y;
      this.barrel *= -1;
      if (!this.calm) this.effects.pop(this.atlas.star, x, y, 1.1, 0.28, 0.12, 0xffe399, settings.effects, 0.15, this.layers.marks, 0.35);
    }
    if (kind === CHARGE) this.effects.pop(this.atlas.glow, x, y, 0.3, 0.7, 0.2, BLUE, 1, 0.2);
    else this.effects.launch(x, y, kind === ROCKET || kind === QUEEN, kind === ROCKET ? RED : GREEN);
    if (kind === DRONE) this.effects.burst(x, y, 2, 130, 0.2, 2.2, GREEN);
  };
}
