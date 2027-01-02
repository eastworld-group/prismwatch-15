import { FEATURES, ITEM_TIERS, SLOTS, type ItemKey, type ItemKind, type ItemSlot, type ItemTier, type SetId, type CrateId, type OrderState, type Rewards, type RunResult, type Save, type Unlock } from '../contracts';
import { BIG_STAGE, CHEST_GUN, holdsGun, chestLevel, CRATES, ECONOMY, FEATURE_UNLOCK, FIRST_GUNS, GUN_STAGES, OPENING, LESSON, LOOT, SURE, dropOdds, gunId, huntOf, itemKey, MERGE, MERGE_OPENS, MILESTONES, STAGES, STAR_GOALS, starPay, TIER_NAMES, TUNING, PROGRESSION, SCAR, setsAt, WONDER, WONDER_TIER } from '../data';
import { countRun, fillOrders, orderById, orderPay, payAchievements, waveReached } from './counts';
import { endlessPay, ENDLESS_GOALS, ENDLESS_PAY, pacedWave } from '../data/tour';
import { BUILD_PAY, BUILD_STEPS, buildWonKey, madeKey, WISH_KEY } from '../data/builds';
import { FAMILY_IDS } from '../contracts/content';
import { bestKey, campaignLevel, medalKey, medalLevel, GUN_MASTERY, gunRecord, masteryKey } from '../data/mastery';
import { chosenGoal, slotOpen } from '../data/goal';
import { tourWin } from './tour';
import { Rng } from '../sim/rng';
import { openTier } from './awake';
import { pieces, put, receive, tierOf } from './items';
import { bossGun, gunTier, heldGun, isSpecial, RACK } from './guns';
import { nextGoal } from './info';
import { bySlot, chestWins, hasFeature, wonders, type Draft } from './progression';

function rollTier(rng: Rng, odds: readonly number[]): ItemTier {
  let roll = rng.float() * 100;
  for (const tier of ITEM_TIERS) {
    roll -= odds[tier - 1]!;
    if (roll < 0) return tier;
  }
  // A rounding error may fall through. It must never be a free Legendary.
  return odds.length as ItemTier;
}

/** Before he has chosen a weapon he finds neither another one nor a backpack: he starts bare. */
const places = (s: Save) => SLOTS.filter(slot => s.worn.gun || (slot !== 'gun' && slot !== 'pack'));
function drop(rng: Rng, s: Save, set: SetId, tier: ItemTier, place?: ItemSlot, wins = Math.max(0, ...s.stagesWon)): ItemKey {
  const open = places(s), rolled = place ?? open[rng.int(open.length)]!;
  // Leave the last recipe to earn. Even a saved pile of chests cannot
  // finish the whole tier on opening day. Keep the rolled tier and set.
  const slot = rolled === 'glove' && wins < MERGE_OPENS.glove[tier - 1]! ? 'core' : rolled;
  // Keep the rolled slot and rank, including chest odds. Leave owned gear alone.
  if (!slotOpen(set, slot, wins)) {
    const eligible = setsAt(wins + 1).filter(id => slot === 'pack'
      ? id !== chosenGoal(s) && id !== heldGun(s)?.split('-')[0]
      : slotOpen(id, slot, wins));
    if (eligible.length) set = eligible[rng.int(eligible.length)]!;
  }
  if (slot !== 'gun') return itemKey(`${set}-${slot}` as ItemKind, tier);
  // Special weapons are only made, never found.
  const held = heldGun(s), own = rng.int(100) < CHEST_GUN.held, build = rng.int(2) as 0 | 1;
  if (!held || isSpecial(held)) return itemKey(gunId(set, build), tier);
  // The chance on screen is the whole chance, so the other roll must not give it too.
  const other = gunId(set, build);
  return itemKey(own ? held : other === held ? gunId(set, build ? 0 : 1) : other, tier);
}

/** The place whose pieces, all merged, are worth least. One find of every run goes there, so no place falls far behind. */
function behind(s: Save) {
  const worth = bySlot(() => 0);
  for (const [key, count] of Object.entries(s.bag) as [ItemKey, number][]) {
    const { slot, tier } = pieces.get(key)!;
    let each = count;
    for (let t = 1; t < tier; t++) each *= MERGE;
    worth[slot] += each;
  }
  worth.gun *= LOOT.gunShare;
  return places(s).reduce((a, b) => worth[b] < worth[a] ? b : a);
}

