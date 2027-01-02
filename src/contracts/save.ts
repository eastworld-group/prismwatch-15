import type { CrateId, GunId, ItemKey, ItemSlot, SetId, Speed, StageId, TurretId } from './ids';
import type { FamilyId } from './content';
import type { Form, HeroRank } from './view';

export const SAVE_VERSION = 6;

/** The three soundtracks. All play the same theme. */
export const TRACKS = ['march', 'neon', 'drone'] as const;
export type Track = (typeof TRACKS)[number];

export interface Settings {
  readonly speed: Speed;
  readonly sound: number;
  readonly music: number;
  readonly track: Track;
  readonly vibration: boolean;
  /** No jolts: Rusty does not flinch, bosses do not lurch and nothing freezes for a beat. On by default on Android. */
  readonly steady: boolean;
  /** Legacy save field. Combat never moves the camera. */
  readonly shake: boolean;
  readonly flashes: boolean;
  /** Strength of weapon effects, 0.3 to 1, so boss warnings stay readable. */
  readonly effects: number;
  readonly textSize: 'normal' | 'large';
  readonly leftHanded: boolean;
  /** Rusty aims by himself. Off, he shoots where the player last pointed. */
  readonly autoAim: boolean;
}

/** A mission is a small goal that pays coins. Three are active, and a finished one is replaced at once. No timers. */
export interface OrderState { readonly id: string; readonly progress: number }

export interface SaveV6 {
  readonly version: 6;
  /** Goes up on every write. The higher valid copy wins when loading. */
  readonly revision: number;
  readonly coins: number;
  readonly runs: number;
  readonly stagesWon: readonly StageId[];
  readonly bestWave: Readonly<Partial<Record<StageId, number>>>;
  /** Lost tries on each stage not won yet. The robot learns from them. Missing in older saves. */
  readonly losses: Readonly<Partial<Record<StageId, number>>>;
  /** Of the boss of each stage not won yet: the share of health it has lost for good, and the least it ever had left at the end of a run. Missing in older saves. */
  readonly scars: Readonly<Partial<Record<StageId, number>>>;
  readonly bossLeft: Readonly<Partial<Record<StageId, number>>>;
  readonly bestEndless: number;
  /** Set once `bestEndless` counts the faster waves of revision 25. */
  readonly endlessPace?: 25;
  /** Stars earned on each stage, as the numbers of the goals in STAR_GOALS that were met, 0 to 2. Kept from different runs. Missing in older saves. */
  readonly stars: Readonly<Partial<Record<StageId, readonly number[]>>>;
  /** Level of every wall gun owned, 1 to 20. Missing in older saves. */
  readonly turrets: Readonly<Partial<Record<TurretId, number>>>;
  /** What stands on each of the four pads of the wall. */
  readonly pads: readonly (TurretId | null)[];
  /** Level of each of the six places, 1 to 60. */
  readonly levels: Readonly<Record<ItemSlot, number>>;
  readonly skins?: Readonly<Partial<Record<ItemSlot, ItemKey>>>;
  readonly worn: Readonly<Record<ItemSlot, ItemKey | null>>;
  /** Every item owned, worn ones included. */
  readonly bag: Readonly<Partial<Record<ItemKey, number>>>;
  /** Of the copies in the bag, counts with one through five stars. Worn means the strongest copy of the key. */
  readonly mythicStars?: Readonly<Partial<Record<ItemKey, readonly number[]>>>;
  /** The best tier of weapon Rusty ever held. Never goes back. */
  readonly form: Form;
  /** Every weapon ever found, in the order he got them, even if it has been merged since. Empty until he chooses the first. */
  readonly guns: readonly GunId[];
  /** Helpers built from the four pieces of armour of a set, with their rank. */
  readonly heroes: Readonly<Partial<Record<SetId, HeroRank>>>;
  /** Which of them fights beside Rusty. */
  readonly partner: SetId | null;
  /** The set whose helper comes next. Merging everything makes armour of it where it has the choice. */
  readonly goal: SetId;
  readonly crates: Readonly<Record<Exclude<CrateId, 'star'>, number> & { star?: number }>;
  /** Star chests opened since the last Legendary, and since the last Mythic. */
  readonly starLuck?: readonly [number, number];
  /** Crates opened in all. Also seeds what the next one holds. */
  readonly opened: number;
  /** Prime chests since the last sure piece, see `SURE`. */
  readonly sinceEpic: number;
  /** Prime chests since the last Legendary and since the last Mythic piece, see `WONDER`. Missing in older saves. */
  readonly sinceLegend: number;
  readonly sinceMyth: number;
  /** Mixed from the seeds of all runs, so that two players never pull the same Legendary from the same chest. Missing in older saves. */
  readonly luck: number;
  /** Milestone crates already paid, as "stage:wave". */
  readonly milestones: readonly string[];
  /** When the patrol was last emptied, in milliseconds, or 0 before it opens. */
  readonly patrolSince: number;
  /** The patrol can be collected once more runs than this are finished. */
  readonly patrolRuns?: number;
  readonly orders: readonly OrderState[];
  readonly ordersDone: number;
  /** One-time goals already paid. */
  readonly achievements: readonly string[];
  /** Lifetime counts that achievements read. */
  readonly counts: Readonly<Record<string, number>>;
  /** The family every run starts with, once stage 10 is won. Missing in older saves. */
  readonly colour: FamilyId | null;
  readonly ascension: number;
  readonly ascensionBest: number;
  /** World finales already paid at ascensionBest + 1. */
  readonly tourWins?: readonly StageId[];
  /** He had Ascension when it still opened after stage 30, and keeps it. Missing in older saves, where the wins decide. */
  readonly ascensionKept?: boolean;
  /** Numbers of the last runs that were paid, newest first. */
  readonly paid: readonly number[];
  /** Hints and unlock notices already shown. */
  readonly seen: readonly string[];
  /** Legacy marker retained for compatibility. All speeds are available. */
  readonly earnSpeed?: true;
  readonly settings: Settings;
}

export type Save = SaveV6;

export const DEFAULT_SETTINGS: Settings = {
  speed: 4, sound: 0.8, music: 0.6, track: 'march', vibration: false, steady: true, shake: false, flashes: true, effects: 1, textSize: 'normal', leftHanded: false, autoAim: true,
};
