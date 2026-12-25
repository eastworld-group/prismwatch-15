import { PATTERN, SIGNATURES } from '../../data/signatures';
import { ITEM_TIERS, SLOTS, type ItemKey, type ItemSlot, type ItemTier } from '../../contracts';
import { handMerge } from '../../meta/items';
import { MYTHIC } from '../../data/mythic';
import { starsOf } from '../../meta/mythic';
import { oddSocks, quirkText } from '../../data/quirks';
import { MERGE, seenItem, SPECIAL_FROM } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { symbol } from './sprite';
import { itemArt, living } from './art';
import { emptyIcon, MERGE as MERGE_ICON } from './icons';
import { mustChoose, unseen, unseenGuns } from './logic';
import { bagRows, fitHint, itemDef, itemName, levelView, mergeView, pieceView, powersAt, saleView, setBonuses, setDef, sleepText, slotDef, suggestion, starMark, tierBadge, tierName, tierOf, tierText } from './inventory';
import { merge, wearItem } from './moment';
import { amount, buyButton, keyed, levelGate, refundButton, stageButton, type Ctx, type Screen, type Sheet } from './parts';

function fitBadge(hint: string) {
  return h('strong', 'pm-fit-badge', h('span', '', '✦'), hint);
}

function label(key: ItemKey, sleeping: boolean, stars: number) {
  const v = pieceView(key, null, undefined, stars);
  return `${v.name}, tier ${v.tierName}, ${setDef(v.set).name}${sleeping ? ', sleeping' : ''}`;
}

function sleepNote(ctx: Ctx) {
  const { save, info } = ctx.meta, id = 'sleeping-items';
  if (save.seen.includes(id)) return null;
  const item = SLOTS.map(slot => save.worn[slot]).find(key => key && tierOf(key) > info.limits.tier);
  if (!item) return null;
  const name = slotDef(itemDef(item).slot).name.toLowerCase();
  const close = keyed(button('pm-dismiss', () => {
    ctx.act({ kind: 'seen', id }, 'tap');
    ctx.guard();
  }, pic(ICONS.ban)), 'dismiss-sleep');
  close.setAttribute('aria-label', 'Dismiss sleeping item tip');
  return h('div', 'pm-sleep-note', h('p', '', `Your ${tierName(tierOf(item), starsOf(save, item))} ${name} is sleeping. It works at tier ${tierName(info.limits.tier)} until your next tier opens.`), close);
}

function raise(ctx: Ctx, slot: ItemSlot) {
  ctx.burst(`slot-${slot}`);
  ctx.act({ kind: 'level-slot', slot }, 'level-up');
}

/** His weapon stays in his hands: without one he has nothing to shoot with. */
const GEAR = SLOTS.filter(slot => slot !== 'gun');
function undress(ctx: Ctx) {
  for (const slot of GEAR) if (ctx.meta.save.worn[slot]) ctx.act({ kind: 'wear', slot, item: null }, undefined, true);
  ctx.sound('tap');
  ctx.refresh();
  ctx.guard();
}

function bestButton(ctx: Ctx): HTMLElement {
  const pick = suggestion(ctx.meta);
  const item = handMerge(ctx.meta.save);
  if (item && (pick.kind === 'wait' || pick.kind === 'level-slot')) {
    return keyed(button('pw-plate pw-main pm-best-action', () => {
      ctx.sound('tap');
      ctx.sheet(itemSheet(ctx, itemDef(item).slot, item));
      ctx.guard();
    }, `Merge ${itemName(item)}`), 'upgrade');
  }
  if (pick.kind === 'wait') return h('div', 'pm-saving', h('strong', '', pick.title), h('span', '', pick.text));
  if (pick.kind === 'level-slot') {
    const label = h('span', 'pm-level-words', h('strong', '', pick.title), h('span', '', pick.gain));
    const el = buyButton(ctx, label, `${pick.title}, ${pick.gain}`, pick.cost!, () => {
      raise(ctx, pick.slot);
      // The button already offers the next place, which nobody has read yet.
      ctx.guard();
    }, `raise-${pick.slot}`);
    el.classList.add('pm-best-action');
    return el;
  }
  return keyed(button('pw-plate pw-main pm-best-action', () => {
    if (pick.kind === 'first-gun') { ctx.sound('tap'); ctx.chooseWeapon(); }
    else if (pick.kind === 'special') { ctx.sound('tap'); ctx.weapons(pick.gun); }
    else if (pick.kind === 'upgrade') { ctx.sound('tap'); ctx.sheet(itemSheet(ctx, 'gun', pick.item)); ctx.guard(); }
    else {
      ctx.burst(...SLOTS.filter(s => ctx.meta.info.slots[s].better).map(s => `slot-${s}`));
      ctx.act({ kind: 'wear-best' }, 'unlock');
      ctx.guard();
    }
  }, pick.title), pick.kind);
}

