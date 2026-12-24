/** Simulation time. 60 ticks are one second at x1. A tick never changes length. */
export type Tick = number;
/** Unique for a whole run and never reused, so the renderer can tell a recycled slot from the same enemy. */
export type EntityId = number;

export const TICKS_PER_SECOND = 60;
/** The field in world units. The renderer scales it to the screen. y grows downward, and the robot guards the base at the bottom. */
export const FIELD_W = 540;
export const FIELD_H = 960;

export type Speed = 1 | 2 | 4;
export const SPEEDS: readonly Speed[] = [1, 2, 4];

export type Colour = 'red' | 'green' | 'blue';
export type FusionColour = 'yellow' | 'cyan' | 'magenta';

export type WeaponId =
  | 'popgun'
  | 'lance-laser' | 'siege-rocket' | 'scorch-jet'
  | 'seeker-missiles' | 'rail-driver' | 'arc-coil'
  | 'cryo-beam' | 'gravity-charge' | 'shield-pylon'
  | 'buzz-blade'
  | 'ray-gun' | 'sonic-horn';
export type BossId = 'rivetmaw' | 'spindle-nest' | 'kilnback' | 'splitjaw' | 'hail-cabinet' | 'siege-parliament'
  | 'shuttlewight' | 'ladlejack' | 'twinpane' | 'hollow-crown' | WastesBossId | FoundryBossId | SkyBossId;
/** Stages 11 to 20: each bends one rule. */
export type WastesBossId = 'salt-strider' | 'podmother' | 'dredger' | 'prism-idol' | 'dead-channel' | 'cinderbell' | 'frostvault' | 'storm-organ' | 'scrap-surgeon' | 'iron-regent';
/** Stages 21 to 30: each bends two. */
export type FoundryBossId = 'slag-barge' | 'the-press' | 'coil-serpent' | 'thousand-eyes' | 'white-engine' | 'assembler-nine' | 'red-crucible' | 'belt-hydra' | 'core-keeper' | 'first-machine';
/** From stage 31 on, from the Moon to the Black Hole. Some come back once with a new trick, see `REMATCHES` in src/data/skyBosses.ts. */
export type SkyBossId = 'night-ferry' | 'gravel-gert' | 'sir-squall' | 'hard-cash' | 'miss-cutoff' | 'last-call' | 'captain-kipper' | 'mr-sunday' | 'madame-encore' | 'roaring-forty' | 'limelight' | 'dead-letter' | 'old-noon' | 'high-tea' | 'queen-selene' | 'crater-jack'
  | 'inkwell' | 'the-visitors' | 'lady-lumen' | 'the-landlord';
/** What a run is about, chosen after its first wave. The first seven are families, see src/data/plans.ts. */
export type PlanId = 'fire' | 'ice' | 'shock' | 'blast' | 'swarm' | 'force' | 'city' | 'glass' | 'fortress' | 'big-gun' | 'collector' | 'boss-hunter' | 'treasure';
export type RoadId = 'quiet' | 'short-cut' | 'supply' | 'storm' | 'nest' | 'patrol' | 'minefield' | 'racetrack';
/** Bosses live in the enemy pool too, so weapons need no special case. */
/** `warhead` and `dart` are falling missiles: they come down at a slant, speed up, and blow up on the city. A `meteor` does the same, but it is heavy and starts slowly. */
export type EnemyId = 'warhead' | 'dart' | 'scout' | 'swarmer' | 'hulk' | 'warden' | 'splitter' | 'mender' | 'weaver' | 'bomber'
  | 'keg' | 'blinker' | 'carrier' | 'parasol' | 'skipper' | 'lodestone'
  | 'sandbag' | 'jumper-plug' | 'brake-star' | 'flashbulb'
  | 'pip' | 'hatch-pod' | 'triplets' | 'echo'
  | 'drummer' | 'nest-egg' | 'shutter' | 'spring-box' | 'ragpicker' | 'pinwheel' | 'crawler' | 'soap-blower'
  | 'meteor' | BossId;
/** Seven sets of items. Cosmo is only found from space on, see `COSMO_FROM`. Each has two weapons, a special one that both can be merged into, a backpack and four pieces of armour. */
export const SETS = ['rook', 'juno', 'nix', 'hive', 'isla', 'bram', 'cosmo'] as const;
export type SetId = (typeof SETS)[number];
/** There is one robot, Rusty. The set of the weapon he wears decides how he fights. `rusty` is him with his popgun. */
export type RobotId = 'rusty' | SetId;
export type SkillId = 'barrage' | 'overdrive' | 'swarm' | 'deep-freeze' | 'bulwark' | 'eclipse' | 'moonrise';
/** Guns the player buys and puts on the city wall. They find their own targets. */
export type TurretId = 'missile-rack' | 'chatter-gun' | 'spark-pole' | 'cold-lamp' | 'scrap-mortar' | 'repair-crane';
export type CardId = string;
/** The six places on Rusty that wear an item. */
export const SLOTS = ['gun', 'pack', 'armour', 'core', 'helmet', 'glove'] as const;
export type ItemSlot = (typeof SLOTS)[number];
/** D, C, B, A, S, SS, SSS, Legendary, Mythic. */
export const ITEM_TIERS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type ItemTier = (typeof ITEM_TIERS)[number];
/** One of the two weapons of a set, or 2 for its special weapon. */
export type GunBuild = 0 | 1 | 2;
/** One of the twenty-one weapons. What Rusty holds decides how he fights and how he looks. */
export type GunId = `${SetId}-${GunBuild}`;
/** A kind of item, without its tier: "rook-0" is a weapon, "rook-armour" a piece of armour. */
export type ItemKind = GunId | `${SetId}-${Exclude<ItemSlot, 'gun'>}`;
/** Kind and tier, for example "rook-0:2" or "isla-core:5". Equal keys are equal items, so a bag is only counts. */
export type ItemKey = `${ItemKind}:${ItemTier}`;
export type CrateId = 'salvage' | 'prime' | 'star';
export type StageId = number;
