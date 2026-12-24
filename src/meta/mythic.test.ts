import { expect, it } from 'vitest';
import type { Save } from '../contracts';
import { SLOT_DEFS, STAGES } from '../data';
import { tierBuff } from '../data/mythic';
import { power, runConfig } from './config';
import { apply } from './actions';
import { infoFor } from './info';
import { mergeOf } from './items';
import { copies, starsOf } from './mythic';
import { clean, newSave, pack, unpack } from './save';

const item = 'rook-0:9';
const base = clean({ ...newSave(), stagesWon: STAGES.map(s => s.id), bag: { [item]: 3 }, worn: { gun: item } })!;
const merge = (s: Save, stars?: number) => apply(s, { kind: 'merge', item, stars });

it('keeps the chosen kind, uses only plain material of the same slot, and lets fresh drops coexist', () => {
  const s = { ...base, bag: { [item]: 1, 'juno-0:9': 2, 'rook-core:9': 3 } };
  const first = merge(s)!;
  expect(first.bag).toEqual({ [item]: 1, 'rook-core:9': 3 });
  expect(first.mythicStars).toEqual({ [item]: [1] });
  expect(merge(first)).toBeNull();
  const mixed = { ...first, bag: { ...first.bag, [item]: 3 } };
  expect(merge(mixed, 0)).toBeNull();
  expect(merge(mixed, 1)).toMatchObject({ bag: { [item]: 1 }, mythicStars: { [item]: [0, 1] } });
  expect(infoFor(mixed).bag.filter(b => b.item === item).map(b => b.merges)).toEqual([true, false]);
  expect(merge(mixed, -1)).toBeNull();
  expect(merge(mixed, 1.5)).toBeNull();
  const extra = { ...mixed, bag: { [item]: 4 } };
  expect(merge(extra, 0)!.mythicStars).toEqual({ [item]: [2] });
  expect(apply(extra, { kind: 'sell', item, count: 1, stars: 1 })).toBeNull();
  expect(apply(extra, { kind: 'sell', item, count: 3 })!.bag[item]).toBe(1);
  expect(merge({ ...base, stagesWon: [] })).toBeNull();
});

it('turns exactly 11 plain copies into one five-star copy and stops', () => {
  let s: Save = { ...base, bag: { [item]: 11 } };
  for (let stars = 0; stars < 5; stars++) {
    s = unpack(pack(merge(s, stars)!))!;
    expect(copies(s, item, 0)).toBe(8 - 2 * stars);
    expect(starsOf(s, item)).toBe(stars + 1);
  }
  expect(s.bag[item]).toBe(1);
  expect(s.counts.merges).toBe(5);
  expect(mergeOf(s, item)).toBeNull();
  expect(merge({ ...s, bag: { [item]: 3 } })).toBeNull();
  expect(merge({ ...s, bag: { [item]: 3 }, mythicStars: { [item]: [0, 0, 0, 0, 3] } })).toBeNull();
});

it('never spends other starred copies, even with the same kind and star count', () => {
  const s = { ...base, bag: { [item]: 3, 'juno-0:9': 2 }, mythicStars: { [item]: [3], 'juno-0:9': [1] } };
  expect(mergeOf(s, item)).toMatchObject({ have: 1, need: 2, uses: ['juno-0:9'] });
  expect(merge(s)).toBeNull();
  const ready = { ...s, bag: { ...s.bag, 'nix-1:9': 1 } };
  expect(merge(ready)).toMatchObject({
    bag: { [item]: 3, 'juno-0:9': 1 }, mythicStars: { [item]: [2, 1], 'juno-0:9': [1] },
  });
});

it('raises the working tier buff and Power, with no effect while asleep', () => {
  const star = merge(base)!;
  const config = (s: Save) => runConfig(s, { stage: 50, endless: false, seed: 9 });
  expect(infoFor(star).slots.gun.now).toBe('+1500%');
  expect(config(star).effects).toContainEqual({ kind: 'stat', stat: 'damage', amount: 15 });
  expect(power(star)).toBeGreaterThan(power(base));
  expect(config({ ...star, stagesWon: [] })).toEqual(config({ ...base, stagesWon: [] }));
  for (const def of SLOT_DEFS) {
    expect(tierBuff(def, 9, 1)).not.toEqual(tierBuff(def, 9));
    expect(tierBuff(def, 8, 1)).toEqual(tierBuff(def, 8));
  }
});

it('keeps wonders safe during a batch and excludes starred parents from special recipes', () => {
  const s = { ...merge(base)!, bag: { [item]: 3, 'rook-1:9': 3, 'rook-core:8': 3, 'rook-glove:1': 3 }, mythicStars: { [item]: [3] } };
  const after = apply(s, { kind: 'merge-all' })!;
  expect(after.bag).toMatchObject({ [item]: 3, 'rook-1:9': 3, 'rook-core:8': 3, 'rook-glove:2': 1 });
  expect(after.mythicStars).toEqual(s.mythicStars);
  expect(after.worn.core).toBeNull();
  expect(apply(after, { kind: 'fuse', tier: 9, set: 'rook' })).toBeNull();
  expect(infoFor(after).specials.find(x => x.set === 'rook')!.ready).toBeNull();
});

it('defaults old copies to zero and bounds broken counts by actual Mythic inventory', () => {
  expect(base.mythicStars).toBeUndefined();
  expect(starsOf(base, item)).toBe(0);
  const s = clean({ ...base, bag: { ...base.bag, 'rook-core:8': 1 }, mythicStars: {
    [item]: [-1, 0.7, '1', 1, 999, 2], 'rook-core:8': [1], 'juno-core:9': [1],
  } })!;
  expect(s.mythicStars).toEqual({ [item]: [0, 0, 0, 1, 2] });
  expect(clean({ ...s, mythicStars: true })!.mythicStars).toBeUndefined();
});
