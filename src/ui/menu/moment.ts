import { SLOTS, type Save } from '../../contracts';
import { comparison, type Change } from './change';
import type { ItemKey, ItemSlot, ItemTier, Outfit, FormInfo, MetaInfo, SetId, SpecialInfo } from '../../contracts';
import { starsOf } from '../../meta/mythic';
import { setSeen } from '../../data/goal';
import { full } from '../../data/quirks';
import { FORMS, MERGE } from '../../data';
import { button, dialog, h } from '../game/dom';
import { itemArt, living } from './art';
import { bagGains, gearPreview, isWonder, itemDef, itemName, kitName, mergeView, newlyEquipped, pieceView, powerChange, powerLine, sleepText, specialRecipe, spent, tierName, tierOf } from './inventory';
import { keyed, type Ctx } from './parts';

export interface Moment {
  readonly change?: Change;
  readonly size: 'robot' | 'thing' | 'merge' | 'growth' | 'special';
  readonly set?: SetId;
  readonly eyebrow: string;
  readonly title: string;
  readonly text: string;
  readonly art: HTMLElement;
  readonly before?: HTMLElement;
  readonly inputStars?: number;
  readonly inputs?: readonly ItemKey[];
  readonly tier?: ItemTier;
  readonly button: string;
}

const growth = (was: Outfit, from: FormInfo, now: Outfit, to: FormInfo) => h('div', 'pm-growth',
  h('div', '', living(was), h('strong', '', from.name)), h('div', '', living(now), h('strong', '', to.name)));

const growthText = ({ form, limits }: MetaInfo) => form.form > limits.tier ? sleepText(limits) : FORMS[form.form - 1]!.text;

/** Puts something on. A weapon of a tier he never held makes him grow, and that is worth a moment. */
export function wearItem(ctx: Ctx, slot: ItemSlot, item: ItemKey): boolean {
  const { info: was, save } = ctx.meta;
  if (!ctx.act({ kind: 'wear', slot, item }, 'unlock', true)) return false;
  ctx.sheet(null);
  equipped(ctx, save, was, item);
  return true;
}

export function wearBest(ctx: Ctx) {
  const { info: was, save } = ctx.meta;
  if (!ctx.act({ kind: 'wear-best' }, 'unlock')) return;
  // One comparison per action. The weapon takes priority, as on a bulk merge.
  const slot = SLOTS.find(s => ctx.meta.save.worn[s] && save.worn[s] !== ctx.meta.save.worn[s]);
  const item = slot && ctx.meta.save.worn[slot];
  if (item) equipped(ctx, save, was, item);
}

export function equipped(ctx: Ctx, save: Save, was: MetaInfo, item: ItemKey) {
  const { info } = ctx.meta, { outfit, form } = was;
  const v = pieceView(item, null, undefined, starsOf(ctx.meta.save, item));
  const old = save.worn[v.slot];
  const change = { old, item, stars: v.stars, oldStars: starsOf(save, old) };
  if (info.form.form > form.form) ctx.moment({ size: 'growth', change, eyebrow: `Tier ${v.tierName} · ${v.name}`, title: info.form.name,
    text: growthText(info), art: growth(outfit, form, info.outfit, info.form), tier: v.tier, button: 'Continue' });
  else if (!old || v.tier > tierOf(old) || info.power > was.power || (v.build === 2 && itemDef(old).build !== 2)) {
    ctx.moment({ size: 'thing', change, tier: v.tier, title: v.name, eyebrow: 'Equipped · ' + v.tierName,
      text: powerChange(info.power - was.power), art: h('span'), button: 'Continue' });
  }
}

export function firstSet(ctx: Ctx) {
  const { info, save } = ctx.meta, match = info.sets.find(row => row.pieces === 6);
  if (!match || save.seen.includes(setSeen(match.set))) return;
  const [, title, text] = full[match.set];
  if (ctx.meta.act({ kind: 'seen', id: setSeen(match.set) })) ctx.moment({ size: 'robot', set: match.set,
    eyebrow: `${kitName(match.set)} set complete`, title, text, art: living(info.outfit), button: 'Continue' });
}

