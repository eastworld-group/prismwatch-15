import { expect, it } from 'vitest';
import { BOSSES } from '../../data';
import { hasSprite } from './sprite';
import { curtain } from './ending';

it('lets every boss take one bow, the last one at the end', () => {
  const cast = curtain();
  expect(cast).toHaveLength(BOSSES.length);
  expect(new Set(cast.map(b => b.id)).size).toBe(BOSSES.length);
  expect([cast[0]!.name, cast.at(-1)!.name]).toEqual(['Rivetmaw', 'Old Noon']);
  for (const { id } of cast) expect(hasSprite(`boss/${id}`), id).toBe(true);
});
