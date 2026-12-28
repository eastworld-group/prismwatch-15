import type { BossId, CardId, Colour, EnemyId, FusionColour, GunBuild, ItemKind, ItemSlot, ItemTier, PlanId, RoadId, RobotId, SetId, SkillId, StageId, TurretId, WeaponId } from './ids';
import type { Gesture } from './sim';

export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';
export type Shape = 'triangle' | 'square' | 'circle';
export const COLOUR_SHAPE: Readonly<Record<Colour, Shape>> = { red: 'triangle', green: 'square', blue: 'circle' };

export interface WeaponDef {
  readonly id: WeaponId;
  readonly name: string;
  readonly colour: Colour;
  readonly job: string;
  readonly role: 'damage' | 'control' | 'defence';
  readonly range: number;
  /** Four entries, one per rank. Ranks 2 and 4 name a new behaviour. */
  readonly ranks: readonly { readonly stats: Readonly<Record<string, number>>; readonly text: string; readonly behaviour?: string }[];
}

export interface EnemyDef {
  readonly id: EnemyId;
  readonly name: string;
  /** Cost in wave budget points. HP follows from it. */
  readonly points: number;
  readonly speed: number;
  readonly radius: number;
  readonly armour: number;
  readonly shieldShare: number;
  readonly contactDamage: number;
  readonly question: string;
}

/** Multipliers start at 1 and add up: two +15% cards make 1.3. */
export const STATS = ['damage', 'damage-red', 'damage-green', 'damage-blue', 'fire-rate', 'lock-bonus', 'lock-width', 'energy', 'splash-radius', 'slow-time', 'skill-rate', 'boss-damage', 'turret-power', 'power-damage', 'power-rate', 'power-size'] as const;
export type StatId = (typeof STATS)[number];

/** Whole amounts that start at 0 and add up. `repair` is health per wave, `offers` is extra cards per choice. */
export const FLATS = ['base-hp', 'repair', 'start-picks', 'rerolls', 'bans', 'offers'] as const;
export type FlatId = (typeof FLATS)[number];

/** Behaviour cards. Each name is a rule in src/sim/combat, and its numbers come from the card. */
export const HOOKS = ['extra-missiles', 'cluster-warheads', 'laser-split', 'tenth-shot', 'repulse', 'shatter', 'lock-blast', 'execute', 'last-stand', 'free-missile', 'armour-break', 'repair',
  // Phase 3
  'lock-echo', 'reserve-rack', 'conductive', 'emergency-weld', 'spare-heart', 'counterweight', 'pressure-valve', 'salvage', 'blackout', 'undertow', 'ice-shards', 'thermal-debt', 'deep-crater', 'hot-swap', 'hunter', 'opening-salvo',
  // Only on Power Shots and bombs
  'power-fan', 'power-freeze', 'power-burn', 'power-pull', 'power-echo', 'power-rush', 'power-chain', 'bomb-wide', 'bomb-heal',
  // Any weapon can carry these.
  'burn-rounds', 'ice-rounds', 'shock-rounds', 'blast-rounds', 'kindling', 'fire-line', 'escort',
  // What a family unlocks.
  'wildfire', 'frost', 'thunder', 'airstrike', 'wingmen', 'ambush', 'guard',
  // Shots that bounce from machine to machine.
  'ricochet', 'pinball',
  // Only on armour of the seventh set.
  'low-gravity',
  // The powers of Legendary weapons, one each, in the order of the rack.
  'legend-geyser', 'legend-split', 'legend-star', 'legend-bird', 'legend-carousel', 'legend-vanish', 'legend-finale', 'legend-orb',
  'legend-mirror', 'legend-palace', 'legend-dipper', 'legend-train', 'legend-crown', 'legend-dance',
  // Worn gear and full sets share one hook, keyed by effect.
  'quirk'] as const;
export type HookId = (typeof HOOKS)[number];

