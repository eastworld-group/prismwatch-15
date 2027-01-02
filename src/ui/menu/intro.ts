import type { BossId } from '../../contracts';
import { INTRO } from '../../data';
import { button, dialog, h } from '../game/dom';
import { calm, typing } from './chat';
import { stageLook } from './logic';
import { keyed } from './parts';
import { still } from './sprite';
import { sky } from './stage';

/** What comes down in the fourth picture, and where. */
const SWARM: readonly (readonly [BossId, number, number, number])[] = [['rivetmaw', 50, 9, 13], ['spindle-nest', 16, 20, 9], ['splitjaw', 84, 17, 9], ['kilnback', 30, 38, 7], ['hail-cabinet', 72, 36, 7]];

/** The first half minute of the game: one place, six short lines, and his name. Shown once, and again from the first chapter on the map. */
export function createIntro(sound: () => void, blip: () => void) {
  const { el, heading } = dialog('pm-story pm-intro', 'pm-intro-title', 'Prismwatch V3');
  let at = -1, timer = 0, line: ReturnType<typeof typing> | null = null, done: ((skipped: boolean) => void) | null = null, word = 'Start';
  const stop = () => { window.clearTimeout(timer); line?.stop(); line = null; };
  const hide = () => { stop(); el.hidden = true; el.replaceChildren(); done = null; };
  const end = (skipped: boolean) => { const after = done; hide(); after?.(skipped); };
  const text = h('p', 'pm-intro-text'), foot = h('div', 'pm-story-foot');
  text.tabIndex = heading.tabIndex = -1;
  const announcement = h('span','');
  announcement.setAttribute('aria-live','polite');
  announcement.setAttribute('aria-atomic','true');
  announcement.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
  const next = () => { if (el.hidden) return; sound(); if (at >= INTRO.length) end(false); else go(); };
  function go(): void {
    stop();
    const scene = INTRO[++at];
    if (!scene) {
      el.dataset['scene'] = 'title';
      text.replaceChildren(h('span', 'pm-intro-sub', 'Follow the wire'));
      foot.replaceChildren(keyed(button('pw-plate pw-main', next, word), 'continue'));
      heading.hidden = false;
      heading.focus({ preventScroll:true });
      return;
    }
    el.dataset['scene'] = scene.scene;
    announcement.textContent = scene.text;
    line = typing(text, scene.text, blip, () => {});
    timer = window.setTimeout(go, calm() ? scene.ms + 1200 : scene.ms);
  }
  return {
    el, hide, next,
    /** `start`: the word on the last button. */
    show(start: string, after: (skipped: boolean) => void) {
      hide();
      at = -1; done = after; word = start;
      heading.hidden = true;
      heading.replaceChildren(...[...'Prismwatch\u00a0V3'].map((letter, i) => { const one = h('span', '', letter); one.style.setProperty('--i', String(i)); return one; }));
      heading.setAttribute('aria-label', 'Prismwatch V3');
      const swarm = h('div', 'pm-intro-swarm', ...SWARM.map(([id, x, y, size], i) => {
        const one = still(`boss/${id}`, 'pm-intro-foe', () => h('span'));
        one.style.cssText = `left:${x}%;top:${y}%;--size:${size}em;--i:${i}`;
        return one;
      }));
      foot.replaceChildren(keyed(button('pm-quiet pm-intro-skip', () => { sound(); end(true); }, 'Skip'), 'skip'));
      el.replaceChildren(sky(stageLook(1), 1, 1), h('span', 'pm-intro-dark'), h('span', 'pm-intro-red'), h('span', 'pm-story-wire'), swarm,
        h('div', 'pm-intro-hero', still('rusty/d@menu', 'pm-intro-rusty', () => h('span')), h('span', 'pm-intro-eye')),
        h('div', 'pm-intro-words', heading, text), foot, announcement);
      el.hidden = false;
      go();
    },
    focus() { (at >= INTRO.length ? heading : text).focus?.({ preventScroll: true }); },
  };
}
