import type { Outfit } from '../contracts/view';
import type { SetId } from '../contracts/ids';

type Items = Outfit['items'];
export type Gear = Items & { readonly bonus?: SetId | null };

export function fullSet({ helmet, armour, glove, core }: Items) {
  const set = armour?.set;
  return set && helmet?.set === set && glove?.set === set && core?.set === set ? set : null;
}

/** All renderers use the same visible pieces. Skins cannot supply a missing
 * piece, hide the real weapon or grant the light of a matching set. */
export function visibleGear({ items, skins, costume }: Outfit): Gear {
  const show = (slot: keyof Items) => items[slot] && (skins?.[slot] ?? items[slot]);
  return {
    gun: costume && items.gun ? { ...items.gun, tier: costume } : items.gun,
    helmet: show('helmet'), armour: show('armour'), pack: show('pack'),
    glove: show('glove'), core: show('core'), bonus: fullSet(items),
  };
}