export const mergeNotice = (ctx: Ctx) => ctx.meta.save.counts.merges ? '' : 'Merging is permanent.';

export function merge(ctx: Ctx, item?: ItemKey, stars = 0) {
  const plan = item && mergeView(ctx.meta, item, stars), notice = mergeNotice(ctx);
  if (item && !plan?.canMerge) return;
  if (plan && !notice && !plan.warning && !isWonder(plan.output) && plan.inputs.every(k => k === item)) { doMerge(ctx, item, stars); return; }
  const title = plan ? `Make tier ${tierName(tierOf(plan.output), plan.resultStars)} ${itemName(plan.output)}?` : 'Merge all?';
  const change = gearPreview(ctx.meta, item ? { kind: 'merge', item, stars } : { kind: 'merge-all' });
  if (!change) return;
  const count = ctx.meta.info.merges;
  const use = plan
    ? `Uses up ${spent(plan.inputs.slice(1))}. ${plan.warning ? plan.warning + '.' : ''}`
    : `${count} ${count === 1 ? 'merge' : 'merges'} · Each uses two extra pieces (${count * (MERGE - 1)} total). Ready pairs for special weapons stay together.`;
  const loss = change.lost.map(line => 'Lose ' + line.split(' · ')[0] + '.');
  const text = [use.trim(), ...loss, `${powerChange(change.delta)}. Slot levels stay.`, 'Merging is permanent.'].join(' ');
  ctx.sound('tap');
  ctx.ask({ title, text, yes: 'Merge', no: 'Keep items', primary: !plan?.warning && !loss.length }, () => doMerge(ctx, item, stars));
}

/** Read both sides so only the pieces actually used fly into the reveal. */
function doMerge(ctx: Ctx, item: ItemKey | undefined, stars: number) {
  const { save, info: { bag: before, outfit, form, power } } = ctx.meta;
  const plan = item && mergeView(ctx.meta, item, stars);
  if (!ctx.act(item ? { kind: 'merge', item, stars } : { kind: 'merge-all' }, 'merge', true)) return;
  const after = ctx.meta.info.bag;
  const gains = bagGains(before, after), spent = bagGains(after, before);
  const { info } = ctx.meta, grew = info.form.form > form.form;
  // In a batch the weapon that made Rusty grow gets the largest picture.
  const gun = grew ? info.slots.gun.item : null;
  if (gun) gains.sort((a, b) => Number(a.item === gun) - Number(b.item === gun));
  const best = gains.at(-1);
  if (!best) { ctx.sheet(null); return; }
  const v = pieceView(gun ?? best.item, info.slots.gun.item, undefined, best.stars);
  const inputs: ItemKey[] = plan ? plan.inputs : [];
  // For a chain, the first step in this place has three real inputs in the old bag.
  const slot = itemDef(best.item).slot;
  const first = spent.find(b => itemDef(b.item).slot === slot);
  for (const b of spent) {
    if (!first || itemDef(b.item).slot !== slot || tierOf(b.item) !== tierOf(first.item)) continue;
    for (let i = 0; i < b.count && inputs.length < MERGE; i++) inputs.push(b.item);
  }
  const row = h('span', 'pm-merged', ...gains.map(({ item, count, stars }, i) => {
    const tile = itemArt(item, false, stars);
    if (count > 1) tile.append(h('span', 'pm-count', `×${count}`));
    tile.style.setProperty('--delay', `${i * 400 / gains.length}ms`);
    return tile;
  }));
  if (gains.length > 5) {
    row.classList.add('many');
    row.style.setProperty('--cols', String(Math.max(4, Math.ceil(Math.sqrt(gains.length)))));
  }
  const result = powerChange(info.power - power);
  const change = { item: best.item, old: item ?? inputs[0] ?? save.worn[slot], oldStars: stars,
    stars: best.stars, result: row };
  if (grew) {
    const compare = growth(outfit, form, info.outfit, info.form);
    ctx.moment({ size: 'growth', change, eyebrow: `Tier ${v.tierName} · ${v.name}`, title: info.form.name,
      text: `${result} · ${growthText(info)}`, art: compare, inputs, tier: v.tier, button: 'Continue' });
    return;
  }
  const worn = newlyEquipped(save, ctx.meta.save, best.item, best.stars);
  const where = worn ? 'Equipped' : 'In bag';
  ctx.moment({ size: 'merge', eyebrow: `Tier ${v.tierName} · ${where} · ${result}`, title: v.name, text: best.stars ? v.bonus : powerLine(best.item) || v.text,
    change, art: h('span'), inputs, inputStars: stars, tier: v.tier, button: 'Continue' });
}

