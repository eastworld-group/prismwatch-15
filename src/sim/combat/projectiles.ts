import { bladeHit, cannonball, collisions, dive, extra, front, rock, spin, traits } from './quirks';
import { Q } from '../../data/quirks';
import { FIELD_H, FIELD_W, PROJECTILE_KINDS, type ProjectileKind } from '../../contracts';
import { COMBAT, SWARM, TUNING } from '../../data';
import { weaponStats } from '../build';
import type { Battle } from '../core/battle';
import { cuts, moveBlade, starCut } from './blade';
import { damage } from './damage';
import { flyFront } from './fronts';
import { anotherRound, breakRock, crater, finale } from './legends';
import { trace } from './rays';
import { flyBounce } from './ricochet';
import { arrived, prey } from './swarm';
import { directHit, fused } from './fusions';
import { aftermath, blast, gravity } from './ground';
import { wallImpact } from './turrets';
import { gripOn } from '../foes/fall';
import { WALL, isBoss, statsOf, type Stats } from './state';
import { radiusOf, seekers, target } from './targeting';

function trackedEnemy(run: Battle, i: number, id: number, retarget: boolean, homing: boolean): number {
  const { enemies: e, projectiles: p } = run.state;
  let slot = id ? p.targetSlot[i]! : -1;
  if (id && (slot >= e.count || e.id[slot] !== id)) {
    slot = e.id.indexOf(id);
    if (slot >= e.count) slot = -1;
  }
  const outside = !homing && p.source[i]! >= WALL && (e.x[slot]! < 0 || e.x[slot]! > FIELD_W || e.y[slot]! > FIELD_H);
  if (slot < 0 || e.hp[slot]! <= 0 || e.y[slot]! < 0 || outside) {
    slot = !retarget ? -1 : homing ? prey(run, p.source[i]!, p.damage[i]!) : target(run, seekers);
    p.target[i] = slot < 0 ? 0 : e.id[slot]!;
  }
  if (slot >= 0) p.targetSlot[i] = slot;
  return slot;
}

function impact(run: Battle, i: number, enemy: number, kind: ProjectileKind, stats: Stats, alignedHits = 0) {
  const { projectiles: p } = run.state;
  const x = p.aimX[i]!, y = p.aimY[i]!, rank = p.rank[i]!;
  const amount = p.damage[i]!, source = p.source[i]!, last = kind !== 'charge' && !!p.size[i];
  if (source >= WALL) {
    wallImpact(run, source, enemy, x, y, amount, alignedHits);
    run.removeShot(i);
    return;
  }
  if (kind === 'missile' || kind === 'queen') arrived(run, i);
  if (p.secondary[i]) {
    if (kind === 'rocket') cannonball(run, x, y, amount);
    else if (enemy >= 0) damage(run, source, enemy, amount, true);
    if (kind === 'drone' && --run.combat.lives[i]! > 0) {
      p.target[i] = 0;
      if (p.size[i]) { p.damage[i]! /= Q.queen; p.size[i] = 0; }
      if (p.last[i]) p.age[i] = Q.workerTicks;
      return;
    }
    run.removeShot(i);
    return;
  }
  run.removeShot(i);
  if (kind === 'charge') {
    gravity(run, source, x, y, amount, rank);
    return;
  }
  if (enemy >= 0) directHit(run, source, enemy, amount, stats, alignedHits);
  aftermath(run, source, x, y, enemy, amount, stats);
  if (kind === 'rocket') crater(run, x, y);
  if (last) finale(run, x, y);
  if (kind === 'queen') blast(run, source, x, y, SWARM.queen.radius * run.build.stats['splash-radius'], amount * SWARM.queen.share, 'green', enemy);
  const cluster = run.build.hooks.get('cluster-warheads')?.params;
  if ((kind === 'missile' || kind === 'queen') && cluster) {
    blast(run, source, x, y, cluster.radius! * run.build.stats['splash-radius'], amount * cluster.share!, 'green', enemy);
  }
}

function coast(run: Battle, i: number) {
  const p = run.state.projectiles;
  p.prevX[i] = p.x[i]!;
  p.prevY[i] = p.y[i]!;
  const x = p.x[i]! + p.vx[i]!, y = p.y[i]! + p.vy[i]!;
  p.x[i] = x;
  p.y[i] = y;
  if (x < 0 || x > FIELD_W || y < 0 || y > FIELD_H) run.removeShot(i);
}