export function createItems(ctx: Ctx): Screen {
  const { meta } = ctx, bag = h('div', 'pm-bag');
  /** Tiles that have not changed are kept: a full bag is slow to draw. */
  let previous = '';
  const drawn = new Map<string, HTMLButtonElement>();
  bag.setAttribute('aria-label', 'Bag');
  bag.setAttribute('role', 'region');
  const inspect = (slot: ItemSlot, key: ItemKey | null, stars = starsOf(meta.save, key)) => {
    ctx.sound(key ? 'item-look' : 'tap');
    if (key && unseen(meta.save, key)) ctx.act({ kind: 'seen', id: seenItem(itemDef(key).kind) }, undefined, true);
    ctx.sheet(itemSheet(ctx, slot, key, undefined, stars));
    ctx.guard();
  };
  function place(slot: ItemSlot) {
    const { item, level, better } = meta.info.slots[slot], { name } = slotDef(slot);
    const stars = starsOf(meta.save, item);
    const ready = item && tierOf(item) === MYTHIC && meta.info.bag.some(b => b.item === item && b.worn && b.merges);
    const sleeping = !!item && tierOf(item) > meta.info.limits.tier;
    const fresh = slot === 'gun' && unseenGuns(meta).length > 0;
    const el = keyed(button('pm-slot', () => {
      if (slot === 'gun') { ctx.sound('tap'); ctx.weapons(); }
      else inspect(slot, item);
    },
      item ? itemArt(item, sleeping, stars) : h('span', 'pm-vacant', pic(emptyIcon(slot)), h('strong', '', name)),
      ready ? pic(MERGE_ICON, 'pm-can-merge') : null, fresh ? h('span', 'pm-dot') : null, h('strong', 'pm-slot-level', `Lv ${level}`), better ? h('span', 'pm-better', pic(ICONS.right)) : null), `slot-${slot}`);
    const worn = item ? label(item, sleeping, stars) : 'empty';
    el.setAttribute('aria-label', `${name} level ${level}, ${worn}${ready ? ', can merge' : ''}${fresh ? ', new weapon' : ''}${better ? ', better item in bag' : ''}`);
    return el;
  }

  return {
    title: 'Rusty',
    enter() { previous = ''; bag.scrollTop = 0; },
    draw() {
      const { info, save } = meta, rows = bagRows(info);
      const tiles = rows.map(({ item, spare, merges, stars = 0 }) => {
        const hint = fitHint(info, item);
        const sleeping = tierOf(item) > info.limits.tier;
        const fresh = unseen(save, item), id = `${item} ${stars} ${spare} ${fresh} ${merges} ${hint} ${sleeping}`, old = drawn.get(id);
        if (old) return old;
        const tile = keyed(button('pm-tile', () => inspect(itemDef(item).slot, item, stars), itemArt(item, sleeping, stars),
          merges ? pic(MERGE_ICON, 'pm-can-merge') : null, hint ? h('span', 'pm-fit-mark', '✦') : null,
          h('span', 'pm-count', `×${spare}`), fresh ? h('span', 'pm-dot') : null), `item-${item}${starMark(stars)}`);
        tile.setAttribute('aria-label', `${label(item, sleeping, stars)}, ${spare} in bag${hint ? ', ' + hint : ''}${merges ? ', can merge' : ''}${fresh ? ', new' : ''}`);
        drawn.set(id, tile);
        return tile;
      });
      for (const [id, tile] of drawn) if (!tiles.includes(tile)) drawn.delete(id);
      const top = bag.scrollTop;
      bag.replaceChildren(...(tiles.length ? tiles : [h('p', 'pm-dim', !save.runs ? 'Clear wave 3 for your first chest.' : 'Find items in battle and in chests.')]));
      bag.scrollTop = top;
      const name = h('div', 'pm-identity', h('h2', 'pm-form-name', info.form.name),
        info.form.needs ? h('p', 'pm-dim', `Grows at weapon tier ${tierName(info.form.needs)}`) : null);
      const display = h('div', 'pm-rack', h('div', 'pm-stand', name, living(info.outfit)), ...SLOTS.map(place));
      const kit = SLOTS.map(slot => save.worn[slot]).join('/');
      if (previous && previous !== kit) display.classList.add('pm-equipped');
      previous = kit;
      const sets = setBonuses(info);
      const odd = oddSocks(info.outfit);
      const power = h('div', 'pm-power', h('span', '', symbol('energy', ICONS.energy), h('strong', '', `Power ${amount(info.power)}`)),
        odd ? h('span', '', 'Odd Socks · Quirks 25% more often') : sets.length ? keyed(button('pm-set-chip', () => { ctx.sound('tap'); ctx.sheet(setSheet(ctx)); }, 'Set bonus', ...sets.map(s => h('strong', '', s.label)), pic(ICONS.right)), 'sets') : null);
      const note = sleepNote(ctx);
      // Always in the same place, so that nobody has to look for it. It sleeps while there is nothing to merge.
      const all = keyed(button(`pw-plate ${info.merges ? 'pw-main' : 'pw-side'}`, () => merge(ctx), info.merges ? `Merge all · ${info.merges}` : 'Merge all'), 'merge-all');
      all.disabled = !info.merges;
      const off = keyed(button('pw-plate pw-side', () => undress(ctx), 'Take off all'), 'take-off-all');
      off.disabled = !GEAR.some(slot => save.worn[slot]);
      return { body: [display, note ? h('div', '', note, power) : power, bestButton(ctx), h('div', 'pm-bag-head', h('h2', 'pm-bag-title', 'Bag', h('small', 'pm-key', '◆ New · ', h('span', '', '↑ Merge'))), tiles.length || !off.disabled ? off : null, tiles.length ? all : null), bag] };
    },
  };
}

