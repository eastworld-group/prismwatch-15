import { SETS, SLOTS, type ItemKey, type ItemSlot, type ItemTier, type SetId } from '../../contracts';
import { SET_FROM } from '../../data';
import { chosenGoal, setSeen } from '../../data/goal';
import { oddSocks } from '../../data/quirks';
import { MYTHIC } from '../../data/mythic';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { itemArt, living } from './art';
import { goalView, kitName, ODD_SOCKS, powerChange, setDef, slotDef, tierName, tierOf, wearPreview } from './inventory';
import { itemSheet } from './items';
import type { Known } from './logic';
import { keyed, type Ctx, type Sheet } from './parts';

const rewardOf = (set: SetId) => {
  const [name, text] = setDef(set).bonuses.find(b => b.pieces === 6)!.text.split(' · ');
  return { name: name!, text: text! };
};
const openAt = (known: Known, set: SetId) => {
  const from = SET_FROM[set];
  return from && known.save.stagesWon.length + 1 < from ? from : null;
};

/** One line on the items screen: what he builds, how far he is, and what it brings. */
export function goalCard(ctx: Ctx): HTMLElement | null {
  const { meta } = ctx, set = chosenGoal(meta.save), odd = oddSocks(meta.info.outfit);
  if (!meta.save.worn.gun) return null;
  const open = () => { ctx.sound('tap'); ctx.sheet(goalSheet(ctx)); ctx.guard(); };
  if (!set) return keyed(button('pm-goal-card empty', open, h('span', 'pm-goal-star', '★'),
    h('span', '', h('strong', '', 'Pick your goal'), h('small', '', odd ? ODD_SOCKS : 'Choose a set. Every battle helps you build it.')), pic(ICONS.right)), 'sets');
  const { done, slots } = goalView(meta, set);
  const lamps = h('span', 'pm-lamps', ...slots.map(s => h('i', s.state === 'on' ? 'on' : '')));
  const el = keyed(button(`pm-goal-card${done === SLOTS.length ? ' full' : ''}`, open, h('span', 'pm-goal-star', '★'),
    h('span', '', h('strong', '', `${kitName(set)} set `, h('b', '', `${done}/${SLOTS.length}`), lamps),
      h('small', '', done === SLOTS.length ? `${rewardOf(set).name} is active` : odd ? ODD_SOCKS : `Reward: ${rewardOf(set).name}`)), pic(ICONS.right)), 'sets');
  el.dataset.set = set;
  el.setAttribute('aria-label', `Goal: ${kitName(set)} set, ${done} of ${SLOTS.length} worn. Reward: ${rewardOf(set).name}`);
  return el;
}

