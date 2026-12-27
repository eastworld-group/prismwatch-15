import { SLOTS, type MetaInfo } from '../../contracts';
import { h } from '../game/dom';
import { ICONS } from '../game/icons';
import { activeSets, slotDef } from './inventory';
import { amount, counter } from './parts';
import { symbol } from './sprite';

/** How long the sign stays, and how many lines somebody can read in that time. */
const SHOW_MS = 2000, LINES = 3;

export interface GainLine { readonly text: string; readonly way: 'up' | 'down' }
const worth = (bonus: string) => Number(/[\d.,]+/.exec(bonus)?.[0].replace(',', '') ?? 0);

/** What a change of gear or levels did, in words: every stat that moved, then the set bonuses won and lost. */
export function gainLines(was: MetaInfo, now: MetaInfo): GainLine[] {
  const stats = SLOTS.flatMap(slot => {
    const from = was.slots[slot].now, to = now.slots[slot].now;
    return from === to ? [] : [{ text: `${slotDef(slot).stat} ${from} → ${to}`, way: worth(to) > worth(from) ? 'up' as const : 'down' as const }];
  });
  const before = activeSets(was), after = activeSets(now), short = (line: string) => line.split(' · ')[0]!;
  return [...stats,
    ...after.filter(x => !before.includes(x)).map(x => ({ text: `Gain ${short(x)}`, way: 'up' as const })),
    ...before.filter(x => !after.includes(x)).map(x => ({ text: `Lose ${short(x)}`, way: 'down' as const }))];
}

/** A sign over the menu that says what the last change did to Power. Several changes at once make one sign, and quick taps on one button add up. */
export function createGain(calm: () => boolean) {
  const el = h('div', 'pm-gain-pop');
  el.setAttribute('role', 'status');
  el.hidden = true;
  let from: MetaInfo | null = null, to: MetaInfo | null = null, last = '', fresh = false, held = false, timer = 0;
  const hide = () => { window.clearTimeout(timer); el.hidden = true; from = to = null; last = ''; fresh = false; };
  function draw(): void {
    fresh = false;
    if (held || !from || !to) return;
    const delta = to.power - from.power, lines = gainLines(from, to), way = delta > 0 ? 'up' : delta < 0 ? 'down' : 'same';
    if (!delta && !lines.length) { hide(); return; }
    const number = h('strong', 'pm-gain-now'), run = counter(number, from.power, .16);
    const rest = lines.length - LINES;
    el.dataset['way'] = way;
    el.replaceChildren(
      h('div', 'pm-gain-head', symbol('energy', ICONS.energy), h('span', '', 'Power'), number,
        h('strong', 'pm-gain-by', delta ? `${delta > 0 ? '▲ +' : '▼ −'}${amount(Math.abs(delta))}` : 'Same')),
      ...lines.slice(0, LINES).map(l => h('span', `pm-gain-line ${l.way}`, l.text)),
      ...(rest > 0 ? [h('span', 'pm-gain-line', `and ${rest} more`)] : []));
    // The same sign grows while he keeps tapping. A new one pops up.
    if (el.hidden && !calm()) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    el.hidden = false;
    run.to(to.power);
    window.clearTimeout(timer);
    timer = window.setTimeout(hide, SHOW_MS);
  }
  return {
    el, hide,
    /** `kind`: signs of the same kind add up while one is on the screen. */
    note(was: MetaInfo, now: MetaInfo, kind: string) {
      if (!fresh && !(kind.startsWith('level') && kind === last && from)) { hide(); from = was; }
      from ??= was;
      to = now;
      last = kind;
      if (!fresh) { fresh = true; queueMicrotask(draw); }
    },
    /** While something larger covers the menu the sign waits. */
    hold() { held = true; window.clearTimeout(timer); el.hidden = true; },
    release() { held = false; draw(); },
  };
}
