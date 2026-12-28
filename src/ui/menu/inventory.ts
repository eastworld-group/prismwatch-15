import { SLOTS, type GunBuild, type ItemKey, type ItemSlot, type ItemTier, type Limits, type MetaAction, type MetaInfo, type Save, type SetId, type SpecialInfo } from '../../contracts';
import { carried, fitsWith, fitted, gunId, huntOf, ITEMS, itemKey, MERGE, nameAt, powersOf, SET_DEFS, SLOT_DEFS, SPECIAL_FROM, TIER_NAMES, WONDER_TIER } from '../../data';
import { chosenGoal } from '../../data/goal';
import { MYTHIC } from '../../data/mythic';
import { oddSocks } from '../../data/quirks';
import { apply } from '../../meta/actions';
import { bonus, outfit, power, wornSets } from '../../meta/config';
import { heroInfo, mergeOf } from '../../meta/items';
import { copies, starsOf } from '../../meta/mythic';
import { buildDef } from '../../meta/guns';
import { mustChoose, type Known } from './logic';

export const setDef = (id: SetId) => SET_DEFS.find(s => s.id === id)!;
/** What the gear of a set is called: by what it does. Its helper keeps the name of its own. */
export const kitName = (id: SetId) => setDef(id).kit;
export const slotDef = (slot: ItemSlot) => SLOT_DEFS.find(s => s.slot === slot)!;
export const tierOf = (key: ItemKey) => Number(key.split(':')[1]) as ItemTier;
export const starMark = (stars = 0) => stars ? `★${stars}` : '';
export const tierName = (tier: ItemTier, stars = 0) => TIER_NAMES[tier - 1]! + starMark(stars);
/** For the corner of a tile, where a word has no room. */
export const tierBadge = (tier: ItemTier) => tier >= WONDER_TIER ? tierName(tier)[0]! : tierName(tier);
/** Legendary and Mythic: never lost without a question. */
export const isWonder = (key: ItemKey) => tierOf(key) >= WONDER_TIER;
/** A sleeping special weapon works like the first weapon it was made from: special ones begin at `SPECIAL_FROM`. */
export const sleepText = (limits: Limits, v?: { set: SetId; build: GunBuild | null }) => {
  const as = v?.build === 2 && limits.tier < SPECIAL_FROM ? `a tier ${tierName(limits.tier)} ${itemName(itemKey(gunId(v.set, 0), limits.tier))}` : `tier ${tierName(limits.tier)}`;
  return `Sleeping: works like ${as} until you win stage ${limits.next}.`;
};
const byKind = new Map(ITEMS.map(def => [def.kind as string, def]));
export const itemDef = (key: ItemKey) => byKind.get(key.split(':')[0]!)!;
/** What it is called at its own tier. */
export const itemName = (key: ItemKey) => nameAt(itemDef(key), tierOf(key));

/** What only a Legendary or Mythic weapon can do. */
export const powersAt = (key: ItemKey, tier: ItemTier = tierOf(key)) => powersOf(itemDef(key), tier);
/** The same in one line of text. */
export const powerLine = (key: ItemKey) => powersAt(key).map(p => `${p.text}.`).join(' ');

/** `gun`: the weapon in his hands. A backpack brings another gun if he holds its own already. */
export function pieceView(key: ItemKey, gun: ItemKey | null = null, limits?: Limits, stars = 0) {
  const def = itemDef(key), held = gun && itemDef(gun), tier = tierOf(key);
  const active = (t: ItemTier) => limits && t > limits.tier ? limits.tier : t;
  const works = active(tier);
  const { set, slot, focus, perks, build } = def.slot === 'pack' && held ? fitted(def, carried({ set: held.set, build: held.build!, tier: active(tierOf(gun!)) }, def.set)[0]) : def;
  const place = slotDef(slot), text = place.tierText[works - 1]!;
  return {
    set, slot, name: nameAt(def, tier), tier, stars, works, tierName: tierName(tier, stars),
    bonus: stars ? text.replace(/^\+\d+%?/, bonus(place, 1, works, stars)) : text,
    type: build === null ? slotDef(slot).name : setDef(set).builds[build].name,
    word: focus.word.toUpperCase(), text: focus.text[works - 1]!, focus, build,
    next: focus.text.at(works) ? `At ${TIER_NAMES.at(works)}: ${focus.text.at(works)}` : null,
    perks: perks.map(p => ({ text: p.text, letter: tierName(p.tier), open: p.tier <= works })),
  };
}

