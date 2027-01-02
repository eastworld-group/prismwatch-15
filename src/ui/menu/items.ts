import { FINISH } from '../../render/game/finish';
import { FINISHERS, LEGENDARY, OPENERS, PATTERN, SIGNATURES, STARBURST } from '../../data/signatures';
import { ITEM_TIERS, SLOTS, type GunBuild, type SetId, type ItemKey, type ItemSlot, type ItemTier } from '../../contracts';
import { handMerge } from '../../meta/items';
import { AEGIS, MYTHIC } from '../../data/mythic';
import { starsOf } from '../../meta/mythic';
import { chosenGoal } from '../../data/goal';
import { quirkText } from '../../data/quirks';
import { itemKey, MERGE, MERGE_OPENS, seenItem, SPECIAL_FROM } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { symbol } from './sprite';
import { itemArt, living } from './art';
import { emptyIcon, MERGE as MERGE_ICON } from './icons';
import { mustChoose, unseen, unseenGuns } from './logic';
import { bagRows, fitHint, gearPreview, itemDef, itemName, levelView, mergeView, kitName, newlyEquipped, outfitSet, pieceView, setDef, powerChange, powersAt, saleView, sleepText, slotBonus, slotDef, suggestion, starMark, tierBadge, tierName, tierOf, tierText, spent } from './inventory';
import { goalCard } from './goal';
import { appearanceButton } from './wardrobe';
import { merge, wearBest, wearItem } from './moment';
import { amount, buyButton, keyed, levelGate, refundButton, stageButton, type Ctx, type Screen, type Sheet } from './parts';

function fitBadge(hint: string) {
  return h('strong', 'pm-fit-badge', h('span', '', '✦'), hint);
}

function label(key: ItemKey, sleeping: boolean, stars: number) {
  const v = pieceView(key, null, undefined, stars);
  return `${v.name}, tier ${v.tierName}, ${kitName(v.set)} set${sleeping ? ', sleeping' : ''}`;
}

function shotPath(set: SetId, build: GunBuild) {
  const id = `${set}-${build}` as const;
  return [
    ['Gold tracers', ['A tracer hits the lead target.', 'Two tracers split between targets.', 'Three tracers cover the front.'][build]!],
    OPENERS[id], FINISHERS[id], LEGENDARY[build],
    ['Starburst', 'Tracers return. Every third finisher blasts the area. ' + STARBURST[set]],
  ] as const;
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
  const tier = tierOf(item), grade = tierName(tier, starsOf(save, item));
  const active = tierName(info.limits.tier);
  const note = item === save.worn.gun && tier >= PATTERN.tracer
    ? `${grade} barrel · ${active} attacks. Beat stage ${info.limits.next} for ${tierName(ITEM_TIERS.at(info.limits.tier)!)} attacks.`
    : `${grade} ${name} · ${active} active. Beat stage ${info.limits.next} to unlock the next tier.`;
  return h('div', 'pm-sleep-note', h('p', '', note), close);
}

export function raise(ctx: Ctx, slot: ItemSlot, most = false) {
  ctx.burst(`slot-${slot}`);
  ctx.act({ kind: 'level-slot', slot, ...(most && { most }) }, 'level-up');
}

