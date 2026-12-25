import { killed } from './quirks';
import type { HurtBy } from '../../contracts';
import { ELITE, ENEMIES, FOES, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { fallen } from '../foes/tricks';
import { fused } from './fusions';
import { blast, ignite } from './ground';
import { atLeast, worth } from './power';
import { launch, launchFromRack, salvo } from './launch';
import { absorb, hitGrowth, onBaseHit } from './skills';
import { freeze } from './statuses';
import { seekers, target } from './targeting';
import { splash } from './damage';
import { alight, statsOf, WALL } from './state';

function onKill(run: Battle, i: number, source: number) {
  const { enemies: e, tick } = run.state;
  const x = e.x[i]!, y = e.y[i]!;
  const { hooks, stats } = run.build;
  const scale = stats['splash-radius'];
  if (fused(run, 'yellow')) {
    const yellow = TUNING.fusion.yellow;
    blast(run, source, x, y, yellow.radius * scale, e.maxHp[i]! * yellow.damageShare, 'yellow', -1, 0, true);
  }
  const lock = hooks.get('lock-blast');
  if (e.lit[i] && lock) {
    blast(run, source, x, y, lock.params.radius! * scale, e.maxHp[i]! * lock.params.share! * lock.copies, 'yellow', -1, 0, true);
  }
  const shards = hooks.get('ice-shards');
  if (shards && e.frozenUntil[i]! > tick) {
    const next = target(run, seekers);
    if (next >= 0) for (let j = 0; j < shards.params.count! * shards.copies; j++) {
      launch(run, source, 'mini-missile', next, atLeast(run, shards.params.damage!, source), 1, x, y, true);
    }
  }
  const free = hooks.get('free-missile');
  if (free) {
    const next = target(run, seekers);
    if (next >= 0) launchFromRack(run, source, next, atLeast(run, free.params.damage!, source), 0, true);
  }
}

export function resolveDeaths(run: Battle) {
  const { state, deaths } = run;
  if (!deaths.count) return;
  const e = state.enemies;
  // Machines may have moved to other slots since the last time, and what bursts here must not hit the old ones.
  run.grid.rebuild();
  const frost = state.weapons.findIndex(w => w.weapon === 'cryo-beam');
  const ice = frost < 0 ? undefined : statsOf(run, frost);
  let kegs = 0;
  // A blast can append more victims. Keep all indices stable until the queue is empty.
  for (let j = 0; j < deaths.count; j++) {
    const i = deaths.enemy[j]!;
    const points = e.points[i]!;
    state.kills++;
    const { hooks } = run.build;
    const wall = deaths.source[j]! >= WALL, source = wall ? 0 : deaths.source[j]!;
    killed(run, i, wall, deaths.secondary[j]!);
    if (state.skill?.id === 'overdrive' && state.skill.active) state.skill.active += run.skill!.params.extend!;
    const swap = hooks.get('hot-swap');
    if (swap && !wall && state.weapons[source]!.weapon === 'lance-laser') run.combat.progress.hotUntil = state.tick + swap.params.ticks! * swap.copies;
    for (const salvage of hooks.get('salvage')?.each ?? []) {
      if (state.kills % salvage.every! === 0) run.draft.gainEnergy(run, salvage.energy! / TUNING.energyPerPoint);
    }
    const blackout = hooks.get('blackout');
    if (blackout && state.kills % blackout.params.every! === 0) {
      for (let k = 0; k < e.count; k++) {
        if (e.hp[k]! > 0 && e.y[k]! >= 0) freeze(run, source, k, blackout.params.ticks!);
      }
    }
    const wild = hooks.get('wildfire')?.params;
    if (wild && alight(run, i) && run.fires.count < wild.most!) ignite(run, 0, e.x[i]!, e.y[i]!, wild.radius! * run.build.stats['splash-radius'], worth(run, wild.share!), wild.ticks!);
    const { drones } = run.combat.progress, owed = drones.length;
    for (const hunter of hooks.get('hunter')?.each ?? []) if (state.kills % hunter.every! === 0) drones.push(hunter.damage!);
    // Only a direct kill launches it, so drones cannot feed themselves. One that is owed waits for the next.
    if (!deaths.secondary[j]) for (let k = Math.max(1, drones.length - owed); k && drones.length; k--) salvo(run, 1, atLeast(run, drones.shift()!, source), true, 1, false, source);
    if (e.elite[i]) run.elites++;
    run.draft.gainEnergy(run, points);
    run.emit({
      tick: state.tick, kind: 'death', id: e.id[i]!, enemy: ENEMIES[e.kind[i]!]!.id,
      x: e.x[i]!, y: e.y[i]!, light: points * TUNING.energyPerPoint * run.build.stats.energy, elite: !!e.elite[i],
    });
    // Even secondary kills can shatter. Each body enters this queue only once.
    if (ice?.shatter && e.frozenUntil[i]! > state.tick) {
      splash(run, frost, e.x[i]!, e.y[i]!, ice.shardRadius! * run.build.stats['splash-radius'], ice.shatter, 'blue', i);
    }
    if (!deaths.secondary[j]) onKill(run, i, deaths.source[j]!);
    kegs += fallen(run, i, source, kegs);
  }
  deaths.count = 0;
  for (let i = e.count - 1; i >= 0; i--) if (e.hp[i]! <= 0) run.removeEnemy(i);
}

/** Takes health from the city and remembers what did it. */
export function hurt(run: Battle, amount: number, by: HurtBy) {
  const s = run.state, taken = Math.min(s.hp, amount);
  if (taken > 0 && s.market === 'watching') delete s.market;
  s.hp -= taken;
  run.hurtBy[by] = (run.hurtBy[by] ?? 0) + taken;
}

export function baseHits(run: Battle) {
  const { baseLine } = TUNING;
  const { state } = run;
  const e = state.enemies;
  // Repulse may save other enemies on the line, so resolve simultaneous contacts by id.
  while (state.hp > 0) {
    let first = -1;
    for (let i = 0; i < e.count; i++) {
      if (e.hp[i]! > 0 && e.y[i]! >= baseLine && (first < 0 || e.id[i]! < e.id[first]!)) first = i;
    }
    if (first < 0) break;
    const def = ENEMIES[e.kind[first]!]!;
    const contact = def.contactDamage * (e.elite[first] ? ELITE.contactDamage : 1) * (def.id === 'nest-egg' ? FOES.nestEgg.bite[e.timer[first]!]! : 1);
    const x = e.x[first]!, points = e.points[first]!;
    run.removeEnemy(first);
    const amount = absorb(run, contact * hitGrowth(run), x);
    resolveDeaths(run);
    // Stopped by the barrier: as good as shot down, so a shield never costs the player cards.
    if (!amount) { run.draft.gainEnergy(run, points); continue; }
    hurt(run, amount, def.id);
    onBaseHit(run);
    // Thin Ice can drop an icicle on the next machine in line. Settle its slot first.
    resolveDeaths(run);
    run.emit({ tick: state.tick, kind: 'base-hit', enemy: def.id, x, amount, hp: state.hp });
  }
}
