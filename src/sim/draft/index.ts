import { EVOLUTIONS } from '../../data/pairs';
import { BLACK_MARKET, HAIL_POWER, marketPrice, WALL_FAMILY, WALL_LINK } from '../../data/runSkills';
import { DRAFT_VARIETY } from '../../data/draftVariety';
import { endlessTrades, overtime, tradeCity, type TradeChange } from '../../data/overtime';
import type { CardDef, CardEffect, CardId, Colour, DealEffect, FamilyId, PlanId, SimState, StatId, Visitor } from '../../contracts';
import { FAMILIES, PLAN_FAMILY, PLANS, WEAPON_FAMILY, CARDS, CROWD_ONLY, purpose, DRAFT, ENEMIES, familyCounts, familySteps, PAIRS, stageRules, STAGES, TUNING, kindOf, VOLLEY, WEAPONS } from '../../data';
import { joinFamily } from '../combat/families';
import { BEST, applyEffect, createBuild, weaponStats } from '../build';
import type { Draft, Run } from '../run';

const newRecipes = new Set(EVOLUTIONS.map(c => c.id));
const history = new WeakMap<SimState, { first: boolean; core: boolean; now: number; shown: CardId[]; recent: CardId[][]; banned: Set<CardId> }>();
const weapons = new Map(WEAPONS.map(w => [w.id, w]));
const cards = new Map(CARDS.map(c => [c.id, c]));

function record(s: SimState) {
  let entry = history.get(s);
  if (!entry) {
    entry = { first: true, core: false, now: 0, shown: [], recent: [], banned: new Set() };
    history.set(s, entry);
  }
  return entry;
}

// A reroll is a new hand. A ban changes just one slot of the current hand.
function remember(s: SimState, offers: readonly CardId[], replacement = false) {
  if (!s.config.revision20) return;
  const { recent } = record(s);
  if (replacement) recent.pop();
  recent.push([...offers]);
  if (recent.length > DRAFT_VARIETY.recentHands) recent.shift();
}

const pairs = new Set(PAIRS.map(c => c.id));
const fusions = CARDS.filter(c => c.effect.kind === 'fusion');
const plans = new Map(PLANS.map(p => [p.id, p]));
const planFamily = (s: SimState): FamilyId | null => s.plan && plans.get(s.plan)!.family;
const LAST_STEP = new Map(FAMILIES.map(f => [f.id, f.steps[f.steps.length - 1]!.at]));
/** Completed families give up their ordinary cards, never weapon progression. */
const complete = (s: SimState) => { const held = familySteps(s); return new Set(FAMILIES.filter(f => held[f.id] >= LAST_STEP.get(f.id)!).map(f => f.id)); };
const growth = (c: CardDef) => c.effect.kind === 'build' || c.effect.kind === 'rank';
const personal = (c: CardDef) => !growth(c) && !!c.needs?.weapons?.length;
const ordinary = (c: CardDef) => !growth(c) && !personal(c) && c.effect.kind !== 'fusion';
const fits = (c: CardDef) => c.effect.kind === 'fusion' || personal(c);

// Armour can disappear from a stage before the final draft. Surviving
// enemies from earlier waves are still valid targets.
const lastArmour = new Map(STAGES.map(stage => [stage.id, stage.waves.reduce((last, wave, i) => {
  const armoured = ENEMIES.some(e => e.armour > 0 && (wave.enemies[e.id] || wave.elite?.enemy === e.id || wave.boss === e.id));
  return armoured ? i + 1 : last;
}, 0)]));
function hasArmour(s: SimState) {
  if (s.config.endless || s.wave < lastArmour.get(s.config.stage)!) return true;
  // Before the last boss the crowd goes, armour and all.
  if (s.wave >= TUNING.waves - 1) return false;
  for (let i = 0; i < s.enemies.count; i++) if (ENEMIES[s.enemies.kind[i]!]!.armour > 0) return true;
  return false;
}

