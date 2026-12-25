import { describe, expect, it } from 'vitest';
import { ITEM_TIERS, SETS, SLOTS } from '../../contracts/ids';
import type { Outfit } from '../../contracts/view';
import { iconOf } from './looks';
import { SPRITES } from './manifest';
import { dressed, wardrobeKey } from './wardrobe';

const bare: Outfit['items'] = { gun: null, pack: null, armour: null, core: null, helmet: null, glove: null };
const slots = SLOTS.filter(slot => slot !== 'gun');
const piece = { set: 'rook', tier: 4 } as const;

describe('Rusty’s wardrobe', () => {
  it('distinguishes the five slots even with the same set and tier', () => {
    const keys = slots.map(slot => wardrobeKey({ ...bare, [slot]: piece }));
    expect(new Set(keys).size).toBe(slots.length);
  });

  it.each(slots)('changes the key when equipping, upgrading or swapping the %s at the same tier', slot => {
    const key = wardrobeKey({ ...bare, [slot]: piece });
    expect(key).not.toBe(wardrobeKey(bare));
    expect(key).not.toBe(wardrobeKey({ ...bare, [slot]: { ...piece, tier: 5 } }));
    expect(key).not.toBe(wardrobeKey({ ...bare, [slot]: { ...piece, set: 'juno' } }));
  });

  it('counts a gun alone as dressed but keeps it out of the wardrobe key', () => {
    const armed = { ...bare, gun: piece };
    expect(dressed(bare)).toBe(false);
    expect(dressed(armed)).toBe(true);
    expect(wardrobeKey(armed)).toBe(wardrobeKey(bare));
  });

  it.each(slots)('counts a %s alone as dressed', slot => {
    expect(dressed({ ...bare, [slot]: piece })).toBe(true);
  });

  it.each(['helmet', 'core', 'pack'])('has the %s sprite for every set and tier without fallback', slot => {
    for (const set of SETS) for (const tier of ITEM_TIERS) {
      const kind = `${set}-${slot}`;
      const group = tier <= 3 ? 'icon-plain' : tier <= 6 ? 'icon' : 'icon-grand';
      const name = `${group}/${kind}`;
      expect(iconOf(kind, tier), `${kind} tier ${tier}`).toBe(name);
      const sprite = SPRITES[name];
      expect(sprite?.sheet, name).toBe('menu-items');
      expect(sprite?.box[2], name).toBeGreaterThan(0);
      expect(sprite?.box[3], name).toBeGreaterThan(0);
    }
  });
});