/** Spends the coins on all six places. It asks first, for it takes nearly everything. */
function raiseAll(ctx: Ctx) {
  const { info, save } = ctx.meta, { levels, cost, to } = info.raise, after = info.powerAfter({ kind: 'level-all' });
  if (levels < 2 || after === null) return null;
  const up = SLOTS.filter(slot => to[slot] > save.levels[slot]);
  const el = keyed(button('pw-plate pw-side pm-raise-all', () => {
    ctx.sound('tap');
    ctx.ask({
      title: `Upgrade ${levels} levels?`,
      text: `${up.map(slot => `${slotDef(slot).name} ${save.levels[slot]} → ${to[slot]}`).join(', ')}. ${powerChange(after - info.power)}. Costs ${amount(cost)} coins, ${amount(save.coins - cost)} left. A reset gives them all back.`,
      yes: 'Upgrade all', no: 'Not now', primary: true,
    }, () => {
      ctx.burst(...up.map(slot => `slot-${slot}`));
      ctx.act({ kind: 'level-all' }, 'level-up');
      ctx.guard();
    });
  }, h('strong', '', 'Max all'), h('small', '', `+${levels} levels`)), 'raise-all');
  el.setAttribute('aria-label', `Upgrade all, ${levels} levels for ${amount(cost)} coins`);
  return el;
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
  const change = pick.kind === 'wear-best' ? gearPreview(ctx.meta, pick) : null;
  return keyed(button('pw-plate pw-main pm-best-action', () => {
    if (pick.kind === 'first-gun') { ctx.sound('tap'); ctx.chooseWeapon(); }
    else if (pick.kind === 'special') { ctx.sound('tap'); ctx.weapons(pick.gun); }
    else if (pick.kind === 'upgrade') { ctx.sound('tap'); ctx.sheet(itemSheet(ctx, 'gun', pick.item)); ctx.guard(); }
    else {
      ctx.burst(...SLOTS.filter(s => ctx.meta.info.slots[s].better).map(s => `slot-${s}`));
      wearBest(ctx);
      ctx.guard();
    }
  }, pick.title, change ? h('small', '', powerChange(change.delta),
    ...change.lost.map(effect => h('span', '', 'Lose ' + effect.split(' · ')[0]))) : null), pick.kind);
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
      const { info, save } = meta, rows = bagRows(info), goal = chosenGoal(save);
      const tiles = rows.map(({ item, spare, merges, stars = 0 }) => {
        const mine = !!goal && itemDef(item).set === goal, hint = goal ? null : fitHint(info, item);
        const sleeping = tierOf(item) > info.limits.tier;
        const fresh = unseen(save, item), id = `${item} ${stars} ${spare} ${fresh} ${merges} ${hint} ${mine} ${sleeping}`, old = drawn.get(id);
        if (old) return old;
        const tile = keyed(button('pm-tile', () => inspect(itemDef(item).slot, item, stars), itemArt(item, sleeping, stars),
          merges ? pic(MERGE_ICON, 'pm-can-merge') : null, hint ? h('span', 'pm-fit-mark', '✦') : mine ? h('span', 'pm-fit-mark pm-goal-star', '★') : null,
          h('span', 'pm-count', `×${spare}`), fresh ? h('span', 'pm-dot') : null), `item-${item}${starMark(stars)}`);
        tile.setAttribute('aria-label', `${label(item, sleeping, stars)}, ${spare} in bag${hint ? ', ' + hint : ''}${mine ? ', part of your goal' : ''}${merges ? ', can merge' : ''}${fresh ? ', new' : ''}`);
        drawn.set(id, tile);
        return tile;
      });
      for (const [id, tile] of drawn) if (!tiles.includes(tile)) drawn.delete(id);
      const top = bag.scrollTop;
      bag.replaceChildren(...(tiles.length ? tiles : [h('p', 'pm-dim', !save.runs ? 'Clear wave 3 for your first chest.' : 'Find items in battle and in chests.')]));
      bag.scrollTop = top;
      const gun = save.worn.gun && pieceView(save.worn.gun, save.worn.gun, info.limits);
      const name = h('div', 'pm-identity', h('h2', 'pm-form-name', info.form.name),
        h('p', 'pm-power', symbol('energy', ICONS.energy), h('strong', '', `Power ${amount(info.power)}`)));
      const display = h('div', 'pm-rack', h('div', 'pm-stand', name, living(info.outfit, '', gun?.tier)), ...SLOTS.map(place));
      const kit = SLOTS.map(slot => save.skins?.[slot] ?? save.worn[slot]).join('/');
      if (previous && previous !== kit) display.classList.add('pm-equipped');
      previous = kit;
      const card = h('div', 'pm-goal-row', goalCard(ctx), appearanceButton(ctx));
      const note = sleepNote(ctx);
      // Always in the same place, so that nobody has to look for it. It sleeps while there is nothing to merge.
      const all = keyed(button(`pw-plate ${info.merges ? 'pw-main' : 'pw-side'}`, () => merge(ctx), info.merges ? `Merge all · ${info.merges}` : 'Merge all'), 'merge-all');
      all.disabled = !info.merges;
      const off = keyed(button('pw-plate pw-side', () => undress(ctx), 'Take off all'), 'take-off-all');
      off.disabled = !GEAR.some(slot => save.worn[slot]);
      const step = bestButton(ctx), rest = info.gun || !info.features.gun ? raiseAll(ctx) : null, best = rest ? h('div', 'pm-best-row', step, rest) : step;
      return { body: [display, note ? h('div', 'pm-goal-stack', note, card) : card, best, h('div', 'pm-bag-head', h('h2', 'pm-bag-title', 'Bag', h('small', 'pm-key', '◆ New · ', h('span', '', '↑ Merge'), goal ? h('span', '', ' · ★ Goal') : null)), tiles.length || !off.disabled ? off : null, tiles.length ? all : null), bag] };
    },
  };
}