function eligible({ state: s, build }: Run, worth: number, copying = false) {
  const { banned, core } = record(s);
  const links = new Set(s.config.revision23 ? s.turrets.map(t => WALL_FAMILY[t.turret]) : []);
  const ranks = new Map(s.weapons.map(w => [w.weapon, w.rank]));
  const colours = new Map<Colour, number>();
  let freeze = build.hooks.has('blackout') || build.hooks.has('frost') || build.hooks.has('power-freeze') || s.skill?.id === 'deep-freeze';
  let direct = false, slowing = links.has('ice') || build.hooks.has('ice-rounds') || s.fusions.includes('cyan'), burning = build.hooks.has('burn-rounds'), blasts = build.hooks.has('blast-rounds') || build.hooks.has('lock-blast') || build.hooks.has('cluster-warheads') || build.hooks.has('airstrike');
  for (const { weapon, rank } of s.weapons) {
    const colour = weapons.get(weapon)!.colour;
    colours.set(colour, Math.max(rank, colours.get(colour) ?? 0));
    const stats = weaponStats(build, weapon, rank);
    freeze ||= !!stats.freezeEvery;
    slowing ||= !!stats.slow;
    burning ||= !!stats.burnDps && (!stats.splash || !!stats.dps || weapon === 'buzz-blade');
    blasts ||= !!stats.splash;
    direct ||= weapon !== 'shield-pylon' && weapon !== 'gravity-charge';
  }
  const copies = new Map<CardId, number>();
  // A card that counted three times is still one pick, so its family never runs dry.
  for (const id of s.picked ?? s.cards) copies.set(id, (copies.get(id) ?? 0) + 1);
  const final = !s.config.endless && s.wave >= TUNING.waves - 1, done = complete(s);

  const pool = CARDS.filter(card => {
    const { id, effect, needs, maxCopies, rarity, visitor, spare, family } = card;
    if (!s.config.revision23 && newRecipes.has(id)) return false;
    if (visitor || spare || (s.config.robot === 'rusty' && (rarity === 'epic' || rarity === 'legendary'))) return false;
    if (family && done.has(family) && ordinary(card)) return false;
    // An extra Scorch beam, like Splitter lens, needs a second target.
    if (final && (CROWD_ONLY.has(id) || (s.config.revision20 && id === 'firebreak'))) return false;
    if (!copying && core && rarity === 'common') return false;
    if (banned.has(id) || (!copying && (copies.get(id) ?? 0) >= maxCopies)) return false;
    if (s.level < (needs?.minLevel ?? 0) || needs?.cards?.some(c => !copies.has(c))) return false;
    if ((needs?.slowing && !slowing && (final || !freeze)) || (needs?.burning && !burning) || (needs?.blasts && !blasts)) return false;
    const required = pairs.has(id) ? DRAFT.pairRank : 1;
    if (needs?.weapons?.some(w => !s.config.loadout.includes(w) || (ranks.get(w) ?? 0) < required)) return false;
    const colourRank = effect.kind === 'fusion' ? TUNING.fusion.rank : 1;
    if (needs?.colours?.some(c => (colours.get(c) ?? 0) < colourRank)) return false;

    switch (effect.kind) {
      case 'build': return s.config.loadout.includes(effect.weapon) && !ranks.has(effect.weapon);
      case 'rank': return ranks.has(effect.weapon) && ranks.get(effect.weapon)! < weapons.get(effect.weapon)!.ranks.length;
      case 'fusion': return !s.fusions.includes(effect.colour);
      case 'weapon': {
        const stats = weaponStats(build, effect.weapon, ranks.get(effect.weapon)!);
        // Shaking armour loose helps only while something still wears some.
        if (effect.add?.shake && !hasArmour(s)) return false;
        return !effect.add?.pierce || (stats.pierce ?? 0) < TUNING.maxEnemies;
      }
      case 'stat': return effect.stat !== 'skill-rate' || !!s.skill;
      case 'behaviour': {
        const h = effect.hook;
        if (h === 'armour-break' && !hasArmour(s)) return false;
        if ((h === 'ice-shards' || h === 'thermal-debt') && !freeze) return false;
        if (h === 'tenth-shot' && !s.weapons.some(w => w.weapon !== 'shield-pylon')) return false;
        if (!direct && DRAFT.direct.includes(h)) return false;
        // Parts and gear can already do what a card offers.
        const own = build.hooks.get(h);
        if (own && h === 'armour-break') return false;
        // These keep the best of each number, so a card has to beat one.
        if (own && BEST.has(h)) {
          return Object.entries(effect.params).some(([k, v]) => k === 'cooldown' || k === 'every' ? v < (own.params[k] ?? Infinity) : v > (own.params[k] ?? 0));
        }
        return true;
      }
      default: return true;
    }
  });

  // Only boost the last missing rank, once per card even if it opens two recipes.
  const ready = new Set<Colour>();
  for (const c of fusions) {
    if (banned.has(c.id) || copies.has(c.id) || (c.effect.kind === 'fusion' && s.fusions.includes(c.effect.colour))) continue;
    const missing = c.needs!.colours!.filter(k => (colours.get(k) ?? 0) < TUNING.fusion.rank);
    if (missing.length === 1) ready.add(missing[0]!);
  }
  const held = familySteps(s), gain = s.steps ? 1 : worth, plan = planFamily(s), wanted = plan && !done.has(plan) ? plan : null;
  const milestones = new Set<FamilyId>();
  if (s.config.revision20) for (const { id, steps } of FAMILIES) {
    if (held[id] && steps.some(({ at }) => held[id] < at && held[id] + gain >= at)) milestones.add(id);
  }
  const completesFusion = ({ effect }: CardDef) => effect.kind === 'rank' && ranks.get(effect.weapon) === TUNING.fusion.rank - 1
    && ready.has(weapons.get(effect.weapon)!.colour);
  function weight(card: CardDef) {
    const { effect, family } = card;
    let weight = card.weight;
    // What is started comes back more often, so a plan can be followed.
    if (family && !done.has(family) && effect.kind !== 'build' && effect.kind !== 'rank') weight *= Math.min(DRAFT.familyMost, 1 + held[family] * DRAFT.familyPull);
    if (family && links.has(family)) weight *= WALL_LINK.weight;
    if (family && family === wanted) weight *= PLAN_FAMILY.pull;
    if (s.config.revision20) {
      // Reward a payoff the current weapons can trigger, or a family step this bundle can reach.
      const { needs } = card;
      if (needs?.burning || needs?.slowing || needs?.blasts || card.id === 'ice-shards' || card.id === 'thermal-debt') weight *= DRAFT_VARIETY.synergy;
      if (family && milestones.has(family)) weight *= DRAFT_VARIETY.milestone;
    }
    return completesFusion(card) ? weight * DRAFT.fusionWeight : weight;
  }
  // Under the step rule a family that was started always comes back, so the player can finish what he began.
  const started = s.steps ? FAMILIES.map(f => f.id).filter(id => held[id] && !done.has(id)) : [];
  const lead = wanted ?? started.reduce<FamilyId | null>((a, b) => a && held[a] >= held[b] ? a : b, null);
  return { pool, weight, wanted, lead, completesFusion };
}

