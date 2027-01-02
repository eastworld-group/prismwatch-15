import type { CrateId, Goal, GunId, MenuActions, Meta, MetaAction, UiSound, WeaponId } from '../../contracts';
import { bar, button, h, pic, type PressButton } from '../game/dom';
import { ICONS, weaponIcon } from '../game/icons';
import { COIN, CRATE_ART } from './icons';
import { hasSprite, still, symbol } from './sprite';
import { weaponDef, type Tab } from './logic';
import type { Chapter } from './guide';
import type { Moment } from './moment';

/** What every screen can do. Owned by index.ts. */
export interface Ctx {
  readonly meta: Meta;
  sound(name: UiSound): void;
  /** Asks the rules, makes the sound, and draws the screen again. `quiet` leaves the page as it is, for sliders. */
  act(action: MetaAction, sound?: UiSound, quiet?: boolean): boolean;
  /** Shows the story of a chapter again, counted from 0. The last one brings the ending along once it was earned. */
  story(chapter: number): void;
  refresh(): void;
  go(tab: Tab | 'settings'): void;
  /** Opens the guide at a chapter. */
  guide(chapter: Chapter): void;
  play(): void;
  /** The run that was left in the middle, or null. */
  waiting(): ReturnType<MenuActions['waiting']>;
  resume(): void;
  moment(m: Moment): void;
  /** A small question. `yes` runs only on a clear yes. */
  ask(question: { readonly title: string; readonly text: string; readonly yes: string; readonly no: string; readonly primary?: boolean }, yes: () => void, no?: () => void): void;
  /** Slides up over the lower half. Null closes it. */
  sheet(sheet: Sheet | null): void;
  /** `opened` hears how many of the queue, from its front, were opened. */
  openCrates(queue: readonly CrateId[], opened?: (count: number) => void): void;
  /** What lies under the thumb has just changed, so a second tap must not count yet. */
  guard(): void;
  chooseWeapon(): void;
  weapons(preview?: GunId): void;
  /** The starting card picker unlocked by clearing Stage 10. */
  chooseColour(): void;
  /** Marks elements for a short burst after the next draw. */
  burst(...keys: string[]): void;
  /** Scrolls the screen back to its top. */
  toTop(): void;
}

export interface Drawn { readonly body: readonly (HTMLElement | null)[]; readonly foot?: HTMLElement | null }
export interface Screen {
  readonly title: string;
  draw(): Drawn;
  /** Called when the player arrives, before the first draw. */
  enter?(): void;
}
export interface Sheet {
  readonly id: string;
  readonly title: string;
  /** A picture and a line beside the title. */
  head?(): { readonly art: HTMLElement; readonly line: HTMLElement };
  draw(): readonly (HTMLElement | null)[];
}

export const keyed = <T extends HTMLElement>(el: T, key: string): T => { el.dataset['key'] = key; return el; };
export const amount = (n: number) => n.toLocaleString('en-US');

export function stageButton(key: string, text: string) {
  const el = keyed(button('pw-plate pw-side pm-locked', () => {}, text), key);
  el.disabled = true;
  return el;
}

export const levelGate = (ctx: Ctx, key: string) => stageButton(key, `Win stage ${ctx.meta.save.stagesWon.length + 1} to go on`);

export function refundButton(ctx: Ctx, what: Extract<MetaAction, { kind: 'refund' }>['what'], name: string, refund: number) {
  if (refund <= 0) return null;
  const el = keyed(button('pm-refund', () => {
    ctx.sound('tap');
    ctx.ask({ title: `Reset ${name} to level 1?`, text: `Get all ${amount(refund)} coins back to spend elsewhere. ${'slot' in what ? 'You keep your items, tiers and stars.' : 'You keep the wall gun.'}`, yes: 'Refund coins', no: 'Keep levels' },
      () => ctx.act({ kind: 'refund', what }, 'buy'));
  }, pic(ICONS.reroll)), `refund-${'slot' in what ? what.slot : what.turret}`);
  if ('slot' in what) el.append(h('span', '', `Reset level · +${amount(refund)} coins`));
  el.setAttribute('aria-label', `Take back ${name} levels for ${amount(refund)} coins`);
  el.setAttribute('aria-haspopup', 'dialog');
  return el;
}
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Puts `next` into `parent`. What was already there stays untouched, so its animations go on. */
export function fill(parent: HTMLElement, next: readonly HTMLElement[]): void {
  for (const c of [...parent.children]) if (!next.includes(c as HTMLElement)) c.remove();
  next.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] ?? null); });
}

/** Starts an animation class again, also while it is still running. */
export function replay(el: Element, name: string): void {
  el.classList.remove(name);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(name);
}

/** How long a gain is shown. A timer takes it away, since calm players get no animation that could end. */
export const FLOAT_MS = 1100;