/** Everything about one set on one page: how Rusty will look, what it does, which pieces are missing, and one next step. */
export function goalSheet(ctx: Ctx, show?: SetId): Sheet {
  const { meta } = ctx;
  let set = show ?? chosenGoal(meta.save) ?? setDef(SETS.find(s => meta.save.worn.gun?.startsWith(s)) ?? SETS[0]).id;

  function picker() {
    const nav = h('div', 'pm-families pm-goal-sets', ...SETS.map(id => {
      const el = keyed(button('pm-family', () => {
        if (set === id) return;
        set = id;
        ctx.sound('tap');
        ctx.refresh();
        ctx.guard();
      }, kitName(id), chosenGoal(meta.save) === id ? h('span', 'pm-goal-star', '★') : meta.save.seen.includes(setSeen(id)) ? h('span', 'pm-goal-star done', '✓') : null), `goal-${id}`);
      el.dataset.set = id;
      el.setAttribute('aria-pressed', String(id === set));
      return el;
    }));
    nav.setAttribute('role', 'group');
    nav.setAttribute('aria-label', 'Sets');
    return nav;
  }

  /** Rusty in all six pieces at the top tier: this is what he is building. */
  function dream() {
    const outfit = { ...meta.info.outfit }, items = Object.fromEntries(SLOTS.map(slot => [slot, { set, tier: MYTHIC as ItemTier }])) as unknown as typeof outfit.items;
    delete outfit.costume;
    delete outfit.skins;
    return living({ ...outfit, items, robot: set, build: 0, partner: null }, '', MYTHIC);
  }

  function step(): HTMLElement {
    const name = kitName(set), { slots, done } = goalView(meta, set);
    if (chosenGoal(meta.save) !== set) {
      const from = openAt(meta, set);
      if (from) return h('p', 'pm-set-need', `${name} pieces appear from stage ${from} on.`);
      return keyed(button('pw-plate pw-main', () => {
        ctx.act({ kind: 'goal', set }, 'unlock');
        ctx.guard();
      }, `Make ${name} my goal`), 'goal-choose');
    }
    const ready = slots.filter(s => s.state === 'ready');
    const swap = ready.length ? wearPreview(meta, ready) : null;
    if (swap) return keyed(button('pw-plate pw-main pm-best-action', () => {
      for (const { slot, key } of ready) ctx.act({ kind: 'wear', slot, item: key }, undefined, true);
      ctx.sound('unlock');
      ctx.refresh();
      ctx.guard();
    }, `Put on ${ready.length} ${name} piece${ready.length === 1 ? '' : 's'}`,
      swap.delta || swap.lost.length ? h('small', '', [powerChange(swap.delta), ...swap.lost.map(effect => 'Lose ' + effect.split(' · ')[0])].join(' · ')) : null), 'goal-wear');
    const merge = slots.find(s => s.state === 'raise' && s.merges);
    if (merge) return keyed(button('pw-plate pw-main', () => {
      ctx.sound('tap');
      ctx.sheet(itemSheet(ctx, merge.slot, merge.key!));
      ctx.guard();
    }, `Merge your ${name} ${slotDef(merge.slot).name.toLowerCase()}`), 'goal-merge');
    if (done === SLOTS.length) return h('p', 'pm-set-need', `Set complete! ${SETS.filter(id => meta.save.seen.includes(setSeen(id))).length} of ${SETS.length} sets finished. Raise it to a higher tier, or pick your next set above.`);
    const missing = slots.find(s => s.state === 'find');
    return h('p', 'pm-set-need', missing ? `Next: play. Battles bring the ${name} pieces you miss.` : `Next: play and collect. Any three of a kind merge, and your ${name} piece goes up.`);
  }

  function piece({ slot, key, state, target }: ReturnType<typeof goalView>['slots'][number]) {
    const note = state === 'on' ? '✓ On' : state === 'ready' ? 'Put on' : state === 'raise' ? `${tierName(tierOf(key!))} → ${tierName(target)}` : 'Find it';
    const el = keyed(button(`pm-goal-piece ${state}`, () => {
      ctx.sound('tap');
      if (!key) return;
      ctx.sheet(itemSheet(ctx, slot, key));
      ctx.guard();
    }, itemArt(key ?? sample(set, slot), false), h('strong', '', slotDef(slot).name), h('small', '', note)), `goal-${slot}`);
    el.setAttribute('aria-label', `${slotDef(slot).name}: ${note}`);
    return el;
  }

  return {
    id: 'sets', title: 'Your goal',
    draw() {
      const view = goalView(meta, set), { name, text } = rewardOf(set), active = view.done === SLOTS.length;
      const small = setDef(set).bonuses.filter(b => b.pieces !== 6);
      const others = view.others.length ? h('p', 'pm-dim', `Also active: ${view.others.join('. ')}`) : null;
      return [
        picker(),
        h('div', 'pm-goal-hero', h('div', 'pm-goal-look', dream()), h('div', '',
          h('small', '', active ? 'Full set · Active' : 'All 6 pieces bring'), h('h3', '', name), h('p', '', text))),
        h('div', 'pm-goal-pieces', ...view.slots.map(piece)),
        step(),
        h('p', 'pm-dim', `How to merge: three helmets of tier A make one of tier S. The ${kitName(set)} helmet goes up, the other two can be from any set.`),
        h('h4', 'pm-goal-small', 'Bonus for 2 or 4 of armour, core, helmet and glove'),
        h('ul', 'pm-perks', ...small.map(b => h('li', view.armour >= b.pieces ? '' : 'locked',
          h('strong', '', view.armour >= b.pieces ? `✓ ${b.pieces}` : String(b.pieces)), h('span', '', b.text)))),
        others,
      ];
    },
  };
}

const sample = (set: SetId, slot: ItemSlot) => `${slot === 'gun' ? `${set}-0` : `${set}-${slot}`}:1` as ItemKey;