function setLine(ctx: Ctx, key: ItemKey) {
  const { name, worn, next, need, bonuses } = outfitSet(ctx.meta.info, itemDef(key).set);
  const lamps = h('span', 'pm-lamps', ...SLOTS.map((_, i) => h('i', i < worn.length ? 'on' : '')));
  lamps.setAttribute('role', 'img');
  lamps.setAttribute('aria-label', worn.length + ' of 6 worn');
  const target = !next ? 'Full set' : next.pieces === 6 ? `Add ${need} for all six` : `Add ${need} armour ${need === 1 ? 'piece' : 'pieces'}`;
  return h('div', 'pm-set-step', h('strong', '', name + ' set', lamps), h('span', '', target + ' · ' + (next ?? bonuses.at(-1)!).text));
}

/** One optional destination for the item in hand. Previewing never changes the merge target. */
function mythicGoal(ctx: Ctx, key: ItemKey, v: ReturnType<typeof pieceView>) {
  if (v.slot !== 'gun' && v.slot !== 'armour') return null;
  const { save, info } = ctx.meta, gun = v.slot === 'gun';
  const target = itemKey(itemDef(key).kind, MYTHIC);
  const other = save.worn[gun ? 'armour' : 'gun'];
  const paired = other && tierOf(other) === MYTHIC && info.limits.tier >= MYTHIC;
  const acquired = v.tier === MYTHIC;
  const live = acquired && v.works === MYTHIC && key === save.worn[v.slot] && paired;
  const title = live ? 'Starburst shield · Active' : acquired ? 'Starburst shield' : 'Preview Mythic · ' + itemName(target);
  const teaser = acquired
    ? `Mythic weapon + armour · Each Starburst restores ${Math.round(AEGIS.recharge * 100)}% of city HP as shield.`
    : gun ? 'Returning shots and a Starburst every third finisher.' : `Boss shield · ${Math.round(AEGIS.mythic * 100)}% of city health.`;
  const copy = h('span', '', h('strong', '', title), h('span', '', teaser));
  if (acquired) return h('div', 'pm-mythic-goal', itemArt(target, false, v.stars), copy);
  const open = MERGE_OPENS[v.slot][MYTHIC - 1]!;
  const legendary = itemKey(itemDef(key).kind, PATTERN.legendary);
  const have = info.bag.reduce((n, row) => n + Number(itemDef(row.item).slot === v.slot &&
    tierOf(row.item) === PATTERN.legendary) * row.count, 0);
  const needsBase = !save.bag[legendary];
  const total = Math.min(have, MERGE - Number(needsBase));
  const stage = save.stagesWon.length < open ? ' · Beat stage ' + open : '';
  const bonus = slotDef(v.slot).tierText[MYTHIC - 1]!;
  const detail = h('div', 'pm-mythic-detail',
    h('strong', '', 'Mythic · ' + bonus),
    h('span', '', tierText(v, MYTHIC)),
    ...(gun ? powersAt(target, MYTHIC).map(p => h('span', '', h('b', '', p.name + ' · '), p.text)) : []),
    h('span', '', `Pair a Mythic weapon and armour to restore ${Math.round(AEGIS.recharge * 100)}% of city HP as shield on every Starburst.`),
    h('strong', '', `Merge · ${total}/${MERGE} Legendary ${gun ? 'weapons' : 'armour pieces'}${stage}`),
    h('span', '', needsBase ? 'Start with Legendary ' + itemName(legendary) + '. The other two can be from any set.' :
      'Use Legendary ' + itemName(legendary) + ' as the base. The other two can be from any set.'));
  detail.hidden = true;
  const arrow = h('span', 'pm-mythic-arrow', '+');
  const toggle = keyed(button('pm-mythic-goal', () => {
    detail.hidden = !detail.hidden;
    toggle.setAttribute('aria-expanded', String(!detail.hidden));
    arrow.textContent = detail.hidden ? '+' : '−';
    ctx.sound('tap');
    if (!detail.hidden && detail.isConnected) detail.scrollIntoView({ block: 'nearest' });
  }, itemArt(target), copy, arrow), 'mythic-goal');
  toggle.setAttribute('aria-expanded', 'false');
  return h('div', 'pm-mythic-path', toggle, detail);
}

