import { FEATURES, SETS, SLOTS, type Feature, type Goal, type ItemKey, type MetaInfo, type Save, type StageId } from '../contracts';
import { ACHIEVEMENTS, CHEST_STAGES, chestLevel, CRATES, HERO, MILESTONES, SET_DEFS, SLOT_MAX, SLOT_DEFS, STAGES, SURE, STAR_GOALS, PROGRESSION, SELL, slotCost, WONDER } from '../data';
import { chosenGoal } from '../data/goal';
import { copies, starsOf } from './mythic';
import { apply } from './actions';
import { awake, limits, openLevel, openTier } from './awake';
import { arsenal, bonus, outfit, power, wornSets } from './config';
import { achievementCount, orderById, orderPay } from './counts';
import { bossGun, formInfo, gunInfo, heldGun, specialInfo } from './guns';
import { dressed, handMerge, heroInfo, mergeCount, mergeOf, pieces, ranks, ready, setOf, tierOf } from './items';
import { bySlot, hasFeature, reach, reachAll, slotPrice, spent, patrol, wonders } from './progression';
import { turretInfo } from './turrets';

const milestones = (s: Save, stage: StageId) =>
  MILESTONES.map(m => ({ ...m, done: s.milestones.includes(`${stage}:${m.wave}`) }));

function inventory(s: Save) {
  const { levels } = awake(s), most = openTier(s), wish = dressed(s), goal = chosenGoal(s), slots = bySlot(slot => {
    const def = SLOT_DEFS.find(d => d.slot === slot)!, level = s.levels[slot], item = s.worn[slot], tier = tierOf(item), works = Math.min(tier, most);
    const candidate = wish[slot], stars = starsOf(s, item);
    return {
      level, item, max: SLOT_MAX, cost: slotPrice(s, slot), most: reach(slotCost, s.levels[slot], openLevel(s), s.coins), better: tierOf(candidate) > tier || starsOf(s, candidate) > stars || (goal && candidate && setOf(candidate) === goal && setOf(item) !== goal) ? candidate : null, refund: spent(slotCost, level),
      now: bonus(def, levels[slot], works, stars), after: bonus(def, Math.min(levels[slot] + 1, SLOT_MAX), works, stars), top: bonus(def, SLOT_MAX, works, stars),
    };
  });
  return { slots, raise: reachAll(s), form: formInfo(s), gun: heldGun(s), guns: gunInfo(s), specials: specialInfo(s), heroes: SETS.map(id => heroInfo(s, id)), merges: mergeCount(s) };
}

export function nextGoal(s: Save, { slots, specials, guns, heroes, merges } = inventory(s)): Goal {
  if (hasFeature(s, 'gun') && !s.worn.gun) return { text: 'Choose your first weapon', have: 1, need: 1 };
  const crate = Object.values(CRATES).find(c => s.crates[c.id]);
  if (crate) return { text: `Open a ${crate.name}`, have: 1, need: 1 };
  const special = specials.find(x => x.wanted);
  if (special) return { text: `Merge two weapons into ${guns.find(g => g.gun === special.gun)!.name}`, have: 2, need: 2, now: true };
  const goal = heroes.find(h => h.set === s.goal)!;
  const ready = goal.ready ? goal : heroes.find(h => h.ready);
  if (ready && hasFeature(s, 'heroes')) {
    const name = SET_DEFS.find(d => d.id === ready.set)!.name;
    return { text: `${ready.rank ? 'Raise' : 'Build'} ${name}`, have: ready.done, need: SLOTS.length };
  }
  if (merges) return { text: 'Merge items', have: merges, need: merges, now: true };
  const item = handMerge(s);
  if (item) return { text: `Merge ${pieces.get(item)!.name}`, have: 1, need: 1, now: true };
  for (const slot of SLOTS) {
    const { better } = slots[slot];
    if (better) return { text: `Wear ${pieces.get(better)!.name}`, have: 1, need: 1, now: true };
  }
  let cheapest: Goal | undefined;
  for (const { name, slot } of SLOT_DEFS) {
    const { cost, level } = slots[slot];
    if (cost !== null && cost <= s.coins && (!cheapest || cost < cheapest.need))
      cheapest = { text: `Raise ${name} to level ${level + 1}`, have: s.coins, need: cost, now: true };
  }
  if (cheapest) return cheapest;
  const stage = STAGES.find(d => !s.stagesWon.includes(d.id)) ?? STAGES.at(-1)!;
  const have = s.bestWave[stage.id] ?? 0;
  const milestone = milestones(s, stage.id).find(m => !m.done);
  if (milestone && milestone.wave - have <= PROGRESSION.milestoneRange) {
    return { text: `Clear wave ${milestone.wave} for a ${CRATES[milestone.crate].name}`, have, need: milestone.wave };
  }
  const name = SET_DEFS.find(d => d.id === s.goal)!.name;
  return { text: `${name}: ${goal.done} of ${SLOTS.length} pieces`, have: goal.done, need: SLOTS.length };
}

