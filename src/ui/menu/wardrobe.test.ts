import { expect, it } from 'vitest';
import type { Save } from '../../contracts';
import { apply } from '../../meta/actions';
import { arsenal, outfit, power, wornSets } from '../../meta/config';
import { newSave, pack, unpack } from '../../meta/save';
import { skinChoices, trySkin } from './wardrobe';

const base = newSave();
const save: Save = {
  ...base, guns: ['rook-0'],
  worn: { ...base.worn, gun: 'rook-0:1', helmet: 'rook-helmet:1', core: 'rook-core:1' },
  bag: { 'rook-0:1': 1, 'rook-helmet:1': 1, 'isla-helmet:3': 2, 'hive-helmet:1': 0,
    'nix-glove:1': 1, 'rook-core:1': 1, 'juno-core:1': 1 },
};

it('offers only owned alternatives in a filled slot, once per key', () => {
  expect(skinChoices(save, 'helmet')).toEqual(['rook-helmet:1', 'isla-helmet:3']);
  expect(skinChoices(save, 'glove')).toEqual([]);
});

it('previews and saves a mixed look without changing equipment, set bonuses or firepower', () => {
  const preview = trySkin(save, 'helmet', 'isla-helmet:3');
  expect(save.skins).toBeUndefined();
  expect(preview.skins?.helmet).toEqual({ set: 'isla', tier: 1 });
  const first = apply(save, { kind: 'skin', slot: 'helmet', item: 'isla-helmet:3' })!;
  expect(outfit(first)).toEqual(preview);
  const mixed = apply(first, { kind: 'skin', slot: 'core', item: 'juno-core:1' })!;
  expect(unpack(pack(mixed))?.skins).toEqual({ helmet: 'isla-helmet:3', core: 'juno-core:1' });
  expect(trySkin(mixed, 'core', null)).toEqual(preview);
  expect(mixed.worn).toEqual(save.worn);
  expect(wornSets(mixed)).toEqual(wornSets(save));
  expect(power(mixed)).toBe(power(save));
  expect(arsenal(outfit(mixed))).toEqual(arsenal(outfit(save)));
  expect(outfit(apply(mixed, { kind: 'clear-skins' })!)).toEqual(outfit(save));
});
