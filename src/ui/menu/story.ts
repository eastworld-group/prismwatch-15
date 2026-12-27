import type { Outfit } from '../../contracts';
import type { StoryCard } from '../../data';
import { button, dialog, h } from '../game/dom';
import { living } from './art';
import { calm, emoteTime, figure, rest, speakerName, typing } from './chat';
import { stageLook } from './logic';
import { keyed } from './parts';
import { sky } from './stage';

/** The opening of a chapter: one place, and small boxes that pop up one after the other. It runs by itself. A tap fills the box, the next one goes on. */
export function createStory(sound: () => void, blip: () => void, outfit: () => Outfit) {
  const { el, heading } = dialog('pm-story pm-chat', 'pm-story-title', '');
  let card: StoryCard | null = null, at = -1, timer = 0, line: ReturnType<typeof typing> | null = null, done: (() => void) | null = null;
  const stop = () => { window.clearTimeout(timer); line?.stop(); line = null; };
  const hide = () => { stop(); el.hidden = true; el.replaceChildren(); done = null; };
  const end = () => { const after = done; hide(); after?.(); };
  const next = () => {
    if (el.hidden || !card) return;
    sound();
    if (line && !line.full) { line.finish(); return; }
    go();
  };
  const actor = h('div', 'pm-chat-actor'), bubble = h('span', 'pm-chat-bubble'), box = h('div', 'pm-chat-box'), foot = h('div', 'pm-story-foot two');
  box.setAttribute('aria-live', 'polite');
  let standing = '';
  function go(): void {
    stop();
    if (!card || ++at >= card.beats.length) { end(); return; }
    const [who, text] = card.beats[at]!, last = at === card.beats.length - 1;
    // Whoever talks steps into the picture and stays until somebody else does.
    const body = figure(who);
    if (body && who !== standing) { standing = who; actor.replaceChildren(body); }
    actor.classList.toggle('quiet', !body);
    const emote = who === 'rusty';
    bubble.textContent = emote ? text : '';
    bubble.hidden = !emote;
    main.textContent = last ? 'Go' : 'Next';
    if (emote) {
      box.classList.add('empty');
      if (!last && !calm()) timer = window.setTimeout(go, emoteTime);
      return;
    }
    const words = h('p', 'pm-chat-text'), name = speakerName(who), more = h('span', 'pm-chat-more', '▼');
    more.setAttribute('aria-hidden', 'true');
    more.hidden = true;
    const fresh = h('div', `pm-chat-window ${who === 'teller' ? 'teller' : who === 'wire' ? 'wire' : 'voice'}`, name ? h('strong', 'pm-chat-name', name) : null, words, more);
    box.classList.remove('empty');
    box.replaceChildren(fresh);
    line = typing(words, text, blip, () => {
      more.hidden = false;
      // The last box waits for him.
      if (!last && !calm()) timer = window.setTimeout(go, rest(text));
    });
  }
  const main = keyed(button('pw-plate pw-main', next, 'Next'), 'continue');
  return {
    el, hide, next,
    /** `number`: the chapter as the player counts it. */
    show(chapterCard: StoryCard, number: number, after: () => void) {
      hide();
      card = chapterCard; at = -1; standing = ''; done = after;
      heading.textContent = card.title;
      actor.replaceChildren();
      const wire = h('span', 'pm-story-wire');
      wire.setAttribute('aria-hidden', 'true');
      foot.replaceChildren(keyed(button('pw-plate pw-side', () => { sound(); end(); }, 'Skip'), 'skip'), main);
      el.replaceChildren(sky(stageLook(card.stage), 1, card.stage), wire, h('div', 'pm-chat-title', h('p', 'pm-eyebrow', `Chapter ${number}`), heading),
        h('div', 'pm-chat-stage', h('div', 'pm-story-hero', living(outfit()), bubble), actor), box, foot);
      el.hidden = false;
      go();
    },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