function ladder(ctx: Ctx, key: ItemKey, v: ReturnType<typeof pieceView>, inspect: (item: ItemKey) => void) {
  const { limits } = ctx.meta.info;
  const opens = (tier: ItemTier) => `Opens after stage ${limits.opens[tier - 1]}`;
  const facts = h('div', 'pm-tier-facts');
  facts.setAttribute('aria-live', 'polite');
  const buttons = ITEM_TIERS.map(tier => {
    const current = tier === v.tier, name = current ? v.tierName : tierName(tier), locked = tier > limits.tier;
    const el = keyed(button(`pm-tier${tier < v.tier && !locked ? ' filled' : ''}`, () => {
      ctx.sound('tap');
      preview(el.getAttribute('aria-pressed') === 'true' || (current && !locked) ? null : tier);
    }, h('strong', '', name), h('span', '', tierText(v, tier)), locked ? symbol('lock', ICONS.padlock, 'pm-tier-lock') : null), `tier-${name}`);
    el.dataset.tier = String(tier);
    el.setAttribute('aria-label', [`Tier ${name}`, current && 'current', current && locked && 'sleeping', tierText(v, tier), locked && opens(tier)].filter(Boolean).join(', '));
    if (current) el.setAttribute('aria-current', 'step');
    return el;
  });
  function preview(selected: ItemTier | null) {
    buttons.forEach((el, i) => el.setAttribute('aria-pressed', String(ITEM_TIERS[i] === selected)));
    const tier = selected ?? v.works;
    const fallback = v.build === 2 && tier < SPECIAL_FROM ? itemDef(`${v.set}-0:${tier}`) : null;
    inspect(selected ? itemKey((fallback ?? itemDef(key)).kind, selected) : key);
    const q = (fallback ?? itemDef(key)).quirk, focus = fallback?.focus ?? v.focus;
    const next = ITEM_TIERS.at(v.works);
    // What each tier does stands in the list above, one line each.
    facts.replaceChildren();
    // On armour the two lines above are its buff already.
    if (v.build !== null) facts.append(h('p', 'pm-tier-buff', h('strong', '', focus.word), h('span', '', focus.text[tier - 1]!)));
    if (v.build !== null && v.tier >= PATTERN.tracer && tier < PATTERN.tracer && !selected) {
      facts.append(h('p', 'pm-tier-shot', h('strong', '', tierName(v.works) + ' active'),
        h('span', '', 'Gold tracers unlock after stage ' + limits.opens[PATTERN.tracer - 1] + '.')));
    }
    if (v.build !== null && tier >= PATTERN.tracer) {
      const label = selected ? 'Preview' : ctx.meta.save.worn.gun === key ? 'Active' : 'If equipped';
      const finish = selected ?? v.tier;
      facts.append(h('p', 'pm-tier-shot', h('strong', '', label + ' · ' + tierName(tier)),
        h('span', '', FINISH[finish].shot)));
      const path = shotPath(v.set, v.build);
      const index = tier - PATTERN.tracer, [move, detail] = path[index]!, upcoming = path[index + 1];
      const icon = tier === PATTERN.tracer || tier >= PATTERN.legendary
        ? h('span', 'pm-tracers' + (tier >= PATTERN.returnAt ? ' returns' : ''), ...Array.from({ length: v.build + 1 }, () => h('i')))
        : h('span', 'pm-pattern ' + v.set, h('i'), tier >= PATTERN.finish ? h('b') : null);
      icon.setAttribute('aria-hidden', 'true');
      icon.style.setProperty('--spark', '#' + SIGNATURES[v.set].tint.toString(16).padStart(6, '0'));
      const after = ITEM_TIERS.at(tier);
      facts.append(h('div', 'pm-signature', icon, h('div', '',
        h('strong', '', move), h('span', '', detail),
        upcoming && after ? h('small', '', 'Next · ' + tierName(after) + ' · ' + upcoming[0] +
          (after > limits.tier ? ' after stage ' + limits.opens[after - 1] : '') + ' — ' + upcoming[1]) : null,
        h('small', '', 'Six cards from one family cut special reloads from 4s to 3s.' +
          (tier >= PATTERN.finish ? ' Counter a boss to reload.' : '')))));
    }
    if (v.slot === 'armour' && tier >= PATTERN.legendary) {
      const share = tier === MYTHIC ? AEGIS.mythic : AEGIS.legendary;
      facts.append(h('p', 'pm-tier-power', h('strong', '', 'Boss shield'),
        h('span', '', `Start each boss wave with a shield worth at least ${Math.round(share * 100)}% of city health.`)));
    }
    if (q && (tier >= q.from || selected === next)) {
      const sleeping = tier < q.from;
      facts.append(h('div', sleeping ? 'pm-trait asleep' : 'pm-trait', h('strong', '', q.name),
        h('span', '', quirkText(q, tier), sleeping ? h('small', '', 'wakes at tier ' + tierName(q.from)) : null)));
    }
    // A power works at once, even while the strength sleeps.
    for (const p of powersAt(key, selected ?? v.tier)) facts.append(h('p', 'pm-tier-power', h('strong', '', p.name), h('span', '', p.text)));
    const set = setLine(ctx, key);
    facts.append(set);
    if (selected && selected > limits.tier) facts.append(h('div', 'pm-tier-note', opens(selected)));
  }
  preview(null);
  const sleeping = v.works < v.tier ? h('div', 'pm-tier-note', sleepText(limits, v) + (powersAt(key).length ? ' Its power works now.' : '')) : null;
  return { el: h('div', 'pm-ladder', h('div', 'pm-tier-list', ...buttons), sleeping, facts), reset: () => { preview(null); } };
}

