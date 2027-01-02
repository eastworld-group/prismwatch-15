import { describe, expect, it } from 'vitest';
import { ITEM_TIERS, SETS, SLOTS, type CardEffect, type CardId, type MetaAction, type RunResult, type Save } from '../contracts';
import { LESSON, lessonOf, ECONOMY, PLANS_FROM, SCAR, LOOT, slotCost, STAGES, starPay, STAR_FAMILY, STAR_GOALS, MILESTONES, ORDERS, SLOT_MAX, SPECIAL_FROM, SLOT_DEFS, turretCost, TURRET_MAX, TURRETS } from '../data';
import { ENDLESS_PAY } from '../data/tour';
import { Rng } from '../sim/rng';
import { power } from './config';
import { openCrate } from './rewards';
import { apply, createMeta, finishRun, runConfig } from './index';
import { tierOf } from './items';
import { infoFor } from './info';
import { clean, loadSave, newSave, pack, storeSave, toText, type Box } from './save';

const options = { stage: 1, endless: false, seed: 17 };
/** The sets there were in version 5. */
const OLD_SETS = ['rook', 'juno', 'nix', 'hive', 'isla', 'bram'] as const;
const rich = (extra: Partial<Save> = {}): Save => ({ ...newSave(), runs: 6, coins: 100000, ...extra });
function result(s: Save, wavesCleared: number, extra: Partial<RunResult> = {}): RunResult {
  return {
    config: runConfig(s, options), won: false, wavesCleared, ticks: 1, level: 1, kills: 1, hp: 0,
    fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {}, coins: 0, ...extra,
  };
}

function act(s: Save, a: MetaAction) {
  const next = apply(s, a);
  if (!next) throw new Error(`Refused ${JSON.stringify(a)}`);
  return next;
}

function level(s: Save, times: number, action: MetaAction) {
  for (let i = 0; i < times; i++) s = act(s, action);
  return s;
}

function memory(): Box & { data: Map<string, string>; broken: boolean; full: boolean } {
  const data = new Map<string, string>();
  return {
    data, broken: false, full: false,
    getItem(k: string) { if (this.broken) throw new Error('refused'); return data.get(k) ?? null; },
    setItem(k: string, v: string) { if (this.full) throw new Error('full'); data.set(k, v); },
  };
}

describe('stage stars', () => {
  const plan = Array<CardId>(STAR_FAMILY).fill('burn-rounds');
  const starCoins = (out: ReturnType<typeof finishRun>) => {
    const { parts, coins } = out.rewards;
    expect(parts.reduce((total, p) => total + p.amount, 0)).toBe(coins);
    return parts.find(p => p.label.includes('star'))?.amount ?? 0;
  };

  it('keeps different goals across wins and pays for the last missing goal only once', () => {
    const start = newSave();
    const first = finishRun(start, result(start, 15, { won: true, hp: 100, maxHp: 100 }));
    expect(first.save.stars).toEqual({ 1: [0, 2] });
    expect(first.rewards.stars.map(s => s.text)).toEqual(['Win', 'Win with 6 cards from one family', 'Win with the city at full health']);
    expect(first.rewards.stars.map(s => s.fresh)).toEqual([true, false, true]);
    expect(starCoins(first)).toBe(2 * ECONOMY.star);
    expect(first.save.crates.prime).toBe(1); // Wave 15 alone.
    expect(infoFor(first.save).stages[0]!.stars).toEqual([true, false, true]);
    expect(infoFor(first.save).stages[1]!.stars).toEqual([false, false, false]);

    const loss = finishRun(first.save, result(first.save, 4, { hp: 85 }));
    expect(loss.rewards.stars.map(s => s.have)).toEqual([true, false, true]);
    expect(starCoins(loss)).toBe(0);
    const last = finishRun(loss.save, result(loss.save, 15, { won: true, cards: plan, hp: 42 }));
    expect(last.rewards.stars.map(s => s.fresh)).toEqual([false, true, false]);
    expect(last.save.stars).toEqual({ 1: [0, 1, 2] });
    expect(starCoins(last)).toBe(ECONOMY.star);
    expect(last.rewards.crates).toContainEqual({ crate: 'prime', why: 'All stars on stage 1' });
    expect(last.save.crates.prime).toBe(2);
    const repeat = finishRun(last.save, result(last.save, 15, { won: true, hp: 85 }));
    expect(repeat.rewards.stars.every(s => s.have && !s.fresh)).toBe(true);
    expect(starCoins(repeat)).toBe(0);
    expect(repeat.save.crates.prime).toBe(2);
  });

  it('can earn all three together, pays more on later stages and skips Endless', () => {
    const s = clean({ ...newSave(), stagesWon: [1] })!;
    const win = result(s, 15, { config: runConfig(s, { ...options, stage: 2 }), won: true, cards: plan, hp: 85 });
    const out = finishRun(s, win);
    expect(out.save.stars).toEqual({ 1: [0], 2: [0, 1, 2] });
    expect(starCoins(out)).toBe(STAR_GOALS.length * starPay(2));
    expect(starPay(2)).toBeGreaterThan(starPay(1));
    expect(out.rewards.coins).toBe(out.save.coins - s.coins);
    expect(out.save.crates.prime).toBe(2);
    const endless = finishRun(s, { ...win, config: { ...win.config, endless: true } });
    expect(endless.rewards.stars).toEqual([]);
    expect(endless.save.stars).toEqual(s.stars);
    expect(starCoins(endless)).toBe(0);
    expect(endless.save.crates.prime).toBe(0);
  });

  it('restores wins from an older save without paying them and repairs invalid goals', () => {
    const old = { ...newSave(), stagesWon: [1, 2], stars: undefined };
    const s = clean(JSON.parse(JSON.stringify(old)))!;
    expect(s.stars).toEqual({ 1: [0], 2: [0] });
    const replay = finishRun(s, result(s, 15, { won: true, hp: 42 }));
    expect(starCoins(replay)).toBe(0);
    expect(replay.rewards.stars[0]).toMatchObject({ have: true, fresh: false });
    expect(clean({ ...old, stars: { 1: [2, -1, 3, '1', 1.5, 2], 2: null, 3: [1], 999: [0] } })!.stars)
      .toEqual({ 1: [0, 2], 2: [0] });
    expect(clean({ ...old, stars: false })!.stars).toEqual(s.stars);
  });
});