export function tierText(v: ReturnType<typeof pieceView>, tier: ItemTier) {
  return v.build === null ? v.focus.text[tier - 1]! : buildDef(gunId(v.set, v.build === 2 && tier < SPECIAL_FROM ? 0 : v.build)).steps[tier - 1]!.text;
}

export function fitHint({ gun }: MetaInfo, key: ItemKey) {
  return gun && fitsWith(gun).includes(itemDef(key).kind) ? `Fits ${buildDef(gun).name}` : null;
}

/** Selling the last copy at this tier can also cost a special recipe. */
export function saleView(info: MetaInfo, key: ItemKey, count: number, stars = 0) {
  const row = info.bag.find(b => b.item === key && (b.stars ?? 0) === stars);
  if (!row || count < 1 || count > row.spare) return null;
  const def = itemDef(key), gone = count === row.count;
  const last = gone && def.slot === 'gun' && !info.bag.some(b => b !== row && itemDef(b.item) === def);
  const tier = tierOf(key);
  const pair = gone && !stars && def.build !== null && def.build !== 2 && tier >= SPECIAL_FROM &&
    info.bag.some(b => !b.stars && b.item === itemKey(gunId(def.set, def.build === 0 ? 1 : 0), tier));
  const same = info.bag.filter(b => tierOf(b.item) === tier && itemDef(b.item).slot === def.slot);
  const plain = same.reduce((sum, b) => sum + (b.stars ? 0 : b.count), 0);
  const loses = (need: number) => Math.floor((plain - count) / need) < Math.floor(plain / need);
  // Two plain copies can be needed by a starred target even when neither can start its own merge.
  const feedsStar = tier === MYTHIC && !stars && same.some(b => b.stars && b.merges) && loses(MERGE - 1);
  const breaks = pair || feedsStar || (row.merges && (gone || (!stars && loses(MERGE))));
  const warning = [isWonder(key) ? `This is a ${tierName(tier, stars)} item.` : '', last ? `This is your last ${itemName(key)}.` : '', breaks ? 'You’ll lose a ready merge.' : ''].filter(Boolean).join(' ');
  return { coins: row.price * count, warning };
}

/** A worn copy is on Rusty. Only its spares go in the grid. */
export const bagRows = (info: MetaInfo) => info.bag.filter(b => b.spare > 0).sort((a, b) =>
  tierOf(b.item) - tierOf(a.item) || (b.stars ?? 0) - (a.stars ?? 0) || SLOTS.indexOf(itemDef(a.item).slot) - SLOTS.indexOf(itemDef(b.item).slot));

/** Sets with at least one bonus, the fullest first. */
export function setBonuses(info: MetaInfo) {
  return info.sets.flatMap(({ set, pieces }) => {
    const { kit: name, bonuses } = setDef(set);
    return bonuses.some(b => b.pieces <= pieces) ? [{ set, name, pieces, label: `${name} ×${pieces}`, bonuses: bonuses.filter(b => b.pieces !== 6 || pieces === 6).map(b => ({ ...b, on: b.pieces <= pieces })) }] : [];
  }).sort((a, b) => b.pieces - a.pieces);
}

export const ODD_SOCKS = 'Odd Socks · Quirks 25% more often';