/** A number that runs to its new value. */
export function counter(el: HTMLElement, shown: number, share = 0.22) {
  let frame = 0;
  const write = () => { el.textContent = amount(shown); };
  write();
  return {
    to(goal: number, jump = false): void {
      cancelAnimationFrame(frame);
      if (jump || calm()) shown = goal;
      const step = () => {
        const gap = goal - shown;
        shown = Math.abs(gap) < 2 ? goal : shown + Math.trunc(gap * share) + Math.sign(gap);
        write();
        if (shown !== goal) frame = requestAnimationFrame(step);
      };
      if (shown === goal) write(); else step();
    },
  };
}

export function group(title: string, ...body: (HTMLElement | null)[]): HTMLElement {
  return h('section', 'pm-group', h('h2', 'pm-group-title', title), ...body);
}

/** Coins with their mark, readable aloud. */
export function price(n: number, plus = false): HTMLElement {
  const el = h('span', 'pm-price', coinPic(), h('span', '', `${plus ? '+' : ''}${amount(n)}`));
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${amount(n)} coins`);
  return el;
}

/** A button that is also a bar: it fills up as the price comes within reach. */
export function buyButton(ctx: Ctx, label: string | HTMLElement, spoken: string, cost: number, onBuy: () => void, key: string, style: 'pw-side' | 'pw-main' = 'pw-main'): PressButton {
  const have = ctx.meta.save.coins, short = have < cost;
  const el = keyed(button(`pw-plate pm-buy ${short ? 'short' : style}`, () => (short ? ctx.sound('refuse') : onBuy()), typeof label === 'string' ? h('span', '', label) : label, cost ? price(cost) : null), key);
  el.setAttribute('aria-label', `${spoken}, ${amount(cost)} coins${short ? `. You have ${amount(have)}` : ''}`);
  if (short) {
    el.style.setProperty('--have', `${Math.floor((have / cost) * 100)}%`);
    el.setAttribute('aria-disabled', 'true');
  }
  return el;
}

/** One cell per level. Marked cells are the ones that change something big. */
export function levelTrack(level: number, max: number, marks: readonly number[]): HTMLElement {
  const el = h('span', 'pm-track', ...Array.from({ length: max }, (_, i) => h('i', `${i < level ? 'on' : i === level ? 'next' : ''} ${marks.includes(i + 1) ? 'mark' : ''}`)));
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `Level ${level} of ${max}`);
  return el;
}

export function meter(have: number, need: number): HTMLElement {
  const b = bar('pm-meter');
  b.set(need > 0 ? Math.min(1, have / need) : 1);
  return b.el;
}

export function goalBar(goal: Goal | null): HTMLElement | null {
  return goal && h('div', 'pm-goal', h('span', 'pm-goal-text', goal.text), h('span', 'pm-goal-count', `${amount(Math.min(goal.have, goal.need))} / ${amount(goal.need)}`), meter(goal.have, goal.need));
}

/** One line about something new, once. */
export function introLine(intro: { readonly title: string; readonly text: string } | null): HTMLElement | null {
  return intro && h('p', 'pm-intro', h('strong', '', intro.title), ` ${intro.text}`);
}

export const stepper = (label: string, svg: string, enabled: boolean, onPress: () => void, key: string): PressButton => {
  const el = keyed(button('pm-step', onPress, pic(svg)), key);
  el.setAttribute('aria-label', label);
  el.disabled = !enabled;
  return el;
};

export function weaponPic(id: WeaponId, className = ''): HTMLElement {
  const el = pic(weaponIcon(id), className);
  el.dataset['colour'] = weaponDef(id).colour;
  return el;
}

export const coinPic = (): HTMLElement => symbol('coin', COIN);

/** The Star chest is the prism one. */
const CHEST_LOOK: Readonly<Record<CrateId, string>> = { salvage: 'common', prime: 'prime', star: 'mythic' };
/** All chests share the size of the largest picture, so that a rattling or open one keeps its pixels. */
const CHEST: readonly [number, number] = [98, 92];
/** `rattle`: a closed chest that shakes now and then. */
export function cratePic(id: CrateId, className = ''): HTMLElement {
  const name = `chest/${CHEST_LOOK[id]}`, older = () => pic(CRATE_ART[id], `pm-crate-pic ${className}`);
  const el = !hasSprite(`${name}-closed`) ? older() : still(`${name}-${className.includes('open') ? 'open' : 'closed'}`, `pm-crate-pic ${className}`, older, className.includes('open') ? CHEST : [85, 74]);
  el.dataset['crate'] = id;
  return el;
}
/** A chest in a line of text or on the wave line. */
export const chestMark = (id: CrateId): HTMLElement => still(`chest/${CHEST_LOOK[id]}-closed`, 'pm-chest-mark', () => pic(CRATE_ART[id]));

/** Keep the toggle in the same place while the page redraws after a purchase. */
export function disclosure(ctx: Ctx, label: string) {
  let open = false;
  return {
    reset() { open = false; },
    get open() { return open; },
    control() {
      const toggle = keyed(button('pm-quiet pm-details', () => {
        open = !open;
        ctx.sound('tap');
        ctx.refresh();
      }, open ? 'Hide details' : label), 'details');
      toggle.setAttribute('aria-expanded',String(open));
      return toggle;
    },
  };
}