function wonderDrop(luck: Rng, save: Save, tier: 8 | 9, sets = setsAt(save.stagesWon.length + 1), wins = save.stagesWon.length) {
  const weapon = luck.int(100) < WONDER.weapon, others = places(save).filter(slot => slot !== 'gun');
  const item = drop(luck, save, sets[luck.int(sets.length)]!, tier, weapon ? 'gun' : others[luck.int(others.length)]!, wins);
  return { weapon, item };
}

export function openCrate(save: Draft, crate: CrateId) {
  if (!Object.hasOwn(CRATES, crate) || !save.crates[crate]) return null;
  const wins = chestWins(save, crate), level = chestLevel(wins), def = CRATES[crate], best = SURE[level]!;
  const rolls = save.rolls ?? { prime: save.opened, salvage: (save.opened ^ 0x51ed270b) >>> 0 };
  const seed = rolls[crate] ?? (save.opened ^ 0x2f6e2b1d) >>> 0, rng = new Rng(seed), drops: ItemKey[] = [];
  const sets = setsAt(wins + 1), canWonder = wonders(save, wins);
  const forced = !!def.pity && save.sinceEpic + 1 >= def.pity;
  for (let i = 0; i < def.pieces; i++) {
    let tier = rollTier(rng, def.odds[level]!);
    if (forced && i === def.pieces - 1 && !drops.some(key => tierOf(key) >= best)) tier = Math.max(tier, best) as ItemTier;
    drops.push(drop(rng, save, sets[rng.int(sets.length)]!, tier, holdsGun(crate) && !i ? 'gun' : undefined, wins));
  }
  if (canWonder) {
    const [legend, myth] = WONDER.odds[crate], luck = new Rng((save.luck ^ Math.imul(seed + 1, 0x9e3779b1)) >>> 0), roll = luck.float() * 100;
    const within = crate === 'star' ? WONDER.starWithin : crate === 'prime' ? WONDER.within : null;
    const since = crate === 'star' ? save.starLuck ?? [0, 0] : [save.sinceLegend, save.sinceMyth];
    const due = (i: 0 | 1) => !!within && since[i]! + 1 >= within[i];
    const tier = roll < myth || due(1) ? 9 : roll < myth + legend || due(0) ? 8 : null;
    if (tier) {
      // A prime chest keeps its one weapon: a wonder of another kind takes the last place instead.
      const { weapon, item } = wonderDrop(luck, save, tier, sets, wins);
      drops[weapon && holdsGun(crate) ? 0 : drops.length - 1] = item;
    }
  }
  // Only what is really in the chest counts. Prime and Star chests each count for their own promise.
  const found = Math.max(...drops.map(tierOf)), prime = crate === 'prime', counts = prime && canWonder;
  const s: Draft = {
    ...save, crates: { ...save.crates, [crate]: save.crates[crate]! - 1 }, opened: save.opened + 1,
    rolls: { ...rolls, [crate]: (seed + 1) >>> 0 },
    sinceEpic: !prime ? save.sinceEpic : found >= best ? 0 : save.sinceEpic + 1,
    sinceLegend: prime && found >= WONDER_TIER ? 0 : save.sinceLegend + Number(counts),
    sinceMyth: prime && found > WONDER_TIER ? 0 : save.sinceMyth + Number(counts),
  };
  if (crate === 'star' && canWonder) {
    const [legend, myth] = save.starLuck ?? [0, 0];
    s.starLuck = [found >= WONDER_TIER ? 0 : legend + 1, found > WONDER_TIER ? 0 : myth + 1];
  }
  const bought = { ...save.bought?.[crate] };
  if (bought[wins]) {
    if (--bought[wins] === 0) delete bought[wins];
    s.bought = { ...save.bought, [crate]: bought };
    if (!Object.keys(bought).length) delete s.bought[crate];
    if (!Object.keys(s.bought).length) delete s.bought;
  }
  receive(s, drops);
  return { save: s, drops };
}

/** The first find of a battle belongs to the set he builds towards, for a place that has none of it yet. */
function goalPiece(rng: Rng, s: Save, set: SetId, tier: ItemTier): ItemKey {
  const has = new Set((Object.keys(s.bag) as ItemKey[]).map(key => pieces.get(key)!).filter(p => p.set === set).map(p => p.slot));
  const open = places(s).filter(slot => slotOpen(set, slot, Math.max(0, ...s.stagesWon)));
  const missing = open.filter(slot => !has.has(slot)), weakest = behind(s);
  const slot = missing.length ? missing[rng.int(missing.length)]! : open.includes(weakest) ? weakest : open[rng.int(open.length)]!;
  return slot === 'gun' ? itemKey(gunId(set, rng.int(2) as 0 | 1), tier) : drop(rng, s, set, tier, slot);
}

