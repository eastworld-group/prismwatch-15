import type { GunId } from '../../contracts';
import { FIRST_GUNS } from '../../data';
import { button, dialog, h } from '../game/dom';
import { equipped } from './moment';
import { gunArt } from './art';
import { keyed, type Ctx } from './parts';

const pitch: Partial<Record<GunId, string>> = {
  'rook-0': 'Blast a whole crowd.',
  'juno-0': 'Burn through a line.',
  'nix-0': 'Cut on the way out and back.',
};

export function createChoices(ctx: Ctx, closed: () => void) {
  const { el, heading } = dialog('pm-choices', 'pm-choice-title', 'Choose your first weapon');
  const hide = () => { el.hidden = true; el.replaceChildren(); };
  const back = () => { ctx.sound('back'); hide(); closed(); };
  const cancel = keyed(button('pm-quiet', back, 'Back'), 'choice-back');

  function show() {
    let selected: GunId | null = null;
    const take = keyed(button('pw-plate pw-main', () => {
      const { save, info } = ctx.meta;
      if (!selected || !ctx.act({ kind: 'first-gun', gun: selected }, 'unlock', true)) return;
      hide();
      closed();
      const item = ctx.meta.save.worn.gun;
      if (item) equipped(ctx, save, info, item);
    }, 'Choose a weapon'), 'take');
    take.disabled = true;
    const cards = FIRST_GUNS.map(id => {
      const gun = ctx.meta.info.guns.find(g => g.gun === id)!;
      const card = keyed(button('pm-first-card pw-plate', () => {
        selected = id;
        ctx.sound('tap');
        cards.forEach(other => other.setAttribute('aria-pressed', String(other === card)));
        take.textContent = `Equip ${gun.type}`;
        take.disabled = false;
      }, gunArt(id, 1), h('span', 'pm-first-copy', h('strong', '', gun.type),
        h('em', '', gun.word.toUpperCase()), h('span', '', pitch[id] ?? gun.text))), `first-${id}`);
      card.dataset.set = gun.set;
      card.setAttribute('aria-label', `${gun.type}, ${gun.name}. ${gun.word}. ${pitch[id] ?? gun.text}`);
      card.setAttribute('aria-pressed', 'false');
      return card;
    });
    el.replaceChildren(heading, h('p', 'pm-dim', 'Swap for free. Weapon slot levels stay with Rusty.'),
      h('div', 'pm-first-list', ...cards), take, cancel);
    el.hidden = false;
  }
  return { el, hide, back, show, focus() { heading.focus({ preventScroll: true }); } };
}