function setSheet(ctx: Ctx): Sheet {
  return {
    id: 'sets', title: 'Set bonus',
    draw: () => [h('p', 'pm-dim', 'Match armour, core, helmet or glove. Add the weapon and pack for all six.'), ...setBonuses(ctx.meta.info).map(s => h('section', 'pm-set-info',
      h('h3', '', s.name), h('ul', 'pm-perks', ...s.bonuses.map(b => h('li', b.on ? '' : 'locked', h('strong', '', String(b.pieces)), h('span', '', b.text))))))],
  };
}

function setLine(ctx: Ctx, key: ItemKey) {
  const { set } = itemDef(key), { bonuses, name } = setDef(set);
  const worn = ctx.meta.info.outfit.items;
  const count = SLOTS.filter(slot => worn[slot]?.set === set).length;
  const active = ctx.meta.info.sets.find(row => row.set === set)?.pieces ?? 0;
  const next = bonuses.find(b => b.pieces > active) ?? bonuses[bonuses.length - 1]!;
  const lamps = h('span', 'pm-lamps', ...SLOTS.map((_, i) => h('i', i < count ? 'on' : '')));
  lamps.setAttribute('role', 'img');
  lamps.setAttribute('aria-label', count + ' of 6 worn');
  const target = next.pieces === 6 ? (active === 6 ? 'Full set' : 'All six') : next.pieces + ' armour pieces';
  return h('div', 'pm-set-step', h('strong', '', name, lamps), h('span', '', target + ' · ' + next.text));
}