/** With nothing left to hunt, a helper shot circles above the city for a while, then leaves at the top. Each keeps its own distance, so they do not fly in one heap. */
function circle(run: Battle, i: number, speed: number) {
  const p = run.state.projectiles, { ticks, x, y, near, step, rings, turn } = COMBAT.waiting;
  const leaving = ++p.idle[i]! > ticks;
  const dx = p.x[i]! - x, dy = p.y[i]! - y, distance = Math.max(1, Math.sqrt(dx * dx + dy * dy));
  const radius = near + p.id[i]! % rings * step, pull = Math.max(-1, Math.min(1, (radius - distance) / radius));
  const scale = speed / distance / Math.sqrt(1 + pull * pull);
  const toX = leaving ? 0 : (dx * pull - dy) * scale, toY = leaving ? -speed : (dy * pull + dx) * scale;
  let vx = p.vx[i]! + (toX - p.vx[i]!) * turn, vy = p.vy[i]! + (toY - p.vy[i]!) * turn;
  const now = Math.sqrt(vx * vx + vy * vy);
  // It has no direction yet when it starts under an empty sky.
  if (now < 0.01) { vx = 0; vy = -speed; } else { vx *= speed / now; vy *= speed / now; }
  p.vx[i] = vx;
  p.vy[i] = vy;
  if (leaving) return coast(run, i);
  p.prevX[i] = p.x[i]!;
  p.prevY[i] = p.y[i]!;
  p.x[i]! += vx;
  p.y[i]! += vy;
}

function slug(run: Battle, i: number, stats: Stats) {
  const { projectiles: p, enemies: e } = run.state;
  const wall = p.source[i]! >= WALL;
  const limit = wall ? stats.pierce! : 1 + Math.max(stats.pierce ?? 0, Number(fused(run, 'cyan')));
  const vx = p.vx[i]!, vy = p.vy[i]!, { entry } = run.combat;
  let hits = trace(run, p.x[i]!, p.y[i]!, vx, vy, limit, true);
  if (!hits || entry[0]! > 1) return coast(run, i);
  // It is spent on the first enemy and carries on only a little way behind it.
  if (!wall && run.slugs) run.slugs.hit++;
  const furthest = entry[0]! + TUNING.slugCarry / Math.sqrt(vx * vx + vy * vy);
  while (entry[hits - 1]! > furthest) hits--;
  const first = run.combat.line[0]!;
  p.aimX[i] = e.x[first]!;
  p.aimY[i] = e.y[first]!;
  impact(run, i, first, 'slug', stats, hits);
}

function blade(run: Battle, i: number, stats: Stats) {
  const { projectiles: p, enemies: e } = run.state;
  const { blades } = run.combat.progress;
  const id = p.id[i]!, flight = blades[id]!, width = p.size[i] || stats.width!;
  const jumping = starCut(p, i, flight, e, stats);
  if (!jumping) moveBlade(p, i, flight);
  if (!jumping && !p.secondary[i]) spin(run, i, flight.age === flight.turn, stats.width!);
  for (let j = 0; j < e.count; j++) {
    if (!cuts(p, i, flight, width, e, j)) continue;
    if (p.secondary[i]) { extra(run, j, p.damage[i]!); continue; }
    directHit(run, p.source[i]!, j, p.damage[i]!, stats);
    bladeHit(run, i, j, flight.age > flight.turn);
    aftermath(run, p.source[i]!, e.x[j]!, e.y[j]!, j, p.damage[i]!, stats);
  }
  if (flight.age === 2 * flight.turn && !anotherRound(run, i, width)) {
    delete blades[id];
    run.removeShot(i);
  }
}

const pushed: number[] = [];
/** Rolls on through everything it meets and bounces off the sides. The first hit bursts, and a boss breaks it. */
function boulder(run: Battle, i: number, stats: Stats) {
  const { projectiles: p, enemies: e } = run.state, { blades } = run.combat.progress;
  const id = p.id[i]!, flight = blades[id]!, source = p.source[i]!, amount = p.damage[i]!;
  let breaks = false, x = p.x[i]! + p.vx[i]!;
  if (x < 0 || x > FIELD_W) {
    p.vx[i] = -p.vx[i]!;
    x = p.x[i]! + p.vx[i]!;
    breaks = true;
  }
  p.prevX[i] = p.x[i]!;
  p.prevY[i] = p.y[i]!;
  p.x[i] = x;
  p.y[i]! += p.vy[i]!;
  pushed.length = 0;
  let broken = p.y[i]! < 0 || p.y[i]! > FIELD_H;
  for (let j = 0; j < e.count && !broken; j++) {
    if (!cuts(p, i, flight, p.size[i] || stats.roll!, e, j)) continue;
    const boss = isBoss(run, j);
    directHit(run, source, j, amount, stats);
    if (!flight.age) { breaks = true; crater(run, e.x[j]!, e.y[j]!); }
    if (!flight.age++ || boss) aftermath(run, source, e.x[j]!, e.y[j]!, j, amount, stats);
    if (!source) rock(run, i, amount, stats.roll!);
    if (boss) broken = true;
    else if (e.hp[j]! > 0) pushed.push(j);
  }
  // Only once every hit has burst, so all of them find their neighbours where they were.
  for (const j of pushed) if (e.hp[j]! > 0) {
    const shove = Math.min(e.y[j]!, stats.shove! * gripOn(run, j));
    e.y[j]! -= shove;
    e.held[j]! += shove;
  }
  if (pushed.length) run.grid.rebuild();
  if (broken) {
    delete blades[id];
    run.removeShot(i);
  } else if (breaks) breakRock(run, i, p.size[i] || stats.roll!);
}

