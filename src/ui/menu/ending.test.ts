import { expect, it } from 'vitest';
import { bossName } from '../../data/bosses';
import { stageBoss, runHeading } from './logic';
import { BOSSES, STAGES } from '../../data';
import { hasSprite } from './sprite';
import { curtain } from './ending';

it('lets every boss take one bow, the last one at the end', () => {
  const cast = curtain();
  expect(cast).toHaveLength(BOSSES.length);
  expect(new Set(cast.map(b => b.id)).size).toBe(BOSSES.length);
  expect([cast[0]!.name, cast.at(-1)!.name]).toEqual(['Ironjaw', 'Old Noon']);
  for (const { id } of cast) expect(hasSprite(`boss/${id}`), id).toBe(true);
});

it('uses the battle name for every boss in the cast, stage map and results', () => {
  expect(BOSSES).toHaveLength(50);
  for (const boss of curtain()) expect(bossName(boss.id)).toBe(boss.name);
  for (const { id, waves } of STAGES) {
    const name = bossName(waves.at(-1)!.boss!);
    expect(stageBoss(id)).toBe(name);
    const config = { stage: id, endless: false };
    expect(runHeading({ config, wavesCleared: 15, won: true }).line).toBe(name + ' destroyed');
    expect(runHeading({ config, wavesCleared: 14, won: false, bossLeft: .5 }).line).toContain(name);
  }
});