function looseItems(s: Save, r: RunResult, stage: number, waves: number) {
  const rng = new Rng(r.config.seed), odds = dropOdds(stage), hunt = huntOf(stage);
  const sets = setsAt(stage), others = sets.filter(set => set !== hunt);
  const amount = Math.floor(waves / LOOT.wavesPerPiece / (r.config.endless ? ENDLESS_PAY.pieceInterval : 1)) + Math.min(r.elites, LOOT.fromElites);
  const goal = chosenGoal(s), own = goal && sets.includes(goal) ? goal : null;
  const items = Array.from({ length: amount }, (_, i) => {
    const set = r.config.endless ? sets[rng.int(sets.length)]! : rng.int(100) < LOOT.hunt ? hunt : others[rng.int(others.length)]!;
    if (!i && own) return goalPiece(rng, s, own, rollTier(rng, odds));
    return drop(rng, s, set, rollTier(rng, odds), i ? undefined : behind(s));
  });
  if (r.won && !r.config.endless) items.push(drop(rng, s, hunt, Math.min(LOOT.bossBest, rollTier(rng, odds) + LOOT.bossBetter) as ItemTier));
  return items;
}

function gunMastery(save: Save, r: RunResult, life: Record<string, number>): Rewards['mastery'] {
  const { revision20, endless, robot, gunBuild, gunTier } = r.config;
  if (!revision20 || !endless || robot === 'rusty' || gunBuild === undefined || !gunTier) return;
  // A suspended battle keeps its original gun even if the rack has changed.
  const gun = gunId(robot, gunBuild);
  if (!RACK.includes(gun)) return;
  const before = gunRecord(save, gun);
  const clears = Math.min(r.wavesCleared, r.cashOutWave ?? r.wavesCleared);
  const best = Math.max(before.best, clears);
  if (best > before.best) life[bestKey(gun)] = best;

  // A cash-out can be on the boss wave or in its completed draft. Require
  // both the kill and the clear in this run, never the displayed wave.
  let level = before.level, coins = 0;
  for (const goal of GUN_MASTERY.slice(level)) {
    if (clears < goal.wave || r.bosses.length < goal.bosses) break;
    coins += goal.coins;
    level++;
  }
  if (coins) life[masteryKey(gun)] = level;
  return { gun, previous: before.best, best, level, coins };
}

/** Every build finished in the run goes into the log. The report names the one that is new, or else the first. */
function finishBuild(r: RunResult, life: Record<string, number>): Rewards['build'] {
  const { steps } = r;
  if (!steps) return;
  const found = FAMILY_IDS.filter(f => steps[f] >= BUILD_STEPS).map(family => {
    const made = !life[madeKey(family)], won = r.won && !life[buildWonKey(family)];
    life[madeKey(family)] = 1;
    if (won) life[buildWonKey(family)] = 1;
    return { family, made, won };
  });
  // What he wanted to try is done.
  if (found.some(b => b.family === FAMILY_IDS[(life[WISH_KEY] ?? 0) - 1])) life[WISH_KEY] = 0;
  return found.find(b => b.made) ?? found.find(b => b.won) ?? found[0];
}