export function flyProjectiles(run: Battle) {
  const swarm = SWARM, kinds = PROJECTILE_KINDS, wall = WALL, motion = COMBAT, bodyRadius = radiusOf;
  const { projectiles: p, enemies: e } = run.state;
  const wind = traits(run)?.wind;
  // Consecutive shots usually belong to the same volley.
  let previous = -1, previousRank = -1, stats: Stats | undefined;
  for (let i = p.count - 1; i >= 0; i--) {
    const kind = kinds[p.kind[i]!]!;
    if (kind === 'bolt') continue;
    const rank = p.rank[i]!, slot = p.source[i]!, source = p.secondary[i] ? -1 : slot;
    const drone = kind === 'drone';
    if (drone && p.last[i]) {
      if (p.last[i] !== run.state.wave) { run.removeShot(i); continue; }
      if (p.age[i]) { p.age[i]!--; continue; }
    }
    const homing = (kind === 'missile' || kind === 'queen') && slot < wall;
    if (!stats || previous !== source || previousRank !== rank) {
      stats = source >= wall ? run.turretStats[source - wall]!
        : source < 0 ? weaponStats(run.build, 'seeker-missiles', 1) : statsOf(run, source, rank);
      previous = source;
      previousRank = rank;
    }
    // Missiles account for most of a large volley. Skip the other flight modes together.
    if (!homing) {
      if (kind === 'blade') {
        blade(run, i, p.secondary[i] ? weaponStats(run.build, 'buzz-blade', 1) : stats);
        continue;
      }
      if (kind === 'boulder') {
        boulder(run, i, stats);
        continue;
      }
      if (kind === 'ring' || kind === 'wave') {
        const sound = kind === 'wave', amount = p.damage[i]!;
        if (front(run, i, sound, stats.push ?? 0, stats.width, stats.grow)) continue;
        flyFront(run, i, stats, sound);
        if (sound && !source) collisions(run, stats.push ?? 0, amount);
        continue;
      }
      if (kind === 'bounce') {
        flyBounce(run, i);
        continue;
      }
      if (kind === 'slug') {
        slug(run, i, stats);
        continue;
      }
    }
    const lob = !homing && (kind === 'rocket' || kind === 'charge'), wait = drone || homing;
    const age = homing ? ++p.age[i]! : 0, flown = Math.max(0, age - (source < 0 ? 0 : swarm.coast));
    const old = p.target[i]!;
    // Most seekers still have the same live target. Only resolve the id again after a pool move or loss.
    let enemy = p.targetSlot[i]!;
    if (!homing || !old || enemy >= e.count || e.id[enemy] !== old || e.hp[enemy]! <= 0 || e.y[enemy]! < 0) {
      enemy = trackedEnemy(run, i, old, !lob && (source >= wall || wait || rank >= 2), homing);
    }
    if (enemy >= 0) {
      p.aimX[i] = e.x[enemy]!;
      p.aimY[i] = e.y[enemy]!;
    }
    const boost = wind && homing && !source ? dive(run, i, old) : 1;
    if (homing && !flown) {
      coast(run, i);
      continue;
    }
    if (enemy < 0 && !lob) {
      if (source >= wall) coast(run, i);
      else if (wait) circle(run, i, drone ? motion.droneSpeed : stats.speed!);
      else run.removeShot(i);
      continue;
    }
    const x = p.x[i]!, y = p.y[i]!;
    const dx = p.aimX[i]! - x, dy = p.aimY[i]! - y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const radius = enemy < 0 ? 0 : bodyRadius(e, enemy);
    const speed = drone ? motion.droneSpeed : homing ? boost * stats.speed! * (kind === 'queen' ? swarm.queen.speed : 1) * Math.min(swarm.fast, swarm.slow + flown * swarm.gain) : stats.speed!;
    if (distance <= radius + speed) {
      impact(run, i, enemy, kind, stats);
      continue;
    }
    const scale = speed / distance, turn = drone ? motion.droneTurn : homing ? Math.min(swarm.most, (swarm.from + flown * swarm.bend) * stats.turn! / swarm.turn) : stats.turn!;
    const vx = p.vx[i]!, vy = p.vy[i]!;
    p.vx[i] = vx + (dx * scale - vx) * turn;
    p.vy[i] = vy + (dy * scale - vy) * turn;
    p.prevX[i] = x;
    p.prevY[i] = y;
    p.x[i] = x + p.vx[i]!;
    p.y[i] = y + p.vy[i]!;
  }
}
