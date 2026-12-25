import { FIELD_H, FIELD_W, type WeaponId } from '../../contracts';
import { COMBAT, TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { gripOn } from '../foes/fall';
import { directHit } from './fusions';
import { aftermath } from './ground';
import { launch } from './launch';
import { blastOff, crown } from './legends';
import { isBoss, type Stats } from './state';
import { radiusOf } from './targeting';

/** Rings of light and waves of sound: both grow on their way and pass through everything, hitting each machine once. */
export const isFront = (weapon: WeaponId) => weapon === 'ray-gun' || weapon === 'sonic-horn';

const { gun } = TUNING;
/** A wave is a thin curved line. This is half of what it covers along its way. */
const DEPTH = 14;

/** Throws a machine back up. Machines get used to it, as they do to cold. */
export function lift(run: Battle, i: number, distance: number) {
  const { enemies: e } = run.state;
  if (isBoss(run, i)) return;
  const up = Math.min(e.y[i]!, distance * gripOn(run, i));
  e.y[i]! -= up;
  e.held[i]! += up;
}

/** All rings or waves of one shot leave the gun one after the other, along the same line. */
export function sendFronts(run: Battle, slot: number, rank: number, sound: boolean, enemy: number, stats: Stats, dx: number, dy: number) {
  const { projectiles: p } = run.state, count = stats.count!, last = stats.again ? count + 1 : count;
  if (!dx && !dy) dy = -1;
  for (let j = 0; j < last; j++) {
    const before = p.count;
    launch(run, slot, sound ? 'wave' : 'ring', enemy, stats.damage! * (j < count ? 1 : stats.again!), rank, gun.x, gun.y, false, 1, dx, dy);
    if (p.count === before) break;
    p.age[before] = j * (sound ? COMBAT.waveDelay : COMBAT.ringDelay);
    // The last ring of a shot is marked, for the crown of a Legendary gun.
    if (!sound && j === last - 1) run.combat.progress.blades[p.id[before]!]!.broken = 1;
  }
  if (sound) blastOff(run);
}

const pushed: number[] = [];
export function flyFront(run: Battle, i: number, stats: Stats, sound: boolean) {
  const { projectiles: p, enemies: e } = run.state, { blades } = run.combat.progress;
  p.prevX[i] = p.x[i]!;
  p.prevY[i] = p.y[i]!;
  if (p.age[i]) { p.age[i]!--; return; }
  const id = p.id[i]!, flight = blades[id]!, source = p.source[i]!, amount = p.damage[i]!, vx = p.vx[i]!, vy = p.vy[i]!;
  const speed = Math.sqrt(vx * vx + vy * vy), size = p.size[i] = (p.size[i] || stats.width!) + stats.grow!;
  const x = p.x[i]! += vx, y = p.y[i]! += vy;
  pushed.length = 0;
  for (let j = 0; j < e.count; j++) {
    if (e.hp[j]! <= 0 || e.y[j]! < 0) continue;
    const ox = e.x[j]! - x, oy = e.y[j]! - y, radius = radiusOf(e, j);
    if (sound) {
      const across = Math.abs(ox * vy - oy * vx) / speed, along = (ox * vx + oy * vy) / speed + COMBAT.waveCurve * across * across / size;
      if (along > DEPTH + radius || along < -DEPTH - radius || across > size + radius) continue;
    } else if (ox * ox + oy * oy > (size + radius) * (size + radius)) continue;
    // Most bodies miss. Probe the sparse per-shot hit list only on contact.
    if (flight.hit[e.id[j]!]) continue;
    flight.hit[e.id[j]!] = true;
    if (stats.shake) e.shaken[j] = Math.min(isBoss(run, j) ? 1 - COMBAT.bossArmour : 1, e.shaken[j]! + stats.shake);
    directHit(run, source, j, amount, stats);
    // One front can meet a whole crowd. Only the first of them also burst.
    if (flight.age++ < COMBAT.burstsPerShot) aftermath(run, source, e.x[j]!, e.y[j]!, j, amount, stats);
    if (stats.push && e.hp[j]! > 0) pushed.push(j);
  }
  // Only once every hit has burst, so all of them find their neighbours where they were.
  for (const j of pushed) if (e.hp[j]! > 0) lift(run, j, stats.push!);
  if (pushed.length) run.grid.rebuild();
  // The first machine it meets decides. Without room for a crown the ring flies on as any other.
  const last = flight.broken && flight.age;
  if (last) flight.broken = 0;
  if (last && crown(run, x, y, size) ||
    y < -size || y > FIELD_H + size || x < -size || x > FIELD_W + size) {
    delete blades[id];
    run.removeShot(i);
  }
}
