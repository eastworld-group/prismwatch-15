import { ITEM_TIERS, SETS, SLOTS, type Form, type GunId, type HeroInfo, type HeroRank, type ItemKey, type ItemKind, type ItemSlot, type ItemTier, type MergeInfo, type Save, type SetId } from '../contracts';
import { gunId, HERO, ITEMS, itemKey, MERGE, MERGE_OPENS, nameAt, SPECIAL_FROM, TIER_OPENS, tiersOf, WONDER_TIER } from '../data';
import { chosenGoal } from '../data/goal';
import { MAX_STARS, MYTHIC } from '../data/mythic';
import { changeStars, copies, starsOf } from './mythic';
import { openTier } from './awake';
import { gunTier } from './guns';
import { bySlot, hasFeature, type Draft } from './progression';

export const pieces = new Map(ITEMS.flatMap(item => tiersOf(item).map(tier =>
  [itemKey(item.kind, tier), { ...item, name: nameAt(item, tier), tier }] as const)));
export const tierOf = (key: ItemKey | null) => key ? pieces.get(key)!.tier : 0;
export const setOf = (key: ItemKey | null) => key ? pieces.get(key)!.set : null;
export const kindOf = (key: ItemKey) => pieces.get(key)!.kind;
/** Every key of a place, by tier. */
const groups = bySlot(slot => ITEM_TIERS.map(tier => ITEMS.filter(item => item.slot === slot && tiersOf(item).includes(tier)).map(item => itemKey(item.kind, tier))));
type Bag = Partial<Record<ItemKey, number>>;

const descending = [...ITEM_TIERS].reverse();
const ARMOUR_SLOTS: readonly ItemSlot[] = SLOTS.filter(slot => slot !== 'gun' && slot !== 'pack');
const GEAR = [...ARMOUR_SLOTS, 'pack'] as const;
const ANY: readonly ItemSlot[] = ['gun', 'pack'];
function bestTier(bag: Bag, slot: ItemSlot, set: SetId) {
  return descending.find(tier => groups[slot][tier - 1]!.some(key => bag[key] && (ANY.includes(slot) || setOf(key) === set))) ?? 0;
}

const topOf = (bag: Bag, slot: ItemSlot, set: SetId) => descending.find(tier => bag[itemKey(`${set}-${slot}` as ItemKind, tier)]) ?? 0;

/** The helper to collect next: the first that is not built. */
export const nextHero = (s: Pick<Save, 'heroes'>): SetId => SETS.find(set => !s.heroes[set]) ?? SETS[0];

export function heroInfo(s: Save, set: SetId): HeroInfo {
  const rank = s.heroes[set] ?? 0, needs = HERO.tiers.at(rank) ?? null;
  const have = bySlot(slot => bestTier(s.bag, slot, set));
  const done = SLOTS.filter(slot => needs === null || have[slot] >= needs).length;
  const opensAt = needs !== null && needs > openTier(s) ? TIER_OPENS[needs - 1]! : null;
  return { set, rank, needs, have, done, opensAt, ready: hasFeature(s, 'heroes') && needs !== null && opensAt === null && done === SLOTS.length };
}

export function buildHero(s: Draft, set: SetId) {
  const { ready, have } = heroInfo(s, set);
  if (!ready) return false;
  const rank = HERO.tiers.filter(t => t <= Math.min(openTier(s), ...Object.values(have))).length as HeroRank;
  if (!Object.keys(s.heroes).length) s.partner = set;
  s.heroes = { ...s.heroes, [set]: rank };
  if (s.goal === set && !chosenGoal(s)) s.goal = nextHero(s);
  return true;
}

export const ranks = (s: Save) => Object.values(s.heroes).reduce<number>((n, rank) => n + rank, 0);