function deal(run: Run, worth: number, avoid: readonly CardId[] = [], keep: CardId[] = []): CardId[] {
  const { pool, weight, wanted, lead, completesFusion } = eligible(run, worth);
  const entry = record(run.state);
  // Later hands overwrite earlier sightings. Unseen cards have priority zero.
  const recency = new Map<CardId, number>();
  entry.recent.forEach((hand, i) => { for (const id of hand) recency.set(id, i + 1); });
  const lastSeen = (card: CardDef) => recency.get(card.id) ?? 0;
  const limit = Math.min(DRAFT.maxOffers, TUNING.offers + Math.max(0, run.build.flats.offers));
  const offers = keep.map(id => cards.get(id)!);
  const available = pool.filter(c => c.weight > 0 && !keep.includes(c.id));

  const room = (c: CardDef) => offers.filter(o => purpose(o) === purpose(c)).length < DRAFT.samePurpose;
  function draw(matches: (card: CardDef) => boolean) {
    const choices = available.filter(c => matches(c) && room(c));
    if (!choices.length || offers.length >= limit) return;
    const fresh = choices.filter(c => !avoid.includes(c.id));
    let candidates = fresh.length ? fresh : choices;
    // Relax freshness within this slot only, oldest hand first.
    if (recency.size) {
      const oldest = Math.min(...candidates.map(lastSeen));
      candidates = candidates.filter(c => lastSeen(c) === oldest);
    }
    // Three cards that do three different kinds of thing. What the plan is about may come twice.
    const kinds = new Set(offers.map(kindOf)), other = candidates.filter(c => !kinds.has(kindOf(c)) || (wanted && c.family === wanted));
    if (other.length) candidates = other;
    if (run.state.config.revision20) {
      const uses = new Set(offers.map(purpose)), different = candidates.filter(c => !uses.has(purpose(c)));
      if (different.length) candidates = different;
    }
    let roll = run.draftRng.float() * candidates.reduce((sum, c) => sum + weight(c), 0);
    const card = candidates.find(c => (roll -= weight(c)) < 0)!;
    offers.push(card);
    available.splice(available.indexOf(card), 1);
  }

  // Keep a progression slot even when several recipes unlock together. Rotate
  // overflow in least-recently-shown order so an ignored recipe cannot starve another.
  const needGrowth = !offers.some(growth) && available.some(growth);
  const mainPair = (c: CardDef) => run.state.config.revision23 && c.needs?.weapons?.includes(run.state.weapons[0]!.weapon);
  const recipes = pool.filter(c => !c.weight && !keep.includes(c.id))
    .sort((a, b) => entry.shown.indexOf(a.id) - entry.shown.indexOf(b.id)
      || Number(!!mainPair(b)) - Number(!!mainPair(a)));
  function offerRecipe(card: CardDef) {
    offers.push(card);
    entry.shown = entry.shown.filter(id => id !== card.id);
    entry.shown.push(card.id);
  }
  const needPersonal = !needGrowth && !offers.some(growth) && !offers.some(personal) && available.some(personal);
  const needPlan = lead && !offers.some(c => c.family === lead) && available.some(c => c.family === lead);
  const reserve = Number(needGrowth || needPersonal) + Number(needPlan);
  // With only one recipe slot rotate pairs and fusions together.
  if (limit - offers.length - reserve > 1) {
    const pair = recipes.find(c => pairs.has(c.id));
    if (pair && room(pair) && !offers.some(c => pairs.has(c.id))) offerRecipe(pair);
  }
  for (const c of recipes) {
    if (offers.length >= limit - reserve) break;
    if (room(c) && (c.effect.kind === 'fusion' || !offers.some(o => pairs.has(o.id)))) offerRecipe(c);
  }
  if (entry.first && !avoid.length && !recipes.length) {
    const build = (c: CardDef) => c.effect.kind === 'build';
    const reservedFit = Number(!offers.some(fits) && available.some(fits));
    for (let n = offers.filter(build).length; n < DRAFT.openingBuilds && offers.length < limit - reservedFit; n++) draw(build);
  }
  // The plan never takes the one place that makes a weapon stronger.
  const planFilled = run.state.config.revision20 && offers.some(c => c.family === lead);
  if (needPlan && !planFilled && offers.length < limit - Number(!offers.some(growth) && available.some(growth))) draw(c => c.family === lead);
  // Once one colour is in place, reserve the last rank while there is still
  // a later choice to take the recipe. A reroll may still ask for something fresh.
  // Finish the closest attainable pair before suggesting an unrelated weapon rank.
  // Count the whole bundle. Keep plans, rerolls and bans in control of the player.
  const s = run.state;
  // The main weapon grows through the whole battle. A hand after a reroll or a ban is free again.
  if (s.config.revision26 && needGrowth && !entry.first && offers.length < limit && !avoid.length && !keep.length) {
    const main = s.weapons[0]!, due = VOLLEY.due[main.rank - 1];
    if (due && s.wave >= due) draw(c => c.effect.kind === 'rank' && c.effect.weapon === main.weapon && !lastSeen(c));
  }
  if (s.config.revision23 && needGrowth && !offers.some(growth) && offers.length < limit && !avoid.length && !keep.length && s.wave < TUNING.waves - 1) {
    const rank = (id: string) => s.weapons.find(w => w.weapon === id)?.rank ?? 0;
    const main = s.weapons[0]!.weapon;
    const next = PAIRS.filter(c => !entry.banned.has(c.id) && !s.cards.includes(c.id))
      .map(c => c.needs!.weapons!)
      .filter(ws => ws.every(w => rank(w) > 0) && ws.filter(w => rank(w) < DRAFT.pairRank).length === 1)
      .sort((a, b) => Number(b.includes(main)) - Number(a.includes(main)))
      .map(ws => ws.find(w => rank(w) < DRAFT.pairRank)!)
      .find(w => rank(w) + worth >= DRAFT.pairRank && available.some(c => c.effect.kind === 'rank' && c.effect.weapon === w));
    if (next) draw(c => c.effect.kind === 'rank' && c.effect.weapon === next);
  }
  if (!avoid.length && !keep.length && !offers.some(completesFusion) && !(s.config.revision23 && offers.some(growth)) && run.state.wave < TUNING.waves - 1) draw(completesFusion);
  if (!offers.some(growth)) draw(growth);
  if (needPersonal && !(run.state.config.revision20 && offers.some(personal))) draw(personal);
  // Use a free slot to teach wall links. Growth and recipes retain priority.
  if (s.config.revision23 && s.turrets.length && s.wave >= WALL_LINK.opening && offers.length < limit) {
    const match = (c: CardDef) => s.turrets.some(t => WALL_FAMILY[t.turret] === c.family);
    if (!offers.some(match)) draw(c => match(c) && (offers.some(growth) || offers.some(fits) || fits(c) || offers.length + 1 < limit));
  }
  if (!offers.some(fits)) draw(fits);
  while (offers.length < limit && available.some(room)) draw(() => true);
  // An endless run can take every card there is. Plain damage fills the empty places.
  if (run.state.config.endless) {
    if (entry.core && (!run.state.config.revision17 || offers.length)) return offers.length || entry.banned.has('rare-damage') ? offers.map(c => c.id) : ['rare-damage'];
    const spares = CARDS.filter(c => {
      if (!c.spare || c.rarity !== 'common' || entry.banned.has(c.id)) return false;
      if (!run.state.config.revision17) return true;
      if (c.id === 'spare-swarm') return run.state.turrets.length > 0;
      if (c.id === 'spare-force') return !!run.state.skill;
      return true;
    });
    if (run.state.config.revision17) {
      if (entry.core && !entry.banned.has('rare-damage')) offers.push(cards.get('rare-damage')!);
      if (run.state.config.revision18 && offers.length < limit) {
        // Mix tactical choices independently of level gain. The old rotation
        // could show the same three neighbours whenever level and wave lined up.
        for (let i = spares.length - 1; i > 0; i--) {
          const j = run.draftRng.int(i + 1);
          [spares[i], spares[j]] = [spares[j]!, spares[i]!];
        }
      } else if (spares.length) spares.push(...spares.splice(0, (run.state.wave + run.state.level) % spares.length));
    }
    if (recency.size) spares.sort((a, b) => lastSeen(a) - lastSeen(b));
    for (const again of [false, true]) for (const c of spares) if (offers.length < limit && !offers.includes(c) && (again || !avoid.includes(c.id))) offers.push(c);
  }
  return offers.map(c => c.id);
}

