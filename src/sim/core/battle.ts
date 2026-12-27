import { PRESSURE } from '../../data/tour';
import type { BossId, Command, HurtBy, RoadId, RunConfig, SimEvent, SimState, TurretId, TwistId, WeaponId } from '../../contracts';
import { familyCounts, GUN_AT, STAGES, stageRules, STRETCHES, TUNING } from '../../data';
import { createTurret, turretStats } from '../combat/turrets';
import { Grid } from '../combat/grid';
import { createCombat } from '../combat/state';
import { crossroads, setRules, takeRoad } from './roads';
import { Rng } from '../rng';
import { skillOf } from '../build';
import type { Draft, Run } from '../run';
import { moveShots, groundPool, enemyPool, projectilePool, remover, type Enemies, type Fires, type Shots } from './pools';
import { removeFoe } from '../foes/enemies';
import type { Spawn } from './spawning';
import { shotKind } from '../combat/power';
import type { TraitClock } from '../foes/bossTraits';
import { tapClock, type TapClock } from '../foes/taps';
import type { ThreatPlan } from '../foes/threats';

export interface Battle extends Run {
  combat: ReturnType<typeof createCombat>;
  state: SimState & { enemies: Enemies; projectiles: Shots; ground: Fires };
  draft: Draft;
  events: SimEvent[];
  commands: Command[];
  /** Only the wave that runs now. */
  plan: Spawn[];
  cursor: number;
  /** The stage, Ascension and the road together. */
  rules: ReturnType<typeof stageRules> & { couriers: number };
  twists: readonly TwistId[];
  /** For tests: no machines come. */
  empty?: boolean;
  /** For tests: with Auto-aim off, no Power Shot and no skill either. */
  quiet?: boolean;
  /** Roads taken so far. */
  roads: RoadId[];
  /** The small boss of this road has come. */
  nested: boolean;
  growth: number;
  /** Health the city lost, by what took it. */
  hurtBy: { [K in HurtBy]?: number };
  bossClock: { start: number; /** How often it has hit the wall itself. */ blows: number; next: number; rest: number; sway: number; jamSlot: number; jamUntil: number; traits?: TraitClock; taps: TapClock; /** Set while a boss leaps: the point of its sway where it lands. */ land?: number; /** Its health has once been low enough for the last moves. */ crossed?: boolean };
  bolts: number;
  moveShots: ReturnType<typeof moveShots>;
  nextId: number;
  shotCount: number;
  /** Optional bot telemetry. Never used to decide gameplay. */
  slugs?: { fired: number; hit: number };
  repulseReady: number;
  turretDamage: Partial<Record<TurretId, number>>;
  turretStats: ReturnType<typeof turretStats>[];
  damage: Partial<Record<WeaponId, number>>;
  /** The same pool as state.ground. */
  fires: Fires;
  /** The robot's skill at this level. */
  skill: ReturnType<typeof skillOf>;
  /** The boss of the last wave has been on the field. */
  metBoss: boolean;
  elites: number;
  bosses: BossId[];
  blocked: number;
  bombs: { popped: number; landed: number };
  perfects: number;
  /** Its own generator, so the bombs never change what else happens. */
  threatRng: Rng;
  threatPlan: ThreatPlan;
  removeFire(i: number): void;
  removeEnemy(i: number): void;
  removeShot(i: number): void;
  // Scratch space, valid only between spawning and base hits.
  grid: Grid;
  selected: Uint8Array;
  /** A Power Shot is dealing damage now, which a beacon cannot halve. */
  piercing: boolean;
  powerDamage: number;
  deaths: { count: number; enemy: Uint16Array; source: Uint16Array; secondary: Uint8Array };
}

/** Who comes when. Drawn apart from everything else, so a run plays the same whether anybody looks or not. */
function stopsOf({ plans, seed }: RunConfig): SimState['stops'] {
  if (!plans) return TUNING.visitors;
  const rng = new Rng(seed ^ 0x3c6ef372), { pool, early, waves } = TUNING.guests, first = rng.int(early), second = (first + 1 + rng.int(pool.length - 1)) % pool.length;
  return { ...Object.fromEntries(STRETCHES.map(s => [s.from - 1, 'crossroads'])), 1: 'planner', [waves[0][rng.int(2)]!]: pool[first]!, [waves[1][rng.int(2)]!]: pool[second]! };
}