/** The highest tier. Between equals the worn one stays, so a set bonus is never lost by surprise. A weapon is a choice: only a better one of the same kind takes its place. */
export function best(s: Save, slot: ItemSlot, merging = false) {
  const worn = s.worn[slot];
  if (slot === 'gun') {
    if (!worn) return null;
    const kind = kindOf(worn), tier = gunTier(s, kind as GunId);
    return tier > tierOf(worn) ? itemKey(kind, tier as ItemTier) : worn;
  }
  // A tier that still sleeps is worth no more than what works now.
  const most = openTier(s), works = (key: ItemKey | null) => Math.min(most, tierOf(key));
  // A piece that holds up a set bonus, or belongs to the set he builds towards, gives way only to one that is two tiers better.
  // Between equals the set he builds towards wins.
  const goal = chosenGoal(s), wish = (key: ItemKey | null) => goal && setOf(key) === goal ? 0.5 : 0;
  const whole = SLOTS.every(other => s.worn[other] && setOf(s.worn[other]) === setOf(s.worn.gun));
  const bound = whole || wish(worn) || slot !== 'pack' && worn && [2, 4].includes(ARMOUR_SLOTS.filter(other => setOf(s.worn[other]) === setOf(worn)).length);
  let choice = worn;
  for (const keys of groups[slot]) for (const key of keys) {
    if (merging && worn && kindOf(key) !== kindOf(worn)) continue;
    // Only the first two tiers let a finished set go. Later its pieces rise by merging.
    if (whole && works(worn) > 2 && setOf(key) !== setOf(worn)) continue;
    if (!s.bag[key] || (bound && setOf(key) !== setOf(worn) && works(key) < works(worn) + 2)) continue;
    const more = works(key) + wish(key) - works(choice) - wish(choice) || (most === MYTHIC ? starsOf(s, key) - starsOf(s, choice) : 0), alike = choice !== worn || setOf(key) === setOf(worn), up = tierOf(key) - tierOf(choice);
    if (more > 0 || (!more && alike && (up > 0 || (!up && choice !== worn && setOf(key) === s.goal)))) choice = key;
  }
  return choice;
}

/** Rusty grows with the best weapon he has ever held. */
function grow(s: Draft) {
  s.form = Math.max(s.form, tierOf(s.worn.gun)) as Form;
}
export function put(s: Draft, slot: ItemSlot, item: ItemKey | null) {
  s.worn = { ...s.worn, [slot]: item };
  if (slot === 'gun') grow(s);
}
/** Every goal piece as good as the worn one, all at once. One by one, a small bonus of another set would hold the big one back for good. */
function together(s: Save, worn: Save['worn']): Save['worn'] {
  const goal = chosenGoal(s), most = openTier(s);
  if (!goal) return worn;
  const works = (key: ItemKey | null) => key ? Math.min(most, tierOf(key)) + (most === MYTHIC ? starsOf(s, key) / 10 : 0) : 0;
  const worth = (w: Save['worn']) => {
    const counts = SETS.map(set => ARMOUR_SLOTS.filter(slot => setOf(w[slot]) === set).length);
    return (SLOTS.every(slot => setOf(w[slot]) === setOf(w.gun)) ? 100 : 0) + counts.reduce<number>((sum, n) => sum + (n === 4 ? 10 : n > 1 ? 1 : 0), 0);
  };
  let next = worn;
  // SLOTS starts with the weapon, so it goes last here: it stays his choice, unless it is the only piece the set still needs.
  for (const slot of [...ARMOUR_SLOTS, 'pack', 'gun'] as const) if (setOf(worn[slot]) !== goal) {
    if (slot === 'gun' && !SLOTS.every(k => k === 'gun' || setOf(next[k]) === goal)) continue;
    const own = groups[slot].flat().filter(key => s.bag[key] && setOf(key) === goal && works(key) >= works(worn[slot]));
    if (own.length) next = { ...next, [slot]: own.reduce((a, b) => works(b) > works(a) || (works(b) === works(a) && tierOf(b) > tierOf(a)) ? b : a) };
  }
  return worth(next) >= worth(worn) ? next : worn;
}
/** Everything that is better, put on. One piece can free another from its set bonus, so it goes round until nothing changes. */
export function dressed(s: Save, merging = false): Save['worn'] {
  let { worn } = s;
  for (let last = null as Save['worn'] | null; last !== worn;) {
    last = worn;
    for (const slot of SLOTS) {
      const item = best({ ...s, worn }, slot, merging);
      if (merging && (tierOf(worn[slot]) >= WONDER_TIER || tierOf(item) >= WONDER_TIER)) continue;
      if (item !== worn[slot]) worn = { ...worn, [slot]: item };
    }
    if (!merging) worn = together(s, worn);
  }
  return worn;
}
export function wearBest(s: Draft) {
  s.worn = dressed(s);
  grow(s);
}