/** Show every worn piece, but only count armour slots towards the first two bonuses. */
export function outfitSet(info: MetaInfo, set: SetId) {
  const { kit: name, bonuses } = setDef(set);
  const worn = SLOTS.filter(slot => info.outfit.items[slot]?.set === set);
  const pieces = info.sets.find(row => row.set === set)?.pieces ?? 0;
  const next = bonuses.find(b => b.pieces > pieces);
  const eligible = SLOTS.filter(slot => next?.pieces === 6 || (slot !== 'gun' && slot !== 'pack'));
  const missing = eligible.filter(slot => !worn.includes(slot));
  const need = next ? next.pieces - (eligible.length - missing.length) : 0;
  return { name, worn, pieces, next, missing, need, bonuses: bonuses.map(b => ({ ...b, on: pieces >= b.pieces })) };
}

/** Where he stands with a set: for each place, the best piece of it he owns and what to do next. */
export function goalView({ save, info }: Known, set: SetId) {
  const slots = SLOTS.map(slot => {
    const worn = save.worn[slot], own = info.bag.filter(b => itemDef(b.item).slot === slot && itemDef(b.item).set === set);
    const top = own.reduce<typeof own[number] | null>((a, b) => !a || tierOf(b.item) > tierOf(a.item) ? b : a, null);
    const key = worn && itemDef(worn).set === set ? worn : top?.item ?? null;
    const target = (worn ? tierOf(worn) : 1) as ItemTier;
    const state = key && key === worn ? 'on' : !key ? 'find' : Math.min(tierOf(key), info.limits.tier) >= Math.min(target, info.limits.tier) ? 'ready' : 'raise';
    return { slot, key, state, target, merges: !!key && own.some(b => b.item === key && b.merges) } as const;
  });
  const own = kitName(set) + ' ×';
  return {
    slots, done: slots.filter(s => s.state === 'on').length,
    armour: slots.filter(s => s.state === 'on' && s.slot !== 'gun' && s.slot !== 'pack').length,
    others: activeSets(info).filter(text => !text.startsWith(own)),
  };
}

export function powerChange(delta: number) {
  return delta ? `Power ${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('en-US')}` : 'Same Power';
}

function effectsOf(sets: MetaInfo['sets'], odd: boolean) {
  const effects = sets.flatMap(({ set, pieces }) => {
    const def = setDef(set);
    return def.bonuses.filter(b => b.pieces <= pieces).map(b => `${def.kit} ×${b.pieces} · ${b.text}`);
  });
  if (odd) effects.push(ODD_SOCKS);
  return effects;
}
/** Every set bonus that works now, in words. */
export const activeSets = (info: MetaInfo) => effectsOf(info.sets, oddSocks(info.outfit));

/** Run the real action against a copy. A merge can replace a worn ingredient,
 * leave the result in the bag, or upgrade the piece already worn. */
export function gearPreview({ save, info }: Known, action: Extract<MetaAction, { kind: 'wear' | 'wear-best' | 'merge' | 'merge-all' }>) {
  const next = apply(save, action);
  if (!next) return null;
  const look = outfit(next);
  const before = activeSets(info), after = effectsOf(wornSets(next), oddSocks(look));
  return {
    next, delta: power(next) - info.power,
    gained: after.filter(value => !before.includes(value)),
    lost: before.filter(value => !after.includes(value)),
  };
}

/** The same for several pieces put on at once. */
export function wearPreview({ save, info }: Known, items: readonly { readonly slot: ItemSlot; readonly key: ItemKey | null }[]) {
  const next = items.reduce<Save>((s, { slot, key }) => apply(s, { kind: 'wear', slot, item: key }) ?? s, save);
  const before = activeSets(info), after = effectsOf(wornSets(next), oddSocks(outfit(next)));
  return { delta: power(next) - info.power, lost: before.filter(value => !after.includes(value)) };
}

export function newlyEquipped(before: Save, after: Save, item: ItemKey, stars = 0) {
  const { slot } = itemDef(item);
  return after.worn[slot] === item && starsOf(after, item) === stars &&
    (before.worn[slot] !== item || starsOf(before, item) !== stars);
}

