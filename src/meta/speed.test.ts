import { expect, it } from 'vitest';
import { createMeta } from './index';
import { newSave, pack } from './save';
import { speedsFor } from './speed';

it('earns ×4 after stage three and keeps access on legacy profiles', () => {
  const values = new Map<string, string>();
  const box = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } };
  const m = createMeta(box);
  m.act({ kind: 'settings', settings: { speed: 2 } });
  const fresh = createMeta(box).save;
  expect(speedsFor(fresh)).toEqual([1, 2]);
  expect(speedsFor({ ...fresh, stagesWon: [1, 2] })).toEqual([1, 2]);
  expect(speedsFor({ ...fresh, stagesWon: [1, 2, 3] })).toEqual([1, 2, 4]);
  values.clear();
  values.set('prismwatch.v6.a', pack({ ...newSave(), runs: 1 }));
  expect(speedsFor(createMeta(box).save)).toEqual([1, 2, 4]);
});