/** Every weapon he gets counts as found for good, even if it is merged at once. */
function found(s: Draft, keys: readonly ItemKey[]) {
  const fresh = keys.filter(key => pieces.get(key)!.slot === 'gun').map(key => kindOf(key) as GunId).filter(gun => !s.guns.includes(gun));
  if (fresh.length) s.guns = [...s.guns, ...new Set(fresh)];
}

export function receive(s: Draft, drops: readonly ItemKey[]) {
  const bag = { ...s.bag };
  for (const key of drops) bag[key] = (bag[key] ?? 0) + 1;
  s.bag = bag;
  found(s, drops);
  // An empty place puts on what comes. His first weapon he chooses himself.
  for (const key of drops) {
    const { slot } = pieces.get(key)!;
    if (!s.worn[slot] && slot !== 'gun') put(s, slot, key);
  }
}

function take(bag: Bag, key: ItemKey, n = 1) {
  const left = bag[key]! - n;
  if (left) bag[key] = left; else delete bag[key];
}
const give = (bag: Bag, key: ItemKey, n = 1) => { bag[key] = (bag[key] ?? 0) + n; };
const higher = (key: ItemKey) => itemKey(kindOf(key), (tierOf(key) + 1) as ItemTier);

/** Both weapons of a set lie ready to become a special one that is better than what he has of it. */
const paired = (bag: Bag, set: SetId, tier: ItemTier) => tier >= SPECIAL_FROM && gunTier({ bag }, gunId(set, 2)) < tier
  && ([0, 1] as const).every(build => bag[itemKey(gunId(set, build), tier)]);

/** The helpers he could build right now. Their armour must stay, in whatever tier it is by then. */
const promised = (s: Save): readonly SetId[] => SETS.filter(set => {
  const hero = heroInfo(s, set);
  return hero.ready || set === chosenGoal(s) || (set === s.goal && hasFeature(s, 'heroes') && hero.needs !== null);
});

/**
 * How many of this item are free to be used up. Never the worn one or one that a helper needs, and never a weapon he may still want:
 * half of a special weapon that is ready, the best special one of its kind, or the best copy of one that is nearly as good as his own or belongs to the same set.
 * Of the set he builds towards, the best piece for each place always stays.
 */
function spare(bag: Bag, on: Save['worn'], key: ItemKey, keep: readonly SetId[], goal: SetId | null) {
  const { slot, set, kind, tier, build } = pieces.get(key)!, count = bag[key] ?? 0;
  const wanted = slot === 'gun' && ((build !== 2 && paired(bag, set, tier))
    || ((build === 2 || set === setOf(on.gun) || tier >= tierOf(on.gun) - 1) && gunTier({ bag }, kind as GunId) === tier));
  return Math.max(0, count - Number(wanted || on[slot] === key || (set === goal && (slot === 'gun' ? gunTier({ bag }, kind as GunId) === tier : topOf(bag, slot, set) === tier)) || (keep.includes(set) && ARMOUR_SLOTS.includes(slot) && bestTier(bag, slot, set) === tier)));
}

const enough = (bag: Bag, keys: readonly ItemKey[]) => keys.reduce((n, key) => n + (bag[key] ?? 0), 0) >= MERGE;

