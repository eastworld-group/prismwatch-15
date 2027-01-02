import type { CrateId, GunId, ItemKey, ItemSlot, ItemTier, SetId, StageId, TurretId, WeaponId } from './ids';
import type { FamilyId } from './content';
import type { Save, Settings } from './save';
import type { RunConfig, RunResult } from './sim';
import type { Form, HeroRank, Outfit } from './view';

export type MetaAction =
  | { readonly kind: 'skin'; readonly slot: ItemSlot; readonly item: ItemKey | null }
  | { readonly kind: 'clear-skins' }
  /** The family every run starts with. Opens after stage 10. */
  | { readonly kind: 'colour'; readonly family: FamilyId }
  /** Rusty's first real weapon, one of `FIRST_GUNS`. Free, once, when the feature `gun` is open. */
  | { readonly kind: 'first-gun'; readonly gun: GunId }
  /** `most`: as many levels as the coins and the campaign allow. */
  | { readonly kind: 'level-slot'; readonly slot: ItemSlot; readonly most?: true }
  /** Spends the coins on all six places, always on the cheapest next level. */
  | { readonly kind: 'level-all' }
  /** Null takes it off. A weapon can only be changed for another. */
  | { readonly kind: 'wear'; readonly slot: ItemSlot; readonly item: ItemKey | null }
  /** This item goes up a tier. It uses up two others of the same place and tier: copies first, then what is not worn. */
  | { readonly kind: 'merge'; readonly item: ItemKey; readonly stars?: number }
  /** Every merge that costs nothing dear: worn items first, and never the only copy of a weapon. Wears what is better. */
  | { readonly kind: 'merge-all' }
  /** Merges the two weapons of a set, both of this tier, into its special weapon of the same tier. He holds it at once, unless he has a better one in his hands. */
  | { readonly kind: 'fuse'; readonly set: SetId; readonly tier: ItemTier }
  /** Wears the best armour and backpack. Changes the weapon only for a better one of the same kind. */
  | { readonly kind: 'wear-best' }
  /** Which helper to build next. */
  | { readonly kind: 'goal'; readonly set: SetId }
  /** Builds the helper of a set, or raises its rank as far as the pieces allow. Needs its four pieces of armour, and any weapon and backpack, each at least of the tier of that rank. Nothing is used up. The first one comes along at once. */
  | { readonly kind: 'build-hero'; readonly set: SetId }
  /** Who flies beside Rusty. Null is nobody. */
  | { readonly kind: 'partner'; readonly set: SetId | null }
  | { readonly kind: 'buy-crate'; readonly crate: CrateId }
  /** Buys it and puts it on the first empty pad that is open. */
  | { readonly kind: 'buy-turret'; readonly turret: TurretId }
  | { readonly kind: 'level-turret'; readonly turret: TurretId; readonly most?: true }
  /** Null empties the pad. One that stands on another pad changes places. */
  | { readonly kind: 'place'; readonly pad: number; readonly turret: TurretId | null }
  /** Every coin spent on it comes back. */
  | { readonly kind: 'refund'; readonly what: { readonly slot: ItemSlot } | { readonly turret: TurretId } }
  /** Turns this many spare copies into coins. Never what he wears. */
  | { readonly kind: 'sell'; readonly item: ItemKey; readonly stars?: number; readonly count: number }
  | { readonly kind: 'claim-patrol'; readonly now: number }
  | { readonly kind: 'ascension'; readonly level: number }
  | { readonly kind: 'settings'; readonly settings: Partial<Settings> }
  /** The build to try next, or null to leave it to chance. */
  | { readonly kind: 'wish'; readonly family: FamilyId | null }
  | { readonly kind: 'seen'; readonly id: string }
  | { readonly kind: 'reset' };

/** What the menus may show. Systems open one at a time. Rusty and his six places are there from the start. */
export const FEATURES = ['crates', 'gun', 'orders', 'heroes', 'turrets', 'patrol', 'endless', 'colour', 'ascension'] as const;
export type Feature = (typeof FEATURES)[number];

