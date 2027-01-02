import type { Command } from './commands';
import type { SimEvent } from './events';
import type { CardEffect, FamilyId, StatId, Visitor } from './content';
import type { GunBuild, BossId, CardId, EnemyId, EntityId, FusionColour, ItemTier, PlanId, RoadId, RobotId, SkillId, Speed, StageId, Tick, TurretId, WeaponId } from './ids';

export interface RunConfig {
  /** Shared Chapter 1 duels and starter-specific wave pacing. */
  readonly revision30?: boolean;
  /** Starter valve calibration and first chapter pacing for newly started games. */
  readonly revision29?: boolean;
  /** Damage-driven Jaw Slam in new stage-one campaign runs only. */
  readonly revision28?: boolean;
  /** The balance of the seven builds from December 28. A stored battle keeps the older one. */
  readonly revision27?: boolean;
  /** The extra shots of the gear unlock with the level of the weapon in the run. */
  readonly revision26?: boolean;
  /** Every wave brings a growing crowd of light machines. */
  readonly revision25?: boolean;
  /** One pick is one step of its family, however often the card counts. Absent from tests of the older rule. */
  readonly revision24?: boolean;
  /** Pair evolutions, turret affinities and the clean mini-boss offer. */
  readonly revision23?: boolean;
  /** Stage 24 and density limits apply only to runs started after the update. */
  readonly revision21?: boolean;
  readonly armourAegis?: 8 | 9;
  /** New gun patterns, draft variety and mastery. Absent from older replays. */
  readonly revision20?: boolean;
  /** Mobile campaign balance, Quick cycle and Endless choices. Omitted by prior replays. */
  readonly mobileRevision?: boolean;
  readonly seed: number;
  readonly stage: StageId;
  /** Waves never end. A boss comes every 15th. */
  readonly endless: boolean;
  /** Older replays keep their constant growth rate. */
  readonly smoothEndless?: boolean;
  /** New runs only. Stored battles replay with the curve they started on. */
  readonly endlessPressure?: boolean;
  /** Absent on old replays, where the original gesture commands must still work. */
  readonly tapOnly?: boolean;
  /** Touch chooses a weak point. Rusty tracks and charges it with his aim. */
  readonly weakPoints?: boolean;
  /** Freeze the old pattern and Endless rules for existing saved battles. */
  readonly revision17?: boolean;
  readonly revision18?: boolean;
  readonly robot: RobotId;
  /** Tier of the weapon he wears, 0 for the popgun. Sets the skill and its upgrades. */
  /** Primary, alternate, or the crafted combination. */
  readonly gunBuild?: GunBuild;
  readonly gunTier: ItemTier | 0;
  /** Owned barrel finish while a higher-tier gun is sleeping. Visual only. */
  readonly barrelTier?: ItemTier;
  /** The first is the main gun: in hand from the start, and it fires where the player aims. The others find their own targets. */
  readonly loadout: readonly WeaponId[];
  /** Weapons that fire from the first wave besides the main gun: what he wears, and his partner. Others of the loadout need a card. */
  readonly ready?: readonly { readonly weapon: WeaponId; readonly rank: number }[];
  /** Everything permanent: levels, items, sets, trophies. The sim does not know where they came from. */
  readonly effects: readonly CardEffect[];
  /** Cards the run starts with. */
  readonly start?: readonly CardId[];
  /** 0 to 10. */
  readonly ascension: number;
  /** After the first wave the player picks a plan, and other guests come at other waves in every run. Off in the very first runs. */
  readonly plans?: boolean;
  /** The build the player wants to try. It is always among those offered after the first wave. */
  readonly wish?: FamilyId;
  /** Share of its health that the boss of this stage has lost for good in earlier tries. */
  readonly bossScar?: number;
  /** Guns on the wall. Pads 0 and 1 stand left of the robot, 2 and 3 right of it. */
  readonly turrets: readonly { readonly turret: TurretId; readonly level: number; readonly pad: number }[];
}

