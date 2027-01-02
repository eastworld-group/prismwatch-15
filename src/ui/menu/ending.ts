import type { MetaInfo, Save, StageId } from '../../contracts';
import { BOSSES, CHAPTERS, CREDITS, ENDING, STAGES } from '../../data';
import { buildLog } from '../../data/builds';
import { button, dialog, h } from '../game/dom';
import { flying, living } from './art';
import { stageLook } from './logic';
import { amount, keyed } from './parts';
import { hasSprite, still } from './sprite';
import { sky } from './stage';

interface Known { readonly save: Save; readonly info: MetaInfo }
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const back = (stage: StageId) => sky(stageLook(stage), 1, stage);

/** Every boss once, about in the order they were met. The last one bows last. */
export const curtain = () => {
  const met = STAGES.map(s => s.waves.at(-1)!.boss!), star = met.at(-1)!;
  const order = [...new Set([...met, ...BOSSES.map(b => b.id)])].filter(id => id !== star).concat(star);
  return order.map(id => BOSSES.find(b => b.id === id)!);
};

/** The film after the last boss: he falls, Rusty goes home through all ten worlds, and the credits roll. Every scene goes on by itself or with a tap. */
export function createEnding(sound: () => void, known: () => Known, changed: () => void) {
  const { el, heading } = dialog('pm-story pm-ending', 'pm-ending-title', '');
  let at = 0, timer = 0, done: (() => void) | null = null;
  const hide = () => { window.clearTimeout(timer); el.hidden = true; el.replaceChildren(); done = null; };
  const end = () => { const after = done; hide(); after?.(); };
  const go = () => { window.clearTimeout(timer); at++; draw(); changed(); };
  const next = () => {
    if (el.hidden) return;
    sound();
    if (at < ENDING.length) go(); else end();
  };
  const hero = () => {
    const { info: { outfit } } = known(), { partner } = outfit;
    return h('div', 'pm-story-hero', living(outfit), partner ? h('span', 'pm-end-friend', flying(partner.set, partner.rank)) : null);
  };
  /** The pictures of a scene, behind its words. */
  function picture(scene: (typeof ENDING)[number]['scene']): HTMLElement[] {
    const wire = (kind: string) => h('span', `pm-story-wire ${kind}`);
    if (scene === 'noon') return [back(50), wire('quiet'), h('span', 'pm-end-flash'),
      h('div', 'pm-end-boss', still('boss/old-noon', 'whole', () => h('span')), still('boss/old-noon!', 'beaten', () => h('span')))];
    if (scene === 'journey') {
      // From the black hole down to the slums, one world after the other.
      const worlds = [...CHAPTERS].reverse().map((c, i) => {
        const world = h('div', 'pm-end-world', back(c.first), h('strong', 'pm-end-place', c.name));
        world.style.setProperty('--i', String(i));
        return world;
      });
      return [h('div', 'pm-end-worlds', ...worlds), hero()];
    }
    if (scene === 'home') return [back(1), h('span', 'pm-end-lamp'), wire('quiet'), hero()];
    return [h('div', 'pm-end-night', back(1)), wire('once')];
  }
  function credits(): HTMLElement[] {
    const { save } = known(), { counts } = save, builds = buildLog(save).filter(b => b.won).length;
    const line = (name: string, value: string) => h('p', 'pm-credit', h('span', 'pm-dim', name), h('strong', '', value));
    const cast = curtain().map((boss, i) => {
      const small = `boss/${boss.id}@small`, li = h('li', i % 2 ? 'right' : '', still(hasSprite(small) ? small : `boss/${boss.id}`, '', () => h('span')), h('strong', '', boss.name));
      return li;
    });
    const roll = h('div', 'pm-credits-roll',
      h('strong', 'pm-end-logo', 'Prismwatch V3'), h('p', '', 'The machines'),
      h('ul', 'pm-end-cast', ...cast),
      h('strong', 'pm-end-part', 'Your journey'),
      line('Runs', amount(save.runs)), line('Machines scrapped', amount(counts.kills ?? 0)), line('Builds you won with', `${builds} of 7`),
      h('strong', 'pm-end-part', 'Credits'), ...CREDITS.map(([a, b]) => line(a, b)),
      h('strong', 'pm-end-thanks', 'Thank you for playing'), h('p', '', 'The wire is still ticking. Ascension is open.'));
    const scroll = h('div', 'pm-credits-window', roll);
    scroll.tabIndex = 0;
    // A finger on it lets him read at his own pace.
    scroll.addEventListener('pointerdown', () => { scroll.classList.add('held'); });
    return [h('div', 'pm-end-night', back(1)), scroll];
  }
  function draw(): void {
    const scene = ENDING[at];
    el.classList.toggle('rolling', !scene);
    if (!scene) {
      heading.textContent = 'Credits';
      el.dataset['scene'] = 'credits';
      el.replaceChildren(...credits(), h('div', 'pm-story-foot', heading, keyed(button('pw-plate pw-main', next, 'Finish'), 'continue')));
      return;
    }
    heading.textContent = scene.title;
    el.dataset['scene'] = scene.scene;
    el.replaceChildren(...picture(scene.scene),
      h('div', 'pm-story-words', heading, ...scene.lines.map(text => h('p', 'pm-story-line', text))),
      h('div', 'pm-story-foot two', keyed(button('pw-plate pw-side', () => { sound(); window.clearTimeout(timer); at = ENDING.length; draw(); changed(); }, 'Credits'), 'skip'),
        keyed(button('pw-plate pw-main', next, 'Next'), 'continue')));
    // Whoever asked for less motion turns the pages himself.
    if (!quiet()) timer = window.setTimeout(go, scene.ms);
  }
  return {
    el, hide, next,
    show(after: () => void) { hide(); at = 0; done = after; draw(); el.hidden = false; },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