export function finishRun(save: Save, r: RunResult): { save: Save; rewards: Rewards } {
  const s: Draft = { ...save, runs: save.runs + 1, luck: (Math.imul(save.luck ^ r.config.seed, 0x85ebca6b) + save.runs + 1) >>> 0 };
  const unlocks: Unlock[] = [], parts: { label: string; amount: number }[] = [], crates: { crate: CrateId; why: string }[] = [];
  const { stage, endless, ascension } = r.config;
  const firstWin = r.won && !endless && !save.stagesWon.includes(stage);
  const waves = endless ? r.wavesCleared : Math.min(r.wavesCleared, TUNING.waves);
  const payingStage = endless ? Math.max(1, ...save.stagesWon) : stage;
  const scale = (1 + ECONOMY.perStage * (payingStage - 1)) * (1 + ECONOMY.perAscension * ascension);
  const bank = endless ? endlessPay(stage, waves, r.coins, r.blocked, r.config.revision21) : null;
  const add = (label: string, amount: number) => {
    if (Math.round(amount) > 0) parts.push({ label, amount: Math.round(amount) });
  };
  const award = (crate: CrateId, why: string) => {
    crates.push({ crate, why });
    s.crates = { ...s.crates, [crate]: (s.crates[crate] ?? 0) + 1 };
    unlocks.push({ kind: 'crate', id: crate, title: CRATES[crate].name, text: why });
  };
  add('Run finished', bank?.base ?? ECONOMY.base * scale);
  // A struggling campaign run can hold several waves without a kill.
  // Endless pays for every completed wave even if enemies only leaked through.
  const survival = !endless && !ascension && !save.stagesWon.includes(stage) && waves >= LESSON.fromWave;
  if (!r.kills && !survival && (!endless || !waves)) {
    const coins = parts[0]?.amount ?? 0;
    s.coins += coins;
    return { save: s, rewards: { coins, parts, items: [], crates, unlocks, stars: [], newBest: false, boss: null, gun: null, next: nextGoal(s) } };
  }
  add(`${waves} ${waves === 1 ? 'wave' : 'waves'}`, bank?.pay ?? waves * ECONOMY.perWave * scale);
  add('Attacks stopped', bank?.blocks ?? r.blocked * ECONOMY.perBlocked * scale);
  if (r.won) add('Victory', ECONOMY.win * scale);
  if (firstWin) add('First win here', ECONOMY.firstWin * scale);
  add('Found in battle', bank?.field ?? r.coins);

  const stars = endless ? [] : STAR_GOALS.map(({ text, met }, i) => {
    const owned = save.stars[stage]?.includes(i) ?? false;
    const fresh = !owned && met(r);
    return { text, have: owned || fresh, fresh };
  });
  const earned = stars.filter(star => star.fresh).length;
  if (earned) {
    const owned = stars.flatMap((star, i) => star.have ? [i] : []);
    s.stars = { ...s.stars, [stage]: owned };
    add(earned === 1 ? '1 star' : `${earned} stars`, earned * starPay(stage));
    if (owned.length === STAR_GOALS.length) award('prime', `All stars on stage ${stage}`);
  }

  // A boss gives his weapon up once. Who got it in another way takes a chest instead.
  const gun = firstWin ? bossGun(save, stage) : null;
  // It comes in the tier he took into battle, so that he can try it at once.
  const prize = gun ? [itemKey(gun, Math.max(1, Math.min(openTier(s), WONDER_TIER - 1, r.config.gunTier)) as ItemTier)] : [];
  if (!gun && firstWin && GUN_STAGES[stage]) award('prime', 'You have the boss’s weapon');

  const tour = tourWin(s, r, firstWin);
  if (tour) award('prime', tour.tier ? `Ascension ${ascension} complete · ${TIER_NAMES[tour.tier - 1]} item` : `Ascension ${ascension} · Stage ${stage}`);
  const items = r.kills ? looseItems(s, r, payingStage, endless ? Math.min(waves, ECONOMY.endlessLootWaves) : waves) : [];
  // A one-time starter floor. Preserve the old piece, the selected family and the boss prize order.
  const starter = heldGun(s), grade = firstWin && !ascension ? OPENING.grades[stage] : undefined;
  const upgrade = grade && starter && FIRST_GUNS.includes(starter) && gunTier(s, starter) < grade
    ? itemKey(starter, grade) : null;
  if (upgrade && !items.includes(upgrade)) items.push(upgrade);
  if (tour?.tier) {
    // The last run's saved seed is already folded into luck. No chest or pity counter is spent.
    const luck = new Rng(s.luck ^ Math.imul(ascension, 0x9e3779b1));
    items.push(wonderDrop(luck, s, tour.tier).item);
  }
  items.push(...prize);
  receive(s, items);
  if (upgrade) put(s, 'gun', upgrade);
  let newBest: boolean, boss: Rewards['boss'] = null;
  if (endless) {
    // A run that was paused before the update still has the old, slower waves.
    const reached = r.config.revision25 ? waveReached(r) : pacedWave(waveReached(r));
    for (const { wave, crate } of ENDLESS_GOALS) {
      if (save.bestEndless < wave && reached >= wave) award(crate, `Endless wave ${wave}`);
    }
    newBest = reached > s.bestEndless;
    s.bestEndless = Math.max(s.bestEndless, reached);
    if (s.bestEndless) s.endlessPace = 25;
  } else {
    const previous = s.bestWave[stage] ?? 0;
    newBest = r.wavesCleared > previous;
    const without = (from: Save['scars']) => Object.fromEntries(Object.entries(from).filter(([id]) => Number(id) !== stage));
    if (r.won) { s.scars = without(s.scars); s.bossLeft = without(s.bossLeft); }
    else if (r.bossLeft != null && !ascension && !s.stagesWon.includes(stage)) {
      const old = s.scars[stage] ?? 0, before = s.bossLeft[stage] ?? null, left = r.bossLeft;
      const scar = Math.min(SCAR.most, old + Math.max(0, 1 - (r.config.bossScar ?? 0) - left) * SCAR.keeps);
      newBest ||= before === null || left < before;
      s.scars = { ...s.scars, [stage]: scar };
      s.bossLeft = { ...s.bossLeft, [stage]: Math.min(left, before ?? 1) };
      boss = { left, before, scar };
    }
    s.bestWave = { ...s.bestWave, [stage]: Math.max(previous, r.wavesCleared) };
    if (r.won) s.losses = Object.fromEntries(Object.entries(s.losses).filter(([id]) => Number(id) !== stage));
    else if (!ascension && !s.stagesWon.includes(stage) && r.wavesCleared >= LESSON.fromWave) s.losses = { ...s.losses, [stage]: (s.losses[stage] ?? 0) + 1 };
    for (const { wave, crate } of MILESTONES) {
      const id = `${stage}:${wave}`;
      if (wave > r.wavesCleared || s.milestones.includes(id)) continue;
      s.milestones = [...s.milestones, id];
      award(crate, `Wave ${wave}`);
    }
    if (!save.runs && !crates.length) award('salvage', 'First run');
    if (firstWin) {
      s.stagesWon = [...s.stagesWon, stage].sort((a, b) => a - b);
      const { trophy } = STAGES.find(d => d.id === stage)!;
      unlocks.push({ kind: 'trophy', id: String(stage), title: 'Boss trophy', text: `${trophy.text}, for good` });
      const next = STAGES.find(d => d.id === stage + 1);
      if (next) unlocks.push({ kind: 'stage', id: String(next.id), title: next.name, text: `Stage ${next.id} is open` });
      if (stage % BIG_STAGE === 0) award('prime', `Stage ${stage} won`);
    }
  }

  const counts = countRun(r), life = { ...s.counts };
  for (const [key, value] of Object.entries(counts)) life[key] = (life[key] ?? 0) + value;
  const mastery = gunMastery(save, r, life), finished = finishBuild(r, life);
  const level = campaignLevel(r), { robot, gunBuild } = r.config;
  let medal: Rewards['medal'];
  if (level && robot !== 'rusty' && gunBuild !== undefined) {
    const id = gunId(robot, gunBuild);
    if (RACK.includes(id) && level > medalLevel(save, id)) {
      life[medalKey(id)] = level;
      medal = { gun: id, level };
    }
  }
  if (mastery?.coins) add('Gun mastery', mastery.coins);
  if (finished?.made) add('New build', BUILD_PAY.made * scale);
  if (finished?.won) add('First win with it', BUILD_PAY.won * scale);
  s.counts = life;
  let paid = 0;
  const left: OrderState[] = [];
  for (const o of s.orders) {
    const d = orderById.get(o.id)!, got = counts[d.count] ?? 0;
    const progress = d.oneRun ? Math.max(o.progress, got) : o.progress + got;
    if (progress < d.need) { left.push({ id: o.id, progress }); continue; }
    paid += orderPay(save, d.coins);
    s.ordersDone++;
    unlocks.push({ kind: 'order', id: d.id, title: 'Mission done', text: d.text });
    if (s.ordersDone % PROGRESSION.missionsPerCrate === 0) award('salvage', 'Missions');
  }
  s.orders = left;
  fillOrders(s, save.orders);
  add('Missions', paid);
  for (const f of FEATURES) {
    if (!hasFeature(save, f) && hasFeature(s, f)) {
      unlocks.push({ kind: 'feature', id: f, title: FEATURE_UNLOCK[f].title, text: FEATURE_UNLOCK[f].text });
    }
  }
  s.coins += parts.reduce((sum, p) => sum + p.amount, 0);
  const done = payAchievements(s);
  add('Achievements', done.reduce((sum, a) => sum + a.coins, 0));
  for (const a of done) unlocks.push({ kind: 'achievement', id: a.id, title: a.name, text: a.text });
  return { save: s, rewards: { coins: s.coins - save.coins, parts, items, crates, unlocks, stars, newBest, boss, gun, ...(medal && { medal }), ...(mastery && { mastery }), ...(finished && { build: finished }), next: nextGoal(s) } };
}