function ladder(ctx: Ctx, key: ItemKey, v: ReturnType<typeof pieceView>) {
  const { limits } = ctx.meta.info;
  const opens = (tier: ItemTier) => `Opens after stage ${limits.opens[tier - 1]}`;
  const line = (label: string, tier: ItemTier) => h('p', 'pm-tier-step', h('strong', '', label), h('span', '', tierText(v, tier)));
  const facts = h('div', 'pm-tier-facts');
  facts.setAttribute('aria-live', 'polite');
  const buttons = ITEM_TIERS.map(tier => {
    const current = tier === v.tier, name = current ? v.tierName : tierName(tier), locked = tier > limits.tier;
    const el = keyed(button(`pm-tier${tier < v.tier && !locked ? ' filled' : ''}`, () => {
      ctx.sound('tap');
      preview(el.getAttribute('aria-pressed') === 'true' || (current && !locked) ? null : tier);
    }, h('strong', '', name), locked ? symbol('lock', ICONS.padlock, 'pm-tier-lock') : null), `tier-${name}`);
    el.dataset.tier = String(tier);
    el.setAttribute('aria-label', [`Tier ${name}`, current && 'current', current && locked && 'sleeping', locked && opens(tier)].filter(Boolean).join(', '));
    if (current) el.setAttribute('aria-current', 'step');
    return el;
  });
  function preview(selected: ItemTier | null) {
    buttons.forEach((el, i) => el.setAttribute('aria-pressed', String(ITEM_TIERS[i] === selected)));
    const tier = selected ?? v.works;
    const fallback = v.build === 2 && tier < SPECIAL_FROM ? itemDef(`${v.set}-0:${tier}`) : null;
    const q = (fallback ?? itemDef(key)).quirk, focus = fallback?.focus ?? v.focus;
    const next = ITEM_TIERS.at(v.works);
    facts.replaceChildren(line('Now', v.works));
    if (selected) facts.append(line('Tier ' + tierName(selected), selected));
    else if (next) { const step = line('Next', next); step.className += ' pm-more-only'; facts.append(step); }
    // On armour the two lines above are its buff already.
    if (v.build !== null) facts.append(h('p', 'pm-tier-buff', h('strong', '', focus.word), h('span', '', focus.text[tier - 1]!)));
    if (v.build !== null && tier >= PATTERN.tracer) {
      const angles = ['One tracer strikes the lead target.', 'Two tracers split between targets.', 'Three tracers cover the front.'];
      const back = tier >= PATTERN.returnAt;
      const flight = h('span', 'pm-tracers' + (back ? ' returns' : ''),
        ...Array.from({ length: v.build + 1 }, () => h('i')));
      flight.setAttribute('aria-hidden', 'true');
      facts.append(h('div', 'pm-signature', flight, h('div', '',
        h('strong', '', back ? 'Mythic · Return fire' : 'S · Gold tracers'),
        h('span', '', back ? 'Tracers fly back through new targets.' : angles[v.build]!))));
    }
    if (v.build !== null && tier >= PATTERN.from) {
      const { name, ss, sss, tint } = SIGNATURES[v.set];
      const full = tier >= PATTERN.finish;
      const icon = h('span', 'pm-pattern ' + v.set, h('i'), full ? h('b') : null);
      icon.setAttribute('aria-hidden', 'true');
      icon.style.setProperty('--spark', '#' + tint.toString(16).padStart(6, '0'));
      facts.append(h('div', 'pm-signature', icon, h('div', '',
        h('strong', '', (full ? 'SSS' : 'SS') + ' · ' + name),
        h('span', '', ss + (full ? ' ' + sss : '')),
        full ? h('small', '', 'Counter a boss to reload.') : h('small', '', 'At SSS · ' + sss))));
    }
    if (q && (tier >= q.from || selected === next)) {
      const sleeping = tier < q.from;
      facts.append(h('div', sleeping ? 'pm-trait asleep' : 'pm-trait', h('strong', '', q.name),
        h('span', '', quirkText(q, tier), sleeping ? h('small', '', 'wakes at tier ' + tierName(q.from)) : null)));
    }
    // A power works at once, even while the strength sleeps.
    for (const p of powersAt(key, selected ?? v.tier)) facts.append(h('p', 'pm-tier-power', h('strong', '', p.name), h('span', '', p.text)));
    const set = setLine(ctx, key);
    set.className += ' pm-more-only';
    facts.append(set);
    if (selected && selected > limits.tier) facts.append(h('div', 'pm-tier-note', opens(selected)));
  }
  preview(null);
  const sleeping = v.works < v.tier ? h('div', 'pm-tier-note', sleepText(limits, v) + (powersAt(key).length ? ' Its power works now.' : '')) : null;
  return h('div', 'pm-ladder', h('div', 'pm-tier-strip pm-more-only', ...buttons), sleeping, facts);
}