/** The picked card, as often as it counts. Where it does not fit again, the rest is plain damage of the same colour. */
function pickAll(run: Run, id: CardId, worth: number) {
  const card = cards.get(id)!, family = card.family, spare = CARDS.find(c => c.spare && c.family === family)!;
  for (let n = 0; n < worth; n++) pick(run, n && id !== 'rare-damage' && !fitsAgain(run.state, card) ? spare.id : id, n > 0);
}
function fitsAgain(s: SimState, { id, effect, maxCopies }: CardDef) {
  if (effect.kind === 'build') return false;
  if (effect.kind === 'rank') { const w = s.weapons.find(x => x.weapon === effect.weapon)!; return w.rank < weapons.get(effect.weapon)!.ranks.length; }
  return s.cards.filter(c => c === id).length < maxCopies;
}

/** `extra`: another copy from the same pick. */
function pick(run: Run, id: CardId, extra = false) {
  const { state: s, build } = run;
  const card = cards.get(id)!, { effect } = card;
  if (effect.kind === 'road') { run.takeRoad(effect.road); return; }
  if (effect.kind === 'plan') { takePlan(run, effect.plan); return; }
  s.cards.push(id);
  if (!extra) s.picked?.push(id);
  if (card.family && card.family === planFamily(s)) applyEffect(build, { kind: 'stat', stat: 'damage', amount: PLAN_FAMILY.damage });
  joinFamily(run, card, extra);
  if (s.config.revision23 && id === 'pair-hail') applyEffect(build, { kind: 'weapon', weapon: 'seeker-missiles', mul: { power: HAIL_POWER } });
  switch (effect.kind) {
    case 'build':
      s.weapons.push({ weapon: effect.weapon, rank: 1, cooldown: 0, ramp: 0, targets: [], end: null });
      break;
    case 'rank':
      s.weapons.find(w => w.weapon === effect.weapon)!.rank++;
      break;
    case 'fusion':
      s.fusions.push(effect.colour);
      run.emit({ tick: s.tick, kind: 'fusion', colour: effect.colour });
      break;
    case 'deal': strike(s, effect); break;
    case 'gamble': {
      const won = run.draftRng.float() < effect.chance;
      run.emit({ kind: 'gamble', tick: s.tick, won });
      strike(s, won ? effect.win : effect.lose);
      break;
    }
    case 'behaviour': {
      applyEffect(build, effect);
      if (effect.hook === 'repair') {
        s.maxHp += effect.params.max!;
        s.hp += effect.params.max!;
      }
      break;
    }
    default: applyEffect(build, effect);
  }
}

