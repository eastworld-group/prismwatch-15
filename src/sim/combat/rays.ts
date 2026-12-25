import { FIELD_H, FIELD_W } from '../../contracts';
import { TUNING } from '../../data';
import type { Battle } from '../core/battle';
import { radiusOf } from './targeting';

const { gun } = TUNING;

export function edge(dx: number, dy: number) {
  return Math.min(dx ? (dx > 0 ? FIELD_W - gun.x : -gun.x) / dx : Infinity,
    dy ? (dy > 0 ? FIELD_H - gun.y : -gun.y) / dy : Infinity);
}

// Sorted ray/circle entry times, in multiples of (dx, dy). A slug sweeps t = 0..1.
// Secondary rays start inside their victim, which must not be hit again.
export function trace(run: Battle, x: number, y: number, dx: number, dy: number, limit: number,
  includeOrigin = false, padding = 0) {
  const { line, entry } = run.combat;
  const e = run.state.enemies, bodyRadius = radiusOf;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return 0;
  let count = 0;
  for (let i = 0; i < e.count; i++) {
    if (e.hp[i]! <= 0 || e.y[i]! < 0) continue;
    const ox = e.x[i]! - x, oy = e.y[i]! - y;
    const forward = ox * dx + oy * dy;
    if (!includeOrigin && forward <= 0) continue;
    const cross = ox * dy - oy * dx;
    const radius = bodyRadius(e, i) + padding;
    const chord = radius * radius * lengthSquared - cross * cross;
    if (chord < 0 || (forward < 0 && forward * forward > chord)) continue;
    const time = Math.max(0, (forward - Math.sqrt(chord)) / lengthSquared);
    let j = count;
    while (j > 0) {
      const previous = entry[j - 1]!;
      if (previous < time || (previous === time && e.id[line[j - 1]!]! < e.id[i]!)) break;
      if (j < limit) {
        line[j] = line[j - 1]!;
        entry[j] = previous;
      }
      j--;
    }
    if (j < limit) {
      line[j] = i;
      entry[j] = time;
    }
    count = Math.min(limit, count + 1);
  }
  return count;
}