describe('slot abilities', () => {
  it.each(SLOT_DEFS)('charges the shown price and equips each $name ability at its level', ({ slot, marks }) => {
    // With the whole campaign won every level is open.
    const start = rich({ stagesWon: STAGES.map(d => d.id) }), trophies = STAGES.map(d => d.trophy.effect);
    let s = start, spent = 0, lastGain = 0;
    const action = { kind: 'level-slot', slot } as const;
    for (let to = 2; to <= SLOT_MAX; to++) {
      const before = infoFor(s);
      expect(before.slots[slot].cost).toBe(slotCost(to));
      spent += slotCost(to);
      s = act(s, action);
      const after = infoFor(s);
      expect(after.power).toBe(before.powerAfter(action));
      const gain = after.power - before.power;
      if (marks.some(m => m.level === to)) expect(gain).toBeGreaterThan(lastGain);
      lastGain = gain;
      expect(runConfig(s, options).effects.filter(e => !trophies.includes(e)).slice(1)).toEqual(marks.filter(m => m.level <= to).map(m => m.effect));
    }
    expect(s.coins).toBe(start.coins - spent);
    expect(infoFor(s).slots[slot].cost).toBeNull();
    const reset = act(s, { kind: 'refund', what: { slot } });
    expect(reset.coins).toBe(start.coins);
    expect(runConfig(reset, options).effects).toEqual(runConfig(start, options).effects);
  });
  it('raises as far as the coins and the campaign go, for the same price as one by one', () => {
    const slot = SLOT_DEFS[0]!.slot, poor = rich({ coins: 100, stagesWon: [1, 2, 3] });
    let one = poor;
    while (apply(one, { kind: 'level-slot', slot })) one = act(one, { kind: 'level-slot', slot });
    const { levels, cost } = infoFor(poor).slots[slot].most, far = act(poor, { kind: 'level-slot', slot, most: true });
    expect(levels).toBeGreaterThan(1);
    expect(far.levels[slot]).toBe(1 + levels);
    expect(far.coins).toBe(100 - cost);
    expect(far).toEqual(one);
    expect(apply(far, { kind: 'level-slot', slot, most: true })).toBeNull();
    const open = act(rich({ coins: 1e6 }), { kind: 'level-slot', slot, most: true });
    expect(open.levels[slot]).toBe(infoFor(open).limits.level);
  });
  it('upgrades all places evenly, the lowest first, and pays what it shows', () => {
    const s = rich({ coins: 200, stagesWon: [1, 2, 3], levels: { ...newSave().levels, gun: 6 } }), { raise } = infoFor(s);
    const out = act(s, { kind: 'level-all' }), rest = SLOTS.filter(k => k !== 'gun').map(k => out.levels[k]);
    expect(out.levels).toEqual(raise.to);
    expect(out.coins).toBe(200 - raise.cost);
    expect(out.levels.gun).toBe(6);
    expect(Math.max(...rest) - Math.min(...rest)).toBeLessThanOrEqual(1);
    expect(apply(out, { kind: 'level-all' })).toBeNull();
    const full = act(rich({ coins: 1e6 }), { kind: 'level-all' });
    expect(new Set(Object.values(full.levels))).toEqual(new Set([infoFor(full).limits.level]));
  });
  it('opens more levels with every stage won', () => {
    const slot = SLOT_DEFS[0]!.slot;
    let s = rich();
    while (infoFor(s).slots[slot].cost !== null) s = act(s, { kind: 'level-slot', slot });
    expect(s.levels[slot]).toBe(infoFor(s).limits.level);
    expect(apply(s, { kind: 'level-slot', slot })).toBeNull();
    expect(infoFor({ ...s, stagesWon: [1] }).slots[slot].cost).toBe(slotCost(s.levels[slot] + 1));
  });
});

it('pays the boss weapon at the starting tier after changing guns', () => {
  const s = rich({ stagesWon: [2, 3, 4], bag: { 'juno-0:3': 1, 'juno-0:1': 1 }, worn: { ...newSave().worn, gun: 'juno-0:3' } });
  const win = result(s, 15, { won: true });
  const changed = act(s, { kind: 'wear', slot: 'gun', item: 'juno-0:1' });
  expect(finishRun(changed, win).rewards.items.at(-1)).toBe('hive-0:3');
});

it('keeps short zero-kill runs on base pay', () => {
  const s = newSave(), out = finishRun(s, result(s, 2, { kills: 0, blocked: 3, coins: 60 }));
  expect(out.rewards.coins).toBe(ECONOMY.base);
  expect(out.save).toMatchObject({ coins: ECONOMY.base, losses: {}, bag: {}, crates: s.crates });
});

it('gives the opening rank once and a choice after the first run', () => {
  const s = newSave();
  expect(runConfig(s, options).start).toEqual(['rank-popgun']);
  const first = finishRun(s, result(s, 3)).save;
  expect(runConfig(first, options).start).toEqual([]);
  expect(act(first, { kind: 'first-gun', gun: 'rook-0' }).worn.gun).toBe('rook-0:1');
  const win = finishRun(s, result(s, 15, { won: true })).save;
  expect(act(win, { kind: 'first-gun', gun: 'rook-0' }).worn.gun).toBe('rook-0:2');
});

it('credits survival without kills on an uncleared campaign stage only', () => {
  const s = newSave(), r = result(s, 3, { kills: 0 });
  const first = finishRun(s, r);
  expect(first.save.losses[1]).toBe(1);
  expect(first.rewards.coins).toBeGreaterThan(ECONOMY.base);
  expect(first.save.bestWave[1]).toBe(3);
  expect(first.rewards.items).toEqual([]);
  expect(finishRun(first.save, r).rewards.crates).toEqual([]);
  expect(finishRun({ ...s, stagesWon: [1] }, r).rewards.coins).toBe(ECONOMY.base);
  expect(finishRun(s, { ...r, config: { ...r.config, endless: true } }).save.losses).toEqual({});
});

it('raises a starter at the three grade gates and never duplicates the reward on replay', () => {
  let s = act(rich(), { kind: 'first-gun', gun: 'rook-0' });
  for (let stage = 1; stage <= 6; stage++) {
    const r = result(s, 15, { won: true, config: runConfig(s, { ...options, stage }) });
    const next = finishRun(s, r);
    const tier = stage < 3 ? 2 : stage < 6 ? 3 : 4;
    expect(next.save.worn.gun).toBe(`rook-0:${tier}`);
    expect(next.save.bag['rook-0:1']).toBeGreaterThan(0);
    expect(clean(next.save)).toEqual(next.save);
    expect(finishRun(next.save, r).rewards.items.length).toBeLessThanOrEqual(next.rewards.items.length);
    s = next.save;
  }
});

it('shortens repeat losses after the opening without raising the damage ceiling', () => {
  expect(lessonOf(2, 11)).toBe(lessonOf(2));
  expect(lessonOf(5, 10)).toBe(lessonOf(5));
  expect(lessonOf(5, 11)).toBe(lessonOf(8));
  expect(lessonOf(11, 50)).toBe(lessonOf(LESSON.most));
  expect(lessonOf(50, 50)).toBe(lessonOf(LESSON.most));
});

it('keeps lifetime weapon and colour damage through reload', () => {
  const counts = { 'damage:popgun': 3e9, 'damage:red': Number.MAX_SAFE_INTEGER };
  expect(clean({ ...newSave(), counts })!.counts).toEqual(counts);
});

