import type { SimState, UiActions } from '../../contracts';
import { PATTERN } from '../../data/signatures';
import { FAMILIES, familyCounts, TUNING } from '../../data';
import { button, dialog, h, pic } from './dom';
import { FUSION_ICONS, shapeSvg, weaponIcon } from './icons';
import { FUSIONS, takenCards, weaponDef } from './logic';
import { familyDots } from './picker';
import { familySign } from './pictures';
import { art } from './renders';

export interface PauseMenu {
  readonly el: HTMLElement;
  show(state: Readonly<SimState>, coins?: number): void;
  hide(): void;
  focus(): void;
}

export function createPauseMenu(actions: UiActions, rearm: () => void): PauseMenu {
  const { el, heading } = dialog('pw-menu', 'pw-pause-title', 'Paused');
  const wave = h('p', 'pw-sub'), build = h('div', 'pw-scroll');
  build.tabIndex = 0;
  build.setAttribute('role', 'region');
  build.setAttribute('aria-label', 'Current build');

  const resume = button('pw-plate pw-main', () => actions.setPaused(false), 'Resume');
  const restart = button('pw-plate pw-side', () => ask(true), 'Restart');
  const leave = button('pw-plate pw-side', () => actions.leave(), 'Leave');
  const keep = button('pw-plate pw-main', () => ask(false), 'Keep playing');
  let collect = false;
  const sure = button('pw-plate pw-side pw-danger', () => {
    ask(false);
    if (collect) actions.cashOut?.();
    else actions.restart();
  }, 'Restart run');
  const question = h('p', 'pw-ask', 'Lose this run and start over?');
  question.setAttribute('role', 'alert');
  // "Keep playing" takes the place of both, so a double tap can never lose a run.
  const normal = h('div', 'pw-foot pw-foot-3', leave, restart, resume), confirm = h('div', 'pw-foot pw-foot-ask', question, keep, sure);
  const ask = (on: boolean, moveFocus = true) => {
    normal.hidden = on;
    confirm.hidden = !on;
    if (on) rearm();
    if (moveFocus) (on ? keep : restart).focus({ preventScroll: true });
  };
  ask(false, false);
  el.append(h('header', 'pw-panel-head', heading, wave), build, normal, confirm);

  const group = (title: string, body: HTMLElement) => h('div', 'pw-group', h('h3', '', title), body);
  const none = (text: string) => h('p', 'pw-none', text);

  return {
    el,
    show(state, coins) {
      collect = state.config.endless && coins !== undefined && !!actions.cashOut;
      restart.textContent = collect ? 'Cash out' : 'Restart';
      sure.textContent = collect ? 'Collect' : 'Restart run';
      sure.classList.toggle('pw-danger', !collect);
      question.textContent = collect ? `End this run and collect ${coins?.toLocaleString('en-US')} coins plus any bonuses?` : 'Lose this run and start over?';
      wave.textContent = `Wave ${state.wave}${state.config.endless ? '' : ` of ${TUNING.waves}`}, level ${state.level}`;
      const weapons = h('ul', 'pw-list', ...state.weapons.map((w) => {
        const def = weaponDef(w.weapon);
        const row = h('li', '', pic(weaponIcon(w.weapon)),
          h('span', '', h('strong', '', def ? pic(shapeSvg(def.colour)) : null, def?.name ?? w.weapon), h('span', 'pw-row-text', def?.ranks[w.rank - 1]?.text ?? '')),
          h('em', '', `Rank ${w.rank}`));
        if (def) row.dataset['colour'] = def.colour;
        return row;
      }));
      const counts = familyCounts(state.cards), started = FAMILIES.filter((f) => counts[f.id]).sort((a, b) => counts[b.id] - counts[a.id]);
      const families = h('ul', 'pw-list', ...started.map((f) => {
        const n = counts[f.id], step = f.steps.find((s) => s.at > n), have = f.steps.filter((s) => s.at <= n).at(-1);
        const row = h('li', '', pic(familySign(f.id)), h('span', '', h('strong', '', have?.name ?? f.name), h('span', 'pw-row-text', have?.text ?? `${step!.at - n} more for ${step!.name}`)), familyDots(n));
        row.dataset['family'] = f.id;
        return row;
      }));
      const fusions = FUSIONS.filter((f) => state.fusions.includes(f.colour));
      const fusionList = h('ul', 'pw-list', ...fusions.map((f) => h('li', '', pic(FUSION_ICONS[f.colour]), h('span', '', h('strong', '', f.name), h('span', 'pw-row-text', f.text)), h('em', '', 'Active'))));
      const taken = takenCards(state.cards);
      const cards = h('ul', 'pw-chips', ...taken.map((c) => {
        const chip = h('li', '', art(c.def, true), c.name, c.count > 1 ? h('em', '', `x${c.count}`) : null);
        if (c.def?.family) chip.dataset['family'] = c.def.family;
        return chip;
      }));
      build.replaceChildren(
        ...(state.config.mobileRevision && state.config.gunTier >= PATTERN.tracer
          ? [group('Quick cycle', none(Object.values(counts).some(n => n >= 6)
            ? 'Active · Special shots recharge in 3s instead of 4s.'
            : 'Take 6 cards of one colour to speed up special shots.'))] : []),
        group('Families', started.length ? families : none('Take 3 cards of one colour to unlock its power')),
        group('Weapons', weapons),
        ...(fusions.length ? [group('Fusions', fusionList)] : []),
        group('Cards', taken.length ? cards : none('No cards yet')));
      build.scrollTop = 0;
      ask(false, false);
      el.hidden = false;
    },
    hide() { el.hidden = true; ask(false, false); },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
