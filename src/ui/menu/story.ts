import type { Outfit } from '../../contracts';
import type { StoryCard } from '../../data';
import { button, dialog, h } from '../game/dom';
import { living } from './art';
import { stageLook } from './logic';
import { keyed } from './parts';
import { sky } from './stage';

/** Full pictures with two lines each. A tap goes on, and Skip leaves them all at once. */
export function createStory(sound: () => void, outfit: () => Outfit, changed: () => void) {
  const { el, heading } = dialog('pm-story', 'pm-story-title', '');
  let cards: readonly StoryCard[] = [], at = 0, chapter = 0, done: (() => void) | null = null;
  const hide = () => { el.hidden = true; el.replaceChildren(); done = null; };
  const end = () => { const after = done; hide(); after?.(); };
  const next = () => {
    if (el.hidden) return;
    sound();
    if (++at < cards.length) { draw(); changed(); } else end();
  };
  function draw(): void {
    const card = cards[at]!, last = at === cards.length - 1;
    heading.textContent = card.title;
    const wire = h('span', `pm-story-wire ${card.wire ?? ''}`);
    wire.setAttribute('aria-hidden', 'true');
    el.classList.toggle('alone', !!card.alone);
    el.replaceChildren(sky(stageLook(card.stage), 1, card.stage), wire,
      ...(card.alone ? [] : [h('div', 'pm-story-hero', living(outfit()))]),
      h('div', 'pm-story-words', h('p', 'pm-eyebrow', chapter ? `Chapter ${chapter}` : 'The end'), heading, ...card.lines.map(line => h('p', 'pm-story-line', line))),
      h('div', `pm-story-foot ${last ? '' : 'two'}`, last ? null : keyed(button('pw-plate pw-side', () => { sound(); end(); }, 'Skip'), 'skip'),
        keyed(button('pw-plate pw-main', next, last && chapter ? 'Go' : last ? 'Finish' : 'Next'), 'continue')));
  }
  return {
    el, hide, next,
    /** `number`: the chapter, or 0 for the ending. */
    show(list: readonly StoryCard[], number: number, after: () => void) {
      cards = list; at = 0; chapter = number; done = after;
      draw();
      el.hidden = false;
    },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
