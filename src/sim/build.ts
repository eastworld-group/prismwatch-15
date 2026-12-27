import { FLATS, STATS, type CardEffect, type FlatId, type HookId, type RobotDef, type RunConfig, type StatId, type WeaponId } from '../contracts';
import { COMBAT, GUN_AT, ROBOTS, VOLLEY, WEAPONS } from '../data';
import type { Build, Hook } from './run';

const weaponDefs = new Map(WEAPONS.map((w) => [w.id, w]));

/**
 * The same behaviour can come from a card, a module and the base with different numbers. Combat multiplies by `copies`,
 * so the stored numbers are the average. Whole numbers stay whole, because some of them count kills or ticks.
 * What runs on a clock or counts kills reads `each` instead: every copy keeps its own time and strength.
 * A few cannot be multiplied: two finishing thresholds are not one bigger threshold. Those keep the best of each number.
 */
export const BEST: ReadonlySet<HookId> = new Set<HookId>(['execute', 'tenth-shot', 'last-stand', 'repulse',
  'power-fan', 'power-burn', 'power-pull', 'power-echo', 'power-rush', 'power-chain', 'bomb-wide',
  'fire-line', 'wildfire', 'frost', 'thunder', 'airstrike', 'wingmen', 'ambush', 'guard', 'blackout']);
/** A second copy of these adds to this number. The others stay as they are. */
const SUMS: Partial<Record<HookId, string>> = {
  'burn-rounds': 'share', 'ice-rounds': 'slow', 'shock-rounds': 'share', 'blast-rounds': 'share', kindling: 'bonus', escort: 'count', 'power-freeze': 'ticks', 'bomb-heal': 'heal', 'emergency-weld': 'heal', 'opening-salvo': 'missiles',
};
function merge(hook: HookId, old: Hook | undefined, params: Hook['params']): Hook {
  if (!old) return { copies: 1, params, each: [params] };
  if (hook === 'quirk') return { copies: 1, params: { ...old.params, ...params }, each: [...old.each, params] };
  const next: Record<string, number> = {};
  for (const [k, v] of Object.entries(params)) {
    const before = old.params[k] ?? v;
    if (SUMS[hook]) { next[k] = k === SUMS[hook] ? before + v : Math.max(before, v); continue; }
    if (BEST.has(hook)) { next[k] = k === 'cooldown' || k === 'every' ? Math.min(before, v) : Math.max(before, v); continue; }
    const mean = (before * old.copies + v) / (old.copies + 1);
    next[k] = Number.isInteger(before) && Number.isInteger(v) ? Math.round(mean) : mean;
  }
  return { copies: old.copies + 1, params: next, each: [...old.each, params] };
}

/** Two ways to freeze: the one that comes more often, and the one that lasts longer. Everything else adds up. */
const join = (key: string, a: number | undefined, b: number) => a === undefined ? b : key === 'freezeEvery' ? Math.min(a, b) : key === 'freezeTicks' ? Math.max(a, b) : a + b;

/** Adds one card or permanent upgrade to a build. Weapons, ranks and fusions change the run itself, so the draft handles those. */
export function applyEffect(build: Build, effect: CardEffect): void {
  switch (effect.kind) {
    case 'stat': build.stats[effect.stat] += effect.amount * (build.base?.[effect.stat] ?? 1); break;
    case 'flat': build.flats[effect.flat] += effect.amount; break;
    case 'behaviour': build.hooks.set(effect.hook, merge(effect.hook, build.hooks.get(effect.hook), effect.params)); break;
    case 'weapon': {
      let mods = build.weapons.get(effect.weapon);
      if (!mods) build.weapons.set(effect.weapon, (mods = { add: {}, mul: {} }));
      for (const [k, v] of Object.entries(effect.add ?? {})) mods.add[k] = join(k, mods.add[k], v);
      for (const [k, v] of Object.entries(effect.mul ?? {})) mods.mul[k] = (mods.mul[k] ?? 1) * v;
      build.cache.clear();
      break;
    }
    case 'all': for (const each of effect.effects) applyEffect(build, each); break;
    default: break;
  }
}

export function robotOf(config: RunConfig): RobotDef {
  const robot = ROBOTS.find((r) => r.id === config.robot);
  if (!robot) throw new Error(`Unknown robot ${config.robot}`);
  return robot;
}

/** What a run starts with: the robot's passive and everything permanent. */
export function createBuild(config: RunConfig): Build {
  const stats = {} as Record<StatId, number>, flats = {} as Record<FlatId, number>;
  for (const id of STATS) stats[id] = 1;
  for (const id of FLATS) flats[id] = 0;
  const build: Build = { stats, flats, hooks: new Map(), weapons: new Map(), cache: new Map() };
  applyEffect(build, robotOf(config).passive.effect);
  for (const effect of config.effects) applyEffect(build, effect);
  build.base = { ...stats };
  if (config.revision26) build.gear = new Map(Array.from(build.weapons, ([id, { add }]) => [id, { count: add.count ?? 0, beams: add.beams ?? 0 }]));
  return build;
}

/** The robot's skill at this level. */
export function skillOf(config: RunConfig) {
  const { skill } = robotOf(config);
  if (!skill || config.gunTier < GUN_AT.skill) return null;
  let cooldown = skill.cooldownTicks, params: Record<string, number> = { ...skill.params };
  for (const up of skill.upgrades) if (config.gunTier >= up.tier) {
    params = { ...params, ...up.params };
    cooldown = up.cooldownTicks ?? cooldown;
  }
  return { id: skill.id, cooldown, params };
}

/** A weapon's numbers at this rank with every change applied. Missing stats read as undefined. Cached until the build changes. */
export function weaponStats(build: Build, weapon: WeaponId, rank: number): Readonly<Record<string, number>> {
  const key = weaponDefs.get(weapon)!.ranks[rank - 1]!.stats;
  let stats = build.cache.get(key);
  if (!stats) {
    const mods = build.weapons.get(weapon);
    // Every weapon has a power of 1 unless its data says otherwise, so levels can add to it.
    const next: Record<string, number> = { power: 1, ...key };
    if (key.bomb && mods?.add.roll) Object.assign(next, COMBAT.starRock, { bomb: 0 });
    if (mods) {
      for (const [k, v] of Object.entries(mods.add)) next[k] = join(k, next[k], v);
      const gear = build.gear?.get(weapon);
      if (gear) for (const k of ['count', 'beams'] as const) {
        // Half a shot waits for the next level.
        const cut = gear[k] - Math.round(gear[k] * VOLLEY.share[rank - 1]! - 0.01), all = next[k] ?? 0;
        if (gear[k] <= 0 || cut <= 0 || all - cut < 1) continue;
        next[k] = all - cut;
        for (const hurt of ['damage', 'dps']) if (next[hurt]) next[hurt] *= all / (all - cut);
      }
      for (const [k, v] of Object.entries(mods.mul)) if (next[k] !== undefined) next[k] *= v;
    }
    // Extra rockets share a single casing and each contributes its damage.
    if (next.bomb) {
      next.damage! *= next.count!;
      next.count = 1;
    }
    build.cache.set(key, (stats = next));
  }
  return stats;
}