/** The bag only needs a yes or no. Choose the actual ingredients when asked. */
export function ready(s: Save, item: ItemKey, stars = 0) {
  const { slot, tier } = pieces.get(item)!;
  // Mythic pieces win stars from plain copies.
  if (tier === MYTHIC) { const plan = mergeOf(s, item, stars); return plan?.opensAt === null && plan.uses.length === MERGE - 1; }
  return tier < ITEM_TIERS.length && MERGE_OPENS[slot].at(tier)! <= s.stagesWon.length && enough(s.bag, groups[slot][tier - 1]!);
}

/** Merge All stops at SSS. Show the worn piece first for a hand merge,
 * then spare SSS pieces that can make the other two Legendary copies. */
export function handMerge(s: Save) {
  for (const slot of GEAR) {
    const key = s.worn[slot];
    if (key && tierOf(key) >= WONDER_TIER - 1 && ready(s, key)) return key;
  }
  for (const slot of GEAR) {
    if (tierOf(s.worn[slot]) !== WONDER_TIER || s.stagesWon.length < MERGE_OPENS[slot][WONDER_TIER]!) continue;
    const spare = groups[slot][WONDER_TIER - 2]!.find(key => s.bag[key] && ready(s, key));
    if (spare) return spare;
  }
  return null;
}

/** This item goes up. The two others: more of the same, then what is spare, then what there is most of, the worn one last. */
export function mergeOf(s: Save, item: ItemKey, stars = starsOf(s, item)): MergeInfo | null {
  const piece = pieces.get(item);
  if (!piece || !copies(s, item, stars) || stars >= MAX_STARS) return null;
  const { slot, tier } = piece, keep = promised(s), keys = groups[slot][tier - 1]!, uses: ItemKey[] = [];
  const bag: Bag = tier === MYTHIC ? Object.fromEntries(keys.map(key => [key, copies(s, key, 0)])) : { ...s.bag };
  const have = keys.reduce((sum, key) => sum + (bag[key] ?? 0), 0);
  if (!stars) take(bag, item);
  while (uses.length < MERGE - 1) {
    const left = keys.filter(key => bag[key]);
    if (!left.length) break;
    const cost = (key: ItemKey) => key === s.worn[slot] && !starsOf(s, key) && bag[key] === 1 && key !== item ? 3 : key === item ? 0 : spare(bag, s.worn, key, keep, chosenGoal(s)) ? 1 : 2;
    const next = left.reduce((a, b) => cost(b) < cost(a) || (cost(b) === cost(a) && bag[b]! > bag[a]!) ? b : a);
    take(bag, next);
    uses.push(next);
  }
  if (tier === MYTHIC) return { item, result: item, resultStars: stars + 1, uses, have: have - Number(!stars), need: MERGE - 1, opensAt: tier <= openTier(s) ? null : TIER_OPENS[tier - 1]! };
  const stage = MERGE_OPENS[slot][tier]!;
  return { item, result: higher(item), uses, have, opensAt: s.stagesWon.length >= stage ? null : stage };
}

function count(s: Draft, n: number) {
  s.counts = { ...s.counts, merges: (s.counts.merges ?? 0) + n };
}

export function mergeOne(s: Draft, item: ItemKey, stars = starsOf(s, item)): boolean {
  const plan = mergeOf(s, item, stars);
  if (!plan || plan.opensAt !== null || plan.uses.length < MERGE - 1) return false;
  const bag = { ...s.bag }, { slot } = pieces.get(item)!, worn = s.worn[slot];
  const wornStars = starsOf(s, worn);
  take(bag, item);
  changeStars(s, item, stars, -1);
  for (const key of plan.uses) take(bag, key);
  if (plan.resultStars) changeStars(s, item, plan.resultStars, 1);
  give(bag, plan.result);
  s.bag = bag;
  // What he wore went up or was used up. Without anything there he puts the new one on, but never a weapon before his first.
  if (worn ? worn === item || !copies(s, worn, wornStars) : slot !== 'gun') put(s, slot, plan.result);
  count(s, 1);
  return true;
}

