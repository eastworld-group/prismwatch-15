import { BOSSES, SET_DEFS, type Speaker } from '../../data';
import { h } from '../game/dom';
import { hasSprite, still } from './sprite';

/** One letter after the other, like the games of the 16-bit age. */
const LETTER_MS = 26, REST_MS = 1500, WORD_MS = 210, EMOTE_MS = 1200;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How long a full box stays before the next one comes by itself. */
export const rest = (text: string) => REST_MS + text.split(' ').length * WORD_MS;

/** Types a line into an element. `finish` shows all of it at once. The whole line is there for a screen reader from the start. */
export function typing(into: HTMLElement, text: string, blip: () => void, done: () => void) {
  let at = 0, timer = 0;
  const shown = h('span', ''), left = h('span', 'pm-unread');
  into.replaceChildren(shown, left);
  const put = (n: number) => { at = n; shown.textContent = text.slice(0, n); left.textContent = text.slice(n); };
  const stop = () => window.clearTimeout(timer);
  const finish = () => { stop(); if (at >= text.length) return; put(text.length); done(); };
  const step = () => {
    put(at + 1);
    if (at % 3 === 1 && text[at - 1] !== ' ') blip();
    if (at >= text.length) { done(); return; }
    timer = window.setTimeout(step, /[.,!?]/.test(text[at - 1]!) ? LETTER_MS * 7 : LETTER_MS);
  };
  put(0);
  if (calm()) finish(); else timer = window.setTimeout(step, 160);
  return { get full() { return at >= text.length; }, finish, stop };
}

export const speakerName = (who: Speaker): string => SET_DEFS.find(s => s.id === who)?.name ?? BOSSES.find(b => b.id === who)?.name ?? '';
/** The figure that steps into the picture while it talks, or null for the storyteller, the wire and Rusty. */
export function figure(who: Speaker): HTMLElement | null {
  const helper = `helper-big/${who}`, boss = `boss/${who}`, name = hasSprite(helper) ? helper : hasSprite(boss) ? boss : '';
  return name ? still(name, `pm-chat-figure ${name === boss ? 'big' : ''}`, () => h('span')) : null;
}
export const emoteTime = EMOTE_MS;