/** The one thing to know about a loose piece: is he better with it? */
function verdict(ctx: Ctx, slot: ItemSlot, key: ItemKey) {
  const { info } = ctx.meta, after = info.powerAfter({ kind: 'wear', slot, item: key });
  if (after === null) return null;
  const by = after - info.power, worn = info.slots[slot].item;
  const text = by > 0 ? `Stronger: Power +${by.toLocaleString('en')}` : by < 0 ? `Weaker: Power −${(-by).toLocaleString('en')}` : 'Same Power';
  return h('p', `pm-verdict ${by > 0 ? 'up' : by < 0 ? 'down' : ''}`, h('strong', '', text), h('span', '', worn ? `than ${itemName(worn)}` : `for his empty ${slotDef(slot).name.toLowerCase()} place`));
}

function perks(v: ReturnType<typeof pieceView>) {
  const focus = v.build === null ? null : h('li', 'pm-focus', h('h3', '', v.word),
    h('p', '', setDef(v.set).builds[v.build].text), h('p', '', v.text), v.next ? h('p', 'pm-dim', v.next) : null);
  return h('ul', 'pm-perks', focus, ...v.perks.map(p => h('li', p.open ? '' : 'locked',
    h('strong', '', p.letter), h('span', '', p.text))));
}

export function levelPanel(ctx: Ctx, slot: ItemSlot, secondary: boolean) {
  const { info } = ctx.meta, { level, max, refund } = info.slots[slot], { cost, gain, next } = levelView(info, slot);
  const { name } = slotDef(slot);
  const buy = cost === null ? (level === max ? null : levelGate(ctx, `level-${slot}`)) : buyButton(ctx, 'Raise', `Raise ${name}`, cost, () => {
    raise(ctx, slot); ctx.guard();
  }, `level-${slot}`, secondary ? 'pw-side' : 'pw-main');
  const title = h('div', 'pm-level-title', h('strong', '', `${name} · Level ${level}`));
  return h('section', 'pm-slot-info', h('div', '', title, h('span', '', gain)), buy,
    next ? h('p', 'pm-dim', `Level ${next.level} · ${next.text}`) : null,
    h('p', 'pm-dim', 'Swapping gear keeps this slot’s levels.'), refundButton(ctx, { slot }, name, refund));
}

function recipe(key: ItemKey, stars: number, plan: NonNullable<ReturnType<typeof mergeView>>) {
  const made = pieceView(plan.output, null, undefined, plan.resultStars);
  const sockets = Array.from({ length: MERGE }, (_, i) => {
    const input = plan.inputs[i];
    if (input) return itemArt(input, false, i === 0 ? stars : 0);
    return plan.resultStars ? h('span', 'pm-socket', h('small', '', tierName(MYTHIC))) : h('span', 'pm-socket', tierBadge(tierOf(key)));
  });
  const count = `${Math.min(plan.have, plan.need)} of ${plan.need}`, full = plan.have >= plan.need;
  const need = `${slotDef(made.slot).name} · Tier ${tierName(tierOf(key))}`;
  const preview = h('div', 'pm-recipe', ...sockets, pic(ICONS.right), itemArt(plan.output, false, plan.resultStars),
    h('span', 'pm-merge-count', h('strong', '', count), full ? null : h('span', 'pm-dim', need)));
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', full ? `${count}. ${plan.inputs.map(itemName).join(', ')} make ${made.tierName} ${made.name}` : `${count}. ${need}`);
  return h('div', 'pm-combine', preview, plan.warning ? h('strong', 'pm-warning', plan.warning) : null);
}

