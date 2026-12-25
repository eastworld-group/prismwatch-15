import type { BossTraitKind, FamilyId, Visitor } from './content';
import type { BoostId, PowerKind, ThreatKind } from './sim';
import type { SetId, BossId, Colour, EnemyId, EntityId, FusionColour, RoadId, SkillId, Tick, WeaponId } from './ids';

/** What happened during a tick. Rendering and sound read these. They never change the run. */
export type SimEvent = { readonly tick: Tick } & (
  | { readonly kind: 'wave-start'; readonly wave: number }
  | { readonly kind: 'spawn'; readonly id: EntityId; readonly enemy: EnemyId }
  | { readonly kind: 'fire'; readonly slot: number; readonly weapon: WeaponId; readonly target: EntityId }
  | { readonly kind: 'hit'; readonly target: EntityId; readonly x: number; readonly y: number; readonly amount: number; readonly colour: Colour | FusionColour; readonly focused: boolean; readonly armoured: boolean }
  /** A jump of electricity, or a rail shot's line. */
  | { readonly kind: 'tracer'; readonly relay?: boolean; readonly set: SetId; readonly fromX: number; readonly fromY: number; readonly x: number; readonly y: number; readonly back: boolean }
  | { readonly kind: 'signature'; readonly crown?: boolean; readonly set: SetId; readonly finish: boolean; readonly x: number; readonly y: number; readonly fromX: number; readonly fromY: number; readonly radius: number }
  | { readonly kind: 'arc'; readonly from: { readonly x: number; readonly y: number }; readonly to: { readonly x: number; readonly y: number }; readonly colour: Colour | FusionColour; readonly rail: boolean }
  | { readonly kind: 'splash'; readonly x: number; readonly y: number; readonly radius: number; readonly colour: Colour | FusionColour }
  | { readonly kind: 'death'; readonly id: EntityId; readonly enemy: EnemyId; readonly x: number; readonly y: number; readonly light: number; readonly elite: boolean }
  | { readonly kind: 'base-hit'; /** What hit it, or null for a bolt or a boss. */ readonly enemy: EnemyId | null; readonly x: number; readonly amount: number; readonly hp: number }
  /** The barrier took it. `broke` when it is gone. */
  | { readonly kind: 'barrier'; readonly x: number; readonly amount: number; readonly broke: boolean }
  | { readonly kind: 'skill'; readonly skill: SkillId; readonly x: number; readonly y: number; readonly radius: number }
  /** A Power Shot leaves the gun. `to` is where a beam ends. */
  | { readonly kind: 'power-fire'; readonly shot: PowerKind; readonly perfect: boolean; readonly to: { readonly x: number; readonly y: number } }
  /** It hit something. `kills` counts the machines this blast destroyed. */
  | { readonly kind: 'power-hit'; readonly shot: PowerKind; readonly x: number; readonly y: number; readonly radius: number; readonly kills: number; readonly perfect: boolean }
  /** A family's own attack: lightning, a falling bomb, frost. */
  | { readonly kind: 'strike'; readonly family: FamilyId; readonly x: number; readonly y: number; readonly radius: number }
  /** The third or sixth card of a family. */
  | { readonly kind: 'family'; readonly family: FamilyId; readonly step: 0 | 1 }
  /** The charge is full again. */
  | { readonly kind: 'power-ready' }
  | { readonly kind: 'threat'; readonly id: number; readonly threat: ThreatKind; readonly x: number; readonly y: number }
  /** Shot down. */
  | { readonly kind: 'threat-pop'; readonly id: number; readonly threat: ThreatKind; readonly x: number; readonly y: number; readonly radius: number }
  /** A bomb reached the city, or the other two got away. */
  | { readonly kind: 'threat-gone'; readonly id: number; readonly threat: ThreatKind; readonly x: number; readonly y: number }
  /** A capsule was let go (`on` false), or Rusty caught it and it begins (`on` true). */
  | { readonly kind: 'boost'; readonly boost: BoostId; readonly x: number; readonly y: number; readonly on: boolean }
  /** A shot bounced off a machine here. */
  | { readonly kind: 'bounce'; readonly x: number; readonly y: number; readonly colour: Colour }
  | { readonly kind: 'core'; readonly x: number; readonly y: number }
  | { readonly kind: 'boss-start'; readonly boss: BossId; readonly id: EntityId }
  | { readonly kind: 'boss-warning'; readonly attack: string; readonly ticks: number }
  | { readonly kind: 'boss-attack'; readonly counter?: boolean; readonly attack: string; readonly stopped: boolean; readonly x: number; readonly y: number }
  | { readonly kind: 'boss-second' }
  | { readonly kind: 'boss-last' }
  /** A tap hit a mark or broke a weak spot. `combo` is the length of the row now, `amount` the damage. */
  | { readonly kind: 'boss-tap'; readonly on: 'mark' | 'spot'; readonly x: number; readonly y: number; readonly combo: number; readonly amount: number }
  /** The row reached a prize: `step` 0, 1 or 2. */
  | { readonly kind: 'boss-combo'; readonly step: 0 | 1 | 2; readonly combo: number }
  /** The small boss had enough and flies away. */
  | { readonly kind: 'boss-leave'; readonly boss: BossId; readonly x: number; readonly y: number }
  /** A machine did what it is known for: a keg burst, a blinker jumped (from `x`,`y` to `toX`,`toY`), a carrier dropped something, a parasol broke, a sandbag shed its ballast, a brake star opened its sail, a flashbulb went off, a jumper plug wired a machine (`toX`,`toY`) or, with `radius` 0, was destroyed and that machine lost its shield, a pip hopped (to `toX`), a hatch pod opened, an echo came back, a smaller nest egg came out, a spring box jumped (to `toX`,`toY`), a rag picker (`toX`,`toY`) ate what fell at `x`,`y`, a pinwheel threw its darts. A soap blower wrapped a machine (`toX`,`toY`) or, with both places the same, a bubble burst. `radius` is then that of the wrapped machine. */
  | { readonly kind: 'foe'; readonly foe: EnemyId; readonly x: number; readonly y: number; readonly toX: number; readonly toY: number; readonly radius: number }
  /** A trait just did something: new plates, a brood, a blink, a landing, a shell that opens (`on` false) or shuts, helpers, a weapon learned, a countdown that begins, hits (`on`) or is broken (`on` false), a pair of burners that goes out. */
  | { readonly kind: 'boss-trait'; readonly trait: BossTraitKind; readonly on: boolean; readonly x: number; readonly y: number }
  | { readonly kind: 'road'; readonly road: RoadId }
  /** Its last wave is over. */
  | { readonly kind: 'road-paid'; readonly road: RoadId }
  | { readonly kind: 'boss-death'; readonly boss: BossId; readonly x: number; readonly y: number }
  /** How a gamble at a visitor went. */
  | { readonly kind: 'gamble'; readonly tick: Tick; readonly won: boolean }
  | { readonly kind: 'draft-open'; readonly level: number; readonly visitor: Visitor | null }
  | { readonly kind: 'draft-close' }
  | { readonly kind: 'fusion'; readonly colour: FusionColour }
  | { readonly kind: 'run-end'; readonly won: boolean }
);