export interface DealEffect { readonly kind: 'deal'; readonly heal?: number; readonly hurt?: number; readonly max?: number; readonly coins?: number; readonly picks?: number; readonly rare?: number }
export type CardEffect =
  | { readonly kind: 'build'; readonly weapon: WeaponId }
  | { readonly kind: 'rank'; readonly weapon: WeaponId }
  | { readonly kind: 'fusion'; readonly colour: FusionColour }
  | { readonly kind: 'stat'; readonly stat: StatId; readonly amount: number }
  | { readonly kind: 'behaviour'; readonly hook: HookId; readonly params: Readonly<Record<string, number>> }
  | { readonly kind: 'flat'; readonly flat: FlatId; readonly amount: number }
  /**
   * Changes the numbers of one weapon at every rank: first `add`, then `mul`. A stat the weapon lacks counts as 0,
   * so `add: { pierce: 2 }` gives a missile a behaviour it never had. The names are listed in docs/tasks/p3-common.md.
   */
  | { readonly kind: 'weapon'; readonly weapon: WeaponId; readonly add?: Readonly<Record<string, number>>; readonly mul?: Readonly<Record<string, number>> }
  /** Things that happen once, at the moment a visitor's offer is taken. `heal` is a share of full health, `picks` are extra card choices, `rare` makes the next choice rare or better, `max` changes full health, `hurt` takes a share of the health that is left. */
  | DealEffect
  /** Which way the next waves go. Only at a crossroads. */
  | { readonly kind: 'road'; readonly road: RoadId }
  /** What the run is about. Only from the planner. */
  | { readonly kind: 'plan'; readonly plan: PlanId }
  /** Won or lost by chance. Only from a visitor. */
  | { readonly kind: 'gamble'; readonly chance: number; readonly win: DealEffect; readonly lose: DealEffect }
  /** Several at once. Used by gear, traits, pair cards and visitors. */
  | { readonly kind: 'all'; readonly effects: readonly CardEffect[] };

/** Four changes to a weapon, each in two ways. Items bring them, see src/data/items.ts. */
export interface TraitDef { readonly options: readonly [TraitOption, TraitOption] }
export interface TraitOption { readonly name: string; readonly text: string; readonly effect: CardEffect }

/** One value for every tier of an item, D first. */
export type PerTier<T> = readonly [T, T, T, T, T, T, T, T, T];
/** One of the six places on Rusty. Its level stays when the item in it changes. */
export interface SlotDef {
  readonly slot: ItemSlot;
  readonly name: string;
  /** What it improves, in a word or two: "Damage". */
  readonly stat: string;
  readonly text: string;
  /** What one level adds. */
  readonly perLevel: CardEffect;
  /** How one level reads: "+10%". */
  readonly step: string;
  /** What an item of each tier adds, D first. */
  readonly perTier: PerTier<CardEffect>;
  readonly tierText: PerTier<string>;
  /** New abilities, not numbers. They belong to the place, not to the item. */
  readonly marks: readonly { readonly level: 5 | 15 | 25 | 40 | 55; readonly text: string; readonly effect: CardEffect }[];
}

/** What an item can do from a tier on. */
export interface ItemPerk {
  readonly tier: ItemTier;
  readonly text: string;
  /** Missing when a rule of the battle does it, such as the skill. */
  readonly effect?: CardEffect;
  /** Part of all damage the player has, added on top. */
  readonly share?: number;
  /** It works at once, even while the strength of the item still sleeps: the power of a Legendary piece. */
  readonly awake?: true;
}
/** What an item is good at: one word, and one bonus that grows with every tier. */
export interface Focus {
  /** "BLAST", "BURN", "SHIELD". A special weapon has the words of both parents. */
  readonly word: string;
  readonly text: PerTier<string>;
  readonly effect: PerTier<CardEffect>;
}
/** One small habit of a piece, said in one line of at most twelve words and seen in battle. It wakes at tier `from`. */
export interface Quirk { readonly name: string; readonly text: string; readonly from: ItemTier; readonly effect: CardEffect }
/** The Legendary form of a weapon: its name, and its one power as a Legendary and as a Mythic piece. */
export interface Legend { readonly name: string; readonly text: readonly [legendary: string, mythic: string]; readonly effect: readonly [legendary: CardEffect, mythic: CardEffect] }
/** How a piece looks as it grows: plain up to tier B, fine up to SS, grand from SSS on. */
export const LOOKS = ['plain', 'fine', 'grand'] as const;
export type Look = (typeof LOOKS)[number];
/** A kind of item. The same one exists in all nine tiers, a special weapon only from tier 4 on. */
export interface ItemDef {
  readonly kind: ItemKind;
  readonly set: SetId;
  readonly slot: ItemSlot;
  /** Which weapon of the set. Null for everything else. */
  readonly build: GunBuild | null;
  /** Its name wherever no tier is known, the one of its fine look. */
  readonly name: string;
  /** Its own name for each look. */
  readonly names: Readonly<Record<Look, string>>;
  /** What a weapon becomes at Legendary. */
  readonly legend?: Legend;
  readonly quirk?: Quirk;
  readonly focus: Focus;
  /** What weapons and backpacks learn on the way, lowest tier first. Armour has only its focus. */
  readonly perks: readonly ItemPerk[];
}
/** How a weapon makes Rusty fight. */
export interface BuildDef { /** One word: "Rocket". */ readonly name: string; readonly gun: string; readonly text: string; /** What it looks like and does at each tier, D first. Every step can be seen in battle. A step holds everything of its tier, not only what is new. */ readonly steps: PerTier<{ readonly text: string; readonly effect: CardEffect }>; /** The second weapon of the set is the main gun. */ readonly swap?: true; /** Shape of the big weapon. */ readonly shape: 1 | 2 }

