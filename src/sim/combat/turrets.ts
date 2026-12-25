import { Q } from '../../data/quirks';
import { repaired, traits, wallRate } from './quirks';
import { FIELD_H, FIELD_W, TICKS_PER_SECOND, type RunConfig, type TurretState, type WeaponId } from '../../contracts';
import { COMBAT, ENEMIES, TURRET, TURRETS } from '../../data';
import type { Battle } from '../core/battle';
import { fallSpeed } from '../foes/fall';
import { damage, splash } from './damage';
import { jump } from './fusions';
import { ignite } from './ground';
import { launch } from './launch';
import { raiseBarrier } from './skills';
import { WALL, type Stats } from './state';
import { BEAM_PERIOD, chill, freeze } from './statuses';

type Placement = RunConfig['turrets'][number];

export function turretStats({ turret, level }: Placement): Stats {
  const def = TURRETS.find(t => t.id === turret)!;
  const stats = { ...def.stats };
  for (const step of def.steps) if (level >= step.level) Object.assign(stats, step.stats);
  return stats;
}

export function createTurret(placement: Placement): TurretState {
  const { x, y } = TURRET.pads[placement.pad]!;
  const cooldownMax = turretStats(placement).cooldown!;
  return { ...placement, x, y, cooldownMax, cooldown: placement.turret === 'repair-crane' ? cooldownMax : 0,
    aimX: x, aimY: 0, targets: [] };
}

function power(run: Battle, t: TurretState) {
  const { stats } = run.build;
  return (1 + TURRET.power * (t.level - 1)) * (1 + TURRET.robotShare * (stats.damage - 1)) * stats['turret-power'] * (t.link ?? 1);
}

// Damage and chains expect a weapon slot. Supply its colour with neutral weapon stats
// and a separate ledger. Pools, events and the death queue stay shared.
function attack(run: Battle, t: TurretState, weapon: WeaponId, hit: (wall: Battle) => void) {
  const weapons = [{ weapon, rank: 1, cooldown: 0, targets: [], ramp: 0, end: null }];
  const stats = { ...run.build.stats, damage: 1, 'damage-red': 1, 'damage-green': 1, 'damage-blue': 1 };
  const wall: Battle = { ...run, state: { ...run.state, weapons }, damage: {},
    build: { ...run.build, stats, weapons: new Map(), cache: new Map() } };
  const { deaths } = run, before = deaths.count;
  hit(wall);
  // Not the kill of any weapon.
  deaths.source.fill(WALL, before, deaths.count);
  const total = wall.damage[weapon];
  if (total) run.turretDamage[t.turret] = (run.turretDamage[t.turret] ?? 0) + total;
}

function pick(run: Battle, t: TurretState, stats: Stats) {
  const e = run.state.enemies;
  let best = -1, score = -Infinity;
  for (let i = 0; i < e.count; i++) {
    const x = e.x[i]!, y = e.y[i]!;
    if (e.hp[i]! <= 0 || y < 0 || y > FIELD_H || x < 0 || x > FIELD_W || run.selected[i]) continue;
    const dx = x - t.x, dy = y - t.y;
    const value = t.turret === 'scrap-mortar' ? run.grid.circle(x, y, stats.splash!)
      : t.turret === 'chatter-gun' ? -(dx * dx + dy * dy) : y;
    if (value > score || (value === score && e.id[i]! < e.id[best]!)) {
      best = i;
      score = value;
    }
  }
  return best;
}

function lead(run: Battle, t: TurretState, i: number, speed: number) {
  const e = run.state.enemies;
  const hovers = ENEMIES[e.kind[i]!]!.id === 'bomber' && e.y[i] === e.prevY[i];
  const vx = e.vx[i]! || e.x[i]! - e.prevX[i]!, vy = hovers ? 0 : fallSpeed(run, i);
  // Refine the predicted position using the flight time to the previous estimate.
  for (let n = 0; n < 4; n++) {
    const dx = t.aimX - t.x, dy = t.aimY - t.y;
    const ticks = Math.sqrt(dx * dx + dy * dy) / speed;
    t.aimX = e.x[i]! + vx * ticks;
    t.aimY = e.y[i]! + vy * ticks;
  }
}

function spark(run: Battle, t: TurretState, i: number, stats: Stats, amount: number) {
  const { enemies: e, tick } = run.state;
  run.emit({ tick, kind: 'arc', from: { x: t.x, y: t.y }, to: { x: t.aimX, y: t.aimY }, colour: 'magenta', rail: false });
  attack(run, t, 'arc-coil', wall => {
    damage(wall, 0, i, amount, true);
    jump(wall, 0, t.aimX, t.aimY, i, amount, stats.jumps! - 1, COMBAT.jumpRange, 'magenta');
  });
  for (let j = 0; j < e.count; j++) {
    if (!run.combat.chained[j]) continue;
    t.targets.push(e.id[j]!);
    if (stats.stunTicks) freeze(run, 0, j, stats.stunTicks);
  }
}