it('refuses a victory from before another tab reset even after syncing', () => {
  const box = memory(), one = createMeta(box), two = createMeta(box);
  const win = result(one.save, 15, { won: true, config: one.runConfig(options) });
  const backup = two.exportText();
  two.act({ kind: 'reset' });
  expect(two.importText(backup)).toBe(true);
  one.act({ kind: 'seen', id: 'sync' });
  expect(one.finish(win, 17)).toBeNull();
  expect(loadSave(box)).toMatchObject({ runs: 0, coins: 0, stagesWon: [] });
  const fresh = createMeta(box);
  expect(fresh.finish({ ...win, config: fresh.runConfig(options) }, 17)).not.toBeNull();
});

describe('a career', () => {
  it('accounts for every coin, rotating missions and one-time crates, with separate Endless records', () => {
    const s = clean(rich())!, original = pack(s);
    const win = result(s, 15, { won: true, coins: 81, elites: 3, kills: 260, bosses: ['rivetmaw'] });
    const out = finishRun(s, win);
    expect(pack(s)).toBe(original);
    expect(out.rewards.items).toHaveLength(Math.floor(15 / LOOT.wavesPerPiece) + Math.min(win.elites, LOOT.fromElites) + 2);
    expect(out.rewards.items.at(-1)).toBe('hive-0:1');
    expect(out.rewards.parts.reduce((n, p) => n + p.amount, 0)).toBe(out.rewards.coins);
    expect(out.save.coins - s.coins).toBe(out.rewards.coins);
    expect(out.rewards.parts).toContainEqual({ label: 'Found in battle', amount: 81 });
    expect(out.rewards.crates.map(c => c.crate)).toEqual(MILESTONES.map(c => c.crate));
    expect(out.rewards.unlocks.map(u => u.kind)).toEqual(expect.arrayContaining(['stage', 'feature', 'achievement', 'order']));
    expect(out.save.ordersDone).toBe(2);
    expect(new Set(out.save.orders.map(o => o.id)).size).toBe(3);
    const repeat = finishRun(out.save, result(out.save, 5));
    expect(repeat.save.ordersDone).toBe(3);
    expect(repeat.rewards.crates).toEqual([{ crate: 'salvage', why: 'Missions' }]);
    const endless = finishRun(newSave(), result(s, 19, { config: { ...win.config, endless: true } }));
    expect(endless.rewards.crates).toEqual([{ crate: 'salvage', why: 'Endless wave 10' }, { crate: 'salvage', why: 'Endless wave 20' }]);
    expect(endless.save.bestEndless).toBe(20);
    expect(endless.save.bestWave).toEqual({});
    expect(endless.save.achievements).toContain('endless-20');
  });

  it('replaces just the completed mission and keeps the others in progress', () => {
    const s = clean(rich())!;
    const { save } = finishRun(s, result(s, 5, { kills: 4, elites: 3 }));
    expect(save.ordersDone).toBe(1);
    expect(save.orders).toHaveLength(3);
    expect(save.orders.map(o => o.id)).not.toContain('elites-3');
    expect(save.orders).toContainEqual({ id: 'kills-150', progress: 4 });
    expect(save.orders).toContainEqual({ id: 'waves-20', progress: 5 });
  });

  it('unlocks Ascension one level at a time and keeps it out of Endless', () => {
    expect(apply(rich(), { kind: 'ascension', level: 1 })).toBeNull();
    const ten = STAGES.slice(0, 10).map(d => d.id), all = STAGES.map(d => d.id);
    expect(apply(rich({ stagesWon: ten }), { kind: 'ascension', level: 1 })).toBeNull();
    // Cleared while the campaign still had ten stages.
    expect(infoFor(clean({ ...newSave(), stagesWon: ten, ascensionBest: 2, ascension: 3 })!).features.ascension).toBe(true);
    // Cleared while it had thirty: such a save has no mark, and gets one that stays.
    const thirty = STAGES.slice(0, 30).map(d => d.id), old = { ...newSave(), stagesWon: thirty, ascension: 1, ascensionKept: undefined };
    const kept = clean(JSON.parse(JSON.stringify(old)))!;
    expect(kept).toMatchObject({ ascensionKept: true, ascension: 1 });
    expect(infoFor(clean(JSON.parse(JSON.stringify(kept)))!).features.ascension).toBe(true);
    // Whoever gets there now goes on to stage 50 first.
    const now = clean(JSON.parse(JSON.stringify({ ...newSave(), stagesWon: thirty, ascension: 1 })))!;
    expect(now).toMatchObject({ ascensionKept: false, ascension: 0 });
    expect(infoFor(now).features.ascension).toBe(false);
    expect(apply(now, { kind: 'ascension', level: 1 })).toBeNull();
    const s = act(rich({ stagesWon: all }), { kind: 'ascension', level: 1 });
    expect(apply(s, { kind: 'ascension', level: 2 })).toBeNull();
    const config = runConfig(s, { ...options, stage: 50 });
    expect(config.ascension).toBe(1);
    expect(runConfig(s, { ...options, endless: true }).ascension).toBe(0);
    // Endless starts where the player is, whatever stage was picked before.
    expect(runConfig({ ...s, stagesWon: [1, 2, 3] }, { ...options, stage: 1, endless: true }).stage).toBe(3);
    const out = finishRun({ ...s, tourWins: all.filter(n => n % 5 === 0 && n < 50) }, result(s, 15, { config, won: true }));
    expect(out.save.achievements).toContain('ascension-1');
    expect(act(out.save, { kind: 'ascension', level: 2 }).ascension).toBe(2);
  });

  it('learns from every lost try on a stage, and forgets it with the win', () => {
    const share = (e: CardEffect): number => e.kind === 'all' ? e.effects.reduce((sum, x) => sum + share(x), 0) : e.kind === 'stat' && e.stat === 'damage' ? e.amount : 0;
    const damage = (s: Save, stage = 2) => runConfig(s, { ...options, stage }).effects.reduce((sum, e) => sum + share(e), 1);
    const start = rich({ stagesWon: [1] }), lose = (s: Save, waves = 6) => finishRun(s, { ...result(s, waves, { won: false }), config: runConfig(s, { ...options, stage: 2 }) }).save;
    expect(lose(start, LESSON.fromWave - 1).losses).toEqual({});
    const twice = lose(lose(start));
    expect(twice.losses).toEqual({ 2: 2 });
    expect(damage(twice)).toBeCloseTo(damage(start) * (1 + lessonOf(2)) + 0.5);
    // Each try helps more than the one before.
    for (let n = 1; n < LESSON.most; n++) expect(lessonOf(n + 1) - lessonOf(n)).toBeGreaterThan(lessonOf(n) - lessonOf(n - 1));
    expect(damage(twice, 1)).toBeCloseTo(damage(start, 1));
    expect(damage({ ...start, losses: { 5: 4 } }, 5)).toBeCloseTo(damage(start, 5) * (1 + lessonOf(4)) + 1.5);
    expect(damage({ ...start, losses: { 2: 500 } })).toBeCloseTo(damage(start) * (1 + lessonOf(LESSON.most)) + 1);
    expect(clean(JSON.parse(JSON.stringify(twice)))!.losses).toEqual({ 2: 2 });
    expect(finishRun(twice, { ...result(twice, 15, { won: true }), config: runConfig(twice, { ...options, stage: 2 }) }).save.losses).toEqual({});
  });
  it('pays a trophy with a first win, and starts runs in the chosen colour after a chapter', () => {
    const start = newSave(), first = finishRun(start, result(start, 15, { won: true }));
    expect(first.rewards.unlocks).toContainEqual({ kind: 'trophy', id: '1', title: 'Boss trophy', text: `${STAGES[0]!.trophy.text}, for good` });
    expect(runConfig(first.save, options).effects).toContainEqual(STAGES[0]!.trophy.effect);
    expect(runConfig(start, options).effects).not.toContainEqual(STAGES[0]!.trophy.effect);
    expect(apply(first.save, { kind: 'colour', family: 'ice' })).toBeNull();
    const ten = act(rich({ stagesWon: STAGES.slice(0, 10).map(d => d.id) }), { kind: 'colour', family: 'ice' });
    expect(runConfig(ten, options).start).toEqual(['ice-rounds']);
    expect(runConfig({ ...ten, stagesWon: STAGES.slice(0, 20).map(d => d.id) }, options).start).toEqual(['ice-rounds', 'power-freeze']);
    expect(clean(JSON.parse(JSON.stringify(ten)))!.colour).toBe('ice');
    expect(clean({ ...ten, colour: 'pink' })!.colour).toBeNull();
    expect(clean({ ...ten, stagesWon: [1] })!.colour).toBeNull();
  });

  it('gives the Prime chest of a big stage at every tenth win, not at the end of each world', () => {
    const paid = STAGES.filter(({ id }) => {
      const s = rich({ stagesWon: STAGES.slice(0, id - 1).map(d => d.id) });
      return finishRun(s, { ...result(s, 15, { won: true }), config: runConfig(s, { ...options, stage: id }) }).rewards.crates.some(c => c.crate === 'prime' && c.why === `Stage ${id} won`);
    }).map(d => d.id);
    expect(paid).toEqual([10, 20, 30, 40, 50]);
  });

  it('starts patrol on demand, caps it and restarts after a reversed clock', () => {
    const claim = (now: number) => ({ kind: 'claim-patrol', now }) as const;
    expect(apply(newSave(), claim(1000))).toBeNull();
    const won = rich({ stagesWon: [1, 2] }), hour = 3600000;
    const s = act(won, claim(hour)), { perHour, perStage, hours } = ECONOMY.patrol;
    expect(s.coins).toBe(won.coins);
    const rate = perHour + perStage * 2;
    expect(infoFor(s).patrol(hour * 100)).toEqual({ full: true, coins: rate * hours, perHour: rate, battles: 0 });
    const earlier = act(s, claim(1000));
    expect(earlier.coins).toBe(s.coins);
    // A clock that was turned back pays again only after real battles.
    expect(apply(earlier, claim(hour + 1000))).toBeNull();
    const played = { ...earlier, runs: earlier.runs + ECONOMY.patrol.turnedBack };
    expect(act(played, claim(hour + 1000)).coins).toBe(s.coins + rate);
  });

  it('never pays a patrol twice for one battle, however far the clock is moved', () => {
    const claim = (now: number) => ({ kind: 'claim-patrol', now }) as const, hour = 3600000;
    let s = act(act(rich({ stagesWon: [1, 2] }), claim(hour)), claim(hour * 20));
    const { coins } = s;
    for (let day = 2; day < 40; day++) {
      expect(apply(s, claim(hour * 24 * day))).toBeNull();
      expect(infoFor(s).patrol(hour * 24 * day)).toMatchObject({ full: false });
      expect(infoFor(s).patrol(hour * 24 * day).battles).toBeGreaterThan(0);
      s = apply(s, claim(hour)) ?? s;
    }
    expect(s.coins).toBe(coins);
    expect(clean(s)!.patrolRuns).toBe(s.patrolRuns);
  });
});

