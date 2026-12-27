import { describe, expect, it } from 'vitest';
import { ITEM_TIERS, SETS, SLOTS } from '../contracts/ids';
import { HOOKS, STATS, TWIST_IDS } from '../contracts/content';
import { FIELD_W, TICKS_PER_SECOND } from '../contracts';
import { SKY_BOSSES } from './skyBosses';
import { ASCENSION, ascensionRules, bossFor, BOSSES, movesOf, NEVER_SMALL, REMATCHES, CARDS, CHAPTERS, CRATES, dropOdds, ECONOMY, ENEMIES, FAMILIES, huntOf, ITEMS, MERGE, METEORS, ROBOTS, SET_DEFS, FORMS, FIRST_GUNS, GUN_STAGES, gunId, SPECIAL_FROM, tiersOf, SLOT_DEFS, slotCost, stageRules, STAGES, STARTERS, TUNING, TWISTS, WEAPONS, setsAt } from './index';

const points = Object.fromEntries(ENEMIES.map((e) => [e.id, e.points]));

describe('content', () => {
  it('gives every stage its own boss and brings an earlier boss back on wave eight', () => {
    expect(STAGES.map(s => s.id)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    const finals = STAGES.map(s => s.waves.at(-1)!);
    const last = finals.map(w => w.boss!), small = new Set(STAGES.flatMap(s => s.waves.flatMap(w => w.mini ?? [])));
    expect(BOSSES).toHaveLength(50);
    expect(last.slice(0, 30)).toEqual(BOSSES.slice(0, 30).map(b => b.id));
    // Only the two giants come back, and both have changed.
    expect(last.filter((id, i) => last.indexOf(id) !== i)).toEqual(['roaring-forty', 'old-noon']);
    for (const [stage, change] of Object.entries(REMATCHES)) {
      expect(last[Number(stage) - 1]).toBe(change.id);
      expect(bossFor(Number(stage), change.id)).toMatchObject(change);
      expect(bossFor(1, change.id)).not.toMatchObject(change);
    }
    for (const { id } of SKY_BOSSES) expect(last.includes(id) || small.has(id), id).toBe(true);
    for (const id of NEVER_SMALL) expect(small.has(id), id).toBe(false);
    // From the Moon on every last boss begins alone.
    for (const w of finals.slice(30)) expect(w.enemies).toEqual({});
    for (const boss of BOSSES) expect(movesOf(boss)).toBe(movesOf(boss));
    expect(BOSSES.map(b => b.id).filter(id => !last.includes(id))).toEqual(['limelight', 'lady-lumen']);
    finals.slice(0, 10).forEach((wave, i) => {
      const waves = STAGES[i]!.waves;
      expect(waves.filter(w => w.mini)).toHaveLength(1);
      expect(finals.slice(0, Math.max(1, i)).map(w => w.boss)).toContain(waves[7]!.mini);
      expect(!!Object.keys(wave.enemies).length).toBe(i >= 6);
      expect(wave.elite).toBeUndefined();
    });
  });

  it('gives later chapters twists that change something, and every stage a trophy', () => {
    expect(TUNING.stageHp).toHaveLength(STAGES.length);
    expect(TUNING.bossHp).toHaveLength(STAGES.length);
    expect(TUNING.hpGrowth.late).toHaveLength(STAGES.length / TUNING.hpGrowth.stages);
    expect(CHAPTERS.flatMap(c => [c.first, c.last])).toEqual(Array.from({ length: 10 }, (_, i) => [5 * i + 1, 5 * i + 5]).flat());
    expect(new Set(STAGES.map(s => s.name)).size).toBe(STAGES.length);
    STAGES.forEach(({ id, twists, trophy, waves }, i) => {
      expect(twists, `${id}`).toHaveLength(Math.min(2, Math.floor(i / 10)));
      expect(trophy.text.length).toBeLessThan(60);
      const foes = new Set(waves.flatMap(w => Object.keys(w.enemies)));
      if (twists.includes('menders')) expect(foes).toContain('mender');
      if (twists.includes('brood')) expect(foes).toContain('splitter');
      expect(waves.filter(w => w.mini)).toHaveLength(twists.includes('packs') ? 3 : 1);
      // The small boss is never the one that waits at the end.
      expect(waves.every(w => w.mini !== waves.at(-1)!.boss || id === 1)).toBe(true);
    });
    expect(new Set(STAGES.flatMap(s => s.twists))).toEqual(new Set(TWIST_IDS));
    expect(TWISTS.map(t => t.id)).toEqual([...TWIST_IDS]);
    const plain = JSON.stringify(stageRules(0, []));
    for (const id of TWIST_IDS) if (id !== 'packs') expect(JSON.stringify(stageRules(0, [id])), id).not.toBe(plain);
    for (const [family, cards] of Object.entries(STARTERS)) for (const id of cards) {
      const card = CARDS.find(c => c.id === id)!;
      expect([card.family, card.needs?.weapons]).toEqual([family, undefined]);
    }
  });

  it('brings in the new machines one at a time, each leading an elite, then mixes them', () => {
    const fresh = ['keg', 'skipper', 'blinker', 'carrier', 'parasol', 'lodestone', 'sandbag', 'jumper-plug', 'pip', 'hatch-pod', 'brake-star', 'triplets', 'flashbulb', 'echo',
      'spring-box', 'pinwheel', 'nest-egg', 'drummer', 'shutter', 'crawler', 'ragpicker', 'soap-blower'],
    stages = [2, 4, 6, 8, 10, 12, 31, 35, 36, 38, 41, 43, 45, 47, 5, 13, 16, 19, 22, 28, 32, 39], met = STAGES.map(s => fresh.filter(id => s.waves.some(w => id in w.enemies)));
    expect(fresh.map(id => met.findIndex(ids => ids.includes(id)) + 1)).toEqual(stages);
    fresh.forEach((id, i) => {
      const { waves } = STAGES[stages[i]! - 1]!;
      expect(waves.findIndex(w => id in w.enemies)).toBe(3);
      expect(waves[4]!.elite!.enemy).toBe(id);
    });
    for (const [i, ids] of met.entries()) if (i > 11) expect(ids.length, `${i + 1}`).toBeGreaterThan(0);
    fresh.forEach((id, i) => expect(met.slice(stages[i]!).filter(ids => ids.includes(id)).length, id).toBeGreaterThan(2));
  });

  it('turns about every third warhead into a meteor from Orbit on, and Comet Junction has a real shower of them', () => {
    const fallen = STAGES.map(({ waves }) => {
      const sum = (id: 'meteor' | 'warhead') => waves.slice(METEORS.wave - 1, -1).reduce((n, w) => n + (w.enemies[id] ?? 0) * points[id]!, 0);
      return { stones: sum('meteor'), all: sum('meteor') + sum('warhead'), kinds: waves.filter(w => w.enemies.meteor).length };
    });
    const { shower, first, share } = METEORS;
    fallen.forEach(({ stones, all, kinds }, i) => {
      if (i + 1 < first) { expect(stones, `${i + 1}`).toBe(0); return; }
      if (i + 1 === shower.stage) return;
      expect(stones / all, `${i + 1}`).toBeGreaterThan(share - 0.06);
      expect(stones / all, `${i + 1}`).toBeLessThanOrEqual(share);
      expect(kinds, `${i + 1}`).toBeGreaterThan(5);
    });
    const junction = STAGES[shower.stage - 1]!;
    expect(junction.name).toBe('Comet Junction');
    expect(fallen[shower.stage - 1]!.stones).toBeGreaterThan(2.5 * Math.max(...fallen.filter((_, i) => i + 1 !== shower.stage).map(f => f.stones)));
    expect(junction.waves.filter(w => w.shape === 'rain' && w.enemies.meteor).length).toBeGreaterThan(3);
    // Everywhere else some warheads still fall between them.
    for (const { id, waves } of STAGES) if (id !== shower.stage) for (const w of waves.slice(0, -1)) if (w.enemies.meteor) expect(w.enemies.warhead).toBeGreaterThan(0);
  });

  it.each([...BOSSES, ...Object.entries(REMATCHES).map(([stage, { id }]) => bossFor(Number(stage), id))])('$name leaves time to aim even at maximum ascension', boss => {
    const { warningCut } = ascensionRules(ASCENSION.length);
    const reaction = 0.4 * TICKS_PER_SECOND;
    expect(boss.attacks).toHaveLength(3);
    expect([1, 2]).toContain(boss.second.attacks.length);
    if (boss.finale) expect([1, 2]).toContain(boss.finale.length);
    for (const attack of movesOf(boss)) {
      const warning = attack.warnTicks - warningCut;
      const targets = attack.rule === 'true-one' ? 1 : attack.marks.length;
      const aim = attack.rule === 'true-one' ? Math.max(...attack.marks.map(m => m.need))
        : attack.marks.reduce((sum, mark) => sum + mark.need, 0);
      expect(warning).toBeGreaterThanOrEqual(BOSSES.findIndex(b => b.id === boss.id) >= 6 ? 2 * TICKS_PER_SECOND : 90);
      expect(aim).toBeGreaterThan(0);
      // Even allowing another reaction interval to move between targets.
      expect(aim + targets * reaction).toBeLessThanOrEqual(warning);
      for (const mark of attack.marks) {
        if (mark.open) expect((mark.open[1] - mark.open[0]) * warning).toBeGreaterThanOrEqual(mark.need + reaction);
        if (mark.to) expect(Math.abs(mark.to.x) + boss.sway + mark.radius).toBeLessThanOrEqual(FIELD_W / 2);
        expect(Math.abs(mark.x) + boss.sway + mark.radius).toBeLessThanOrEqual(FIELD_W / 2);
        expect(boss.y + mark.y).toBeGreaterThan(mark.radius);
      }
    }
  });

  for (const stage of STAGES) {
    it(`stage ${stage.id} spends its budget and introduces at most two threats per wave`, () => {
      expect(stage.waves.length).toBe(TUNING.waves);
      const seen = new Set<string>();
      stage.waves.slice(0, -1).forEach((w, i) => {
        expect(w.boss).toBeUndefined();
        expect(!!w.elite).toBe(i === 4 || i === 9);
        const before = seen.size;
        for (const id of Object.keys(w.enemies)) seen.add(id);
        if (w.elite) seen.add(w.elite.enemy);
        expect(seen.size - before).toBeLessThanOrEqual(2);
        const spent = Object.entries(w.enemies).reduce((sum, [id, n]) => sum + points[id]! * n, 0) + (w.elite?.points ?? 0);
        expect(spent, `wave ${i + 1}`).toBe(16 + 4 * (i + 1));
      });
    });
  }
  it('has unique ids and 4 ranks a weapon, with new behaviour at ranks 2 and 4', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const w of WEAPONS) expect(w.ranks.map((r) => Boolean(r.behaviour))).toEqual([false, true, false, true]);
  });
  it('uses known stats and behaviours, and at least half the cards change behaviour', () => {
    const stats = CARDS.flatMap((c) => (c.effect.kind === 'stat' ? [c.effect.stat] : []));
    const hooks = CARDS.flatMap((c) => (c.effect.kind === 'behaviour' ? [c.effect.hook] : []));
    for (const s of stats) expect(STATS).toContain(s);
    for (const h of hooks) expect(HOOKS).toContain(h);
    expect(stats.length).toBeLessThanOrEqual(CARDS.length / 2);
  });
  it('gives each place five distinct abilities with the parameters used by combat', () => {
    expect(SLOT_DEFS.map(p => p.slot)).toEqual([...SLOTS]);
    for (const { marks } of SLOT_DEFS) {
      expect(marks.map(m => m.level)).toEqual([5, 15, 25, 40, 55]);
      for (const { effect } of marks) {
        if (effect.kind !== 'behaviour') continue;
        const card = [...CARDS.map(c => c.effect), ...FAMILIES.flatMap(f => f.steps.map(s => s.effect))].flatMap(e => e.kind === 'all' ? e.effects : [e]).find(e => e.kind === 'behaviour' && e.hook === effect.hook);
        expect(card?.kind === 'behaviour' && Object.keys(card.params).sort()).toEqual(Object.keys(effect.params).sort());
      }
    }
    expect(SLOT_DEFS.flatMap(p => p.marks.map(({ effect: e }) => e.kind === 'behaviour' ? e.hook : e.kind === 'flat' ? e.flat : e.kind === 'stat' ? e.stat : 'both'))).toEqual([
      'execute', 'armour-break', 'tenth-shot', 'execute', 'tenth-shot', 'opening-salvo', 'reserve-rack', 'power-rush', 'opening-salvo', 'escort',
      'emergency-weld', 'repulse', 'spare-heart', 'guard', 'last-stand', 'salvage', 'pressure-valve', 'offers', 'blackout', 'start-picks',
      'power-size', 'power-echo', 'power-chain', 'power-freeze', 'power-fan', 'bomb-heal', 'rerolls', 'counterweight', 'emergency-weld', 'both',
    ]);
  });

  it('has eight kinds of items a set, each with its own name and one focus that grows with every tier', () => {
    expect(ITEMS).toHaveLength(SETS.length * 8);
    for (const list of [ITEMS.map((i) => i.name), ITEMS.map((i) => i.kind)]) expect(new Set(list).size).toBe(ITEMS.length);
    for (const item of ITEMS) {
      const { slot, name, perks, focus, build } = item, tiers = perks.map((p) => p.tier);
      expect(focus.word, name).toMatch(/^[A-Z]/);
      expect(focus.text, name).toHaveLength(ITEM_TIERS.length);
      expect(new Set(focus.effect.map((e) => JSON.stringify(e))).size, name).toBe(ITEM_TIERS.length);
      expect(focus.text.join(), name).not.toMatch(/NaN|undefined|Infinity/);
      expect(tiers, name).toEqual([...tiers].sort());
      if (slot === 'gun' || slot === 'pack') expect(perks.length, name).toBeGreaterThan(3); else expect(perks).toEqual([]);
      expect(tiersOf(item)).toEqual(ITEM_TIERS.filter((t) => build !== 2 || t >= SPECIAL_FROM));
      for (const e of [...focus.effect, ...perks.flatMap((p) => p.effect ?? [])].flatMap((x) => x.kind === 'all' ? x.effects : [x])) if (e.kind === 'behaviour') expect(HOOKS).toContain(e.hook);
    }
    // No two pieces of armour of a set are good at the same thing.
    for (const set of SETS) expect(new Set(ITEMS.filter((i) => i.set === set && i.slot !== 'gun' && i.slot !== 'pack').map((i) => i.focus.word)).size, set).toBe(4);
  });

  it('gives each set four weapons and a bonus for two, four and all six pieces, two weapons and a special one, and every gun to some set', () => {
    expect(SET_DEFS.map((s) => s.id)).toEqual([...SETS]);
    for (const s of SET_DEFS) {
      expect(new Set(s.weapons).size).toBe(4);
      expect(s.bonuses.map((b) => b.pieces)).toEqual([2, 4, 6]);
      expect(ROBOTS.find((r) => r.id === s.id)?.skill?.upgrades.map((u) => u.tier)).toEqual([2, 3, 4]);
    }
    const shapes = SET_DEFS.map((s) => new Set(s.builds.slice(0, 2).map((b) => b.shape)).size);
    expect(shapes).toEqual(SETS.map(() => 2));
    expect(new Set(SET_DEFS.flatMap((s) => s.builds.map((b) => b.name))).size).toBe(3 * SETS.length);
    expect(new Set(Object.values(GUN_STAGES))).toEqual(new Set(SETS.flatMap((s) => [gunId(s, 0), gunId(s, 1)])));
    for (const gun of FIRST_GUNS) expect(ITEMS.map((i) => i.kind)).toContain(gun);
    expect(FORMS.map((f) => f.needs)).toEqual([...ITEM_TIERS]);
    expect(new Set(SET_DEFS.flatMap((s) => s.weapons)).size).toBe(WEAPONS.length - 1);
  });

  it('never offers less than certainty: every table of chances adds up to 100, and later stages drop better items', () => {
    for (const c of Object.values(CRATES)) for (const odds of c.odds) expect(odds.reduce((a, b) => a + b)).toBe(100);
    const worth = STAGES.map(({ id }) => { const odds = dropOdds(id); expect(odds.reduce((a, b) => a + b)).toBe(100); return odds.reduceRight((sum, chance) => sum * MERGE + chance, 0); });
    expect(worth).toEqual([...worth].sort((a, b) => a - b));
    // Six sets on Earth, one after the other. The seventh begins in space, and from there all seven take turns.
    const hunts = Array.from({ length: 40 }, (_, i) => huntOf(i + 1)), old = SETS.filter((s) => s !== 'cosmo');
    expect(hunts.slice(0, 25)).toEqual(Array.from({ length: 25 }, (_, i) => old[i % 6]));
    expect(hunts[25]).toBe('cosmo');
    expect(new Set(hunts.slice(25, 32))).toEqual(new Set(SETS));
    expect([setsAt(25), setsAt(26)]).toEqual([old, [...SETS]]);
  });

  it('pays enough for a first upgrade even when the very first run ends in wave 1', () => {
    expect(ECONOMY.base).toBeGreaterThanOrEqual(slotCost(2));
  });
});