/** `bounce` is a shot that jumped off a machine and flies to the next one. `queen` is the big last missile of a swarm. `slug` flies straight along the aim. `bolt` is an enemy shot that falls to the base. `drone` circles and hunts. `charge` pulls enemies in where it bursts. `blade` flies out along the aim, turns round and comes back. */
export const PROJECTILE_KINDS = ['missile', 'mini-missile', 'rocket', 'charge', 'drone', 'bolt', 'slug', 'blade', 'boulder', 'bounce', 'queen', 'ring', 'wave'] as const;
export type ProjectileKind = (typeof PROJECTILE_KINDS)[number];

/** Something a Legendary power has put on the field. `size` is its reach, `left` the ticks it still has, `n` how many blades, beams or wagons. (`dx`, `dy`) points along its first arm, or the way it flies. */
export const MARVELS = ['geyser', 'star', 'bird', 'carousel', 'portal', 'finale', 'orb', 'mirror', 'palace', 'train', 'crown', 'dance'] as const;
export interface Marvel {
  readonly id: number; readonly kind: (typeof MARVELS)[number]; readonly x: number; readonly y: number; readonly dx: number; readonly dy: number;
  readonly size: number; readonly n: number; readonly age: number; readonly left: number;
}

/** Pooled entities as parallel arrays. Slots 0..count-1 are alive. A dead slot is filled by the last one. */
export interface Pool {
  count: number;
  readonly capacity: number;
  readonly id: Uint32Array;
  /** Index into the content list for this pool. */
  readonly kind: Uint16Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Position one tick ago. Interpolate only when the id is unchanged. */
  readonly prevX: Float64Array;
  readonly prevY: Float64Array;
}

export interface EnemyPool extends Pool {
  readonly hp: Float64Array;
  readonly maxHp: Float64Array;
  readonly shield: Float64Array;
  /** Speed multiplier now, 1 is normal. */
  readonly slow: Float64Array;
  /** Sideways speed in units a tick, for enemies that fall at a slant. 0 for the rest. */
  readonly vx: Float64Array;
  /** What a machine counts for itself, such as the ticks since a Blinker's last jump. 1 once a Sandbag has dropped its ballast, a Brake Star has opened its sail or a Jumper Plug has used its wire, and on the shadow of an Echo. A Pip counts its hops, and half of one while it is on its way. How many shells a Nest Egg has lost, how often a Rag Picker has eaten, and the ticks a Drummer, a Shutter or a Soap Blower has been there. Ticks left on the way up for a Spring Box and for a dart from a Pinwheel, and -1 on a Spring Box that has jumped. A dart with -1 is a piece of a meteor, which only its picture shows. */
  readonly timer: Float64Array;
  /** 1 while Locked: inside the narrow cone the gun points along. */
  readonly lit: Uint8Array;
  readonly elite: Uint8Array;
  /** The machine a Jumper Plug is wired to, or the next one of Triplets on their wire, or the link in front in a Crawler: its head has none. 0 for none. */
  readonly link: Uint32Array;
  /** The Soap Blower whose bubble is around it, 0 without a bubble. */
  readonly wrap: Uint32Array;
  /** 1 while a Drummer makes it fall faster. */
  readonly drummed: Uint8Array;
}

/** `kind` is an index into PROJECTILE_KINDS. */
export interface ProjectilePool extends Pool {
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  /** Enemy id it hunts, 0 for none. */
  readonly target: Uint32Array;
  readonly damage: Float64Array;
  /** How far a ring or a sound wave reaches to each side now, 0 while it waits its turn. The width of a rock or a saw that a power has changed. 0 for everything else. */
  readonly size?: Float64Array;
}

/** Patches on the field, for drawing. */
export const GROUND_KINDS = ['fire', 'frost', 'pull', 'mine'] as const;
export interface GroundPool {
  count: number;
  readonly capacity: number;
  /** Index into GROUND_KINDS. */
  readonly kind: Uint16Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly radius: Float64Array;
  /** Ticks left. */
  readonly remaining: Uint16Array;
}

export interface SkillState {
  readonly id: SkillId;
  /** Ticks until it can be used. 0 is ready. */
  cooldown: number;
  cooldownMax: number;
  /** Ticks left of an effect that lasts, 0 for none. */
  active: number;
  /** Uses stored. From level 17 it can hold 2. It can be used while this is above 0. */
  uses: number;
  usesMax: number;
}