export function createBattle(config: RunConfig, draft: Draft): Battle {
  const stage = STAGES.find(s => s.id === config.stage);
  if (!stage || !config.loadout.length) throw new Error('Expected a stage and a starting weapon');
  const combatRng = new Rng(config.seed);
  const build = draft.createBuild(config);
  const main = config.loadout[0]!;
  const quirks = build.hooks.has('quirk'), combat = createCombat(quirks);
  const enemies = { ...enemyPool(), ...combat.burns, ...(quirks ? combat.marks : {}) };
  const projectiles = { ...projectilePool(), lives: combat.lives };
  const fires = { ...groundPool(), ...combat.patches };
  const events: SimEvent[] = [];
  const skill = skillOf(config), { flats } = build, hp = TUNING.baseHp + flats['base-hp'];
  const turrets = config.turrets.map(createTurret);
  const usesMax = config.gunTier >= GUN_AT.skillTwice ? 2 : 1;
  const state: Battle['state'] = {
    config, tick: 0, phase: 'combat', wave: 1, waveTick: 0,
    hp, maxHp: hp, level: 1, light: 0,
    lightNeeded: TUNING.energyFirstLevel + TUNING.energyPerLevel,
    picksOwed: flats['start-picks'], spared: 0, rerollsLeft: TUNING.rerolls + flats.rerolls, bansLeft: TUNING.bans + flats.bans, kills: 0,
    fusions: [], cards: [], ...(config.revision24 && { steps: familyCounts([]), picked: [] }), plan: null, stops: stopsOf(config), road: null, roadsPaid: [], draft: null, enemies, projectiles, ground: fires,
    skill: skill && { id: skill.id, cooldown: 0, cooldownMax: Math.ceil(skill.cooldown / build.stats['skill-rate']), active: 0, uses: usesMax, usesMax },
    turrets, power: { kind: shotKind(config.robot), charge: 1, shots: 0, windup: 0, to: null, waited: 0, rush: 0, flights: [] }, threats: [], boost: null, barrier: null, boss: null, cores: 0,
    aim: { x: TUNING.gun.x, y: 0, auto: false, handUntil: 0 }, coins: 0,
    weapons: [{ weapon: main, rank: 1, cooldown: 0, targets: [], ramp: 0,
      end: main === 'lance-laser' ? { x: TUNING.gun.x, y: 0 } : null }],
  };
  for (const { weapon, rank } of config.ready ?? []) state.weapons.push({ weapon, rank, cooldown: 0, targets: [], ramp: 0, end: null });
  const turretDamage: Battle['turretDamage'] = {};
  Object.assign(combat.progress, { turretDamage });
  const twists = config.endless ? [] : stage.twists, rules = { ...stageRules(config.ascension, twists), couriers: 0 };
  const drop = remover(enemies);
  const run: Battle = {
    crossroads() { return crossroads(this); }, takeRoad(road) { takeRoad(this, road); },
    state, draft, build, combatRng, draftRng: new Rng(config.seed ^ 0x9e3779b9),
    events, emit(event) { events.push(event); }, commands: [],
    plan: [], cursor: 0, nextId: 1,
    rules, twists, roads: [], nested: false, growth: config.endless ? TUNING.stageHp[config.stage - 1]! * (config.endlessPressure ? PRESSURE.start : TUNING.endlessStart) : 1, hurtBy: {}, bossClock: { start: 0, blows: 0, next: 0, rest: 0, sway: 0, jamSlot: -1, jamUntil: 0, taps: tapClock() },
    bolts: 0, moveShots: moveShots(projectiles),
    shotCount: 0, repulseReady: 0, damage: {}, turretDamage, turretStats: turrets.map(turretStats),
    skill, metBoss: false, elites: 0, bosses: [], blocked: 0, bombs: { popped: 0, landed: 0 }, perfects: 0, threatRng: new Rng(config.seed ^ 0x51ed270b), threatPlan: [],
    combat,
    fires, removeFire: remover(fires), removeEnemy(i) { removeFoe(this, i, drop); }, removeShot: remover(projectiles),
    grid: new Grid(enemies), piercing: false, powerDamage: 0, selected: new Uint8Array(enemies.capacity),
    deaths: {
      count: 0, enemy: new Uint16Array(enemies.capacity),
      source: new Uint16Array(enemies.capacity), secondary: new Uint8Array(enemies.capacity),
    },
  };
  // What he wears can change the rules too, from the first wave on.
  setRules(run);
  return run;
}