function strike(s: SimState, { max = 0, heal = 0, hurt = 0, coins = 0, picks = 0, rare = 0 }: Omit<DealEffect, 'kind'>) {
  resize(s, max);
  s.hp = Math.min(s.maxHp, Math.max(1, Math.round(s.hp * (1 - hurt)) + Math.round(s.maxHp * heal * mending(s))));
  s.coins += coins;
  s.picksOwed += picks;
  s.cores += rare;
  // These are dealt at once, before the next wave.
  record(s).now = picks;
}
function resize(s: SimState, share: number) {
  const change = Math.round(s.maxHp * share);
  s.maxHp = Math.max(1, s.maxHp + change);
  s.hp = Math.min(s.maxHp, Math.max(1, s.hp + change));
}

// These bonuses have no copy in s.cards. Keep their net change for previews.
function endlessBonus({ state: s, build }: Run, stat: StatId, amount: number) {
  applyEffect(build, { kind: 'stat', stat, amount });
  if (s.config.mobileRevision) {
    const bonuses = s.endlessBonuses ??= {};
    bonuses[stat] = (bonuses[stat] ?? 0) + amount;
  }
}

function tradeChange(run: Run, { stat, percent }: TradeChange) {
  if (stat === 'city') { Object.assign(run.state, tradeCity(run.state, percent)); return; }
  // Scale today's total once. Future cards still add their normal amounts.
  const { stats, base } = run.build;
  if (stats[stat]) endlessBonus(run, stat, stats[stat] * (percent / 100) / (base?.[stat] ?? 1));
}