export function fireTurrets(run: Battle) {
  const s = run.state, e = s.enemies;
  if (s.phase !== 'combat') return;
  const c = run.combat.progress.clocks, signal = !!c.signalLeft;
  if (signal) c.signalLeft = c.signalLeft! - 1;
  for (let slot = 0; slot < s.turrets.length; slot++) {
    const t = s.turrets[slot]!, stats = run.turretStats[slot]!;
    if (t.cooldown) t.cooldown = Math.max(0, t.cooldown - wallRate(run));
    if (t.turret === 'repair-crane') {
      if (!s.waveTick && stats.barrier) {
        // On top of what Bram raises each wave.
        raiseBarrier(run, stats.barrier, stats.barrier + (run.skill?.params.wave ?? 0));
      }
      if (!t.cooldown) {
        // Rusty's damage does not mend walls, and one repair never brings back more than a small share of the city.
        const heal = stats.heal! * (1 + TURRET.power * (t.level - 1)) * run.build.stats['turret-power'] * (t.link ?? 1);
        const before = s.hp;
        s.hp = Math.min(s.maxHp, s.hp + Math.min(heal, s.maxHp * TURRET.mostRepair) * run.rules.repair);
        repaired(run, before);
        t.cooldown = t.cooldownMax;
      }
      continue;
    }
    t.targets.length = 0;
    if (!signal && t.cooldown && t.turret !== 'cold-lamp') continue;
    run.selected.fill(0, 0, e.count);
    const first = pick(run, t, stats);
    if (first < 0) continue;
    t.aimX = e.x[first]!;
    t.aimY = e.y[first]!;
    const amount = stats.damage! * power(run, t);
    if (!t.cooldown || t.turret === 'cold-lamp') barrel(run, slot, first, amount);
    if (!t.cooldown && traits(run)?.barrels) barrel(run, slot, first, amount * Q.barrel, Q.shotOffset);
    if (signal) barrel(run, slot, first, amount * Q.signal, -Q.shotOffset);
    if (!t.cooldown) t.cooldown = t.cooldownMax;
  }
}

function barrel(run: Battle, slot: number, first: number, amount: number, offset = 0) {
  const s = run.state, t = s.turrets[slot]!, stats = run.turretStats[slot]!, e = s.enemies, source = WALL + slot;
  if (offset) run.selected.fill(0, 0, e.count);
  if (t.turret === 'spark-pole') spark(run, t, first, stats, amount);
  else if (t.turret === 'scrap-mortar') {
    // Rise out of the tube before turning toward the crowd.
    launch(run, source, 'rocket', first, amount, t.level, t.x + offset, t.y, false, 1, 0, -1);
  } else if (t.turret === 'chatter-gun') {
    lead(run, t, first, stats.speed!);
    const dx = t.aimX - t.x, dy = t.aimY - t.y;
    for (let j = 0; j < stats.count!; j++) {
      launch(run, source, 'slug', first, amount, t.level, t.x + offset, t.y, false, 1, dx, dx || dy ? dy : -1);
    }
  } else {
    for (let j = 0; j < stats.count!; j++) {
      let i = j ? pick(run, t, stats) : first;
      // More missiles than enemies: go round again.
      if (i < 0 && t.turret === 'missile-rack') { run.selected.fill(0, 0, e.count); i = pick(run, t, stats); }
      if (i < 0) break;
      run.selected[i] = 1;
      if (t.turret === 'missile-rack') launch(run, source, 'missile', i, amount, t.level, t.x + offset, t.y);
      else {
        t.targets.push(e.id[i]!);
        chill(run, 0, i, stats);
        if (!t.cooldown || offset) attack(run, t, 'cryo-beam', wall => damage(wall, 0, i, amount, true));
      }
    }
  }
}

export function wallImpact(run: Battle, source: number, enemy: number, x: number, y: number, amount: number, hits: number) {
  const t = run.state.turrets[source - WALL]!, stats = run.turretStats[source - WALL]!;
  const mortar = t.turret === 'scrap-mortar';
  attack(run, t, mortar ? 'siege-rocket' : 'popgun', wall => {
    if (hits) {
      for (let j = 0; j < hits; j++) damage(wall, 0, run.combat.line[j]!, amount, true);
    } else if (stats.splash) splash(wall, 0, x, y, stats.splash, amount, mortar ? 'red' : 'green');
    else if (enemy >= 0) damage(wall, 0, enemy, amount, true);
  });
  if (stats.fire && run.fires.count < run.fires.capacity) {
    ignite(run, 0, x, y, stats.splash!, amount * stats.fireShare!, stats.fire);
    // Fire does not use rank. Zero marks a mortar crater for the separate damage tally.
    run.combat.patches.rank[run.fires.count - 1] = 0;
  }
}

export function burnCraters(run: Battle) {
  const { fires: f, state: s } = run;
  const mortar = s.turrets.find(t => t.turret === 'scrap-mortar');
  if (!mortar) return;
  for (let i = 0; i < f.count; i++) {
    if (run.combat.patches.rank[i] || f.nextHit[i]! > s.tick) continue;
    const duration = Math.min(BEAM_PERIOD, f.remaining[i]!);
    run.combat.steady = true;
    attack(run, mortar, 'siege-rocket', wall => splash(wall, 0, f.x[i]!, f.y[i]!, f.radius[i]!,
      f.dps[i]! * duration / TICKS_PER_SECOND, 'red', -1, true));
    run.combat.steady = false;
    f.nextHit[i]! += duration;
  }
}