export function infoFor(s: Save): MetaInfo {
  const chest = chestLevel(s.stagesWon.length), wall = turretInfo(s), items = inventory(s), look = outfit(s);
  const affordable = (cost: number | null) => cost !== null && cost <= s.coins;
  const slotIndex = (key: ItemKey) => SLOTS.indexOf(pieces.get(key)!.slot);
  const keys = Object.keys(s.bag) as ItemKey[];
  keys.sort((a, b) => tierOf(b) - tierOf(a) || slotIndex(a) - slotIndex(b));
  return {
    features: Object.fromEntries(FEATURES.map(f => [f, hasFeature(s, f)])) as Record<Feature, boolean>,
    stages: STAGES.map(d => ({
      id: d.id, won: s.stagesWon.includes(d.id), open: d.id === 1 || s.stagesWon.includes(d.id - 1), best: s.bestWave[d.id] ?? 0, gun: bossGun(s, d.id),
      stars: STAR_GOALS.map((_, i) => s.stars[d.id]?.includes(i) ?? false),
    })),
    power: power(s),
    powerAfter(action) {
      const next = apply(s, action);
      return next && power(next);
    },
    limits: limits(s), ...wall, ...items, mergeOf: item => mergeOf(s, item), outfit: look, sets: wornSets(s), loadout: arsenal(look).loadout,
    heroBonus: `+${Math.round(ranks(awake(s)) * HERO.share * 100)}%`,
    bag: keys.flatMap(item => Array.from({ length: starsOf(s, item) + 1 }, (_, i) => {
      const stars = starsOf(s, item) - i, count = copies(s, item, stars), worn = !i && s.worn[pieces.get(item)!.slot] === item;
      return { item, ...(stars && { stars }), count, worn, spare: count - Number(worn), merges: ready(s, item, stars), price: SELL[tierOf(item) - 1]! };
    }).filter(row => row.count)),
    crateCost: { salvage: CRATES.salvage.cost[chest]!, prime: CRATES.prime.cost[chest]!, star: CRATES.star.cost[chest]! },
    chests: { level: chest + 1, better: chest + 1 < CRATES.prime.odds.length ? (chest + 1) * CHEST_STAGES : null, odds: { salvage: CRATES.salvage.odds[chest]!, prime: CRATES.prime.odds[chest]!, star: CRATES.star.odds[chest]! }, sure: SURE[chest]! },
    pity: CRATES.prime.pity! - s.sinceEpic, wonder: { open: wonders(s), from: WONDER.from, odds: WONDER.odds, within: [WONDER.within[0] - s.sinceLegend, WONDER.within[1] - s.sinceMyth] }, patrol: now => patrol(s, now), milestones: stage => milestones(s, stage),
    orders: s.orders.map(o => {
      const { text, need, coins } = orderById.get(o.id)!;
      return { ...o, text, need, coins: orderPay(s, coins) };
    }),
    achievements: ACHIEVEMENTS.map(({ count, ...a }) => {
      const done = s.achievements.includes(a.id);
      return { ...a, done, have: done ? a.need : Math.min(a.need, achievementCount(s, count)) };
    }),
    affordable: {
      slots: SLOTS.filter(slot => affordable(items.slots[slot].cost)),
      turrets: hasFeature(s, 'turrets') ? wall.turrets.filter(t => affordable(t.cost)).map(t => t.id) : [],
    },
    next: nextGoal(s, items),
  };
}
