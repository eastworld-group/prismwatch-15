import type { ItemKey } from '../../contracts';
import { FINISH } from '../../render/game/finish';
import { finishSample } from '../../render/game/preview';
import { h } from '../game/dom';
import { itemArt } from './art';
import { itemDef, tierOf } from './inventory';

export interface Change {
  old: ItemKey | null;
  item: ItemKey;
  stars?: number;
  oldStars?: number;
  result?: HTMLElement;
  inputs?: HTMLElement;
}

/** Keep the old piece in view after the new one arrives. A non-weapon
 * celebrates its own frame without promising an attack it doesn't grant. */
export function comparison({ old, item, stars, oldStars, result, inputs }: Change) {
  const tier = tierOf(item), look = FINISH[tier], { set, build } = itemDef(item);
  const before = inputs ?? (old ? itemArt(old, false, oldStars) : h('span', 'pm-socket', 'Empty'));
  const pair = h('div', 'pm-lift', before, h('span', 'pm-lift-arrow', '→'), result ?? itemArt(item, false, stars),
    build === null ? null : finishSample(set, build, tier));
  pair.style.setProperty('--duration', look.ms + 'ms');
  const caption = h('strong', 'pm-lift-caption', build === null ? look.frame : look.shot);
  return { pair, caption, ms: look.ms };
}
