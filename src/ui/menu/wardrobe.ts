import type { ItemKey, Save } from '../../contracts';
import { outfit } from '../../meta/config';
import { button, h, pic } from '../game/dom';
import { itemArt, living } from './art';
import { emptyIcon } from './icons';
import { itemDef, itemName, setDef, slotDef, tierName, tierOf } from './inventory';
import { keyed, type Ctx, type Sheet } from './parts';

const slots = ['helmet', 'armour', 'glove', 'core', 'pack'] as const;
type Slot = typeof slots[number];

export function skinChoices(save: Save, slot: Slot): ItemKey[] {
  const worn = save.worn[slot];
  if (!worn) return [];
  const alternatives = (Object.keys(save.bag) as ItemKey[]).filter(key =>
    key !== worn && (save.bag[key] ?? 0) > 0 && itemDef(key).slot === slot);
  return [worn, ...alternatives.sort((a, b) => tierOf(b) - tierOf(a) || a.localeCompare(b))];
}

/** Preview through the same tier rules as a saved outfit. Only Apply writes a choice. */
export function trySkin(save: Save, slot: Slot, item: ItemKey | null) {
  const skins = { ...save.skins };
  if (item) skins[slot] = item;
  else delete skins[slot];
  return outfit({ ...save, skins });
}

export function appearanceButton(ctx: Ctx) {
  const { save } = ctx.meta;
  const count = slots.filter(slot => save.skins?.[slot]).length;
  const open = keyed(button('pm-appearance', () => {
    ctx.sound('tap');
    ctx.sheet(wardrobe(ctx));
    ctx.guard();
  }, 'Appearance', count ? h('strong', '', String(count)) : null), 'appearance');
  open.setAttribute('aria-haspopup', 'dialog');
  if (count) open.setAttribute('aria-label', 'Appearance, ' + count + ' custom');
  return open;
}

function wardrobe(ctx: Ctx): Sheet {
  const { save } = ctx.meta;
  let slot = slots.find(s => save.skins?.[s]) ?? slots.find(s => skinChoices(save, s).length > 1)
    ?? slots.find(s => save.worn[s]) ?? slots[0];
  return {
    id: 'wardrobe', title: 'Appearance',
    head: () => ({ art: h('span'), line: h('p', 'pm-dim', 'Skins keep your weapon, stats and set bonuses.') }),
    draw() {
      const { save, info } = ctx.meta;
      const current = save.skins?.[slot] ?? null;
      const tabs = slots.map(s => {
        const skin = save.skins?.[s], key = skin ?? save.worn[s], name = slotDef(s).name;
        const tab = keyed(button('pm-skin-slot', () => {
          if (slot === s) return;
          slot = s;
          ctx.sound('tap');
          ctx.refresh();
        }, key ? itemArt(key) : pic(emptyIcon(s)), s === 'pack' ? 'Pack' : name,
        skin ? h('i', '', '✓') : null), 'skin-slot-' + s);
        tab.disabled = !key;
        tab.setAttribute('aria-pressed', String(slot === s && !!key));
        tab.setAttribute('aria-label', name + (skin ? ', custom' : key ? '' : ', empty'));
        return tab;
      });
      const stand = h('div', 'pm-stand'), title = h('strong'), detail = h('span');
      const caption = h('div', 'pm-skin-caption', title, detail);
      caption.setAttribute('aria-live', 'polite');
      const stage = h('div', 'pm-fitting', stand, caption);
      const keys = skinChoices(save, slot), worn = save.worn[slot];
      let selected = current;
      const apply = keyed(button('pw-plate pw-main', () => {
        ctx.act({ kind: 'skin', slot, item: selected }, 'item-look');
        ctx.guard();
      }), 'apply-skin');
      const clear = keyed(button('pw-plate pw-side', () => {
        ctx.act({ kind: 'clear-skins' }, 'tap');
        ctx.guard();
      }, 'Restore all'), 'clear-skins');
      clear.disabled = !slots.some(s => save.skins?.[s]);
      const tiles = keys.map(key => {
        const item = key === worn ? null : key;
        const set = setDef(itemDef(key).set).name;
        const tile = keyed(button('pm-swatch', () => {
          ctx.sound('item-look');
          show(item);
        }, itemArt(key), h('span', '', item ? set : 'Equipped'), item === current ? h('i', '', '✓') : null),
        item ? 'skin-' + key : 'skin-equipped');
        tile.setAttribute('aria-label', [item ? set : 'Equipped', itemName(key), tierName(tierOf(key)), item === current ? 'in use' : ''].filter(Boolean).join(', '));
        return tile;
      });
      function show(item: ItemKey | null) {
        selected = item;
        const key = item ?? worn, preview = current !== item;
        const look = preview ? trySkin(save, slot, item) : info.outfit;
        stand.replaceChildren(living(look));
        tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(keys[i] === key)));
        apply.disabled = !preview;
        apply.textContent = preview ? item ? 'Apply skin' : 'Restore slot' : item ? 'Skin applied' : 'Equipped look';
        title.textContent = key ? itemName(key) : 'No clothing equipped';
        detail.textContent = key ? [preview ? 'Preview' : item ? 'Custom' : 'Equipped', setDef(itemDef(key).set).name, tierName(tierOf(key)) + (tierOf(key) > info.limits.tier ? ' → ' + tierName(info.limits.tier) : '')].join(' · ') : 'Wear gear to unlock its slots.';
        if (key) stage.dataset.set = itemDef(key).set;
      }
      show(current);
      const choices = h('div', 'pm-swatches', ...tiles);
      if (keys.length === 1) choices.append(h('p', 'pm-dim', 'Find more gear for this slot to try a different look.'));
      return [stage, h('div', 'pm-skin-slots', ...tabs), choices, h('div', 'pm-two pm-skin-actions', clear, apply)];
    },
  };
}