export interface TurretState {
  /** Family skill multiplier, never applied to the player's permanent items. */
  link?: number;
  readonly turret: TurretId;
  readonly pad: number;
  readonly level: number;
  /** The joint it turns on. Shots appear at the muzzle. */
  readonly x: number;
  readonly y: number;
  cooldown: number;
  cooldownMax: number;
  /** Where it points now, on the field. The renderer turns its head there. */
  aimX: number;
  aimY: number;
  /** Enemies it is hitting now, for lines of lightning or light. */
  targets: EntityId[];
}

/** From Shield Pylon and Bulwark. It takes hits before the base does. */
export interface BarrierState { hp: number; maxHp: number }

/** What a finger does with a mark. `tap`: tap it. `slide`: follow a line. `hold`: keep the finger on it. `order`: circles with numbers, the first unfinished one of the attack comes next. The gun fills all of them by itself, only slower. */
export const GESTURES = ['tap', 'slide', 'hold', 'order'] as const;
export type Gesture = (typeof GESTURES)[number];

export interface BossState {
  /** Stage-one Jaw Slam. Raw damage resets as each armoured section takes the strain. */
  duel?: { round: number; raw: number; dive: number; rest: number; tapped: boolean };
  readonly boss: BossId;
  /** Its entity in the enemy pool. */
  readonly id: EntityId;
  second: boolean;
  /** Below a fifth of its health: it overheats, rests less and its marks wander. Never on a small boss. */
  last: boolean;
  /** Its last moves have begun, below a quarter of its health. Only a boss with a `finale`. */
  finale?: boolean;
  /** Taps in a row that hit something. `left` counts down, and at 0 the row is over. `best` is the longest of this fight. */
  readonly combo: { count: number; left: number; best: number };
  /** Weak spots that show while it is stunned. A tap breaks one. Absolute field positions now. */
  readonly spots: { readonly id: number; x: number; y: number; readonly radius: number; left: number; readonly total: number }[];
  /** Ticks left in which it takes extra damage, after a stopped attack. */
  stunned: number;
  attack: {
    readonly id: string;
    /** Ticks since the warning began, up to `warnTicks`. */
    tick: number;
    readonly warnTicks: number;
    /** Absolute field positions now. `lit` counts up to `need`. */
    /** Selected weak point, -1 for free aim. Absent in older runs. */
    focus?: number;
    readonly tap?: { repaired?: boolean; x: number; y: number; radius: number; need: number; lit: number; open: boolean; gesture: 'tap'; path: null };
    readonly marks: { x: number; y: number; readonly radius: number; readonly need: number; lit: number; /** False while it cannot be filled. */ open: boolean; readonly gesture: Gesture; /** The line of a `slide`, from its start to its end, in absolute field positions now. The finger has to be near the point that `lit / need` has reached. */ readonly path: { x: number; y: number }[] | null }[];
    readonly rule: 'all' | 'mirror' | 'part' | 'true-one';
    /** Which mark is the real one, for `true-one`. The renderer shows it twice at the start. */
    readonly real: number;
  } | null;
  /** The last boss only: ticks until it next hits the wall itself, and how hard on this stage, before any barrier. Stands still while the boss is stunned. Null before it has landed. */
  fury?: { in: number; hit: number } | null;
  /** What its traits are doing now, for the picture. All zero without the trait. */
  readonly trait: {
    /** 1 while its shell is shut. */
    shut: number;
    /** How far it has sunk, 0 to 1. */
    sunk: number;
    /** The countdown, 0 to 1, and how much of the damage that stops it is done. */
    count: number; stopped: number;
    /** Pairs of burners that are out. */
    out: number;
    /** What it has learned to take. */
    learned: WeaponId | null;
    /** Tick of the last blink, or -1. */
    blinked: Tick;
  };
  /** Smaller, with one attack. The wave does not wait for it. */
  readonly mini: boolean;
}

export interface WeaponState {
  readonly weapon: WeaponId;
  rank: number;
  /** Ticks until the next shot. Beams do not use it. */
  cooldown: number;
  /** Enemies this weapon is hitting now. Beam weapons draw one line to each. */
  targets: EntityId[];
  /** Lance Laser: how far the damage has ramped up, 0 to 1. */
  ramp: number;
  /** Where the aimed beam of the main gun ends now, even when it hits nothing. Null for every other weapon. */
  end: { x: number; y: number } | null;
}