function sellButtons(ctx: Ctx, item: ItemKey, stars: number) {
  const { info } = ctx.meta, row = info.bag.find(b => b.item === item && (b.stars ?? 0) === stars);
  if (!row?.spare) return null;
  function offer(count: number) {
    const sale = saleView(info, item, count, stars);
    if (!sale) return null;
    const { warning, coins } = sale, total = `+${amount(coins)} coins`;
    const sell = () => {
      if (!ctx.act({ kind: 'sell', item, count, stars }, 'buy', true)) return;
      if (ctx.meta.info.bag.some(b => b.item === item && (b.stars ?? 0) === stars)) ctx.refresh();
      else ctx.sheet(null);
      ctx.guard();
    };
    return keyed(button('pw-plate pw-side', () => {
      if (!warning) { sell(); return; }
      ctx.sound('tap');
      ctx.ask({ title: `Sell ${count} for ${amount(coins)} coins?`, text: warning, yes: 'Sell', no: 'Keep' }, sell);
    }, count === 1 ? `Sell 1 · ${total}` : h('span', '', 'Sell all spares', h('small', '', total))), count === 1 ? 'sell-one' : 'sell-all');
  }
  return h('div', 'pm-two pm-sell', offer(1), row.spare > 1 ? offer(row.spare) : null);
}

export function itemSheet(ctx: Ctx, slot: ItemSlot, key: ItemKey | null, back?: HTMLElement, stars = starsOf(ctx.meta.save, key)): Sheet {
  const { meta } = ctx, def = slotDef(slot), v = key && pieceView(key, meta.save.worn.gun, meta.info.limits, stars);
  const tiers = v && key && ladder(ctx, key, v), hint = key && fitHint(meta.info, key);
  const list = v?.perks.length ? perks(v) : null;
  let expanded = false;
  return {
    id: `item-${slot}`,
    title: v ? v.name : def.name,
    head: () => ({
      art: key ? itemArt(key, false, stars) : pic(emptyIcon(slot)),
      line: h('p', 'pm-dim', v ? `${setDef(v.set).name} · Tier ${v.tierName} · ${v.bonus}` : def.text, hint ? fitBadge(hint) : null),
    }),
    draw() {
      const { item, better } = meta.info.slots[slot], target = key ?? better;
      const plan = key && mergeView(meta, key, stars);
      // Before the first choice his hands stay empty.
      const closed = slot === 'gun' && !item && !mustChoose(meta);
      const wear = target && target !== item && (!key || stars === starsOf(meta.save, key)) && !closed ? keyed(button(`pw-plate ${plan?.canMerge ? 'pw-side' : 'pw-main'} pm-wear`, () => {
        if (slot === 'gun' && mustChoose(meta)) { ctx.sheet(null); ctx.chooseWeapon(); } else if (wearItem(ctx, slot, target)) ctx.guard();
      }, key ? 'Wear' : `Wear ${itemName(target)}`), 'wear') : null;
      const combine = key && plan?.canMerge ? keyed(button('pw-plate pw-main', () => merge(ctx, key, stars), 'Merge'), 'merge')
        : plan && plan.have >= plan.need && plan.opensAt !== null ? stageButton('merge', `Opens after stage ${plan.opensAt}`) : null;
      const off = key && key === item && slot !== 'gun' && stars === starsOf(meta.save, key) ? keyed(button('pw-plate pw-side', () => {
        if (!ctx.act({ kind: 'wear', slot, item: null }, 'tap', true)) return;
        ctx.sheet(null);
        ctx.guard();
      }, 'Take off'), 'take-off') : null;
      const loose = !!key && target !== item;
      const more = key ? keyed(button('pm-perk-toggle', () => {
        expanded = !expanded;
        ctx.sound('tap');
        ctx.refresh();
        if (expanded) list?.scrollIntoView({ block: 'nearest' });
      }, expanded ? 'Less' : 'More', pic(ICONS.right)), 'perks') : null;
      more?.setAttribute('aria-expanded', String(expanded));
      if (tiers) tiers.className = expanded ? 'pm-ladder' : 'pm-ladder brief';
      return [
        loose && stars === starsOf(meta.save, key) ? verdict(ctx, slot, key) : null,
        tiers,
        key && plan ? recipe(key, stars, plan) : null,
        wear || off || combine ? h('div', 'pm-two pm-item-actions', wear ?? off, combine) : null,
        !loose || expanded ? levelPanel(ctx, slot, !!(wear || plan?.canMerge)) : null, key && sellButtons(ctx, key, stars), more, expanded ? list : null, back ?? null,
      ];
    },
  };
}