export function fuse(ctx: Ctx, special: SpecialInfo) {
  const { set, ready: tier } = special, was = ctx.meta.info.form.form, { inputs, output } = specialRecipe(special);
  if (!tier || !output || !ctx.act({ kind: 'fuse', set, tier }, 'evolve', true)) return;
  const v = pieceView(output), { outfit, form } = ctx.meta.info;
  ctx.moment({ size: 'special', set, tier, inputs, change: { old: inputs[0] ?? null, item: output }, eyebrow: `Tier ${v.tierName} · ${v.word}`,
    title: v.name, text: form.form > was ? `${form.name}. ${growthText(ctx.meta.info)}` : form.name, art: h('div', 'pm-fused', living(outfit)), button: 'Continue' });
}

/** Two weapons become a special one, or Rusty grows to tier A or better. The first small steps pass quickly. */
export const isBig = (m: Moment) => m.size === 'special' || (m.size === 'growth' && (m.tier ?? 0) >= 4);

export function createMoment(sound: () => void, closed: () => void) {
  const { el, heading } = dialog('pm-moment', 'pm-moment-title', '');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = () => { clearTimeout(timer); el.hidden = true; el.replaceChildren(); };
  const next = () => { if (!el.hidden) { sound(); hide(); closed(); } };
  return {
    el, hide, next,
    show(m: Moment) {
      hide();
      el.dataset.size = m.size;
      el.dataset.set = m.set ?? '';
      heading.textContent = m.title;
      el.dataset['tier'] = String(m.tier ?? '');
      const incoming = m.inputs?.map((item, i) => {
        const tile = itemArt(item, false, i === 0 ? m.inputStars : 0);
        tile.style.setProperty('--i', String(i));
        return tile;
      });
      const inputs = incoming?.length ? h('span', 'pm-incoming', ...incoming) : undefined;
      const reveal = m.change && comparison({ ...m.change, inputs });
      const art = reveal ? h('div', 'pm-comparison', reveal.pair,
        m.size === 'growth' || m.size === 'special' ? m.art : null) : m.art;
      const stage = h('div', 'pm-moment-art', h('span', 'pm-rays'),
        m.before ? h('span', 'pm-before', m.before) : null,
        reveal ? null : inputs ?? null,
        h('span', 'pm-after', art));
      const foot = h('div', 'pm-moment-foot', keyed(button('pw-plate pw-main', next, m.button), 'continue'));
      el.replaceChildren(stage, h('div', 'pm-moment-words', h('p', 'pm-eyebrow', m.eyebrow), heading, reveal?.caption ?? null, h('p', 'pm-moment-text', m.text)), foot);
      el.hidden = false;
      // A Legendary or Mythic piece is rare, and so is a big step: it stays until he has read it.
      if (reveal && !isWonder(m.change!.item) && !isBig(m)) timer = setTimeout(() => { hide(); closed(); }, reveal.ms);
    },
    focus() { heading.focus({ preventScroll: true }); },
  };
}