/** Low to high, so that one press goes as far as the pieces allow, but never into Legendary: that is done by hand. What he wears goes up first, then the other weapon of its set. */
function bulk(s: Save, bag: Bag, on: Record<ItemSlot, ItemKey | null>) {
  let total = 0;
  const goal = chosenGoal(s);
  for (const slot of SLOTS) for (const [i, keys] of groups[slot].slice(0, WONDER_TIER - 2).entries()) for (;;) {
    if (MERGE_OPENS[slot][i + 1]! > s.stagesWon.length || !enough(bag, keys)) break;
    // Every merge can finish a helper, so what he needs is asked again.
    const keep = ARMOUR_SLOTS.includes(slot) ? promised({ ...s, bag, worn: on }) : [];
    const half = (key: ItemKey) => slot === 'gun' && pieces.get(key)!.build !== 2 && paired(bag, setOf(key)!, tierOf(key) as ItemTier);
    // Half of a special weapon that is ready does not go up alone.
    const worn = on[slot], here = keys.filter(key => (bag[key] ?? 0) > Number(half(key)));
    if (!here.length) break;
    // A piece of the set he builds towards goes up first of all, until he wears one there.
    // After his own weapon comes the other one of its set: the two make the special weapon. Then the set he collects, then what there is most of.
    const wish = (key: ItemKey) => goal && setOf(key) === goal && setOf(worn) !== goal ? 4 : key === worn ? 3 : slot !== 'gun' ? Number(setOf(key) === s.goal && bag[key]! > 1) * 2
      : worn && setOf(key) === setOf(worn) && kindOf(key) !== kindOf(worn) && pieces.get(key)!.build !== 2 ? 2 : 0;
    let target: ItemKey | undefined, uses: ItemKey[] = [];
    for (const key of [...here].sort((a, b) => wish(b) - wish(a) || bag[b]! - bag[a]!)) {
      // The one that goes up is not used up, so it may be the only copy.
      const left = keys.filter(k => bag[k]).map(k => [k, k === key ? bag[k]! - 1 - Number(half(k)) : spare(bag, on, k, keep, goal)] as const)
        .sort((a, b) => Number(b[0] === key) - Number(a[0] === key) || b[1] - a[1]);
      uses = left.flatMap(([k, n]) => Array<ItemKey>(Math.max(0, Math.min(n, MERGE - 1))).fill(k)).slice(0, MERGE - 1);
      if (uses.length === MERGE - 1) { target = key; break; }
    }
    if (!target) break;
    for (const key of [target, ...uses]) take(bag, key);
    give(bag, higher(target));
    if (worn === target) on[slot] = higher(target);
    total++;
  }
  return total;
}


/** Putting on something better can free a piece for one more merge, so it goes round until nothing is left. */
function rounds(s: Draft) {
  let total = 0;
  for (;;) {
    const bag = { ...s.bag }, on = { ...s.worn }, n = bulk(s, bag, on);
    if (!n) return total;
    total += n;
    s.bag = bag;
    s.worn = dressed({ ...s, worn: on }, true);
    grow(s);
  }
}
export const mergeCount = (s: Save) => rounds({ ...s });
export function mergeAll(s: Draft): boolean {
  const n = rounds(s);
  if (n) count(s, n);
  return n > 0;
}

/** Two weapons of a set become its special one. */
export function fuse(s: Draft, set: SetId, tier: ItemTier): boolean {
  if (!SETS.includes(set) || !(tier >= SPECIAL_FROM && ITEM_TIERS.includes(tier))) return false;
  if (tier > openTier(s)) return false;
  const parents = [gunId(set, 0), gunId(set, 1)].map(gun => itemKey(gun as ItemKind, tier)), result = itemKey(gunId(set, 2), tier);
  if (!parents.every(key => copies(s, key, 0))) return false;
  const bag = { ...s.bag };
  for (const key of parents) take(bag, key);
  give(bag, result);
  s.bag = bag;
  found(s, [result]);
  const { gun } = s.worn;
  // His first weapon he still chooses himself.
  if (gun && (!bag[gun] || (tierOf(gun) <= tier && !starsOf(s, gun)))) put(s, 'gun', result); else grow(s);
  count(s, 1);
  return true;
}