/** Rusty grows when he first holds a weapon of this tier. The bonus stays for good. */
export interface FormDef { readonly name: string; readonly needs: ItemTier; readonly text: string; readonly effect: CardEffect | null; /** A share of all damage, for good. */ readonly share: number }

export interface SetDef {
  /** Its two weapons, and the special one. */
  readonly builds: readonly [BuildDef, BuildDef, BuildDef];
  readonly id: SetId;
  /** His helper. The gear is called by `kit`: what it does, in one word. */
  readonly name: string;
  readonly kit: string;
  readonly text: string;
  /** What his Power Shots look like. */
  readonly shot: Exclude<import('./sim').PowerKind, 'ball'>;
  /** The main guns of its two weapons, then what joins at tier S, and what comes instead if he has that already. */
  readonly weapons: readonly [first: WeaponId, second: WeaponId, third: WeaponId, instead: WeaponId];
  /** What its backpack fires. */
  readonly pack: WeaponId;
  /** For 2 and 4 of the four gear items: armour, core, helmet, glove. 6 is the full set, weapon and backpack included. */
  readonly bonuses: readonly { readonly pieces: 2 | 4 | 6; readonly text: string; readonly effect: CardEffect; readonly share?: number }[];
}

/** A gun for the city wall. */
export interface TurretDef {
  readonly id: TurretId;
  readonly name: string;
  /** What it does, in a few words. */
  readonly job: string;
  readonly text: string;
  /** Coins to own it. */
  readonly cost: number;
  /** Numbers at level 1. `power` multiplies damage or healing. */
  readonly stats: Readonly<Record<string, number>>;
  /** New abilities at levels 5, 10, 15 and 20. Later stats replace earlier ones. */
  readonly steps: readonly { readonly level: 5 | 10 | 15 | 20; readonly text: string; readonly stats: Readonly<Record<string, number>> }[];
}

/**
 * Who or what waits after some waves, in place of cards. `SimState.stops` says when.
 * A crossroads offers two roads, the planner three plans. The copier offers cards the run already holds, the smith ranks of its weapons.
 */
export const VISITORS = ['mechanic', 'dealer', 'copier', 'smith', 'wreck', 'planner', 'crossroads'] as const;
export type Visitor = (typeof VISITORS)[number];

export interface PlanDef {
  readonly id: PlanId;
  readonly name: string;
  /** What it gives, and what it costs, or null when it costs nothing. */
  readonly text: string;
  readonly price: string | null;
  /** Cards of this family come far more often, and each adds damage. Null for a trade. */
  readonly family: FamilyId | null;
  readonly effects: readonly CardEffect[];
  /** Changes full city health by this share. */
  readonly max?: number;
  readonly rerolls?: number;
}

export const FAMILY_IDS = ['fire', 'ice', 'shock', 'blast', 'swarm', 'force', 'city'] as const;
export type FamilyId = (typeof FAMILY_IDS)[number];
export interface FamilyDef {
  readonly id: FamilyId;
  readonly name: string;
  /** What this family is about, in a few words. */
  readonly text: string;
  readonly colour: string;
  readonly steps: readonly [FamilyStep, FamilyStep];
}
/** `was`: what it did in runs started before revision 27. */
export interface FamilyStep { readonly at: number; readonly name: string; readonly text: string; readonly effect: CardEffect; readonly was?: CardEffect }

export interface CardDef {
  readonly id: CardId;
  readonly name: string;
  readonly text: string;
  readonly rarity: Rarity;
  readonly weight: number;
  readonly maxCopies: number;
  readonly effect: CardEffect;
  /** Three cards of one family unlock its power, six make it stronger. Ranks, pairs and mixes have none. */
  readonly family?: FamilyId;
  /** Never offered. It stands in for the second and third count of a card that fits only once. */
  readonly spare?: boolean;
  /** What it does in one word: "BOUNCE". The biggest word on the card. */
  readonly word: string;
  /** Offered only by this visitor, never in a normal choice. */
  readonly visitor?: Visitor;
  /** All must hold before the card can be offered, so no offer is dead. */
  readonly needs?: { readonly weapons?: readonly WeaponId[]; readonly colours?: readonly Colour[]; readonly cards?: readonly CardId[]; readonly minLevel?: number; /** Something in this build must slow, burn or explode first. */ readonly slowing?: boolean; readonly burning?: boolean; readonly blasts?: boolean };
}