describe('storage', () => {
  const speed = { kind: 'settings', settings: { speed: 4 } } as const;
  const asSave = (o: object) => o as Save;

  it('keeps the camera steady on fresh and upgraded saves at ×4', () => {
    const box = memory(), m = createMeta(box);
    expect(m.save.settings.shake).toBe(false);
    m.act({ kind: 'settings', settings: { speed: 4, shake: true, vibration: true, steady: false, flashes: true } });
    expect(createMeta(box).save.settings).toMatchObject({ speed: 4, shake: false, steady: true, vibration: false, flashes: true });
  });

  it('migrates settings once from the higher legacy revision and never touches the old copies', () => {
    const box = memory();
    const legacy = asSave({ version: 1, revision: 9, runs: 87, scrap: 80, settings: { autoFocus: true, speed: 2, shake: true } });
    const original = pack(legacy);
    box.data.set('prismwatch.save.a', original);
    box.data.set('prismwatch.save.b', pack(asSave({ ...legacy, revision: 8, settings: {} })));
    const m = createMeta(box);
    expect(m.save).toMatchObject({ guns: [], coins: 0, runs: 0, settings: { speed: 2, shake: false } });
    expect(m.importText(toText(legacy))).toBe(false);
    m.act(speed);
    expect(box.data.get('prismwatch.save.a')).toBe(original);
    expect(createMeta(box).save.settings.speed).toBe(4);
  });

  it('takes over the save of the version before the weapons, and an older tab cannot undo it', () => {
    const box = memory(), base = Object.fromEntries(Object.entries(rich({ revision: 70, coins: 321, stagesWon: [1, 2] })).filter(([k]) => k !== 'guns' && k !== 'paid')),
      before = { ...base, version: 4, way: 'laser', robot: 0, build: null, worn: { gun: 'juno-gun:2' }, bag: { 'juno-gun:2': 1 } }, old = pack(before as unknown as Save);
    box.data.set('prismwatch.v2.a', old);
    const m = createMeta(box);
    expect(m.save).toMatchObject({ coins: 321, guns: ['juno-0', 'hive-0', 'nix-0'], worn: { gun: 'juno-0:2' } });
    m.finish(result(m.save, 5), 9);
    expect(box.data.get('prismwatch.v2.a')).toBe(old);
    box.data.set('prismwatch.v2.b', pack({ ...before, revision: 99, coins: 0 } as unknown as Save));
    expect(createMeta(box).save).toEqual(m.save);
  });

  it('takes over everything of a version 5 save, and an open tab of that version cannot shorten the new one', () => {
    const v5 = {
      version: 5, revision: 912, coins: 48210, runs: 240, stagesWon: Array.from({ length: 30 }, (_, i) => i + 1), stars: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i + 1, i % 2 ? [0, 2] : [0, 1, 2]])),
      bestWave: Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i + 1, 15])), losses: {}, scars: {}, bossLeft: {}, bestEndless: 41, turrets: { 'cold-lamp': 9 }, pads: ['cold-lamp', null, null, null],
      levels: { gun: 60, helmet: 41, armour: 38, glove: 35, core: 33, pack: 44 },
      worn: { gun: 'hive-2:7', helmet: 'isla-helmet:7', armour: 'rook-armour:6', glove: 'juno-glove:5', core: 'bram-core:7', pack: 'nix-pack:4' },
      bag: Object.fromEntries(OLD_SETS.flatMap((set, i) => ['0', '1', '2', 'helmet', 'armour', 'glove', 'core', 'pack'].flatMap(slot => ITEM_TIERS.slice(slot === '2' ? SPECIAL_FROM - 1 : 0, 7).map(tier => [`${set}-${slot}:${tier}`, 1 + (i + tier) % 3])))),
      form: 7, guns: ['hive-0', 'hive-2', 'rook-0', 'rook-1', 'rook-2', 'juno-0', 'juno-1', 'juno-2', 'nix-0', 'nix-1', 'nix-2', 'hive-1', 'isla-0', 'isla-1', 'isla-2', 'bram-0', 'bram-1', 'bram-2'],
      heroes: { rook: 4, hive: 5, isla: 2 }, partner: 'hive', goal: 'isla', crates: { salvage: 7, prime: 5 }, opened: 610, sinceEpic: 6, milestones: ['1:3', '30:15'], patrolSince: 1790000000000,
      orders: ORDERS.slice(0, 3).map(o => ({ id: o.id, progress: 0 })), ordersDone: 88, achievements: ['slotMax-5'], counts: { kills: 91234, bosses: 77 }, colour: 'fire', ascension: 3, ascensionBest: 4,
      paid: [11, 12, 13], seen: ['feature-crates', 'feature-ascension'], settings: { ...newSave().settings, speed: 4, music: 0 },
    };
    const box = memory(), text = pack(asSave(v5));
    box.data.set('prismwatch.v5.b', text);
    const m = createMeta(box), same = { ...v5, version: 6, revision: 1, bestEndless: 29, endlessPace: 25 };
    expect(m.save).toEqual({ ...m.save, ...same });
    expect(m.save.ascensionKept).toBe(true);
    expect([m.info.features.ascension, m.save.sinceLegend, m.save.sinceMyth]).toEqual([true, 0, 0]);
    // The text he may have copied out of the older game works too.
    expect(createMeta(memory()).importText(toText(asSave(v5)))).toBe(true);
    // Something only this version knows, then the older tab writes again with a much higher number.
    const found = { ...m.save, revision: 2, bag: { ...m.save.bag, 'cosmo-0:9': 1 }, sinceMyth: 40 } as Save;
    box.data.set('prismwatch.v6.a', pack(found));
    expect(box.data.get('prismwatch.v5.b')).toBe(text);
    box.data.set('prismwatch.v5.a', pack(asSave({ ...v5, revision: 5000, coins: 1 })));
    m.act({ kind: 'seen', id: 'x' });
    for (const s of [m.save, loadSave(box), createMeta(box).save]) {
      expect(s).toMatchObject({ sinceMyth: 40, bag: { 'cosmo-0:9': 1, 'hive-2:7': 2 } });
      expect(s.coins).toBeGreaterThanOrEqual(48210);
    }
  });

  it('falls back to the previous valid copy and rejects damaged, partial or foreign text', () => {
    const box = memory(), m = createMeta(box);
    m.act({ kind: 'seen', id: '⚙ é' });
    m.act(speed);
    box.data.set('prismwatch.v6.a', box.data.get('prismwatch.v6.a')!.slice(0, -2));
    expect(loadSave(box)).toMatchObject({ revision: 1, seen: ['⚙ é'] });
    const other = createMeta(memory());
    expect(other.importText(m.exportText())).toBe(true);
    expect(other.save).toEqual({ ...m.save, revision: 1 });
    const before = other.save;
    for (const text of ['', 'unknown', m.exportText().slice(3), toText(asSave({ version: 2 })),
      toText(asSave({ ...m.save, version: 7 })), toText(asSave({ ...m.save, levels: {} }))]) {
      expect(other.importText(text)).toBe(false);
      expect(other.save).toBe(before);
    }
    expect(other.importText(toText({ ...m.save, revision: Number.MAX_SAFE_INTEGER }))).toBe(true);
    expect(other.save.revision).toBe(2);
  });

  it('replays unsaved edits over a newer tab, even after a failed read', () => {
    const box = memory(), stuck = createMeta(box), other = createMeta(box);
    box.full = true;
    stuck.act(speed);
    expect(stuck.saved).toBe(false);
    box.full = false;
    const rewards = other.finish(result(other.save, 7));
    box.broken = true;
    stuck.act({ kind: 'settings', settings: { shake: false } });
    expect(stuck.saved).toBe(false);
    box.broken = false;
    expect(stuck.openCrate('salvage')).toHaveLength(2);
    expect(stuck.saved).toBe(true);
    expect(loadSave(box)).toMatchObject({
      runs: 1, opened: 1, crates: { salvage: 1 }, settings: { speed: 4, shake: false },
      coins: rewards.coins, revision: 2,
    });
  });
});

