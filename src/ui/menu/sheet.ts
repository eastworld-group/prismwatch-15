import { button, dialog, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { fill, keyed, type Sheet } from './parts';

export interface SheetView {
  readonly el: HTMLElement;
  /** What is open now, or null. */
  readonly id: string | null;
  show(sheet: Sheet | null): void;
  draw(): void;
  focus(): void;
}

/** A panel over the lower half. It keeps its height, so a button in it stays under the thumb. */
export function createSheet(onClose: () => void): SheetView {
  const { el, heading } = dialog('pm-sheet', 'pm-sheet-title', '');
  const close = button('pm-close', onClose, pic(ICONS.ban)), body = h('div', 'pm-scroll'), art = h('span'), line = h('div');
  close.setAttribute('aria-label', 'Close');
  el.append(h('header', 'pm-sheet-head', art, h('div', '', heading, line), close), body);
  let now: Sheet | null = null;
  const view: SheetView = {
    el,
    get id() { return now?.id ?? null; },
    show(sheet) {
      const fresh = sheet?.id !== now?.id;
      now = sheet;
      el.hidden = !sheet;
      if (!fresh || !sheet) return;
      keyed(el, 'sheet');
      el.classList.toggle('pm-item-sheet', sheet.id.startsWith('item-'));
      el.classList.toggle('pm-weapon-sheet', sheet.id === 'weapons' || sheet.id === 'sets');
      el.classList.toggle('pm-map-sheet', sheet.id === 'map' || sheet.id === 'starters');
      el.classList.toggle('pm-wall-sheet', sheet.id.startsWith('pad-'));
      body.replaceChildren();
      body.scrollTop = 0;
    },
    draw() {
      if (!now) return;
      const top = heading.textContent === now.title ? body.scrollTop : 0;
      heading.textContent = now.title;
      const head = now.head?.();
      art.replaceChildren(...(head ? [head.art] : []));
      line.replaceChildren(...(head ? [head.line] : []));
      fill(body, now.draw().filter((n) => n !== null));
      body.scrollTop = top;
    },
    focus() { heading.focus({ preventScroll: true }); },
  };
  return view;
}