interface SkillUpgrade { readonly tier: 2 | 3 | 4; readonly text: string; readonly params: Readonly<Record<string, number>>; readonly cooldownTicks?: number }
/** How Rusty fights with a weapon of each set, and with none. */
export interface RobotDef {
  readonly id: RobotId;
  readonly name: string;
  /** Its trait: what makes it different from the others. */
  readonly passive: { readonly name: string; readonly text: string; readonly effect: CardEffect };
  /** Null for Rusty. */
  readonly skill: null | {
    readonly id: SkillId; readonly name: string; readonly text: string; readonly cooldownTicks: number;
    readonly params: Readonly<Record<string, number>>;
    /** Later params replace earlier ones. `tier` is that of the weapon. */
    readonly upgrades: readonly [SkillUpgrade, SkillUpgrade, SkillUpgrade];
  };
}

/** A choice between two roads. It changes the waves up to the next crossroads. */
export interface RoadDef {
  readonly id: RoadId;
  readonly name: string;
  /** What waits there. */
  readonly text: string;
  /** What it pays to whoever is still standing at its end. */
  readonly prize: string;
  /** One road of each kind is offered. */
  readonly hard: boolean;
  readonly rules: { /** Shares of the usual number, health and speed. */ readonly crowd?: number; readonly hp?: number; readonly speed?: number; readonly bombs?: number; readonly elites?: boolean; /** A small boss joins the first wave without one. */ readonly mini?: boolean; readonly couriers?: number; /** One wave less. */ readonly skip?: boolean };
  /** `picks` and `rare` add to the next card. `heal` is a share of full health, `coins` grow with the stage. The effect lasts for the run. */
  readonly pay: { readonly picks?: number; readonly rare?: number; readonly heal?: number; readonly coins?: number; readonly effect?: CardEffect };
}

/** What makes a later stage play differently. */
export const TWIST_IDS = ['rush', 'horde', 'plated', 'elites', 'dry', 'bombs', 'menders', 'fury', 'packs', 'brood'] as const;
export type TwistId = (typeof TWIST_IDS)[number];
export interface TwistDef {
  readonly id: TwistId;
  readonly name: string;
  readonly text: string;
  /** Families that do well against it. Measured with simulated players. */
  readonly helps: readonly [FamilyId, FamilyId];
}

/** The rhythm in which the machines of a wave come in. It changes neither their number nor their points. */
export type WaveShape = 'steady' | 'rain' | 'wall' | 'convoy' | 'pincer' | 'silence';

export interface StageDef {
  readonly id: StageId;
  readonly name: string;
  /** Which sky and city the renderer paints. */
  readonly look: 'night' | 'dusk' | 'furnace' | 'storm' | 'ice' | 'void' | 'toxic' | 'ash' | 'mirror' | 'crown';
  /** None up to stage 10, one up to stage 20, two after that. */
  readonly twists: readonly TwistId[];
  /** Won with the first win, and kept for good. */
  readonly trophy: { readonly text: string; readonly effect: CardEffect };
  /** A boss wave has a boss, and only the escort listed. Its health comes from the boss, not the wave budget. */
  readonly waves: readonly { readonly enemies: Readonly<Partial<Record<EnemyId, number>>>; readonly elite?: { readonly enemy: EnemyId; readonly points: number }; readonly boss?: BossId; /** A smaller, weaker boss with one attack, in the middle of a stage. The wave goes on around it. */ readonly mini?: BossId; /** `steady` if missing. */ readonly shape?: WaveShape }[];
}