function takePlan(run: Run, id: PlanId) {
  const s = run.state, { effects, max, rerolls, family } = plans.get(id)!;
  s.plan = id;
  for (const effect of effects) applyEffect(run.build, effect);
  if (max) resize(s, max);
  s.rerollsLeft += rerolls ?? 0;
  // Naming a build is its first step.
  if (family && s.steps) joinFamily(run, { family });
  // Cards the run already holds count for the plan too.
  if (family) applyEffect(run.build, { kind: 'stat', stat: 'damage', amount: PLAN_FAMILY.damage * familyCounts(s.cards)[family] });
}

/** Two families and a trade. The first family is one the robot is good at from the start, so there is always a plan that fits. */
function planOffers({ state: s, build, draftRng: rng }: Run): CardId[] {
  const take = <T>(from: T[]) => from.splice(rng.int(from.length), 1)[0]!;
  const full = TUNING.offers + build.flats.offers >= DRAFT.maxOffers;
  const held = familySteps(s), own = [...new Set([...s.weapons.map(w => WEAPON_FAMILY[w.weapon]), ...PLANS.flatMap(p => p.family && held[p.family] ? [p.family] : [])])];
  if (s.steps) {
    // Three builds to choose from. What he wants to try comes first, else one that fits his weapon. Now and then a trade takes the third place.
    const { wish } = s.config, one = wish ?? take(own), rest = FAMILIES.map(f => f.id).filter(id => id !== one);
    const two = take(rest), trade = rng.int(PLAN_FAMILY.tradeEvery) === 0;
    const third = trade ? take(PLANS.filter(p => !p.family && !(full && p.effects.some(e => e.kind === 'flat' && e.flat === 'offers')))).id : take(rest);
    return [one, two, third].map(id => `plan-${id}`);
  }
  const first = take(own), second = take(PLANS.flatMap(p => p.family && p.family !== first ? [p.family] : []));
  return [first, second, take(PLANS.filter(p => !p.family && !(full && p.effects.some(e => e.kind === 'flat' && e.flat === 'offers')))).id].map(id => `plan-${id}`);
}

/** These gain nothing from a second copy, or would even lose by it. */
const ONCE = ['every', 'everyMul', 'freezeEvery', 'freezeTicks', 'cone'];
/** More small missiles and more damage for each of them would multiply. A price paid three times would turn a number below zero. */
const repeats = (e: CardEffect): boolean => (e.kind === 'stat' && e.amount > 0) || (e.kind === 'weapon' && !e.mul && !Object.keys(e.add ?? {}).some(k => ONCE.includes(k) || k.endsWith('Damage'))) || (e.kind === 'all' && e.effects.every(repeats));
/** Up to three cards of this run that are worth having again, the best ones first. */
function copies(run: Run): CardId[] {
  const { state: s, draftRng: rng } = run, { banned } = record(s), done = complete(s);
  // The copier ignores copy limits and cores, but a card must still work now.
  const live = s.config.revision20 ? new Set(eligible(run, DRAFT.guestWorth, true).pool) : null;
  const held = [...new Set(s.cards)].map(id => cards.get(id)!)
    .filter(c => !live || live.has(c))
    .filter(c => !banned.has(c.id) && !(c.family && done.has(c.family) && ordinary(c)) && !c.spare && !c.visitor && !pairs.has(c.id) && (c.effect.kind === 'rank' ? canRank(s, c.effect.weapon) : repeats(c.effect) || (c.effect.kind === 'behaviour' && c.maxCopies > 1)));
  const order = held.map(c => ({ c, by: RARITY.indexOf(c.rarity) + rng.float() * 2 })).sort((a, b) => b.by - a.by);
  return order.slice(0, TUNING.offers).map(({ c }) => c.id);
}
const RARITY = ['common', 'rare', 'epic', 'legendary'];
const canRank = (s: SimState, weapon: string) => { const w = s.weapons.find(x => x.weapon === weapon); return !!w && w.rank < weapons.get(w.weapon)!.ranks.length; };
function ranksFor({ state: s, draftRng: rng }: Run): CardId[] {
  const { banned } = record(s), open = s.weapons.filter(w => canRank(s, w.weapon)).map(w => `rank-${w.weapon}`).filter(id => !banned.has(id));
  while (open.length > TUNING.offers) open.splice(rng.int(open.length), 1);
  return open;
}

