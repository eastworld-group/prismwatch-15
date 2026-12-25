import type { EnemyPool, WeaponDef, WeaponId } from '../../contracts';
import { bodyShare, BOSS, BOSSES, ELITE, ENEMIES, isShut, TUNING, WEAPONS } from '../../data';
import type { Battle } from '../core/battle';

// Immutable lookups shared by every active body in the frame.
const scaleBody = bodyShare, foes = ENEMIES;
export const definitions = new Map<WeaponId, WeaponDef>(WEAPONS.map(def => [def.id, def]));
export const seekers = definitions.get('seeker-missiles')!;
const { gun } = TUNING;

const lodestone = foes.findIndex(def => def.id === 'lodestone'), shutter = foes.findIndex(def => def.id === 'shutter');
const isBossKind = foes.map(def => BOSSES.some(b => b.id === def.id));
/** Elites are bigger. A boss marked as an elite is the small one. */
export function radiusOf(e: EnemyPool, i: number) {
  const kind = e.kind[i]!;
  return foes[kind]!.radius * scaleBody(kind, e.timer[i]!) * (e.elite[i] ? isBossKind[kind] ? BOSS.miniSize : ELITE.radius : 1);
}

/** A Shutter that is closed now, so hardly worth a shot. */
export const shut = (e: EnemyPool, i: number) => e.kind[i] === shutter && isShut(e.timer[i]!);

export function target(run: Battle, def: WeaponDef, used?: Uint8Array, radius = 0, aimed = false, range = def.range): number {
  const { enemies: e, aim } = run.state;
  const crowd = def.id === 'gravity-charge' || def.id === 'siege-rocket';
  const homing = def.id === seekers.id;
  const preferLock = !crowd && def.id !== 'cryo-beam' && !(aimed && def.id === 'lance-laser');
  let best = -1, score = -Infinity, priority = -1;
  // Each flag outranks all flags to its right. Drawn > open > locked.
  // lit is a 0/1 flag. Rank each candidate once, including the first.
  const preferOpen = !crowd && !aimed, limit = range * range;
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0 || used?.[i]) continue;
    const rank = (homing && e.kind[i] === lodestone ? 4 : 0)
      + (preferOpen && !shut(e, i) ? 2 : 0) + (preferLock ? e.lit[i]! : 0);
    // For ordinary auto-targets a higher machine cannot beat an equally ranked lower one.
    if (rank < priority || (rank === priority && preferOpen && e.y[i]! < score)) continue;
    const dx = e.x[i]! - gun.x, dy = e.y[i]! - gun.y;
    if (dx * dx + dy * dy > limit) continue;
    const value = crowd ? run.grid.circle(e.x[i]!, e.y[i]!, radius)
      : aimed ? -Math.abs(dx * (aim.y - gun.y) - dy * (aim.x - gun.x)) : e.y[i]!;
    if (rank > priority || value > score || (value === score && e.id[i]! < e.id[best]!)) {
      best = i;
      priority = rank;
      score = value;
    }
  }
  return best;
}
