import { expect, it } from 'vitest';
import type { Save } from '../../contracts';
import { STAGES } from '../../data';
import { infoFor } from '../../meta/info';
import { newSave } from '../../meta/save';
import { gearPreview, newlyEquipped, ODD_SOCKS, outfitSet, slotBonus } from './inventory';

function kit(worn: Partial<Save['worn']>, extra: Save['bag'] = {}) {
  const start = newSave();
  const bag = Object.fromEntries(Object.values(worn).map(item => [item, 1]));
  const save: Save = { ...start, runs: 5, stagesWon: STAGES.slice(0, 6).map(s => s.id),
    bag: { ...bag, ...extra }, worn: { ...start.worn, ...worn }, levels: { ...start.levels, core: 4 } };
  return { save, info: infoFor(save) };
}

it('counts only armour until all six match and identifies the missing slot', () => {
  const gear = kit({ gun: 'rook-0:1', pack: 'rook-pack:1', core: 'rook-core:1' });
  expect(outfitSet(gear.info, 'rook')).toMatchObject({ pieces: 1, need: 1, next: { pieces: 2 } });
  const five = kit({ gun: 'rook-0:1', core: 'rook-core:1', armour: 'rook-armour:1', helmet: 'rook-helmet:1', glove: 'rook-glove:1' }, { 'rook-pack:1': 1 });
  expect(outfitSet(five.info, 'rook')).toMatchObject({ pieces: 4, missing: ['pack'], need: 1 });
  const change = gearPreview(five, { kind: 'wear', slot: 'pack', item: 'rook-pack:1' })!;
  expect(change.gained).toEqual([expect.stringContaining('Giant Shells')]);
});

it('shows both sides of a set swap and caps the stat at the active tier', () => {
  const gear = kit({ core: 'rook-core:1', helmet: 'rook-helmet:1', glove: 'juno-glove:1' }, { 'juno-core:8': 1 });
  const action = { kind: 'wear', slot: 'core', item: 'juno-core:8' } as const;
  const change = gearPreview(gear, action)!;
  expect(change.lost).toEqual([expect.stringContaining('Rocket ×2')]);
  expect(change.gained).toEqual([expect.stringContaining('Laser ×2')]);
  expect(slotBonus(gear.info, 'core', action.item, 0)).toBe(infoFor(change.next).slots.core.now);
  expect(change.delta).toBe(gear.info.powerAfter(action)! - gear.info.power);
});

it('previews Odd Socks even when the Power rating stays the same', () => {
  const gear = kit({ gun: 'rook-0:3', pack: 'rook-pack:1', core: 'juno-core:1', armour: 'nix-armour:1', helmet: 'hive-helmet:1', glove: 'isla-glove:1' }, { 'bram-pack:1': 1 });
  expect(gearPreview(gear, { kind: 'wear', slot: 'pack', item: 'bram-pack:1' })).toMatchObject({ gained: [ODD_SOCKS], delta: 0 });
});

it('predicts a worn ingredient being spent and leaves the real bag intact', () => {
  const worn = { core: 'rook-core:1', helmet: 'rook-helmet:1' } as const;
  const gear = kit(worn, { 'juno-core:1': 2 });
  const action = { kind: 'merge', item: 'juno-core:1' } as const;
  expect(gearPreview(gear, action)).toMatchObject({ next: { worn: { core: 'juno-core:2' } }, lost: [expect.stringContaining('Rocket ×2')] });
  expect(gear.save.worn.core).toBe(worn.core);
  expect(gear.save.bag[action.item]).toBe(2);
  expect(gearPreview(kit(worn, { 'juno-core:1': 3 }), action)!.next.worn.core).toBe(worn.core);
  expect(gearPreview(kit(worn), action)).toBeNull();
});

it('distinguishes a new spare from an upgrade worn immediately', () => {
  const action = { kind: 'merge', item: 'rook-core:1' } as const;
  const spare = kit({ core: 'rook-core:2' }, { 'rook-core:1': 3 });
  const upgrade = kit({ core: 'rook-core:1' }, { 'rook-core:1': 3 });
  expect(newlyEquipped(spare.save, gearPreview(spare, action)!.next, 'rook-core:2')).toBe(false);
  expect(newlyEquipped(upgrade.save, gearPreview(upgrade, action)!.next, 'rook-core:2')).toBe(true);
});
