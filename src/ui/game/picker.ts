import { marketPrice, WALL_FAMILY, WALL_LINK } from '../../data/runSkills';
import { bountyWave, ENDLESS_PAY } from '../../data/tour';
import { endlessTrades, overtime } from '../../data/overtime';
import { takeRetry } from './retry';
import { rankBenefit } from '../../data/words';
import { paintComparison } from '../../render/game/preview';
import type { CardDef, SimState, UiActions, Visitor } from '../../contracts';
import { PATTERN } from '../../data/signatures';
import { FAMILIES, familySteps, PAIRS, PLAN_FAMILY, ROADS, TUNING, WEAPONS } from '../../data';
import { button, h, memo, pic, setClass, setText, type PressButton } from './dom';
import { ICONS, PORTRAITS, weaponIcon } from './icons';
import { RARITIES, cardView, copiesOf, familyProgress, forkPreview, matchesPlan, pairHint, planFits, planMark, planOf, roadLength, roadPrize, skipRepair, spareDamage } from './logic';
import { familySign } from './pictures';
import { changesOf, rankPicture, targetOf, tradeText, weaponOf } from './preview';
import { art, fetchRenders } from './renders';

/** If the run ignores a choice, the cards come back to life after this long. */
const GIVE_UP_MS = 700;

export interface Picker {
  readonly el: HTMLElement;
  readonly open: boolean;
  /** Returns true when a new set of cards appeared, which restarts the press guard. */
  update(state: Readonly<SimState>): boolean;
  setHeld(held: boolean): void;
  /** A first-time hint. */
  setTip(text: string): void;
  /** Escape leaves ban mode. */
  cancelBan(): boolean;
  focus(): void;
  reset(): void;
}

const guests = {
  mechanic: { name: 'The mechanic', talk: 'Pick one. This one’s on me.' },
  dealer: { name: 'The dealer', talk: 'How much can your city spare?' },
  copier: { name: 'The copier', talk: 'Which card shall I copy?' },
  smith: { name: 'The smith', talk: 'Pick a weapon to forge.' },
  wreck: { name: 'The wreck', talk: 'Smoke curls from a live switch.' },
  planner: { name: 'Pick your build', talk: 'This is dot 1 of 6. More of its cards will come.' },
  crossroads: { name: 'Pick a road', talk: '' },
};

function numbers(text: string) {
  return text.split(/([+]?\d+(?:\.\d+)?(?:%|×|st|nd|rd|th)?)/).map((part, i) => i % 2 ? h('b', '', part) : part);
}