/** Rusty's ball bursts on the first thing it meets, the rocket bursts wide, the beam goes through everything, the disc flies out and back. */
export const POWER_KINDS = ['ball', 'rocket', 'beam', 'disc'] as const;
export type PowerKind = (typeof POWER_KINDS)[number];

export interface PowerFlight {
  readonly id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  readonly radius: number;
  readonly damage: number;
  readonly perfect: boolean;
  /** Ticks in the air. A disc turns round at `turnAt`. */
  age: number;
  back: boolean;
  /** Enemies this pass has already cut. */
  readonly cut: EntityId[];
}

/** The big shot. The robot picks its target and fires it by itself. Every third one is golden. */
export interface PowerState {
  readonly kind: PowerKind;
  /** 0 to 1. It fills by itself and can be fired at 1. */
  charge: number;
  /** Fired so far in this run. */
  shots: number;
  /** Ticks into the short wind-up before it leaves, 0 while it waits. */
  windup: number;
  /** Where it is about to go, during the wind-up. */
  to: { x: number; y: number } | null;
  /** Ticks at full charge without a target worth it. */
  waited: number;
  /** Ticks left of faster weapons after a golden shot, from a card. */
  rush: number;
  flights: PowerFlight[];
}

/** Things no weapon can hit. Only a Power Shot or the skill stops them. A bomb falls on the city, a courier carries coins across the sky, a beacon halves the damage every other machine takes. */
export const THREAT_KINDS = ['bomb', 'courier', 'beacon'] as const;
export type ThreatKind = (typeof THREAT_KINDS)[number];
export interface ThreatState {
  readonly id: number;
  readonly kind: ThreatKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  readonly vx: number;
  readonly vy: number;
  age: number;
}

/** Actual firing direction, including hand assistance or Auto-aim. */
export interface AimState {
  /** The point it is turned to. Only the direction from TUNING.gun matters. */
  x: number;
  y: number;
  /** Player-selected speed for hand assistance. Defaults to x1 when omitted. */
  speed?: Speed;
  /** Auto-aim tracks the most urgent threat. An aim by hand wins for a moment. */
  auto: boolean;
  /** Tick until which the player's own aim wins over Auto-aim. */
  handUntil: Tick;
}

/** A capsule that a shot down courier or an elite leaves behind. Rusty catches it by himself. */
export const BOOST_IDS = ['overdrive', 'ricochet', 'freeze', 'rain'] as const;
export type BoostId = (typeof BOOST_IDS)[number];
export interface BoostState {
  readonly boost: BoostId;
  /** Where the capsule was let go. It flies from there to Rusty while `wait` runs down from `flight`. */
  readonly x: number;
  readonly y: number;
  readonly flight: number;
  wait: number;
  /** Ticks of the effect left, from `total`. */
  left: number;
  readonly total: number;
}

export interface DraftState {
  readonly level: number;
  /** Who waits, or null for an ordinary choice of cards. */
  readonly visitor: Visitor | null;
  offers: readonly CardId[];
  /** How many cards the one that is picked counts as. */
  readonly worth: number;
}

export type Phase = 'combat' | 'draft' | 'won' | 'lost';