/** One warned attack. The player stops it by holding Target Lock on its marks. */
export interface BossAttackDef {
  readonly id: string;
  readonly name: string;
  /** At least 90. */
  readonly warnTicks: number;
  /** Quiet time after it. */
  readonly restTicks: number;
  /** Where to aim, as offsets from the boss. `need` is lit ticks. All marks must be filled. */
  readonly marks: readonly { readonly x: number; readonly y: number; readonly radius: number; readonly need: number;
    /** It travels to this offset over the whole warning. */
    readonly to?: { readonly x: number; readonly y: number };
    /** Only fills in this part of the warning, 0 to 1. Outside it the mark is shown closed. */
    readonly open?: readonly [number, number];
    /** What a finger does with it, `tap` if missing. */
    readonly gesture?: Gesture;
    /** The line of a `slide`, as offsets from the mark, without its start. */
    readonly path?: readonly { readonly x: number; readonly y: number }[] }[];
  /**
   * How the marks are filled. `all` (default): point at each one. `mirror`: the boss copies the gun the other way round, and the copy has to reach the mark.
   * `part`: a half filled mark halves the harm. `true-one`: only `real` counts, the others are copies.
   */
  readonly rule?: 'all' | 'mirror' | 'part' | 'true-one';
  readonly real?: number;
  /** What happens if it is not stopped. */
  readonly hit: { readonly damage?: number; readonly spawn?: { readonly enemy: EnemyId; readonly count: number }; readonly heal?: number; readonly shield?: number; readonly jamTicks?: number; /** The gun turns at half speed for this long. */ readonly tangleTicks?: number };
}

/** What a boss does all the time, besides its attacks. Small bosses leave it out. Ticks are game ticks, shares are of full health. */
export type BossTrait =
  /** Wears `share` as a shield. A new one grows `every` ticks after the last one broke. */
  | { readonly kind: 'plates'; readonly share: number; readonly every: number }
  /** Drops machines each time it lost another `step` of its health. */
  | { readonly kind: 'brood'; readonly step: number; readonly enemy: EnemyId; readonly count: number }
  /** Vanishes and comes back up to `reach` units to the other side. */
  | { readonly kind: 'blink'; readonly every: number; readonly reach: number }
  /** Sinks for `ticks`, `depth` units deep, hits the city for `damage` and climbs back up for `rise` ticks. Stopping an attack throws it back up. */
  | { readonly kind: 'descend'; readonly ticks: number; readonly depth: number; readonly damage: number; readonly rise: number }
  /** Open for `open` ticks, then shut for `shut`. Shut, it takes `block` less. */
  | { readonly kind: 'shell'; readonly open: number; readonly shut: number; readonly block: number }
  /** The less health, the faster: its rests shrink to this share at the end. */
  | { readonly kind: 'engine'; readonly rest: number }
  /** Calls `count` machines every `every` ticks. While any machine is alive it mends `heal` a second. */
  | { readonly kind: 'helpers'; readonly every: number; readonly enemy: EnemyId; readonly count: number; readonly heal: number }
  /** Flies a wide loop, `depth` units high, once every `ticks`. */
  | { readonly kind: 'orbit'; readonly ticks: number; readonly depth: number }
  /** Every `every` ticks it learns the weapon that hurt it most, which then does `block` less. */
  | { readonly kind: 'adapt'; readonly every: number; readonly block: number }
  /** Charges for `ticks`. Take `share` of its health in that time and it fizzles, or the city is hit for `damage`. */
  | { readonly kind: 'countdown'; readonly ticks: number; readonly share: number; readonly damage: number }
  /** Every stopped attack puts out one of its `pairs` of burners for good, and each makes all its attacks `dim` weaker. */
  | { readonly kind: 'burners'; readonly pairs: number; readonly dim: number };
export type BossTraitKind = BossTrait['kind'];

export interface BossDef {
  readonly id: BossId;
  readonly name: string;
  readonly text: string;
  /** None up to stage 10, one up to stage 20, one or two after that. */
  readonly traits?: readonly BossTrait[];
  /** Before stage and ascension scaling. */
  readonly hp: number;
  readonly armour: number;
  readonly radius: number;
  /** It flies in, then hovers here. `sway` is how far it drifts to each side. */
  readonly y: number;
  readonly sway: number;
  /** How it gets about. `sway` if missing: slowly from side to side. `bob` also dips and climbs, `dash` waits and then darts to the other side, `circle` goes round, `stomp` drops a little and climbs back in steps. */
  readonly move?: 'bob' | 'dash' | 'circle' | 'stomp';
  /** Repeats in this order. */
  readonly attacks: readonly BossAttackDef[];
  /** Below half health. Marks swap sides, rests shrink by `rest`, and these attacks join the cycle. */
  readonly second: { readonly rest: number; readonly attacks: readonly BossAttackDef[] };
  /** Below a quarter of its health, once the warning of that moment is over: these come once in this order, and the last one repeats. A countdown stops for good. */
  readonly finale?: readonly BossAttackDef[];
}