/** Visitors and skipped cards obey the stage too. */
const mending = ({ config }: SimState) => stageRules(config.ascension, config.endless ? [] : STAGES.find(d => d.id === config.stage)!.twists).mend;

function skip(s: SimState, worth: number) {
  s.hp = Math.min(s.maxHp, s.hp + TUNING.skipRepair * worth * mending(s));
}

function show(run: Run, level: number, offers: CardId[], visitor: Visitor | null, worth = 1) {
  const s = run.state;
  s.phase = 'draft';
  s.draft = { level, offers, visitor, worth };
  run.emit({ kind: 'draft-open', tick: s.tick, level, visitor });
}

function open(run: Run, visitor?: Visitor) {
  const s = run.state;
  if (visitor) {
    const offers = visitor === 'crossroads' ? run.crossroads() : visitor === 'planner' ? planOffers(run)
      : visitor === 'copier' ? copies(run) : visitor === 'smith' ? ranksFor(run) : [];
    if (offers.length) return show(run, s.level, offers, visitor, visitor === 'copier' || visitor === 'smith' ? DRAFT.guestWorth : 1);
    // A copier with nothing to copy and a smith with nothing to do send the mechanic.
    const guest = visitor === 'copier' || visitor === 'smith' ? 'mechanic' : visitor;
    return show(run, s.level, CARDS.filter(c => c.visitor === guest && !(s.config.revision20 && c.id === 'patch-up' && s.hp >= s.maxHp)).map(c => c.id), guest);
  }
  // A guest or road can coincide with the kill. Wait for the next normal stop.
  // Taking or declining the deal still opens the full earned hand, including cores.
  if (s.market === 'earned' && s.picksOwed > 0) {
    s.market = 'done';
    if (s.wave <= BLACK_MARKET.lastWave && s.hp > marketPrice(s.maxHp)) {
      const { pool } = eligible(run, 1);
      const candidates = pool.filter(c => c.rarity === 'epic' && c.weight > 0);
      const main = s.weapons[0]!.weapon;
      const priority = (c: CardDef) => c.needs?.weapons?.includes(main) ? 2 : personal(c) ? 1 : 0;
      if (candidates.length) {
        const offset = run.draftRng.int(candidates.length);
        const choices = candidates.slice(offset).concat(candidates.slice(0, offset))
          .sort((a, b) => priority(b) - priority(a)).slice(0, BLACK_MARKET.offers);
        s.market = 'open';
        return show(run, s.level, choices.map(c => c.id), 'dealer');
      }
    }
  }
  if (s.picksOwed > 0) {
    const entry = record(s), worth = Math.min(entry.now || s.picksOwed, TUNING.cardsPerPick);
    // A core makes the whole choice rare, and one choice uses as many as it is worth.
    entry.core = s.cores > 0;
    s.cores = Math.max(0, s.cores - worth);
    entry.now = 0;
    const offers = deal(run, worth);
    if (offers.length) {
      remember(s, offers);
      return show(run, s.level, offers, null, worth);
    }
    skip(s, worth);
    entry.first = false;
    s.picksOwed -= worth;
  }
  close(run);
}
function close(run: Run) {
  const s = run.state;
  s.draft = null;
  s.phase = 'combat';
  run.emit({ kind: 'draft-close', tick: s.tick });
}