export interface SimState {
  /** A mini-boss must die before city HP drops. Offer once, between waves only. */
  market?: 'watching' | 'earned' | 'open' | 'done';
  readonly config: RunConfig;
  tick: Tick;
  phase: Phase;
  wave: number;
  hp: number;
  maxHp: number;
  light: number;
  lightNeeded: number;
  level: number;
  /** Cards earned and not taken yet. One choice takes several at once, and the card then counts that many times. */
  picksOwed: number;
  /** Earned cards that became plain damage when the last boss came. */
  spared: number;
  rerollsLeft: number;
  bansLeft: number;
  /** Colour mixes in effect. */
  fusions: FusionColour[];
  kills: number;
  /** Ticks into the current wave. */
  waveTick: number;
  aim: AimState;
  weapons: WeaponState[];
  cards: CardId[];
  /** Steps in each family, one for every pick. Missing under the older rule, where every copy was a step. */
  steps?: Record<FamilyId, number>;
  /** What was picked, once for every pick. Goes with `steps`. */
  picked?: CardId[];
  /** Stat changes from Endless trades and bundle bonuses outside the card list. */
  endlessBonuses?: Partial<Record<StatId, number>>;
  /** What this run is about, once chosen. */
  plan: PlanId | null;
  /** Who waits after which wave, 1 to 14. Known from the start. In Endless it repeats, except for the planner. */
  readonly stops: Readonly<Partial<Record<number, Visitor>>>;
  /** The road taken, up to and including wave `until`. */
  road: { readonly id: RoadId; readonly from: number; readonly until: number } | null;
  /** Roads finished and paid, in order. Their bonuses count for the rest of the run. */
  roadsPaid: RoadId[];
  /** Set only while phase is 'draft'. */
  draft: DraftState | null;
  /** Null for the starter robot, which has none. */
  skill: SkillState | null;
  /** Null until something raises one. */
  barrier: BarrierState | null;
  /** What Legendary powers have put on the field. Missing without them. */
  marvels?: readonly Marvel[];
  boss: BossState | null;
  turrets: TurretState[];
  power: PowerState;
  threats: ThreatState[];
  /** The power-up in effect or on its way, one at a time. */
  boost: BoostState | null;
  /** Coins found so far in this run. */
  coins: number;
  /** Elites drop a core. The next card choice then holds only rare cards or better. */
  cores: number;
  readonly enemies: EnemyPool;
  readonly projectiles: ProjectilePool;
  readonly ground: GroundPool;
}

/** What can hurt the city: a machine that lands, a shot of a Bomber, a bomb, a boss attack. */
export type HurtBy = EnemyId | 'bolt' | 'bomb' | 'boss';

export interface RunResult {
  /** The player collected an Endless run from pause. No campaign victory. */
  readonly cashedOut?: boolean;
  /** A between-wave draft belongs to the wave just cleared. */
  readonly cashOutWave?: number;
  readonly won: boolean;
  readonly wavesCleared: number;
  readonly ticks: Tick;
  readonly level: number;
  readonly kills: number;
  readonly config: RunConfig;
  readonly fusions: readonly FusionColour[];
  readonly cards: readonly CardId[];
  readonly steps?: Readonly<Record<FamilyId, number>>;
  readonly elites: number;
  readonly bosses: readonly BossId[];
  /** Share of its full health that the boss of the last wave had left: 0 when it fell, null or missing when the city never saw it, and in Endless. */
  readonly bossLeft?: number | null;
  /** Coins found during the run: from elites, bosses and the dealer. */
  readonly coins: number;
  /** Boss attacks stopped by aiming. */
  readonly blocked: number;
  readonly hp: number;
  readonly maxHp: number;
  /** Health the city lost, by what took it. */
  readonly hurtBy?: { readonly [K in HurtBy]?: number };
  /** Sealed bombs shot down, and those that reached the city. */
  readonly bombs: { readonly popped: number; readonly landed: number };
  /** Power Shots let go in the gold. */
  readonly perfects: number;
  /** Dealt by Power Shots, bombs shot down and the place the skill landed. */
  readonly powerDamage: number;
  readonly damageByWeapon: Readonly<Partial<Record<WeaponId, number>>>;
  readonly damageByTurret: Readonly<Partial<Record<TurretId, number>>>;
}

export interface Sim {
  /** Borrowed: read it between steps, never write to it or keep it. */
  readonly state: Readonly<SimState>;
  /** Queue a command. One stamped with a past tick is an error. */
  send(command: Command): void;
  /**
   * Advance exactly one tick. In 'draft' only draft commands apply and the tick does not move,
   * so a draft that opens at a wave's end in the middle of an x4 batch freezes the run at once.
   * The aim is kept through a draft.
   */
  step(): void;
  /** Events since the last drain, oldest first. Drain after every step so x4 loses none. */
  drainEvents(into: SimEvent[]): void;
  /** Hash of the whole state, including the random generator. Replays must match on every engine. */
  hash(): number;
  readonly blocked?: number;
  result(cashOut?: boolean): RunResult | null;
}

export type CreateSim = (config: RunConfig) => Sim;