describe('a run that is open in two tabs', () => {
  it('is paid to whichever finishes first, also after a restart', () => {
    const box = memory(), one = createMeta(box), two = createMeta(box);
    expect(one.finish(result(one.save, 7), 42)).not.toBeNull();
    const { coins, runs } = one.save;
    expect(two.finish(result(two.save, 9), 42)).toBeNull();
    expect(createMeta(box).finish(result(two.save, 9), 42)).toBeNull();
    expect(two.save).toMatchObject({ coins, runs });
    expect(two.finish(result(two.save, 9), 43)).not.toBeNull();
    expect(two.save.paid).toEqual([43, 42]);
  });
});

describe('the wall', () => {
  it('buys on the first open pad, moves, swaps, stores and refunds only the levels', () => {
    const a = 'missile-rack', b = 'chatter-gun', c = 'cold-lamp';
    const buy = { kind: 'buy-turret', turret: a } as const;
    expect(apply(rich(), buy)).toBeNull();
    expect(apply(rich({ stagesWon: [1, 2], coins: 59 }), buy)).toBeNull();
    let s = act(rich({ stagesWon: [1, 2] }), buy);
    expect(s.pads).toEqual([a, null, null, null]);
    expect(apply(s, buy)).toBeNull();
    expect(apply(s, { kind: 'place', pad: 0, turret: b })).toBeNull();
    expect(apply(s, { kind: 'place', pad: 2, turret: a })).toBeNull();
    s = act(s, { kind: 'buy-turret', turret: b });
    expect(s.pads).toEqual([a, b, null, null]);
    s = act(s, { kind: 'place', pad: 1, turret: null });
    s = act(s, { kind: 'buy-turret', turret: c });
    expect(s.pads).toEqual([a, c, null, null]);
    s = act(s, { kind: 'place', pad: 0, turret: c });
    expect(s.pads).toEqual([c, a, null, null]);
    s = act(s, { kind: 'place', pad: 0, turret: null });
    s = act(s, { kind: 'place', pad: 0, turret: b });
    const coins = s.coins;
    s = level(s, 2, { kind: 'level-turret', turret: a });
    expect(s.coins).toBe(coins - turretCost(2) - turretCost(3));
    expect(runConfig(s, options).turrets).toEqual([{ turret: b, level: 1, pad: 0 }, { turret: a, level: 3, pad: 1 }]);
    const closed = clean({ ...s, stagesWon: [] })!;
    expect(infoFor(closed).pads[1]).toEqual({ turret: a, opensAt: 1 });
    expect(runConfig(closed, options).turrets).toEqual([{ turret: b, level: 1, pad: 0 }]);
    s = act(s, { kind: 'refund', what: { turret: a } });
    expect(s.coins).toBe(coins);
    expect(s.turrets[a]).toBe(1);
    expect(apply(s, { kind: 'refund', what: { turret: a } })).toBeNull();
  });

});

