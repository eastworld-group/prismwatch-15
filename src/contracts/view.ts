import type { CommandBody } from './commands';
import type { SimEvent } from './events';
import type { GunBuild, ItemSlot, ItemTier, SetId, Speed, WeaponId } from './ids';
import type { SimState } from './sim';

/** What the renderer gets once per screen frame. Everything in it is borrowed and read-only. */
export interface RenderFrame {
  readonly state: Readonly<SimState>;
  /** 0 to 1 between the previous tick and the current one. */
  readonly alpha: number;
  /** Every event of every tick run this frame, oldest first. */
  readonly events: readonly SimEvent[];
  readonly speed: Speed;
  readonly paused: boolean;
  /** Rusty cheers over a small boss in the middle of a wave. The state says `won` for that moment, but the wave goes on after it. */
  readonly cheer?: boolean;
}

/** Rank of a robot that was built from a full set, 1 to 5. */
export type HeroRank = 1 | 2 | 3 | 4 | 5;

/** How far Rusty has grown: the best tier of weapon he ever held. 1 is scrap, 9 is the end. */
export type Form = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

/** Everything that changes how Rusty looks, and who flies beside him. */
export interface Outfit {
  /** Visual overrides resolved against owned items. Combat always reads items. */
  readonly skins?: Outfit['items'];
  readonly form: Form;
  /** The set of his weapon. It decides his shape, the tiers of his items how far each part has grown. Null with bare hands. */
  readonly robot: SetId | null;
  /** Which weapon of the set he holds, 2 for the special one. Null without one. His body shows it from form 5 on. */
  readonly build: GunBuild | null;
  readonly items: Readonly<Record<ItemSlot, { readonly set: SetId; readonly tier: ItemTier } | null>>;
  /** The tier of the weapon in his hands when it is Legendary or Mythic and still sleeps. He wears its costume already; its strength wakes later. */
  readonly costume?: ItemTier;
  /** What he carries besides his main gun: the weapon in the backpack and the third. Null is an empty place. */
  readonly weapons: readonly (WeaponId | null)[];
  readonly partner: { readonly set: SetId; readonly rank: HeroRank } | null;
}

/** Owned by src/render/game. The session never touches Phaser, and the view never touches the sim. */
export interface GameView {
  readonly ready: Promise<void>;
  /** Called by the view once per screen frame with the raw, unsmoothed seconds since the last one. */
  onFrame: ((seconds: number) => RenderFrame | null) | null;
  /** Loads what a run needs to draw. Call before `reset`. Quick when nothing changed. */
  prepare(outfit: Outfit, look: string): Promise<void>;
  /** Clears effects and forgets every entity, before a new run. */
  reset(): void;
  readonly fps: number;
  destroy(): void;
}

export interface UiInfo {
  /** Current run total before one-time goals, available once a wave is held. */
  readonly endlessCoins?: number;
  readonly speed: Speed;
  readonly paused: boolean;
  readonly fps: number;
}

/** What the player can ask for from menus and buttons. The session decides what happens. */
export interface UiActions {
  send(command: CommandBody): void;
  setSpeed(speed: Speed): void;
  setPaused(paused: boolean): void;
  restart(): void;
  cashOut?(): void;
  /** Leaves the battle for the menus. The run ends unpaid if it is not over. */
  leave(): void;
}

/** Owned by src/ui/game. Plain HTML over the canvas. */
export interface GameUi {
  /** Close a live pause panel when collecting an Endless run. */
  hide?(): void;
  /** Called every screen frame. Must only touch the page when something changed. */
  update(state: Readonly<SimState>, info: UiInfo): void;
  /** Back to a clean screen, before a new run. */
  reset(): void;
  destroy(): void;
}