function synergy(change: NonNullable<ReturnType<typeof gearPreview>>) {
  return [
    ...change.gained.map(line => h('span', 'pm-gain', 'Gain ' + line)),
    ...change.lost.map(line => h('span', 'pm-loss', 'Lose ' + line)),
  ];
}

/** What a change does to his sets, one short line each. The whole effect is behind All upgrades. */
function kits(change: NonNullable<ReturnType<typeof gearPreview>>) {
  const brief = (lines: readonly string[], set: string, other: string) => [...new Set(lines.map(line => {
    const name = /^(.+?) ×\d/.exec(line)?.[1];
    return name ? `${set} your ${name} set` : `${other} ${line.split(' · ')[0]}`;
  }))];
  return [...brief(change.gained, 'Builds', 'Gain').map(text => h('span', 'pm-gain', text)),
    ...brief(change.lost, 'Breaks', 'Lose').map(text => h('span', 'pm-loss', text))];
}

/** First thing to know: is it better than what he wears? */
function verdict(ctx: Ctx, slot: ItemSlot, key: ItemKey, full: boolean) {
  const { info, save } = ctx.meta, change = gearPreview(ctx.meta, { kind: 'wear', slot, item: key });
  if (!change) return null;
  const { delta } = change, { item, now } = info.slots[slot];
  const after = slotBonus(info, slot, key, starsOf(save, key));
  const text = delta ? `${amount(Math.abs(delta))} ${delta > 0 ? 'stronger' : 'weaker'}` : 'Just as strong';
  return h('p', `pm-verdict ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`, h('strong', '', text),
    h('span', '', item ? `than your ${itemName(item)}`.replace(/^than/, delta ? 'than' : 'as') : 'Fills an empty place'),
    ...(full ? [h('span', '', `${slotDef(slot).stat} ${now} → ${after}`), ...synergy(change)] : kits(change)));
}

function perks(v: ReturnType<typeof pieceView>) {
  const focus = v.build === null ? null : h('li', 'pm-focus', h('h3', '', v.word),
    h('p', '', setDef(v.set).builds[v.build].text), h('p', '', v.text), v.next ? h('p', 'pm-dim', v.next) : null);
  return h('ul', 'pm-perks', focus, ...v.perks.map(p => h('li', p.open ? '' : 'locked',
    h('strong', '', p.letter), h('span', '', p.text))));
}