it('says when all progress was replaced, and only then', () => {
  const m = createMeta(memory());
  let replaced = 0;
  m.onReplaced = () => { replaced++; };
  m.act({ kind: 'seen', id: 'x' });
  expect(m.importText('nonsense')).toBe(false);
  expect(replaced).toBe(0);
  expect(m.importText(m.exportText())).toBe(true);
  m.act({ kind: 'reset' });
  expect(replaced).toBe(2);
});

describe('save upgrades', () => {
  const parts = { barrel: { gear: 'thumper:2', level: 9 }, loader: { gear: 'pet-drone:3', level: 11 },
    plating: { gear: 'bank-door:1', level: 12 }, generator: { gear: 'kill-switch:4', level: 13 },
    optics: { gear: 'welding-mask:5', level: 14 }, toolkit: { gear: 'lucky-wrench:2', level: 15 } };
  const old = { version: 3, revision: 4, coins: 10, runs: 3, parts, gear: {
    'long-barrel:2': 2, 'thumper:2': 1, 'boss-cracker:2': 3, 'pet-drone:3': 1, 'bank-door:1': 2,
    'kill-switch:4': 1, 'welding-mask:5': 1, 'lucky-wrench:2': 3,
  }, weapons: { 'lance-laser': { level: 4 }, 'rail-driver': { level: 2 } }, achievements: ['partMax-5'],
  turrets: { 'cold-lamp': 4 }, pads: ['cold-lamp'], orders: [{ id: 'kills-150', progress: 10 }] };

  it.each([['missile', 'rook', 'hive'], ['laser', 'juno', 'isla'], ['blade', 'nix', 'bram']] as const)(
    'keeps both branches and every tier boundary of %s', (path, first, second) => {
      for (const [level, tier] of [[6, 2], [8, 2], [9, 3], [10, 3], [11, 3], [12, 4], [15, 4], [16, 5], [19, 5], [20, 6]] as const) {
        for (const fork of [0, 1]) {
          const set = fork && level >= 11 ? second : first;
          const s = clean({ ...old, path, paths: { [path]: level }, forks: { [path]: [fork] } })!;
          expect(s).toMatchObject({ version: 6, revision: 4, coins: 120, form: tier, achievements: ['slotMax-5'],
            levels: { gun: 9, pack: 11, armour: 12, core: 13, helmet: 14, glove: 15 },
            worn: { gun: `${set}-0:${tier}`, pack: level >= 8 ? `${set}-pack:${tier - 1}` : 'hive-pack:3',
              armour: 'rook-armour:1', core: 'isla-core:4', helmet: 'bram-helmet:5', glove: 'juno-glove:2' } });
          expect(s.bag[`${set}-0:2`]).toBe(tier === 2 ? 7 : 6);
          expect(s.bag[`${set}-pack:3`] ?? 0).toBe(Number(tier === 4) + Number(set === 'hive'));
          expect(s.orders).toContainEqual({ id: 'kills-150', progress: 10 });
          expect(s.turrets['cold-lamp']).toBe(4);
          expect(clean(s)).toEqual(s);
        }
      }
    });

  it('looks past a damaged old save for an older one that is whole', () => {
    const box = memory(), v2 = { ...old, version: 2, coins: 345 };
    box.setItem('prismwatch.v3.b', 'damaged');
    box.setItem('prismwatch.v2.a', pack(v2 as unknown as Save));
    expect(loadSave(box).coins).toBeGreaterThanOrEqual(345);
  });

  it('keeps inactive paths as weapons of the active one and refunds shared weapons just once', () => {
    const s = clean({ ...old, paths: { missile: 8, laser: 20, blade: 16 }, path: 'laser', forks: { blade: [1] } })!;
    expect(s.bag).toMatchObject({ 'juno-0:2': 7, 'juno-0:6': 1, 'juno-pack:5': 1, 'juno-0:5': 1, 'bram-pack:4': 1 });
    expect(s.coins).toBe(120);
    expect(s.worn.gun).toBe('juno-0:6');
  });

  it('lets a player without a path choose, keeps what he owns, and upgrades an old Storm pilot through version 3', () => {
    const s = clean({ ...old, runs: 2 })!;
    expect(s).toMatchObject({ guns: ['rook-0'], worn: { gun: null } });
    expect(s.bag['hive-0:2'] ?? s.bag['rook-0:2']).toBe(6);
    const v2 = clean({ ...old, version: 2, paths: { storm: 1, missile: 10 }, robot: 'bram' })!;
    expect(v2.worn.gun).toBe('bram-0:4');
    expect(v2.bag['bram-0:4']).toBe(2);
    expect(clean(v2)).toEqual(v2);
  });

  it('repairs damaged inventories, partners, pads and settings without dropping valid progress', () => {
    const s = clean({ ...rich(), goal: 'ghost', levels: { core: 900, gun: -3 }, bag: { 'rook-core:2': 1.9, 'ghost-core:1': 9, 'juno-pack:1': -3 },
      worn: { core: 'rook-core:2', helmet: 'rook-core:2', gun: 'rook-0:3' }, heroes: { nix: 999, ghost: 1 }, partner: 'rook',
      settings: { sound: 999, effects: -1 }, stagesWon: [1, 1, 77], turrets: { 'cold-lamp': 100, 'chatter-gun': -3, ghost: 5 },
      pads: ['cold-lamp', 'ghost', 'cold-lamp', 'chatter-gun', 'extra'] })!;
    expect(s).toMatchObject({ coins: 100000, levels: { core: SLOT_MAX, gun: 1 }, worn: { core: 'rook-core:2', helmet: null, gun: null },
      goal: 'rook', partner: null, settings: { sound: 1, effects: 0.3 }, stagesWon: [1], pads: ['cold-lamp', null, null, null] });
    expect(s.bag).toEqual({ 'rook-core:2': 1 });
    expect(s.heroes).toEqual({ nix: 5 });
    expect(s.turrets).toEqual({ 'cold-lamp': TURRET_MAX });
    expect(clean(s)).toEqual(s);
  });
});