/** Total for this slot, including the levels that survive a swap. */
export function slotBonus(info: MetaInfo, slot: ItemSlot, item: ItemKey | null, stars: number) {
  return bonus(slotDef(slot), Math.min(info.slots[slot].level, info.limits.level),
    item ? Math.min(tierOf(item), info.limits.tier) : 0, stars);
}

export function levelView(info: MetaInfo, slot: ItemSlot) {
  const { name, stat, marks } = slotDef(slot), { now, after, level, cost } = info.slots[slot];
  return {
    slot, cost, title: `${name} to level ${level + 1}`, gain: `${stat} ${now}${cost === null ? '' : ` to ${after}`}`,
    next: marks.find(m => m.level > level),
  };
}

export const REAL_TIER = TIER_NAMES.indexOf('B') + 1;

/** Remember the first upgrade to each real tier in each place, even across swaps and reloads. */
export function newParts(before: Save['worn'], { worn, seen }: Save) {
  return SLOTS.flatMap(slot => {
    const item = worn[slot], old = before[slot];
    if (!old || !item || item === old) return [];
    const tier = tierOf(item), id = `part-${slot}-${tier}`;
    if (tier < REAL_TIER || tierOf(old) >= tier || seen.includes(id)) return [];
    return [{ item, slot, id }];
  });
}

/** The one next step. Merging has a button of its own at the bag. */
export function suggestion(known: Known) {
  const { info, save } = known;
  if (mustChoose(known)) return { kind: 'first-gun', title: 'Choose your first weapon' } as const;
  const better = SLOTS.filter(s => info.slots[s].better).length;
  const goal = chosenGoal(save), next = better ? apply(save, { kind: 'wear-best' }) : null;
  if (next && goal && SLOTS.every(s => next.worn[s] && itemDef(next.worn[s]!).set === goal)) return { kind: 'wear-best', title: `Complete your ${kitName(goal)} set`, whole: true } as const;
  if (better) return { kind: 'wear-best', title: `Wear ${better} better item${better === 1 ? '' : 's'}`, whole: false } as const;
  const special = info.specials.find(s => s.wanted);
  if (special) return { kind: 'special', gun: special.gun, title: `Make ${setDef(special.set).builds[2].gun}` } as const;
  // If it costs him the last copy of another weapon, it waits until there is nothing else to do.
  const gun = save.worn.gun, plan = gun && mergeView(known, gun);
  const upgrade = gun && plan?.canMerge ? { kind: 'upgrade', item: gun, title: `Upgrade ${itemName(gun)} to ${tierName(tierOf(plan.output), plan.resultStars)}` } as const : null;
  if (upgrade && !plan?.warning) return upgrade;

  let soon: ItemSlot | null = null, least = Infinity;
  for (const slot of [...SLOTS].sort((a, b) => (info.slots[a].cost ?? Infinity) - (info.slots[b].cost ?? Infinity))) {
    const { cost } = info.slots[slot];
    if (cost === null) continue;
    if (cost > save.coins) { soon = slot; least = cost; break; }
    const after = info.powerAfter({ kind: 'level-slot', slot });
    if (after !== null && after > info.power) return { kind: 'level-slot', ...levelView(info, slot) } as const;
  }
  if (upgrade) return upgrade;
  if (soon) return { kind: 'wait', title: levelView(info, soon).title, text: `${least - save.coins} more coins` } as const;
  return { kind: 'wait', title: info.next.text, text: `${info.next.have} of ${info.next.need}` } as const;
}

/** The selected kind survives. Only warn when the other two really take the
 * worn copy or the last weapon of its kind, counting copies across tiers. */
