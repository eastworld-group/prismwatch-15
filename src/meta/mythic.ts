import type { ItemKey, Save } from '../contracts';
import { MAX_STARS, MYTHIC } from '../data/mythic';
import type { Draft } from './progression';

type Inventory = Pick<Save, 'bag' | 'mythicStars'>;

// Trailing zeroes are omitted. Every copy not accounted for here has no stars.
export function starsOf(s: Inventory, key: ItemKey | null) {
  return key ? s.mythicStars?.[key]?.length ?? 0 : 0;
}

export function copies(s: Inventory, key: ItemKey, stars: number) {
  const counts = s.mythicStars?.[key];
  if (!Number.isInteger(stars) || stars < 0 || stars > MAX_STARS) return 0;
  if (stars) return counts?.[stars - 1] ?? 0;
  return (s.bag[key] ?? 0) - (counts?.reduce((sum, n) => sum + n, 0) ?? 0);
}

export function changeStars(s: Draft, key: ItemKey, stars: number, by: number) {
  if (!stars) return;
  const all = { ...s.mythicStars }, counts = [...(all[key] ?? [])];
  while (counts.length < stars) counts.push(0);
  counts[stars - 1]! += by;
  while (counts.length && !counts.at(-1)) counts.pop();
  if (counts.length) all[key] = counts;
  else delete all[key];
  if (Object.keys(all).length) s.mythicStars = all;
  else delete s.mythicStars;
}

export function cleanStars(s: Draft, raw: Record<string, unknown>) {
  for (const key of Object.keys(s.bag) as ItemKey[]) {
    const counts = raw[key];
    if (!key.endsWith(`:${MYTHIC}`) || !Array.isArray(counts)) continue;
    let left = s.bag[key]!;
    for (let i = 0; i < MAX_STARS && left; i++) {
      const n = counts[i];
      if (!Number.isSafeInteger(n) || n <= 0) continue;
      const count = Math.min(n, left);
      changeStars(s, key, i + 1, count);
      left -= count;
    }
  }
}
