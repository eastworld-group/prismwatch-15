import { FAMILY_IDS, SETS, SLOTS, type ItemKey, type MetaAction, type Save } from '../contracts';
import { ECONOMY, ASCENSION, WISH_KEY, chestLevel, CRATES, FIRST_GUNS, OPENING, itemKey, seenItem, SELL, slotCost, turretCost } from '../data';
import { GOAL_KEY } from '../data/goal';
import { changeStars, copies, starsOf } from './mythic';
import { fillOrders } from './counts';
import { buildHero, fuse, kindOf, mergeAll, mergeOne, pieces, put, receive, wearBest } from './items';
import { openLevel } from './awake';
import { hasFeature, reach, reachAll, slotPrice, patrol, spent, wonders, type Draft } from './progression';
import { cleanSettings, newSave } from './save';
import { buyTurret, levelTurret, place } from './turrets';

export function apply(save: Save, action: MetaAction): Save | null {
  const s: Draft = { ...save };
  const pay = (cost: number | null) => {
    if (cost === null || cost > s.coins) return false;
    s.coins -= cost;
    return true;
  };
  switch (action.kind) {
    case 'first-gun': {
      if (s.worn.gun || !hasFeature(s, 'gun') || !FIRST_GUNS.includes(action.gun)) return null;
      const gun = itemKey(action.gun, s.runs === 1 && s.stagesWon.includes(1) ? OPENING.grades[1]! : 1);
      receive(s, [gun]);
      put(s, 'gun', gun);
      break;
    }
    case 'goal':
      if (!SETS.includes(action.set)) return null;
      s.goal = action.set;
      s.counts = { ...s.counts, [GOAL_KEY]: SETS.indexOf(action.set) + 1 };
      break;
    case 'fuse': if (!fuse(s, action.set, action.tier)) return null; break;
    case 'build-hero':
      if (!hasFeature(s, 'heroes') || !SETS.includes(action.set) || !buildHero(s, action.set)) return null;
      break;
    case 'partner':
      if (action.set !== null && (!SETS.includes(action.set) || !s.heroes[action.set])) return null;
      s.partner = action.set;
      break;
    case 'buy-turret': if (!buyTurret(s, action.turret, pay)) return null; break;
    case 'level-turret': if (!levelTurret(s, action.turret, pay, action.most)) return null; break;
    case 'place': if (!place(s, action.pad, action.turret)) return null; break;
    case 'level-slot': {
      const { slot } = action;
      const { levels, cost } = action.most ? reach(slotCost, s.levels[slot], openLevel(s), s.coins) : { levels: 1, cost: slotPrice(s, slot) };
      if (!levels || !pay(cost)) return null;
      s.levels = { ...s.levels, [slot]: s.levels[slot] + levels };
      break;
    }
    case 'level-all': {
      const { levels, cost, to } = reachAll(s);
      if (!levels || !pay(cost)) return null;
      s.levels = to;
      break;
    }
    case 'clear-skins':
      if (!s.skins) return null;
      delete s.skins;
      break;
    case 'skin': {
      const { slot, item } = action;
      if (!SLOTS.includes(slot) || slot === 'gun' || !s.worn[slot]) return null;
      if (item !== null && (!s.bag[item] || pieces.get(item)?.slot !== slot)) return null;
      const skins = { ...s.skins };
      if (item && item !== s.worn[slot]) skins[slot] = item;
      else delete skins[slot];
      if (skins[slot] === s.skins?.[slot]) return null;
      s.skins = skins;
      break;
    }
    case 'wear': {
      const { slot, item } = action;
      if (!SLOTS.includes(slot) || (item !== null && (!s.bag[item] || pieces.get(item)?.slot !== slot || (slot === 'gun' && !s.worn.gun)))) return null;
      // Once he has a real weapon he never goes back to the popgun.
      if (slot === 'gun' && item === null) return null;
      put(s, slot, item);
      break;
    }
    case 'wear-best': wearBest(s); break;
    case 'merge': if (!action.item || !mergeOne(s, action.item, action.stars)) return null; break;
    case 'merge-all': if (!mergeAll(s)) return null; break;
    case 'buy-crate': {
      const { crate } = action;
      if (!hasFeature(s, 'crates') || !Object.hasOwn(CRATES, crate) || (crate === 'star' && !wonders(s)) || !pay(CRATES[crate].cost[chestLevel(s.stagesWon.length)]!)) return null;
      s.crates = { ...s.crates, [crate]: (s.crates[crate] ?? 0) + 1 };
      const wins = s.stagesWon.length, bought = s.bought?.[crate];
      s.bought = { ...s.bought, [crate]: { ...bought, [wins]: (bought?.[wins] ?? 0) + 1 } };
      break;
    }
    case 'refund': {
      const { what } = action;
      if ('turret' in what) {
        const level = s.turrets[what.turret];
        if (!level || level <= 1) return null;
        s.coins += spent(turretCost, level);
        s.turrets = { ...s.turrets, [what.turret]: 1 };
      } else {
        const level = s.levels[what.slot];
        if (!level || level <= 1) return null;
        s.coins += spent(slotCost, level);
        s.levels = { ...s.levels, [what.slot]: 1 };
      }
      break;
    }
    case 'sell': {
      const { item, count, stars = 0 } = action, have = s.bag[item] ?? 0;
      const worn = have > 0 && s.worn[pieces.get(item)!.slot] === item && stars === starsOf(s, item);
      if (!Number.isSafeInteger(count) || count < 1 || count > copies(s, item, stars) - Number(worn)) return null;
      // He never sells his very last weapon.
      if (pieces.get(item)!.slot === 'gun' && count === have && Object.keys(s.bag).filter(key => pieces.get(key as ItemKey)!.slot === 'gun').length === 1) return null;
      changeStars(s, item, stars, -count);
      const rest = { ...s.bag }; delete rest[item];
      s.bag = have === count ? rest : { ...rest, [item]: have - count };
      s.coins += count * SELL[pieces.get(item)!.tier - 1]!;
      break;
    }
    case 'claim-patrol': {
      if (!hasFeature(s, 'patrol') || !Number.isSafeInteger(action.now) || action.now <= 0) return null;
      const { coins, battles } = patrol(s, action.now), back = action.now < s.patrolSince;
      if (s.patrolSince && !back && (!coins || battles)) return null;
      s.coins += coins;
      if (s.patrolSince) s.patrolRuns = Math.max(s.patrolRuns ?? 0, s.runs + (back ? ECONOMY.patrol.turnedBack : ECONOMY.patrol.battles));
      s.patrolSince = action.now;
      break;
    }
    case 'colour':
      if (!hasFeature(s, 'colour') || !FAMILY_IDS.includes(action.family) || s.colour === action.family) return null;
      s.colour = action.family;
      break;
    case 'wish': {
      if (action.family !== null && !FAMILY_IDS.includes(action.family)) return null;
      const wish = action.family ? FAMILY_IDS.indexOf(action.family) + 1 : 0;
      if ((s.counts[WISH_KEY] ?? 0) === wish) return null;
      s.counts = { ...s.counts, [WISH_KEY]: wish };
      break;
    }
    case 'ascension':
      if (!hasFeature(s, 'ascension') || !Number.isInteger(action.level)
        || action.level < 0 || action.level > Math.min(ASCENSION.length, s.ascensionBest + 1)) return null;
      s.ascension = action.level;
      break;
    case 'settings': s.settings = cleanSettings({ ...s.settings, ...action.settings }); break;
    case 'seen':
      if (s.seen.includes(action.id)) return null;
      s.seen = [...s.seen, action.id];
      break;
    case 'reset':
      return Object.assign(newSave(), { revision: save.revision, earnSpeed: save.earnSpeed, settings: save.earnSpeed ? { ...save.settings, speed: 1 } : save.settings, generation: (s.generation ?? 0) + 1 });
    default: return null;
  }
  // Consuming a skin in the forge or removing the base item restores its normal look.
  if (s.skins) {
    const skins = { ...s.skins };
    for (const slot of SLOTS) {
      const key = skins[slot];
      if (key && (!s.bag[key] || !s.worn[slot] || s.worn[slot] === key)) delete skins[slot];
    }
    if (Object.keys(skins).length) s.skins = skins;
    else delete s.skins;
  }
  // What he wears he has seen.
  const news = SLOTS.flatMap(slot => s.worn[slot] ? [seenItem(kindOf(s.worn[slot]))] : []).filter(id => !s.seen.includes(id));
  if (news.length) s.seen = [...s.seen, ...news];
  fillOrders(s);
  return s;
}