export function mergeView({ info, save }: Known, key: ItemKey, stars = starsOf(save, key)) {
  const plan = stars === starsOf(save, key) ? info.mergeOf(key) : mergeOf(save, key, stars);
  if (!plan) return null;
  const { uses, have, need = MERGE, result, opensAt } = plan, canMerge = have >= need && opensAt === null;
  const lost = [...new Set(uses)].filter(k => k !== key && save.bag[k] === uses.filter(u => u === k).length);
  const worn = uses.some(k => k !== key && save.worn[itemDef(k).slot] === k && !starsOf(save, k)
    && copies(save, k, 0) === uses.filter(u => u === k).length);
  const last = lost.some(k => itemDef(k).slot === 'gun' && !info.bag.some(b => b.item !== k && itemDef(b.item) === itemDef(k)));
  const goal = heroInfo(save, save.goal);
  const losesGoal = info.features.heroes && goal.needs !== null && lost.some(k => {
    const { set, slot } = itemDef(k);
    return set === save.goal && slot !== 'gun' && slot !== 'pack' && goal.have[slot] === tierOf(k);
  });
  const risk = worn && last ? 'Uses your equipped weapon and last copy'
    : worn ? 'Uses an item Rusty wears' : last ? 'Uses your last copy of a weapon' : null;
  const warning = !canMerge ? null : [risk, losesGoal ? 'Uses your best piece for helper ' + setDef(save.goal).name : null].filter(Boolean).join('. ') || null;
  return { inputs: [key, ...uses], ...(plan.resultStars && { resultStars: plan.resultStars }), output: result, have, need, opensAt, canMerge, warning };
}

/** Best owned tiers describe the collection. Only the matching tier in
 * ready can be spent, even when one parent also has a stronger copy. */
export function specialRecipe({ set, have, ready }: SpecialInfo, save?: Save) {
  const parents = ([0, 1] as const).map(i => gunId(set, i));
  return {
    labels: parents.map((gun, i) => `${setDef(set).builds[i]!.name} ${have[i] ? tierName(have[i], save && starsOf(save, itemKey(gun, have[i]))) : '–'}`),
    needs: `Both at tier ${tierName(SPECIAL_FROM)} or better`,
    inputs: ready ? parents.map(gun => itemKey(gun, ready)) : [],
    output: ready ? itemKey(gunId(set, 2), ready) : null,
  };
}

/** Read actual changes after a merge. Intermediate items used up in a chain stay out of the reveal. */
export function bagGains(before: MetaInfo['bag'], after: MetaInfo['bag']) {
  const id = (b: MetaInfo['bag'][number]) => `${b.item}:${b.stars ?? 0}`;
  const counts = new Map(before.map(b => [id(b), b.count]));
  return after.map(b => ({ item: b.item, ...(b.stars && { stars: b.stars }), count: b.count - (counts.get(id(b)) ?? 0) }))
    .filter(b => b.count > 0).sort((a, b) => tierOf(a.item) - tierOf(b.item));
}

export const huntStage = (info: MetaInfo, set: SetId) => info.stages
  .filter(s => s.open && huntOf(s.id) === set).reduce((highest, s) => Math.max(highest, s.id), 0);

/** Wear the actual drop. A stronger item already in the bag is a separate decision. */
export function betterFind({ info, save }: Known, items: readonly ItemKey[]) {
  return [...items].sort((a, b) => tierOf(b) - tierOf(a)).find(item => {
    const { slot } = itemDef(item);
    if (slot === 'gun' && !save.worn.gun) return false;
    const { item: worn, better } = info.slots[slot];
    return info.bag.some(b => b.item === item && b.spare > 0) &&
      (item === better || !worn || (slot === 'gun' && tierOf(item) > tierOf(worn)));
  });
}

/** The pieces a merge uses up, in words: "2 more Old Faithful", or their names if they differ. */
export function spent(items: readonly ItemKey[]): string {
  const names = items.map(itemName), same = names.every(n => n === names[0]);
  return same && names.length > 1 ? `${names.length} more ${names[0]}` : names.join(' and ');
}
