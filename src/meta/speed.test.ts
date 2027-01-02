import { expect, it } from 'vitest';
import { createMeta } from './index';
import { newSave, pack } from './save';

it.each(['empty', 'legacy', 'locked'])('defaults to ×4 and retains the chosen speed on an %s profile', kind => {
  const values = new Map<string, string>();
  const box = { getItem: (k: string) => values.get(k) ?? null, setItem: (k: string, v: string) => { values.set(k, v); } };
  if (kind !== 'empty') values.set('prismwatch.v6.a', pack({ ...newSave(), earnSpeed: kind === 'locked' ? true : undefined }));
  expect(createMeta(box).save.settings.speed).toBe(4);
  for (const speed of [1, 2, 4] as const) {
    createMeta(box).act({ kind: 'settings', settings: { speed } });
    expect(createMeta(box).save.settings.speed).toBe(speed);
    if (kind === 'locked') expect(createMeta(box).save.earnSpeed).toBe(true);
  }
});