it('keeps inventory, prices, power previews and save round trips consistent over 3000 random turns', () => {
  const rng = new Rng(984), pick = <T>(values: readonly T[]) => values[rng.int(values.length)]!;
  let s = clean(rich({ stagesWon: [1, 2, 3], crates: { prime: 300, salvage: 200 } }))!;
  s = act(s, { kind: 'first-gun', gun: 'juno-0' });
  for (let i = 0; i < 3000; i++) {
    const info = infoFor(s), slot = pick(SLOTS), set = pick(SETS), turret = pick(TURRETS).id;
    const item = pick(info.bag)?.item ?? 'juno-0:1';
    const action = pick<MetaAction>([
      { kind: 'level-slot', slot }, { kind: 'buy-turret', turret }, { kind: 'level-turret', turret },
      { kind: 'level-slot', slot, most: true }, { kind: 'level-turret', turret, most: true }, { kind: 'level-all' },
      { kind: 'refund', what: { slot } }, { kind: 'refund', what: { turret } }, { kind: 'place', turret, pad: rng.int(4) },
      { kind: 'wear', item: rng.int(2) ? info.slots[slot].better : null, slot }, { kind: 'wear-best' },
      { kind: 'merge', item }, { kind: 'merge-all' }, { kind: 'buy-crate', crate: 'salvage' },
      { kind: 'goal', set }, { kind: 'wear', slot: 'gun', item: pick(info.guns).best }, { kind: 'fuse', set, tier: pick(ITEM_TIERS) }, { kind: 'build-hero', set }, { kind: 'partner', set },
    ]);
    if (i % 10 === 0) s = finishRun(s, result(s, rng.int(15), { config: runConfig(s, { ...options, seed: i }) })).save;
    else if (i % 4 === 0) s = openCrate(s, pick(['salvage', 'prime'] as const))?.save ?? s;
    else {
      const out = apply(s, action);
      expect(info.powerAfter(action)).toBe(out && power(out));
      if (action.kind === 'merge-all') expect((out?.counts.merges ?? s.counts.merges ?? 0) - (s.counts.merges ?? 0)).toBe(info.merges);
      const better = action.kind === 'wear' && action.slot !== 'gun' && action.item !== null || action.kind === 'wear-best' && SLOTS.some(k => info.slots[k].better);
      if (out && (better || ['level-slot', 'level-all', 'level-turret', 'buy-turret', 'buy-crate', 'build-hero', 'merge', 'merge-all'].includes(action.kind)))
      {
        // Between two equal pieces the goal wins, and that is worth no Power. One of them alone can cost a bonus that all of them bring back.
        const swap = (action.kind === 'wear' || action.kind === 'wear-best') && !SLOTS.some(k => tierOf(out.worn[k]) > tierOf(s.worn[k]));
        if (swap) expect(action.kind === 'wear' || power(out) >= info.power, JSON.stringify(action)).toBe(true);
        else expect(power(out), JSON.stringify(action)).toBeGreaterThan(info.power);
      }
      s = out ?? s;
    }
    expect(s.coins).toBeGreaterThanOrEqual(0);
    expect(Object.values(s.bag).every(n => n > 0 && Number.isInteger(n))).toBe(true);
    expect(Object.values(s.worn).every(key => !key || s.bag[key])).toBe(true);
    expect(clean(s)).toEqual(s);
  }
}, 60000);

it('pays a chest even on a short first run, then offers the first weapon before upgrades', () => {
  const s = newSave(), first = finishRun(s, result(s, 1));
  expect(first.save.crates.salvage).toBe(1);
  const next = finishRun(first.save, result(first.save, 6));
  expect(next.rewards.items.some(k => /-([012]|pack):/.test(k))).toBe(false);
  for (let opened = 0; opened < 60; opened++) expect(openCrate({ ...first.save, opened }, 'salvage')!.drops.some(k => /-([012]|pack):/.test(k))).toBe(false);
  expect(next.rewards.next.text).toMatch(/Choose/);
  expect(infoFor(act(next.save, { kind: 'first-gun', gun: 'rook-0' })).next.text).toMatch(/Open/);
  const armed = act({ ...next.save, crates: s.crates }, { kind: 'first-gun', gun: 'rook-0' });
  expect(infoFor({ ...next.save, crates: s.crates }).next.text).toMatch(/Choose/);
  expect(infoFor(armed).next.text).toMatch(/Raise/);
  expect(infoFor({ ...armed, coins: 0 }).next.text).toMatch(/wave 7/);
});

it('hunts the stage set on half the drops, always from the boss, and never in Endless', () => {
  const s = act(rich({ stagesWon: [1, 26] }), { kind: 'first-gun', gun: 'nix-0' });
  const win = result(s, 15, { won: true, elites: 12 });
  const sample = (endless: boolean) => {
    const loose = Math.floor(15 / LOOT.wavesPerPiece / (endless ? ENDLESS_PAY.pieceInterval : 1)) + LOOT.fromElites;
    const counts = { all: 0, total: 0, rook: 0, juno: 0, d: 0 };
    for (let seed = 0; seed < 450; seed++) {
      const { rewards, save } = finishRun(s, { ...win, won: !endless, config: { ...win.config, seed, endless } });
      expect(save.worn.gun).toBe('nix-0:1');
      expect(rewards.items).toHaveLength(endless ? loose : loose + 1);
      if (!endless) expect(rewards.items.at(-1)).toMatch(/^(rook-(\w+)|nix-0):[23]$/);
      for (const key of rewards.items.slice(0, loose)) {
        if (key.endsWith(':1')) counts.d++;
        counts.all++;
        if (/-[012]:/.test(key)) continue;
        counts.total++;
        if (key.startsWith('rook-')) counts.rook++;
        if (key.startsWith('juno-')) counts.juno++;
      }
    }
    return counts;
  };
  const stage = sample(false), endless = sample(true);
  expect(stage.rook / stage.total).toBeCloseTo(0.5, 1);
  expect(stage.d / stage.all).toBeCloseTo(0.9, 1);
  expect(endless.d).toBe(0);
  expect(endless.rook / endless.total).toBeCloseTo(1 / 6, 1);
  expect(endless.juno / endless.total).toBeCloseTo(1 / 6, 1);
});

