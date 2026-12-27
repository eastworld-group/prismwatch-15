import type { Outfit } from '../../contracts';
import { CHAPTERS, fallsAt, type Beat, type ChapterEnd, type StoryCard } from '../../data';
import { worldOf } from '../../art/pixel/looks';
import { ICONS } from '../game/icons';
import { button, dialog, h, pic } from '../game/dom';
import { living } from './art';
import { calm, emoteTime, figure, rest, speakerName, typing } from './chat';
import { stageLook } from './logic';
import { keyed } from './parts';
import { hasSprite, still } from './sprite';
import { sky } from './stage';

/** How long a boss takes to fall, and how long Rusty looks at the map before he goes on. */
const FALL_MS = 1900, LOOK_MS = 900;
/** The ten worlds climb from the bottom to the top, left and right of the wire. */
const spot = (i: number) => ({ left: `${i % 2 ? 66 : 34}%`, bottom: `${4 + i * 9.6}%` });

/** The opening of a chapter: one place, and small boxes that pop up one after the other. It runs by itself. A tap fills the box, the next one goes on. */
export function createStory(sound: () => void, blip: () => void, outfit: () => Outfit) {
  const { el, heading } = dialog('pm-story pm-chat', 'pm-story-title', '');
  let beats: readonly Beat[] | null = null, finale: ChapterEnd | null = null, chapter = 0, mapped = false, at = -1, timer = 0, line: ReturnType<typeof typing> | null = null, done: (() => void) | null = null;
  const stop = () => { window.clearTimeout(timer); line?.stop(); line = null; };
  const hide = () => { stop(); el.hidden = true; el.replaceChildren(); done = null; };
  const end = () => { const after = done; hide(); after?.(); };
  const next = () => {
    if (el.hidden || !beats) return;
    sound();
    if (line && !line.full) { line.finish(); return; }
    go();
  };
  const actor = h('div', 'pm-chat-actor'), bubble = h('span', 'pm-chat-bubble'), box = h('div', 'pm-chat-box'), foot = h('div', 'pm-story-foot two');
  box.setAttribute('aria-live', 'polite');
  let standing = '', fallen = false;
  function go(): void {
    stop();
    if (!beats) return;
    // Bow out first, then the others may talk.
    if (finale && !fallen && fallsAt(finale) === at + 1) {
      fallen = true;
      box.classList.add('empty');
      actor.classList.remove('quiet');
      actor.firstElementChild?.classList.add('falls');
      el.classList.add('flash');
      if (!calm()) { timer = window.setTimeout(go, FALL_MS); return; }
    }
    if (++at >= beats.length) { if (finale && !mapped) map(); else end(); return; }
    const [who, text] = beats[at]!, last = !finale && at === beats.length - 1;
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
  /** The way so far. The world just freed gets its tick, and Rusty climbs the wire to the next one. */
  function map(): void {
    mapped = true;
    const next = chapter + 1, world = CHAPTERS[next]!;
    const stops = CHAPTERS.map((c, i) => {
      const name = `medal/world-${worldOf(c.first)?.image}`;
      const stop = h('li', `${i < next ? 'free' : i === next ? 'next' : 'far'} ${i % 2 ? 'right' : 'left'}`, hasSprite(name) ? still(name, '', () => h('span'), [44, 44]) : h('span', 'pm-way-dot'),
        i < next ? pic(ICONS.check) : null, h('strong', '', i <= next ? c.name : '?'));
      Object.assign(stop.style, spot(i));
      return stop;
    });
    const walker = h('span', 'pm-way-rusty', living(outfit()));
    walker.classList.toggle('right', next % 2 === 0);
    walker.style.bottom = spot(calm() ? next : chapter).bottom;
    const way = h('div', 'pm-way', h('ol', '', ...stops), walker);
    way.setAttribute('aria-label', `${next} of ${CHAPTERS.length} worlds free. Next: ${world.name}`);
    const beyond = sky(stageLook(world.first), 1, world.first), count = h('p', 'pm-way-count', `${next} of ${CHAPTERS.length} worlds free`);
    beyond.classList.add('pm-way-sky');
    el.classList.add('mapping');
    el.classList.remove('flash');
    heading.textContent = 'The way so far';
    eyebrow.textContent = `Next: ${world.name}`;
    main.textContent = 'Go on';
    el.replaceChildren(el.firstElementChild!, beyond, h('div', 'pm-chat-title', eyebrow, heading), way, count, h('div', 'pm-story-foot', main));
    timer = window.setTimeout(() => { walker.style.bottom = spot(next).bottom; way.classList.add('there'); sound(); }, LOOK_MS);
  }
  const eyebrow = h('p', 'pm-eyebrow');
  const main = keyed(button('pw-plate pw-main', next, 'Next'), 'continue');
  return {
    el, hide, next,
    /** `number`: the chapter as the player counts it. With `ending` it tells how that chapter ends, and shows the map. */
    show(card: StoryCard, number: number, after: () => void, ending: ChapterEnd | null = null) {
      hide();
      beats = ending ? ending.beats : card.beats; finale = ending; chapter = number - 1; mapped = fallen = false;
      at = -1; standing = ending?.boss ?? ''; done = after;
      el.classList.remove('mapping', 'flash');
      eyebrow.textContent = ending ? `Chapter ${number} complete` : `Chapter ${number}`;
      heading.textContent = card.title;
      const enemy = ending && figure(ending.boss);
      actor.replaceChildren(...(enemy ? [enemy] : []));
      actor.classList.remove('quiet');
      bubble.hidden = true;
      box.classList.add('empty');
      box.replaceChildren();
      const wire = h('span', 'pm-story-wire');
      wire.setAttribute('aria-hidden', 'true');
      foot.replaceChildren(keyed(button('pw-plate pw-side', () => { sound(); end(); }, 'Skip'), 'skip'), main);
      el.replaceChildren(sky(stageLook(card.stage), 1, card.stage), wire, h('div', 'pm-chat-title', eyebrow, heading),
        h('div', 'pm-chat-stage', h('div', 'pm-story-hero', living(outfit()), bubble), actor), box, foot);
      el.hidden = false;
      if (ending && !calm()) timer = window.setTimeout(go, 900); else go();
    },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
