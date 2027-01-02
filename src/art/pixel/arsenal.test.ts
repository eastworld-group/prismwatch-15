import { expect, it } from 'vitest';
import { barrelOf } from './arsenal';
import { WEAPONS } from './manifest';
import { lookOf } from './looks';

it('fits all seven families and their upgrades to the same sockets', () => {
  for (const [robot, models] of Object.entries(WEAPONS)) {
    for (const tier of [1,4,7,9]) for (const build of [0,1,2]) {
      const look = lookOf({robot,build,items:{gun:{tier}}})!;
      expect(barrelOf(look), look).toBe(models[tier < 4 && build === 2 ? 0 : build]);
    }
  }
  expect(barrelOf('rusty/d')).toBe('popgun');
});