export const draft: Draft = {
  createBuild(config) {
    const build = createBuild(config);
    build.flats.rerolls = Math.max(-TUNING.rerolls, build.flats.rerolls);
    build.flats.bans = Math.max(-TUNING.bans, build.flats.bans);
    return build;
  },

  gainEnergy({ state: s, build }, points) {
    s.light += points * TUNING.energyPerPoint * build.stats.energy;
    s.lightNeeded = TUNING.energyFirstLevel + TUNING.energyPerLevel * s.level;
    while (s.light >= s.lightNeeded) {
      s.light -= s.lightNeeded;
      s.level++;
      s.picksOwed++;
      s.lightNeeded = TUNING.energyFirstLevel + TUNING.energyPerLevel * s.level;
    }
  },

  begin(run, ids) { for (const id of ids) pick(run, id); },

  open,

  command(run, command) {
    const s = run.state;
    const current = s.draft;
    if (s.phase !== 'draft' || !current) return;
    const { offers, visitor, worth } = current;
    if (visitor && (command.kind === 'ban' || command.kind === 'reroll')) return;
    if (s.market === 'open') {
      if (command.kind === 'pick') {
        const cost = marketPrice(s.maxHp);
        if (!offers.includes(command.card) || s.hp <= cost) return;
        s.hp -= cost;
        s.maxHp -= cost;
        pick(run, command.card);
      } else if (command.kind !== 'skip') return;
      s.market = 'done';
      return open(run);
    }
    const trades = visitor === 'planner' && endlessTrades(s.config, s.wave);
    if (trades) {
      if (command.kind === 'pick') {
        const choice = trades.find(t => t.id === command.card);
        if (!choice || !offers.includes(command.card)) return;
        tradeChange(run, choice.gain);
        tradeChange(run, choice.cost);
      } else if (command.kind !== 'skip') return;
      return close(run);
    }
    switch (command.kind) {
      case 'reroll':
        if (s.rerollsLeft <= 0) return;
        s.rerollsLeft--;
        current.offers = deal(run, worth, offers);
        remember(s, current.offers);
        return;
      case 'ban': {
        if (s.bansLeft <= 0 || !offers.includes(command.card)) return;
        s.bansLeft--;
        record(s).banned.add(command.card);
        const kept = offers.filter(id => id !== command.card);
        const replacement = deal(run, worth, [], kept)[kept.length];
        if (replacement) kept.splice(offers.indexOf(command.card), 0, replacement);
        current.offers = kept;
        remember(s, kept, true);
        if (kept.length) return;
        skip(s, worth);
        break;
      }
      case 'pick':
        if (!offers.includes(command.card)) return;
        // The copier knows no limit. Everywhere else the rest of a card that fits only once becomes plain damage.
        if (visitor === 'copier' && cards.get(command.card)!.effect.kind !== 'rank') for (let n = 0; n < worth; n++) pick(run, command.card, n > 0);
        else pickAll(run, command.card, worth);
        if (!visitor) {
          const perk = overtime(s.config, command.card, s.wave);
          if (perk?.stat === 'city') { s.hp += perk.amount; s.maxHp += perk.amount; }
          else if (perk) endlessBonus(run, perk.stat, perk.amount);
        }
        break;
      case 'skip':
        // There is no way around a crossroads: whoever does not choose takes the calm road.
        if (visitor === 'crossroads') pick(run, offers[0]!);
        else skip(s, worth);
        break;
      default: return;
    }
    if (!visitor) {
      record(s).first = false;
      s.picksOwed -= worth;
      const trades = endlessTrades(s.config, s.wave);
      if (trades) return show(run, s.level, trades.map(t => t.id), 'planner');
    }
    // One stop, one choice. Only what a visitor deals comes right after.
    if (visitor && record(s).now) open(run); else close(run);
  },

  hash({ state }, h) {
    const entry = history.get(state);
    if (!entry) return h;
    if (!entry.first) h = Math.imul(h ^ -1, 16777619);
    if (entry.core) h = Math.imul(h ^ -2, 16777619);
    h = Math.imul(h ^ entry.now, 16777619);
    for (const id of entry.shown) h = Math.imul(h ^ ~CARDS.indexOf(cards.get(id)!), 16777619);
    for (const hand of entry.recent) {
      h = Math.imul(h ^ hand.length, 16777619);
      for (const id of hand) h = Math.imul(h ^ ~CARDS.indexOf(cards.get(id)!), 16777619);
    }
    for (const id of entry.banned) {
      h = Math.imul(h ^ (CARDS.indexOf(cards.get(id)!) + 1), 16777619);
    }
    return h >>> 0;
  },
};