export function levelPanel(ctx: Ctx, slot: ItemSlot, secondary: boolean, full = true) {
  const { info, save } = ctx.meta, { level, max, refund, most } = info.slots[slot], { cost, gain, next, title } = levelView(info, slot);
  const { name } = slotDef(slot);
  const buy = cost === null ? (level === max ? null : levelGate(ctx, `level-${slot}`)) : buyButton(ctx, 'Raise', `Raise ${title}, ${gain}`, cost, () => {
    raise(ctx, slot); ctx.guard();
  }, `level-${slot}`, secondary ? 'pw-side' : 'pw-main');
  const raised = cost === null ? null : info.powerAfter({ kind: 'level-slot', slot });
  const far = most.levels > 1 ? info.powerAfter({ kind: 'level-slot', slot, most: true }) : null;
  const fill = far === null ? null : buyButton(ctx, h('span', 'pm-max-words', h('strong', '', `Max · Level ${level + most.levels}`), h('small', '', powerChange(far - info.power))),
    `Raise ${name} by ${most.levels} levels to ${level + most.levels}`, most.cost, () => { raise(ctx, slot, true); ctx.guard(); }, `max-${slot}`, 'pw-side');
  fill?.classList.add('pm-max');
  const reset = refund ? info.powerAfter({ kind: 'refund', what: { slot } }) : null;
  const value = cost === null ? null : raised === null ? `Need ${amount(cost - save.coins)} more coins`
    : `${powerChange(raised - info.power)} · ${amount(save.coins - cost)} coins left`;
  const heading = h('div', 'pm-level-title', h('strong', '', `${name} · Level ${level}${level === max ? ' · Max' : ''}`));
  return h('section', 'pm-slot-info', h('div', '', heading, h('span', '', gain)), buy,
    value && (full || raised === null) ? h('p', raised === null ? 'pm-shortfall' : 'pm-gain', value) : null,
    fill,
    !full ? null : next ? h('p', next.level === level + 1 ? 'pm-unlock-next' : 'pm-dim', `Level ${next.level} · ${next.text}`) : null,
    full ? h('p', 'pm-dim', 'Swapping gear keeps this slot’s levels.') : null,
    !full || reset === null ? null : h('p', 'pm-reset-cost', h('strong', '', `Level 1 · ${powerChange(reset - info.power)}`), 'Full refund · Gear stays'),
    full ? refundButton(ctx, { slot }, name, refund) : null);
}

