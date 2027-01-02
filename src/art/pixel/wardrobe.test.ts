import { describe, expect, it } from 'vitest';
import { ITEM_TIERS, SETS, SLOTS } from '../../contracts/ids';
import type { Outfit } from '../../contracts/view';
import { visibleGear } from '../equipment';
import { iconOf } from './looks';
import { SPRITES } from './manifest';
import { accentsFor, clearCrumbs, dressed, fullSet, gloveAt, wardrobeKey } from './wardrobe';

const bare: Outfit['items'] = { gun: null, pack: null, armour: null, core: null, helmet: null, glove: null };
const slots = SLOTS.filter(slot => slot !== 'gun');
const piece = { set: 'rook', tier: 4 } as const;

describe('Rusty’s wardrobe', () => {
  it('shows mixed skins without lighting a false set or hiding an equipped bonus', () => {
    const own = { ...bare, gun: piece, helmet: piece, armour: piece, core: piece, glove: piece };
    const mixed = { ...own, core: { ...piece, set: 'nix' as const } };
    const outfit = { robot: 'rook', form: 4, build: 0, partner: null, weapons: [] } as const;
    const fake = visibleGear({ ...outfit, items: mixed, skins: own });
    const real = visibleGear({ ...outfit, items: own, skins: mixed });
    expect(fake.bonus).toBeNull();
    expect(real.bonus).toBe('rook');
    expect(real.core).toEqual(mixed.core);
    expect(wardrobeKey(fake)).not.toBe(wardrobeKey(own));
    expect(wardrobeKey(real)).not.toBe(wardrobeKey(mixed));
    const removed = visibleGear({ ...outfit, items: bare, skins: own });
    expect(dressed(removed)).toBe(false);
    expect(removed.bonus).toBeNull();
  });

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

  it('updates the weapon finish even when an upgrade shares the same base drawing', () => {
    const armed = { ...bare, gun: piece };
    expect(dressed(bare)).toBe(false);
    expect(dressed(armed)).toBe(true);
    expect(wardrobeKey(armed)).not.toBe(wardrobeKey(bare));
    expect(wardrobeKey(armed)).not.toBe(wardrobeKey({ ...armed, gun: { ...piece, tier: 5 } }));
  });

  it.each(slots)('counts a %s alone as dressed', slot => {
    expect(dressed({ ...bare, [slot]: piece })).toBe(true);
  });

  it('anchors the second glove inside every menu and battle pose', () => {
    for (const [name, sprite] of Object.entries(SPRITES)) {
      if (!name.startsWith('rusty/')) continue;
      const hand = gloveAt(sprite);
      expect(hand, name).toBeDefined();
      const [x, y] = hand!;
      expect(x, name).toBeGreaterThan(0);
      expect(x, name).toBeLessThan(sprite.box[2]!);
      expect(y, name).toBeGreaterThan(0);
      expect(y, name).toBeLessThan(sprite.box[3]!);
    }
  });

  it('follows the supporting hand through a throw and a raised shot', () => {
    const rest = SPRITES['rusty/nix']!, wind = SPRITES['rusty/nix^']!, shot = SPRITES['rusty/d^']!;
    expect(gloveAt(rest)![0]).toBeGreaterThan(rest.lens![0]!);
    expect(gloveAt(wind)![0]).toBeLessThan(wind.lens![0]!);
    expect(gloveAt(shot)![1]).toBeLessThan(shot.lens![1]! + 6);
  });

  it.each(SETS)('lights up the four matching %s pieces independently of pack, gun and rank', set => {
    const item = { ...piece, set };
    const suit = { ...bare, helmet: item, armour: item, glove: item, core: { set, tier: 1 } } as const;
    expect(fullSet(suit)).toBe(set);
    const other = { ...item, set: set === 'rook' ? 'juno' : 'rook' } as const;
    expect(fullSet({ ...suit, gun: other, pack: other })).toBe(set);
    for (const slot of ['helmet', 'armour', 'glove', 'core']) {
      expect(fullSet({ ...suit, [slot]: other })).toBeNull();
      expect(fullSet({ ...suit, [slot]: null })).toBeNull();
    }
  });

  it.each(slots)('keeps all nine active %s tiers distinct in the pose cache', slot => {
    const keys = ITEM_TIERS.map(tier => wardrobeKey({ ...bare, [slot]: { ...piece, tier } }));
    expect(new Set(keys).size).toBe(ITEM_TIERS.length);
  });

  it.each(['helmet', 'core', 'pack', 'glove', 'armour'])('has the %s sprite for every set and tier without fallback', slot => {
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

it('keeps animated lights on the torso as it moves and rests between pulses', () => {
  const lights = accentsFor(SPRITES['rusty/rook']!, { ...bare, helmet: piece, core: piece })!;
  const draw = (frame: number, dx: number) => {
    const dots: number[] = [];
    lights({ sheet: '', x: 0, y: 0, w: 70, h: 60, dx, dy: 0 }, frame / 12, x => dots.push(x));
    return dots;
  };
  for (const frame of [4, 14]) {
    const atRest = draw(frame, 0);
    expect(atRest.length).toBeGreaterThan(0);
    expect(draw(frame, -3)).toEqual(atRest.map(x => x - 3));
  }
  expect(draw(25, 0)).toEqual([]);
});

it('clears loose crumbs around the head, but no body and nothing farther away', () => {
  const w = 20, h = 20, data = new Uint8ClampedArray(w * h * 4), put = (x: number, y: number) => { data[(y * w + x) * 4 + 3] = 255; };
  const has = (x: number, y: number) => !!data[(y * w + x) * 4 + 3];
  for (let y = 5; y < 20; y++) for (let x = 7; x < 12; x++) put(x, y);
  put(15, 3); put(16, 4);
  put(15, 17);
  clearCrumbs({ width: w, height: h, data }, 0, 19, 10, 6);
  expect([has(15, 3), has(16, 4)]).toEqual([false, false]);
  expect([has(8, 5), has(8, 19), has(15, 17)]).toEqual([true, true, true]);
});