it('keeps progress and gives a blocked weapon mission one stable replacement across changes and reloads', () => {
  const start = act(rich({ bag: { 'juno-0:1': 1 }, guns: ['juno-0'] }), { kind: 'first-gun', gun: 'rook-0' });
  const s: Save = { ...start, ordersDone: 7, orders: [
    { id: 'rocket-damage', progress: 0 }, { id: 'kills-150', progress: 40 }, { id: 'waves-20', progress: 0 },
  ] };
  const change = (from: Save) => act(from, { kind: 'wear', slot: 'gun', item: 'juno-0:1' });
  const swapped = change(s);
  expect(swapped.orders).toHaveLength(3);
  expect(swapped.orders.map(o => o.id)).not.toContain('rocket-damage');
  expect(swapped.orders).toEqual(expect.arrayContaining(s.orders.slice(1)));
  let again = swapped;
  for (let i = 0; i < 4; i++) {
    const back = act(clean(again)!, { kind: 'wear', slot: 'gun', item: 'rook-0:1' });
    expect(back.orders).toEqual(swapped.orders);
    again = change(back);
    expect(again.orders).toEqual(swapped.orders);
    expect(again.ordersDone).toBe(s.ordersDone);
  }
  const begun = { id: 'rocket-damage', progress: 1 };
  expect(change({ ...s, orders: [begun, ...s.orders.slice(1)] }).orders).toContainEqual(begun);
});

it('suggests the next affordable step before a distant milestone and counts pieces still needed', () => {
  const start = act(rich({ milestones: ['2:3'], stagesWon: [1] }), { kind: 'first-gun', gun: 'rook-0' });
  const s = { ...start, bag: { ...start.bag, 'hive-core:3': 1, 'hive-armour:3': 1, 'hive-pack:1': 3 }, goal: 'hive' as const };
  expect(infoFor(s).next.text).toMatch(/Merge/);
  const merged = act(s, { kind: 'merge-all' });
  expect(infoFor(merged).next.text).toMatch(/Raise Weapon/);
  expect(infoFor({ ...merged, coins: 0 }).next).toEqual({ text: 'Hive: 2 of 6 pieces', have: 2, need: 6 });
  const better = { ...merged, bag: { ...merged.bag, 'rook-0:2': 1 } };
  expect(infoFor(better).next.text).toMatch(/Wear/);
  for (const save of [s, merged, better]) {
    expect(infoFor({ ...save, milestones: [] }).next).toEqual(infoFor(save).next);
  }
});

it('retains a damaged old save through storage and refunds weapon levels only once', () => {
  const box = memory();
  box.data.set('prismwatch.v2.b', pack({ version: 3, revision: 3, coins: 17, paths: { blade: 11 }, parts: { loader: null },
    weapons: { 'buzz-blade': { level: 3 } }, gear: { 'recycler:1': 2 }, settings: null, crates: false } as unknown as Save));
  const meta = createMeta(box);
  expect(meta.save).toMatchObject({ version: 6, coins: 67, worn: { gun: 'nix-0:3' }, bag: { 'nix-core:1': 2 } });
  meta.act({ kind: 'seen', id: 'saved' });
  expect(loadSave(box)).toEqual(meta.save);
});

describe('a boss that remembers', () => {
  const at = { ...options, stage: 2 }, start = rich({ stagesWon: [1] });
  const meet = (s: Save, bossLeft: number | null, extra: Partial<RunResult> = {}) =>
    finishRun(s, { ...result(s, 14, { bossLeft, ...extra }), config: runConfig(s, at) });

  it('keeps a part of the damage for the next try, up to a limit', () => {
    const one = meet(start, 0.6);
    expect(one.rewards.boss).toEqual({ left: 0.6, before: null, scar: 0.4 * SCAR.keeps });
    expect(one.rewards.newBest).toBe(true);
    expect(runConfig(one.save, at).bossScar).toBeCloseTo(0.4 * SCAR.keeps);
    expect(runConfig(one.save, options).bossScar).toBe(0);
    // Only new damage counts: what was already broken did not break again.
    const two = meet(one.save, 0.5);
    expect(two.rewards.boss!.before).toBe(0.6);
    expect(two.rewards.boss!.scar).toBeCloseTo(0.4 * SCAR.keeps + (0.5 - 0.4 * SCAR.keeps) * SCAR.keeps);
    let s = start;
    for (let i = 0; i < 30; i++) s = meet(s, 0.1).save;
    expect(s.scars[2]).toBe(SCAR.most);
  });

  it('is a new best only when less was left than ever', () => {
    const { save } = meet(meet(start, 0.6).save, 0.4);
    expect(meet(save, 0.5).rewards.newBest).toBe(false);
    expect(meet(save, 0.5).save.bossLeft).toEqual({ 2: 0.4 });
    expect(meet(save, 0.3).rewards.newBest).toBe(true);
    expect(meet(save, null).rewards.boss).toBeNull();
    expect(meet(save, null).save.scars).toEqual(save.scars);
  });

  it('forgets everything on a win, and leaves won stages and endless alone', () => {
    const { save } = meet(start, 0.3), won = meet(save, 0, { won: true, wavesCleared: 15, hp: 50 }).save;
    expect([won.scars, won.bossLeft]).toEqual([{}, {}]);
    expect(meet(won, 0.9).save.scars).toEqual({});
    expect(runConfig(save, { ...at, endless: true }).bossScar).toBe(0);
  });

  it('cleans a broken save', () => {
    const { save } = meet(start, 0.3), copy = (extra: object) => clean(JSON.parse(JSON.stringify({ ...save, ...extra })))!;
    expect(copy({}).scars).toEqual(save.scars);
    expect(copy({ scars: { 2: 9, 1: 0.5, 99: 0.5, 3: 'x' } }).scars).toEqual({ 2: SCAR.most });
    expect(copy({ scars: null, bossLeft: 4 })).toMatchObject({ scars: {}, bossLeft: {} });
  });

  it('offers plans once a weapon is chosen and the first runs are over', () => {
    const worn = { ...newSave().worn, gun: 'rook-0:1' } as const;
    expect(runConfig(rich({ worn, runs: PLANS_FROM }), options).plans).toBe(true);
    expect(runConfig(rich({ worn, runs: PLANS_FROM - 1 }), options).plans).toBe(false);
    expect(runConfig(rich({ runs: 20 }), options).plans).toBe(false);
  });
});

it('moves coins between slots without consuming gear or refunding twice', () => {
  const before = rich({ bag: { 'rook-0:1': 1 }, worn: { ...newSave().worn, gun: 'rook-0:1' } });
  const raised = act(before, { kind: 'level-slot', slot: 'gun' });
  const refund = { kind: 'refund', what: { slot: 'gun' } } as const;
  const reset = act(raised, refund);
  expect(reset.coins).toBe(before.coins);
  expect(reset.worn).toEqual(before.worn);
  expect(reset.bag).toEqual(before.bag);
  expect(apply(reset, refund)).toBeNull();
  const moved = act(reset, { kind: 'level-slot', slot: 'pack' });
  expect(moved.levels).toMatchObject({ gun: 1, pack: 2 });
  expect(moved.coins).toBe(raised.coins);
});

it('rejects a stale tab writing over an equally recent primary slot', () => {
  const box = memory();
  expect(storeSave(box, rich({revision:1,coins:10}))).toBe(true);
  expect(storeSave(box, rich({revision:2,coins:20}))).toBe(true);
  expect(storeSave(box, rich({revision:2,coins:77}))).toBe(false);
  expect(createMeta(box).save.coins).toBe(20);
});