/** How he makes it better: three become one. */
function recipe(ctx: Ctx, key: ItemKey, stars: number, plan: NonNullable<ReturnType<typeof mergeView>>, detailed: boolean) {
  const { save } = ctx.meta;
  const made = pieceView(plan.output, save.worn.gun, undefined, plan.resultStars);
  const change = plan.canMerge ? gearPreview(ctx.meta, { kind: 'merge', item: key, stars }) : null;
  const equipped = change && newlyEquipped(save, change.next, plan.output, plan.resultStars);
  const sockets = Array.from({ length: MERGE }, (_, i) => {
    const input = plan.inputs[i];
    if (input) return itemArt(input, false, i === 0 ? stars : 0);
    return plan.resultStars ? h('span', 'pm-socket', h('small', '', tierName(MYTHIC))) : h('span', 'pm-socket', tierBadge(tierOf(key)));
  });
  const count = `${Math.min(plan.have, plan.need)} of ${plan.need}`, full = plan.have >= plan.need;
  const need = `${slotDef(made.slot).name} · Tier ${tierName(tierOf(key))}`;
  const price = full ? 'Uses up ' + spent(plan.inputs.slice(1)) + ' · No coins'
    : `Need ${plan.need - plan.have} more · ${plan.resultStars ? 'Plain Mythic only' : 'Any set'}`;
  const preview = h('div', 'pm-recipe', ...sockets, pic(ICONS.right), itemArt(plan.output, false, plan.resultStars),
    h('span', 'pm-merge-count', h('strong', '', count), full || !detailed ? null : h('span', 'pm-dim', need)));
  preview.setAttribute('role', 'img');
  preview.setAttribute('aria-label', full ? `${count}. ${plan.inputs.map(itemName).join(', ')} make ${made.tierName} ${made.name}` : `${count}. ${need}`);
  const missing = plan.need - plan.have, place = slotDef(made.slot).name.toLowerCase();
  const kind = made.slot === 'armour' ? (missing === 1 ? 'armour piece' : 'armour pieces') : missing === 1 ? place : place + 's';
  if (!detailed) return h('div', 'pm-combine', preview, h('div', 'pm-craft-result',
    // What the next tier brings, in the words of the whole list.
    plan.resultStars ? null : h('strong', '', `${made.tierName}: ${tierText(made, made.tier)}`),
    h('span', '', !full ? `Find any ${missing} more ${plan.resultStars ? 'plain Mythic' : `tier ${tierName(tierOf(key))}`} ${kind}${plan.opensAt !== null ? ` · Opens after stage ${plan.opensAt}` : ''}`
      : plan.opensAt !== null ? `Merge opens after stage ${plan.opensAt}` : change ? `${equipped ? 'Equips now' : 'To bag'} · ${powerChange(change.delta)}` : 'Ready to merge'),
    ...(change ? kits(change) : [])),
    plan.warning ? h('strong', 'pm-warning', plan.warning) : null);
  return h('div', 'pm-combine', preview,
    h('div', 'pm-craft-result',
      h('strong', '', `${made.tierName} ${made.name} · ${made.bonus}`),
      change ? h('span', 'pm-craft-change', `${equipped ? 'Equips now' : 'To bag'} · ${powerChange(change.delta)}`) : null,
      h('span', 'pm-dim', price),
      !full && plan.opensAt !== null ? h('span', 'pm-dim', `Merge after stage ${plan.opensAt}`) : null,
      ...(change ? synergy(change) : [])),
    plan.warning ? h('strong', 'pm-warning', plan.warning) : null);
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
  let inspected = key, picture: HTMLElement | undefined;
  const artwork = () => inspected ? itemArt(inspected, false, inspected === key ? stars : 0) : pic(emptyIcon(slot));
  // Inspecting the finish never changes which piece the actions apply to.
  const tiers = v && key && ladder(ctx, key, v, item => {
    inspected = item;
    if (!picture) return;
    const next = artwork();
    picture.replaceWith(next);
    picture = next;
  }), hint = key && fitHint(meta.info, key);
  const goal = key && v ? mythicGoal(ctx, key, v) : null;
  const list = v?.perks.length ? perks(v) : null;
  let expanded = false;
  return {
    id: `item-${slot}`,
    title: v ? v.name : def.name,
    head: () => ({
      art: (picture = artwork()),
      line: h('p', 'pm-dim', v ? `${kitName(v.set)} set · ${v.bonus}` : def.text, hint ? fitBadge(hint) : null),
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
      const removal = off && gearPreview(meta, { kind: 'wear', slot, item: null });
      if (off && removal) off.append(h('small', '', powerChange(removal.delta),
        ...removal.lost.map(effect => h('span', '', 'Lose ' + effect.split(' · ')[0]))));
      const more = key && v ? keyed(button('pm-perk-toggle', () => {
        expanded = !expanded;
        // A previewed tier must not stay in the picture above the buttons.
        if (!expanded && tiers) tiers.reset();
        ctx.sound('tap');
        ctx.refresh();
      }, expanded ? 'Less' : 'All upgrades', pic(ICONS.right)), 'perks') : null;
      more?.setAttribute('aria-expanded', String(expanded));
      // Three things at first: is it better, what does it do, how does it get better. The rest waits behind All upgrades.
      const does = v && !expanded ? h('p', 'pm-does', v.build === null ? tierText(v, v.works) : setDef(v.set).builds[v.build === 2 && v.works < SPECIAL_FROM ? 0 : v.build].text,
        v.works < v.tier ? h('small', '', sleepText(meta.info.limits, v)) : null) : null;
      return [
        wear && target ? verdict(ctx, slot, target, expanded) : null,
        does, expanded && tiers ? tiers.el : null, expanded ? goal : null,
        key && plan ? recipe(ctx, key, stars, plan, expanded) : null,
        !loose || expanded ? levelPanel(ctx, slot, !!(wear || plan?.canMerge), expanded || !v) : null,
        wear || combine || (off && expanded) ? h('div', 'pm-two pm-item-actions', wear ?? (expanded ? off : null), combine) : null,
        expanded && key ? sellButtons(ctx, key, stars) : null, expanded ? list : null, more, back ?? null,
      ];
    },
  };
}
