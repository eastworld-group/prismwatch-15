import { expect, it } from 'vitest';
import { STAGES } from '../data';
import type { ItemKey, Save } from '../contracts';
import { wishes } from '../art/pixel/looks';
import { outfit } from './config';
import { named } from './guns';
import { newSave } from './save';

const wearing = (gun: ItemKey, won: number): Save => {
  const s = newSave();
  return { ...s, stagesWon: STAGES.slice(0, won).map(d => d.id), bag: { [gun]: 1 }, worn: { ...s.worn, gun } };
};

it('shows a Mythic costume and its name at once, while the strength still sleeps', () => {
  const early = outfit(wearing('cosmo-0:9' as ItemKey, 8));
  expect(early.items.gun!.tier).toBe(4);
  expect(early.costume).toBe(9);
  expect(wishes(early)[0]).toBe('mythic-cosmo');
  expect(named(wearing('cosmo-0:9' as ItemKey, 8))).toBe('Galaxy Ruler Rusty');
  expect(wishes(outfit(wearing('rook-0:8' as ItemKey, 8)))[0]).toBe('legendary-rook');
});

it('leaves ordinary tiers and awake Mythics as they are', () => {
  expect(outfit(wearing('rook-0:6' as ItemKey, 1)).costume).toBeUndefined();
  const late = outfit(wearing('nix-0:9' as ItemKey, 50));
  expect(late.costume).toBeUndefined();
  expect(wishes(late)[0]).toBe('mythic-nix');
});
