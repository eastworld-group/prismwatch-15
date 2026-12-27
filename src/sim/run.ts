import type { CardId, CommandBody, FlatId, HookId, RoadId, SimEvent, SimState, StatId, Visitor, WeaponId } from '../contracts';
import type { Rng } from './rng';

/** Totals of every card and permanent upgrade. src/sim/build.ts writes it, combat reads it. */
/** A behaviour a build has. `each`: the numbers of every copy, for those that run on clocks of their own. */
export interface Hook { copies: number; params: Readonly<Record<string, number>>; each: readonly Readonly<Record<string, number>>[] }
export interface Build {
  /** Extra shots and beams that the gear brought into the run. They unlock with the level of the weapon. */
  gear?: Map<WeaponId, { readonly count: number; readonly beams: number }>;
  /** Multipliers. 1 means unchanged. */
  /** Completing a family shortens the signature cooldown once per battle. */
  quickCycle?: boolean;
  readonly stats: Record<StatId, number>;
  /** The multipliers the run started with. What a card adds is a share of these, so +25% is a quarter more in any stage. */
  base?: Readonly<Record<StatId, number>>;
  /** Whole amounts. 0 means none. */
  readonly flats: Record<FlatId, number>;
  /** How many copies of each behaviour are active. */
  readonly hooks: Map<HookId, Hook>;
  /** Changes to single weapons. Read them through `weaponStats`. */
  readonly weapons: Map<WeaponId, { add: Record<string, number>; mul: Record<string, number> }>;
  readonly cache: Map<Readonly<Record<string, number>>, Readonly<Record<string, number>>>;
}

/** Shared by the two halves of the sim: src/sim/core with src/sim/combat, and src/sim/draft. */
export interface Run {
  readonly state: SimState;
  readonly build: Build;
  /** Two generators, so aiming or killing in a different order never changes which cards are offered. */
  readonly combatRng: Rng;
  readonly draftRng: Rng;
  emit(event: SimEvent): void;
  /** The two roads offered now. */
  crossroads(): CardId[];
  takeRoad(road: RoadId): void;
}

/** Implemented in src/sim/draft, called by src/sim/core. */
export interface Draft {
  /** The build a run starts with: robot passive and permanent upgrades. */
  createBuild(config: SimState['config']): Build;
  /** Cards the run starts with. They count like picked ones. */
  begin(run: Run, cards: readonly CardId[]): void;
  /** Pays energy for a kill. May raise level and picksOwed. Never opens a draft. */
  gainEnergy(run: Run, points: number): void;
  /** At wave end: a visitor, a crossroads, or one choice of cards that takes up to TUNING.cardsPerPick of those owed. */
  open(run: Run, visitor?: Visitor): void;
  /**
   * Applies pick, ban, reroll or skip. Anything invalid is ignored. After a pick or skip it opens what a
   * visitor dealt, or clears `draft`, sets phase 'combat' and emits 'draft-close'.
   */
  command(run: Run, command: CommandBody): void;
  /** Anything the draft remembers outside SimState (banned cards, pity), folded into the state hash. */
  hash(run: Run, h: number): number;
}