export interface Unlock {
  readonly kind: 'trophy' | 'stage' | 'feature' | 'achievement' | 'order' | 'crate';
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

export interface Rewards {
  readonly coins: number;
  /** Adds up to `coins`. */
  readonly parts: readonly { readonly label: string; readonly amount: number }[];
  /** Items found in the run, the boss's last. Already in the save. */
  readonly items: readonly ItemKey[];
  readonly crates: readonly { readonly crate: CrateId; readonly why: string }[];
  readonly unlocks: readonly Unlock[];
  readonly newBest: boolean;
  /** Highest campaign medal newly earned in this battle. Cosmetic only. */
  readonly medal?: { readonly gun: GunId; readonly level: number };
  /** Endless clears for the gun brought into battle. Mastery coins are included in parts. */
  readonly mastery?: {
    readonly gun: GunId;
    readonly previous: number;
    readonly best: number;
    readonly level: number;
    readonly coins: number;
  };
  /** The build finished in this run. `made` and `won`: for the first time ever. Its coins are included in parts. */
  readonly build?: { readonly family: FamilyId; readonly made: boolean; readonly won: boolean };
  /** When the boss of the stage was met and still stands: how much health it had left, the least before this run or null, and the share it starts the next try without. */
  readonly boss: { readonly left: number; readonly before: number | null; readonly scar: number } | null;
  /** The three goals of the stage just played, or empty for Endless. `fresh`: earned for the first time in this run. */
  readonly stars: readonly { readonly text: string; readonly have: boolean; readonly fresh: boolean }[];
  /** The weapon taken from the boss, the first time a stage is won that holds one he never had. It is one of `items` too. */
  readonly gun: GunId | null;
  /** Something always close: the next milestone, unlock or useful upgrade. */
  readonly next: Goal;
}
export interface Goal {
  readonly text: string; readonly have: number; readonly need: number;
  /** It can be done right now, on the page with the items. */
  readonly now?: true;
}

/** A small flying helper, built from the armour of a set. */
export interface HeroInfo {
  readonly set: SetId;
  readonly rank: HeroRank | 0;
  /** Tier that every piece needs for the next rank, or null at the top. */
  readonly needs: ItemTier | null;
  /** Best tier owned in each slot, 0 for none. Any weapon and backpack count. */
  readonly have: Readonly<Record<ItemSlot, ItemTier | 0>>;
  /** How many of the six are good enough for the next rank. */
  readonly done: number;
  /** Stages he must have won before the next rank works, or null when it already does. */
  readonly opensAt: number | null;
  /** It can be built or raised now. */
  readonly ready: boolean;
}

/** One of the eighteen weapons, in a fixed order: by set, the special one last. */
export interface GunInfo {
  readonly gun: GunId;
  readonly set: SetId;
  readonly name: string;
  /** One word for how it fights: "Rocket", "Frost". */
  readonly type: string;
  readonly text: string;
  /** What it is good at, see `Focus`. */
  readonly word: string;
  /** He has had it once. */
  readonly found: boolean;
  readonly held: boolean;
  /** The best one he owns now, or null. */
  readonly best: ItemKey | null;
  /** The stage whose boss brings the first one. Null for special weapons. */
  readonly stage: StageId | null;
}
/** How to get the special weapon of a set. */
export interface SpecialInfo {
  readonly set: SetId;
  readonly gun: GunId;
  /** Best tier owned of each parent, 0 for none. */
  readonly have: readonly [ItemTier | 0, ItemTier | 0];
  /** The highest tier that he owns both in and that is high enough, or null. */
  readonly ready: ItemTier | null;
  /** Worth telling him: it is ready, better than what he has of it, and he has not said that he keeps both. */
  readonly wanted: boolean;
}
/** How far Rusty is from growing again. */
export interface FormInfo {
  readonly form: Form;
  /** "Scrap Rusty", "Golden Rocket Rusty". */
  readonly name: string;
  /** Tier of weapon that makes him grow, or null at the top. */
  readonly needs: ItemTier | null;
}
/** What a merge would do, for the button under an item. Null when it cannot be merged. */
export interface MergeInfo {
  readonly resultStars?: number;
  /** For stars, have and need count only the extra plain Mythics. */
  readonly need?: number;
  readonly item: ItemKey;
  readonly result: ItemKey;
  /** The two others that it uses up. */
  readonly uses: readonly ItemKey[];
  /** Too few of this place and tier: how many there are of the three. */
  readonly have: number;
  /** How many stages must be won before the next tier can be made. Null when it is open. */
  readonly opensAt: number | null;
}

/** How far the campaign has opened things. What he owns beyond it stays his, and works like the best that is open. */
export interface Limits {
  /** The highest tier that works. */
  readonly tier: ItemTier;
  /** How many stages must be won for the next tier, or null at the top. */
  readonly next: number | null;
  /** The highest level of a place on Rusty, and of a wall gun, for now. Each won stage raises both. */
  readonly level: number;
  readonly wall: number;
  /** Stages that must be won for each tier, D first. */
  readonly opens: readonly number[];
}

/** Levels that the coins buy in one go, and what they cost together. */
export interface Reach { readonly levels: number; readonly cost: number }

/** Prices and limits the menus show, so no rule is written twice. */
export interface MetaInfo {
  readonly features: Readonly<Record<Feature, boolean>>;
  readonly stages: readonly { readonly id: StageId; readonly open: boolean; readonly won: boolean; readonly best: number; /** The weapon its boss still holds, or null when he has it or there is none. */ readonly gun: GunId | null; /** Which of the three stars are owned. */ readonly stars: readonly boolean[] }[];
  /** One number for how strong the robot is. Goes up with every upgrade. */
  readonly power: number;
  /** What `power` would be after an action, or null when it is not allowed or cannot be paid. */
  powerAfter(action: MetaAction): number | null;
  /** `now`, `after` and `top` are the whole bonus in words: "+20%", after one level "+30%", and at the last level. `better`: an item in the bag that `wear-best` would put on, or null. */
  readonly slots: Readonly<Record<ItemSlot, { readonly level: number; readonly max: number; readonly cost: number | null; readonly most: Reach; readonly now: string; readonly after: string; readonly top: string; readonly item: ItemKey | null; readonly better: ItemKey | null; /** Coins that come back if its levels are taken back. 0 at level 1. */ readonly refund: number }>>;
  /** What `level-all` would buy now. `to`: the level of each place after it. */
  readonly raise: Reach & { readonly to: Readonly<Record<ItemSlot, number>> };
  /** Pieces worn of each set, most first. Only sets with at least one. */
  readonly sets: readonly { readonly set: SetId; readonly pieces: number }[];
  /** Every kind of item owned: best tier first, then by slot. `spare` leaves out a worn one. */
  readonly bag: readonly { readonly item: ItemKey; readonly stars?: number; readonly count: number; readonly spare: number; readonly worn: boolean; readonly merges: boolean; /** Coins for one spare copy. */ readonly price: number }[];
  readonly limits: Limits;
  readonly form: FormInfo;
  /** The weapon in his hands. Null with the popgun. */
  readonly gun: GunId | null;
  readonly guns: readonly GunInfo[];
  readonly specials: readonly SpecialInfo[];
  /** Null at the top tier, or when he does not own it. */
  mergeOf(item: ItemKey): MergeInfo | null;
  /** In the order of SETS. */
  readonly heroes: readonly HeroInfo[];
  /** The bonus of all ranks together: "+12%". */
  readonly heroBonus: string;
  readonly outfit: Outfit;
  /** What fires in battle: main gun, backpack, third, helper. */
  readonly loadout: readonly WeaponId[];
  /** In the order of the data. `cost` buys it or its next level, null at the top. `now`, `after` and `top` are its strength in words. */
  readonly turrets: readonly { readonly id: TurretId; readonly level: number | null; readonly cost: number | null; readonly most: Reach; readonly pad: number | null; /** Coins that come back if its levels are taken back. 0 at level 1. */ readonly refund: number; readonly now: string; readonly after: string; readonly top: string }[];
  /** The four places on the wall. `opensAt` is the stage that opens it, or null when it is open. */
  readonly pads: readonly { readonly turret: TurretId | null; readonly opensAt: StageId | null }[];
  /** How many merges `merge-all` would do now. */
  readonly merges: number;
  readonly crateCost: Readonly<Record<CrateId, number>>;
  /** Chests get better with progress. `better`: how many stages must be won for the next level, or null at the best. `odds`: chance of each tier in percent, lowest first. `sure`: the tier that `pity` promises. */
  readonly chests: { readonly level: number; readonly better: number | null; readonly odds: Readonly<Record<CrateId, readonly number[]>>; readonly sure: ItemTier };
  /** Prime chests until a piece of the tier `chests.sure` is certain. */
  readonly pity: number;
  /** The very rare pulls. `open`: chests can hold them now, from stage `from` on. `odds`: chance of a Legendary and of a Mythic in one chest, in percent. `within`: Prime chests until each of them is certain. */
  readonly wonder: { readonly open: boolean; readonly from: StageId; readonly odds: Readonly<Record<CrateId, readonly [legendary: number, mythic: number]>>; readonly within: readonly [legendary: number, mythic: number] };
  /** `battles`: how many must be finished before it can be collected again. */
  patrol(now: number): { readonly coins: number; readonly full: boolean; readonly perHour: number; readonly battles: number };
  /** The crates a stage pays the first time each of these waves is cleared. */
  milestones(stage: StageId): readonly { readonly wave: number; readonly crate: CrateId; readonly done: boolean }[];
  readonly orders: readonly { readonly id: string; readonly text: string; readonly progress: number; readonly need: number; readonly coins: number }[];
  readonly achievements: readonly { readonly id: string; readonly name: string; readonly text: string; readonly have: number; readonly need: number; readonly coins: number; readonly done: boolean }[];
  /** Upgrades that can be bought right now, for badges. */
  readonly affordable: { readonly slots: readonly ItemSlot[]; readonly turrets: readonly TurretId[] };
  readonly next: Goal;
}

/** Owned by src/meta. Pure rules plus a store that saves after every change. */
export interface Meta {
  readonly save: Save;
  readonly info: MetaInfo;
  /** False when the last change could not be stored on this device. The game must say so. */
  readonly saved: boolean;
  /** The saved game was damaged when the game started. `rescued`: most of it is back. `kept`: a new game began and the damaged text is kept. `lost`: there was no room to keep it. */
  readonly trouble?: 'rescued' | 'kept' | 'lost' | null;
  /** False when it is not allowed or cannot be paid. Nothing changes then. */
  act(action: MetaAction): boolean;
  /** Opens one crate that is owned. Its items are in the save before this returns. Null when there is none. */
  openCrate(crate: CrateId): readonly ItemKey[] | null;
  runConfig(options: { readonly stage: StageId; readonly endless: boolean; readonly seed: number }): RunConfig;
  /** Pays out a finished run and saves. With a run number it pays once, whichever tab finishes first, and gives null after that. */
  finish(result: RunResult): Rewards;
  finish(result: RunResult, run: number | undefined): Rewards | null;
  exportText(): string;
  /** False when the text is not a valid save. The old save is then untouched. */
  importText(text: string): boolean;
  onChange: (() => void) | null;
  /** All progress was swapped for another: a reset, or a loaded save. */
  onReplaced: (() => void) | null;
}

export interface MenuActions {
  /** Starts a new run. One that waits is lost. */
  play(stage: StageId, endless: boolean): void;
  /** A run that was left in the middle, or null. */
  waiting(): { readonly stage: StageId; readonly wave: number } | null;
  /** Goes on with the run that waits. */
  resume(): void;
  /** A small sound for buttons, purchases and rewards. */
  sound(name: UiSound): void;
}
export type UiSound = 'tap' | 'back' | 'buy' | 'refuse' | 'level-up' | 'unlock' | 'count' | 'merge' | 'crate' | 'evolve'
  | 'chest-tremble' | 'chest-prime' | 'chest-legendary' | 'chest-mythic' | 'item-look' | 'world-reached';

/** Owned by src/ui/menu. Everything outside the battle. */
export interface Menu {
  showHome(): void;
  /** The opening of the game, once for every player. */
  intro(): void;
  /** The result of a run, its rewards, and the way on: play again, next stage, or upgrade. */
  showResult(result: RunResult, rewards: Rewards): void;
  hide(): void;
  readonly visible: boolean;
}

/** Owned by src/audio. Every sound is made in code. */
export interface GameAudio {
  /** Call from a real tap. Phones block sound before that. */
  unlock(): void;
  /** Once per screen frame during a battle. */
  frame(frame: import('./view').RenderFrame): void;
  ui(name: UiSound): void;
  setVolumes(sound: number, music: number): void;
  /** Which soundtrack plays. A change is heard at once. */
  setTrack(track: import('./save').Track): void;
  setScene(scene: 'menu' | 'battle' | 'boss'): void;
  /** Whose world is heard in the menus. In a battle its own stage decides. */
  setStage(stage: StageId): void;
  /** When the page is hidden or shown. */
  setSuspended(suspended: boolean): void;
}
