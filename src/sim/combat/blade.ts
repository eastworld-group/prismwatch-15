import type { EnemyPool, ProjectilePool } from '../../contracts';
import { TUNING } from '../../data';
import { edge } from './rays';
import type { Stats } from './state';
import { radiusOf } from './targeting';

const { gun } = TUNING;

export function throwBlade(vx: number, vy: number, stats: Stats) {
  const ticks = Math.min(stats.reach! / stats.speed!, edge(vx, vy));
  return { age: 0, turn: Math.ceil(2 * ticks), dx: vx * ticks, dy: vy * ticks, hit: {} as Record<number, boolean> };
}

/** `broken`: how often a rock has split, or how many rounds more a saw has flown. */
export type Flight = ReturnType<typeof throwBlade> & {
  broken?: number;
  hops?: number;
  leg?: { x: number; y: number; ticks: number };
  /** What the bounces off the sides add to its hits. */
  spun?: number;
  /** Each rock, including a new fragment, grows from its own first hit. */
  snowBase?: number;
  snowSteps?: number;
};

/** Pause at the turn for up to two straight cuts. Fixed endpoints bound
 * each leg even if the quarry flees, dies or changes pool slots. */
export function starCut(p: ProjectilePool, i: number, f: Flight, e: EnemyPool, stats: Stats) {
  if (!stats.hops || f.age !== f.turn) return false;
  const x = p.x[i]!, y = p.y[i]!;
  if (!f.leg && (f.hops ?? 0) < stats.hops) {
    let best = -1, distance = Infinity;
    for (let j = 0; j < e.count; j++) {
      if (e.hp[j]! <= 0 || e.y[j]! < 0 || f.hit[e.id[j]!]) continue;
      const dx = e.x[j]! - x, dy = e.y[j]! - y, d = dx * dx + dy * dy;
      if (d < distance || (d === distance && e.id[j]! < e.id[best]!)) {
        distance = d;
        best = j;
      }
    }
    if (best >= 0) {
      f.hops = (f.hops ?? 0) + 1;
      f.leg = { x: e.x[best]!, y: e.y[best]!, ticks: Math.max(1, Math.ceil(Math.sqrt(distance) / stats.speed!)) };
    }
  }
  if (!f.leg) {
    f.dx = x - gun.x;
    f.dy = y - gun.y;
    f.hops = 0;
    return false;
  }
  p.prevX[i] = x;
  p.prevY[i] = y;
  p.vx[i] = (f.leg.x - x) / f.leg.ticks;
  p.vy[i] = (f.leg.y - y) / f.leg.ticks;
  p.x[i] = x + p.vx[i]!;
  p.y[i] = y + p.vy[i]!;
  if (!--f.leg.ticks) delete f.leg;
  return true;
}

export function moveBlade(p: ProjectilePool, i: number, flight: Flight) {
  // A parabola gives zero speed at the turn and retraces the original aim.
  if (flight.age === flight.turn) flight.hit = {};
  const t = ++flight.age / flight.turn, distance = t * (2 - t);
  p.prevX[i] = p.x[i]!;
  p.prevY[i] = p.y[i]!;
  p.x[i] = gun.x + flight.dx * distance;
  p.y[i] = gun.y + flight.dy * distance;
  p.vx[i] = p.x[i]! - p.prevX[i]!;
  p.vy[i] = p.y[i]! - p.prevY[i]!;
}

// Sweep the disc over the whole tick. Slots move on removal, so remember ids.
export function cuts(p: ProjectilePool, i: number, flight: Flight, width: number, e: EnemyPool, j: number) {
  if (e.hp[j]! <= 0 || e.y[j]! < 0 || flight.hit[e.id[j]!]) return false;
  const dx = p.vx[i]!, dy = p.vy[i]!, length = dx * dx + dy * dy;
  const ox = e.x[j]! - p.prevX[i]!, oy = e.y[j]! - p.prevY[i]!;
  const at = length ? Math.max(0, Math.min(1, (ox * dx + oy * dy) / length)) : 0;
  const rx = ox - at * dx, ry = oy - at * dy, radius = radiusOf(e, j) + width / 2;
  if (rx * rx + ry * ry > radius * radius) return false;
  flight.hit[e.id[j]!] = true;
  return true;
}
