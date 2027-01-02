import './game-ui.css';
import type { GameUi, Meta, UiActions, UiInfo } from '../../contracts';
import { h, memo, setInert, setShown, setText, watchSafeArea } from './dom';
import { createGamble } from './gamble';
import { speedsFor } from '../../meta/speed';
import { createHud } from './hud';
import { createTips } from './tips';
import { createUnlock } from './unlock';
import { createPauseMenu } from './panels';
import { createPicker } from './picker';
import { wireBattle, wirePresses } from './presses';

/** Settings and first-time tips come from the save. Without one, tips show once per page. */
export type Memory = Pick<Meta, 'save' | 'act'>;

export function createGameUi(parent: HTMLElement, actions: UiActions, memory?: Memory): GameUi & { interrupt(away: boolean): void } {
  const hud = createHud(actions, () => speedsFor(memory?.save)), picker = createPicker(actions), menu = createPauseMenu(actions, () => presses.rearm());
  const tip = h('p', 'pw-tip');
  tip.setAttribute('role', 'status');
  const unlock = createUnlock(), gamble = createGamble();
  const field = h('div', 'pw-field', tip, unlock.el, hud.bottom, picker.el);
  const sky = h('div', 'pw-sky');
  const battle = wireBattle(sky, actions, () => memory?.save.settings.sound ?? 0.8);
  const root = h('div', 'pw-ui', sky, hud.alarm, hud.scar, gamble.el, h('div', 'pw-fit', hud.top, field, menu.el));
  root.style.visibility = 'hidden';
  parent.append(root);
  const stopSafeArea = watchSafeArea(root);
  // Panels are strict. The battle buttons work at once, even while a thumb is aiming.
  const presses = wirePresses(root, { strict: (el) => el.closest('[role=dialog]') !== null, onEmpty: () => picker.setHeld(false) });

  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    if (!menu.el.hidden) actions.setPaused(false);
    else if (!picker.cancelBan()) return;
    e.preventDefault();
  };
  // Space is the skill during a fight, unless the keyboard is on a button that wants it.
  const space = (e: KeyboardEvent) => {
    if (e.key !== ' ' || layer !== 'battle' || over || root.inert || document.querySelector('.pw-btn:focus-visible, input:focus, textarea:focus')) return;
    e.preventDefault();
    if (!e.repeat) hud.useSkill();
  };
  // The mouse leaves no focus on battle buttons, so Space keeps meaning the skill.
  const noFocus = (e: Event) => { if (e.target instanceof Element && e.target.closest('.pw-bottom, .pw-top')) e.preventDefault(); };
  root.addEventListener('keydown', escape);
  root.addEventListener('mousedown', noFocus);
  window.addEventListener('keydown', space);

  // ---------- Which layer is on top ----------
  const inertBottom = setInert(hud.bottom), inertPause = setInert(hud.pause), inertPicker = setInert(picker.el);
  let layer: 'battle' | 'draft' | 'menu' = 'battle', over = false, drawn = false;
  const arrange = (ended: boolean, freshCards: boolean) => {
    const next = !menu.el.hidden ? 'menu' : picker.open ? 'draft' : 'battle';
    over = ended;
    inertBottom(next !== 'battle' || ended);
    inertPause(next === 'menu' || ended);
    inertPicker(next !== 'draft');
    if (next === layer && !freshCards) return;
    const usedKeys = root.querySelector(':focus-visible') !== null;
    layer = next;
    presses.rearm();
    picker.setHeld(next === 'draft' && presses.anyHeld);
    // Focus lands on the title, never on a choice, so a stray key press picks nothing.
    if (next === 'draft') picker.focus();
    else if (next === 'menu') menu.focus();
    else if (usedKeys) hud.pause.focus({ preventScroll: true });
    else if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur();
  };

  const tips = createTips(memory);
  const setTip = setText(tip), showTip = setShown(tip);
  showTip(false);

  const setTextSize = memo((size: string) => { root.dataset['text'] = size; });
  const setFlashes = memo((on: boolean) => { root.dataset['flashes'] = String(on); });
  const setHand = memo((left: boolean) => { root.dataset['hand'] = left ? 'left' : 'right'; });

  return {
    interrupt(away) {
      // Pagehide and freeze can arrive without blur, pointercancel or a final
      // frame. Drop any charge and require a fresh press after coming back.
      presses.rearm();
      if (away) {
        battle.reset();
        picker.cancelBan();
        menu.hide(); // Cancel a pending Restart or Collect confirmation too.
      } else if (!menu.el.hidden) menu.focus();
    },
    update(state, info: UiInfo & { presenting?: boolean }) {
      battle.update(info.paused || info.presenting ? null : state);
      if (info.presenting || state.phase === 'won' || state.phase === 'lost') {
        if (!root.hidden) { root.hidden = true; arrange(true, false); }
        return;
      }
      if (root.hidden) root.hidden = false;
      if (!drawn) { drawn = true; root.style.visibility = ''; }
      setTextSize(memory?.save.settings.textSize ?? 'normal');
      setHand(memory?.save.settings.leftHanded ?? false);
      setFlashes(memory?.save.settings.flashes ?? true);
      field.classList.toggle('in-fight', !!state.boss);
      hud.update(state, info);
      const now = performance.now();
      const freshCards = picker.update(state);
      const wantMenu = info.paused;
      const openingMenu = wantMenu && !!menu.el.hidden;
      if (openingMenu) menu.show(state, info.endlessCoins);
      else if (!wantMenu && !menu.el.hidden) menu.hide();

      gamble.update(state, info);
      const announcing = unlock.update(state, now, picker.open || wantMenu);
      // A tip that nobody can see is not used up.
      const message = wantMenu || announcing ? '' : tips.update(state, now);
      picker.setTip(picker.open ? message : '');
      showTip(!picker.open && !wantMenu && !announcing && !!message);
      if (!picker.open) setTip(message);
      arrange(false, freshCards || openingMenu);
    },
    hide() {
      menu.hide();
      root.hidden = true;
      arrange(true, false);
    },
    reset() {
      battle.reset();
      root.hidden = false;
      menu.hide();
      picker.reset();
      hud.reset();
      tips.reset();
      unlock.reset();
      gamble.reset();
      arrange(false, false);
    },
    destroy() {
      gamble.reset();
      stopSafeArea();
      battle.destroy();
      presses.destroy();
      window.removeEventListener('keydown', space);
      root.remove();
    },
  };
}