/** Six dots, with a gap after the third. Outline every new dot. */
export function familyDots(count: number, added = 0): HTMLElement {
  const el = h('span', 'pw-dots', ...Array.from({ length: 6 }, (_, i) => h('i', i < count ? 'on' : i < count + added ? 'next' : '')));
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${Math.min(count, 6)}${added ? ` to ${Math.min(6, count + added)}` : ''} of 6`);
  return el;
}

function unlockLine(name: string, detail: string, sign: HTMLElement | null = null): HTMLElement {
  const line = h('span', 'pw-fam unlocks', sign, h('span', 'pw-gift', h('b', '', `Unlocks ${name}`), h('span', 'pw-hear', '.'), h('span', 'pw-gift-detail', ` ${detail}`)));
  line.title = detail;
  return line;
}

export function familyLine(def: CardDef, state: Pick<SimState, 'cards' | 'draft'> & Partial<Pick<SimState, 'config' | 'steps'>>): HTMLElement | null {
  const family = FAMILIES.find((f) => f.id === def.family);
  if (!family) return null;
  const count = familySteps(state)[family.id], step = family.steps.find((s) => s.at > count);
  if (!step) return h('span', 'pw-fam', pic(familySign(family.id)), h('span', '', `${family.name} is complete`));
  const { after, added } = familyProgress(count, state.steps ? 1 : state.draft?.worth ?? 1);
  const left = step.at - after;
  const wall = state.config?.revision23 && state.config.turrets.some(t => WALL_FAMILY[t.turret] === family.id);
  const detail = (s: string) => wall ? s + ' · Wall +' + Math.round(100 * (WALL_LINK.strength[after === 6 ? 1 : 0] - 1)) + '%' : s;
  if (after === 6) {
    const full = h('b', 'pw-full', family.name, h('span', '', ' full'));
    full.setAttribute('aria-label', `${family.name} complete`);
    const boosts = state.config?.mobileRevision && state.config.gunTier >= PATTERN.tracer &&
      !Object.values(familySteps(state)).some(n => n >= 6);
    const gift = h('span', '', full, h('span', 'pw-legend-tag', 'Legendary'));
    return unlockLine(step.name + (boosts ? ' + Quick cycle' : ''), detail(step.text), gift);
  }
  if (left <= 0) return unlockLine(step.name, detail(step.text), pic(familySign(family.id)));
  return h('span', 'pw-fam', pic(familySign(family.id)), h('span', '', wall ? family.name + ' + wall' : family.name), familyDots(count, added), h('span', 'pw-fam-left', `${left} more: ${step.name}`));
}

function comparison({ id, before, after }: NonNullable<ReturnType<typeof rankPicture>>, colour: string | undefined): HTMLElement {
  const canvas = h('canvas'), el = h('span', 'pw-art pw-pixel-card', canvas);
  canvas.width = 256; canvas.height = 400;
  canvas.style.cssText = 'position:absolute;width:100%;height:100%;object-fit:cover';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', before.name + ' → ' + after.name);
  paintComparison(canvas.getContext('2d')!, id, before, after, colour ? parseInt(colour.slice(1), 16) : undefined);
  return el;
}

function cardButton(id: string, state: Readonly<SimState>, onPress: () => void): PressButton {
  const worth = state.draft?.worth ?? 1;
  const view = cardView(id, state, worth), { def } = view, rarity = RARITIES[view.rarity], fresh = def?.effect.kind === 'build', rank = def?.effect.kind === 'rank';
  const effect = def?.effect;
  const trade = state.draft?.visitor === 'planner' ? endlessTrades(state.config, state.wave)?.find(t => t.id === id) : undefined;
  if (def && (trade || effect?.kind === 'plan')) {
    const plan = !trade && effect?.kind === 'plan' ? planOf(effect.plan) : null;
    const fits = plan && planFits(plan.family, state.weapons);
    const benefit = trade ? tradeText(trade.gain, state) : view.text;
    const price = trade ? tradeText(trade.cost, state) : view.price;
    const el = button('pw-card pw-plate pw-plan-choice', onPress, art(def),
      h('span', 'pw-card-body', h('strong', 'pw-word', view.name), plan?.family && plan.family === state.config.wish ? h('b', 'pw-fits', 'You wanted to try this') : fits ? h('b', 'pw-fits', fits) : null,
        h('span', 'pw-text', ...numbers(benefit)),
        plan?.family ? h('b', 'pw-extra', `+${Math.round(PLAN_FAMILY.damage * 100)}% damage per ${FAMILIES.find(f => f.id === plan.family)!.name} card`) : null,
        price ? h('span', 'pw-price', ...numbers(price)) : null));
    el.dataset['card'] = el.dataset['key'] = id;
    if (plan?.family) el.dataset['family'] = plan.family;
    return el;
  }
  if (def && effect?.kind === 'road') {
    const road = ROADS.find((r) => r.id === effect.road)!;
    const last = !state.config.endless && state.wave + roadLength(state.wave) === TUNING.waves - 1;
    const prize = last && road.pay.rare ? 'Rare pick · excess adds damage'
      : last && road.pay.picks ? 'Extra picks · excess adds damage' : roadPrize(road, state);
    const el = button(`pw-card pw-plate pw-road ${road.hard ? 'hard' : 'calm'}`, onPress,
      art(def), h('span', 'pw-card-body',
        h('b', 'pw-risk', road.hard ? 'Hard' : 'Calm'),
        h('strong', 'pw-word', road.name),
        h('span', 'pw-text', ...numbers(road.text)),
        h('span', 'pw-pay', h('span', '', 'At the end'), h('strong', '', prize))));
    el.dataset['card'] = id;
    return el;
  }
  const perk = overtime(state.config, id, state.wave);
  const copies = def ? copiesOf(def, state, worth) : worth, extra = spareDamage(worth - copies, matchesPlan(state.plan, def));
  const weapon = def && weaponOf(def), owner = weapon && !fresh ? weapon : null;
  const level = rank ? state.weapons.find((w) => w.weapon === weapon)?.rank : 0;
  // No further card for this weapon comes after its last form, so the card says so.
  const last = !!level && level + copies >= WEAPONS.find((w) => w.id === weapon)!.ranks.length;
  const market = state.market === 'open';
  const modern = state.config.revision23 && (!state.draft?.visitor || market);
  const pair = modern && def && PAIRS.includes(def);
  const hint = modern && def && state.config.robot !== 'rusty' ? pairHint(def, state, copies) : null;
  const marks = view.rarity === 'legendary' ? h('span', 'pw-legend-tag', '★ Legendary')
    : modern ? h('span', 'pw-rarity', rarity.label) : h('span', 'pw-marks', ...Array.from({ length: rarity.marks }, () => h('i')));
  marks.title = rarity.label;
  const all = !perk && def && (worth > 1 || rank || def.effect.kind === 'weapon') ? changesOf(def, state) : [], changes = all.slice(0, 1);
  const picture = def && rank ? rankPicture(def, state, worth) : null;
  const text = picture ? rankBenefit(picture.id, picture.after.rank) : view.text;
  const mark = planMark(state.plan, def);
  // Use the comparison slot for the recipe. Keep the numbers available to screen readers.
  const comparisonLine = changes.length || (extra && !hint) ? h('span', hint ? 'pw-hear' : 'pw-changes',
    ...changes.map((c) => h('span', '', `${c.label} `, h('s', '', c.from), hint ? ' to ' : ' ', h('b', '', c.to), ' ')),
    extra && !hint ? h('b', 'pw-extra', extra) : null) : null;
  const el = button('pw-card pw-plate', onPress,
    picture ? comparison(picture, FAMILIES.find(f => f.id === def!.family)?.colour) : art(def), mark ? h('span', 'pw-plan-mark', mark) : null,
    h('span', 'pw-card-body',
      h('span', 'pw-card-heading',
        h('span', 'pw-card-top',
          h('span', 'pw-target', owner ? pic(weaponIcon(owner)) : null, fresh ? 'New weapon' : def?.visitor ? view.name : def ? targetOf(def, modern) : '',
            level ? h('span', 'pw-level', `, level ${level + copies}`, last ? ' ' : null, last ? h('b', 'pw-max', 'Max') : null) : null), marks),
        h('strong', 'pw-word', perk?.name ?? picture?.after.name ?? (fresh || pair || market || !def ? view.name : def.id === 'scavenger' ? 'More energy' : def.word))),
      h('span', 'pw-text', copies > 1 && !rank ? h('b', '', `×${copies} `) : null, ...numbers(text), hint && extra ? h('b', 'pw-extra', ` · ${extra}`) : null),
      comparisonLine,
      hint ? h('span', 'pw-pair', h('span', 'pw-hear', 'Legendary pair after pick '), h('b', '', `★ ${hint.name}`), ` · ${hint.progress}`) : null,
      market ? h('span', 'pw-price', `Pay ${marketPrice(state.maxHp)} city HP this run`) : view.price ? h('span', 'pw-price', ...numbers(view.price)) : null,
      perk ? h('b', 'pw-extra', perk.text) : def ? familyLine(def, state) : null,
      view.hint?.completes ? unlockLine(`${view.hint.recipe.name} fusion`, view.hint.recipe.text) : null));
  el.dataset['rarity'] = view.rarity;
  el.dataset['card'] = id;
  if (def?.family) el.dataset['family'] = def.family;
  return el;
}

export function createPicker(actions: UiActions): Picker {
  // After the first moments of the battle, which need the connection and the processor more.
  window.setTimeout(fetchRenders, 1500);
  const title = h('h2', '', 'Pick a card'), sub = h('span', 'pw-sub');
  title.id = 'pw-pick-title';
  title.tabIndex = -1;
  const cards = h('div', 'pw-cards');
  sub.id = 'pw-pick-sub';
  const tool = (icon: string, name: string, onPress: () => void) => {
    const label = h('strong', '', name), left = h('span');
    return { el: button('pw-plate pw-act', onPress, pic(icon), h('span', 'pw-act-text', label, left)), setName: setText(label), setLeft: setText(left) };
  };

  let key = '', banning = false, giveUp = 0, waiting = false;
  const choose = (chosen: HTMLElement | null, run: () => void) => {
    if (waiting) return;
    waiting = true;
    // The battle sleeps while the cards are open, so the clock has to be the page's own.
    giveUp = window.setTimeout(awake, GIVE_UP_MS);
    el.classList.add('waiting');
    chosen?.classList.add('chosen');
    setBanning(false);
    run();
  };
  const reroll = tool(ICONS.reroll, 'Reroll', () => choose(null, () => actions.send({ kind: 'reroll' })));
  const ban = tool(ICONS.ban, 'Ban', () => { if (!waiting) setBanning(!banning); });
  const skip = tool(ICONS.skip, 'Skip', () => choose(null, () => actions.send({ kind: 'skip' })));
  const badge = h('span', 'pw-worth');
  badge.id = 'pw-pick-worth';
  title.setAttribute('aria-describedby', `${badge.id} ${sub.id}`);
  const portrait = h('span', 'pw-portrait');
  const actionsRow = h('div', 'pw-acts', reroll.el, ban.el, skip.el);
  // The plan so far: every family started, and how far its next power is.
  const strip = h('ul', 'pw-plan');
  strip.setAttribute('aria-label', 'Your families');
  const drawPlan = (state: Readonly<SimState>) => {
    const counts = familySteps(state), started = FAMILIES.filter((f) => counts[f.id]).sort((a, b) => counts[b.id] - counts[a.id]);
    strip.hidden = !!visitor || !started.length;
    strip.replaceChildren(...started.map((f) => {
      const item = h('li', counts[f.id] >= 3 ? 'full' : '', pic(familySign(f.id)), familyDots(counts[f.id]));
      item.dataset['family'] = f.id;
      item.setAttribute('role', 'img');
      item.setAttribute('aria-label', `${f.name}, ${Math.min(6, counts[f.id])} of 6`);
      return item;
    }));
  };
  const el = h('section', 'pw-picker', h('header', 'pw-pick-head', portrait, title, badge, sub), strip, cards, actionsRow);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', title.id);
  el.hidden = true;

  let checked = false, hint: ReturnType<typeof takeRetry> = null;
  const drawCards = (state: Readonly<SimState>) => cards.replaceChildren(...(state.draft?.offers ?? []).map((id) => {
    const card = cardButton(id, state, () => {
      // Read before `choose`, which leaves ban mode.
      const kind = banning ? 'ban' : 'pick';
      choose(card, () => actions.send({ kind, card: id }));
    });
    if (hint && card.dataset['family'] === hint && familySteps(state)[hint] < 6) {
      card.classList.add('pw-flagged');
      card.append(h('span', 'pw-hear', 'Marked on your last defeat'));
    }
    return card;
  }));

  let visitor: Visitor | null = null;
  let held = false, saved = '', stretch = '', tip = '', tradeTitle = '';
  const setSub = setText(sub), setTitle = setText(title), markHeld = setClass(el, 'held');
  const words = () => {
    const guest = visitor && guests[visitor];
    setTitle(tradeTitle || (guest ? guest.name : banning ? 'Ban a card' : 'Pick a card'));
    setSub(held ? 'Lift your thumb first' : banning ? 'Gone for this run' : stretch || guest?.talk || tip || saved);
    badge.hidden = banning || !badge.textContent;
    markHeld(held || (tip !== '' && !banning));
  };
  const setBanning = (on: boolean) => {
    banning = on;
    el.classList.toggle('banning', on);
    ban.el.setAttribute('aria-pressed', String(on));
    ban.setName(on ? 'Cancel' : 'Ban');
    words();
  };
  const setLeft = memo((n: number) => { reroll.setLeft(`${n} left`); reroll.el.disabled = n <= 0; });
  const setBans = memo((n: number) => { ban.setLeft(`${n} left`); ban.el.disabled = n <= 0; });
  const awake = () => {
    window.clearTimeout(giveUp);
    waiting = false;
    el.classList.remove('waiting');
    cards.querySelector('.chosen')?.classList.remove('chosen');
  };

  return {
    el,
    get open() { return !el.hidden; },
    update(state) {
      if (!checked && state.config) { checked = true; hint = takeRetry(state.config); }
      if (state.phase !== 'draft' || !state.draft) {
        if (!el.hidden) { el.hidden = true; key = ''; awake(); }
        return false;
      }
      setLeft(state.rerollsLeft);
      setBans(state.bansLeft);
      const { offers, visitor: guest, worth } = state.draft;
      const next = `${guest}|${state.plan}|${state.draft.level}|${state.wave}|${worth}|${state.cards.length}|${state.rerollsLeft}|${state.bansLeft}|${offers.join()}`;
      if (next === key && !el.hidden) return false;
      key = next;
      const roads = guest === 'crossroads', planning = guest === 'planner';
      const trading = planning && !!endlessTrades(state.config, state.wave);
      const market = state.market === 'open';
      const cost = marketPrice(state.maxHp);
      tradeTitle = market ? 'Black market' : trading ? `Wave ${state.wave} trade` : '';
      stretch = market ? `Clean kill · Epic for −20% max HP (${state.maxHp} → ${state.maxHp - cost})` : trading ? 'For the rest of this run' : roads ? forkPreview(state) || `Next ${roadLength(state.wave)} waves` : '';
      const extra = !guest && !state.config.endless && state.wave === TUNING.waves - 1 ? Math.max(0, state.picksOwed - worth) : 0;
      badge.textContent = extra ? `×${worth} · +${Math.round(extra * TUNING.spareCard * 100)}% damage` : worth > 1 ? state.steps ? `Power ×${worth}` : `Counts ×${worth}` : '';
      saved = !guest && state.steps && worth > 1 ? `You saved ${worth} cards. Your pick is ${worth}× as strong` : '';
      if (!guest && state.config.endless && bountyWave(state.wave + 1)) {
        badge.textContent = (worth > 1 ? `×${worth} · ` : '') + `Boss pays ${1 + ENDLESS_PAY.bountyWaves}×`;
      }
      actionsRow.hidden = roads || (planning && !trading);
      el.classList.toggle('planning', planning);
      if (guest) el.dataset['visitor'] = guest;
      else delete el.dataset['visitor'];
      skip.setLeft(market ? 'Keep city health' : trading ? 'Keep current build' : `Repair ${skipRepair(state)}`);
      el.classList.toggle('roads', roads);
      visitor = guest;
      el.classList.toggle('visiting', !!visitor && !roads);
      reroll.el.hidden = ban.el.hidden = !!visitor;
      portrait.hidden = !visitor || roads;
      drawPlan(state);
      if (visitor && !roads) portrait.replaceChildren(pic(PORTRAITS[visitor]));
      awake();
      drawCards(state);
      el.classList.toggle('drafting', !guest);
      cards.style.setProperty('--offers', String(Math.max(offers.length, 1)));
      cards.classList.toggle('many', offers.length > 3);
      cards.scrollTop = 0;
      setBanning(false);
      el.hidden = false;
      return true;
    },
    setHeld(on) { held = on; words(); },
    setTip(text) { if (text !== tip) { tip = text; words(); } },
    cancelBan() { const was = banning; if (was) setBanning(false); return was; },
    focus() { title.focus({ preventScroll: true }); },
    reset() { checked = false; hint = null; el.hidden = true; key = ''; awake(); setBanning(false); },
  };
}
