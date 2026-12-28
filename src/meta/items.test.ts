import { describe, expect, it } from 'vitest';
import { ITEM_TIERS, SETS, SLOTS, type GunId, type ItemKey, type ItemKind, type ItemSlot, type ItemTier, type Save, type SetId } from '../contracts';
import { CHEST_GUN, CHEST_STAGES, CRATES, EVEN, FIRST_GUNS, FORMS, GUN_STAGES, gunParts, gunWeapon, HERO, itemKey, keepsBoth, lessonOf, MERGE_OPENS, PACK_POWER, PAIRS, powersOf, RESALE, SELL, SET_DEFS, SPECIAL_FROM, STAGES, SURE, TIER_OPENS, WHOLE, WONDER, WONDER_TIER } from '../data';
import { openTier } from './awake';
import { power } from './config';
import { gunTier, heldGun, isSpecial, RACK } from './guns';
import { handMerge, kindOf, mergeOf, tierOf } from './items';
import { apply, finishRun, runConfig } from './index';
import { infoFor } from './info';
import { bySlot } from './progression';
import { openCrate } from './rewards';
import { clean, newSave } from './save';

const options = { stage: 1, endless: false, seed: 1 };
const isGun = (key: string) => /-[012]:/.test(key), PLAIN = RACK.filter(gun => !isSpecial(gun));
function bag(bag: Save['bag'], worn: Partial<Save['worn']> = {}): Save {
  const s = newSave();
  // The whole campaign is won, so that every tier works.
  return { ...s, stagesWon: STAGES.map(d => d.id), runs: 15, guns: ['rook-0'], bag, worn: { ...s.worn, ...worn } };
}
const place = (set: SetId, slot: ItemSlot): ItemKind => slot === 'gun' ? `${set}-0` : `${set}-${slot}`;
function full(set: SetId, tier: ItemTier): Save['bag'] {
  return Object.fromEntries(SLOTS.map(slot => [itemKey(place(set, slot), tier), 1]));
}
/** Holds one weapon, and nothing else. */
const armed = (gun: GunId, tier: ItemTier = 1, extra: Partial<Save> = {}): Save => {
  const key = itemKey(gun, tier), s = bag({ [key]: 1 }, { gun: key });
  return { ...s, guns: [gun], form: tier, ...extra };
};

/** Won stages up to this one, however many there are now. */
const upTo = (won: number) => Array.from({ length: won }, (_, i) => i + 1);
const wonder = (key: ItemKey) => tierOf(key) >= WONDER_TIER;

it('keeps the purchase odds after a reload and more wins', () => {
  const s = armed('rook-0', 1, { coins: 10000, stagesWon: upTo(4), sinceEpic: 9 });
  const bought = apply(s, { kind: 'buy-crate', crate: 'prime' })!;
  const later = clean({ ...bought, stagesWon: upTo(20) })!;
  expect(openCrate(later, 'prime')!.drops).toEqual(openCrate(bought, 'prime')!.drops);
});

it.each(['salvage', 'prime'] as const)('keeps the %s sequence across other openings and reloads', crate => {
  const s = { ...armed('rook-0'), opened: crate === 'prime' ? 212 : 920, crates: { prime: 3, salvage: 3 } };
  const other = crate === 'prime' ? 'salvage' : 'prime';
  const next = openCrate(s, crate)!.save;
  const mixed = clean(openCrate(next, other)!.save)!;
  const direct = openCrate(next, crate)!.drops;
  expect(direct.map(tierOf)).toContain(9);
  expect(openCrate(mixed, crate)!.drops).toEqual(direct);
});

describe('Legendary and Mythic', () => {
  const late = { ...newSave(), stagesWon: upTo(20), crates: { prime: 1, salvage: 1 } };
  it.each(['prime', 'salvage'] as const)('come out of %s chests at the shown odds', crate => {
    const n = 60000, counts = [0, 0];
    for (let opened = 0; opened < n; opened++) {
      const found = openCrate({ ...late, opened, luck: 77 }, crate)!.drops.filter(wonder);
      expect(found.length).toBeLessThan(2);
      if (found[0]) counts[tierOf(found[0]) - WONDER_TIER]!++;
    }
    for (const i of [0, 1] as const) {
      const share = WONDER.odds[crate][i] / 100;
      expect(Math.abs(counts[i]! / n - share)).toBeLessThan(4 * Math.sqrt(share / n));
    }
  });
  it('stay away before their stage, whatever the luck', () => {
    const early = { ...late, stagesWon: upTo(WONDER.from - 2), sinceLegend: 49, sinceMyth: 149 };
    for (let opened = 0; opened < 3000; opened++) expect(openCrate({ ...early, opened }, 'prime')!.drops.some(wonder)).toBe(false);
    expect(openCrate(early, 'prime')!.save).toMatchObject({ sinceLegend: 49, sinceMyth: 149 });
  });
  it('are certain within 50 and 150 prime chests, and the counters say so', () => {
    let s: Save = { ...late, crates: { prime: 2500, salvage: 0 } }, legends = 0, myths = 0;
    for (let i = 0; i < 2500; i++) {
      // The full look at the save is slow, so only now and then.
      const within = i % 100 ? [50 - s.sinceLegend, 150 - s.sinceMyth] : infoFor(s).wonder.within, had = s, { save, drops } = openCrate(s, 'prime')!, best = Math.max(...drops.map(tierOf));
      expect(within).toEqual([50 - had.sinceLegend, 150 - had.sinceMyth]);
      if (within[0] === 1) { legends++; expect(best).toBeGreaterThanOrEqual(8); }
      if (within[1] === 1) { myths++; expect(best).toBe(9); }
      expect(save.sinceLegend).toBe(best >= 8 ? 0 : had.sinceLegend + 1);
      expect(save.sinceMyth).toBe(best === 9 ? 0 : had.sinceMyth + 1);
      s = { ...save, bag: {} };
    }
    expect(legends).toBeGreaterThan(5);
    expect(myths).toBeGreaterThan(0);
  });
  it('reset Prime guarantees only on Prime finds', () => {
    let plain = 0, legend = 0, myth = 0;
    for (const crate of ['salvage', 'prime'] as const) for (let opened = 0; opened < 6000; opened++) {
      const s = { ...late, opened, luck: 5, sinceEpic: 5, sinceLegend: 30, sinceMyth: 90 }, on = Number(crate === 'prime');
      const { save, drops } = openCrate(s, crate)!, best = Math.max(...drops.map(tierOf));
      expect(save.sinceLegend).toBe(on && best >= 8 ? 0 : 30 + on);
      expect(save.sinceMyth).toBe(on && best === 9 ? 0 : 90 + on);
      // SS or better is what the ordinary guarantee promises, and a Mythic is better.
      expect(save.sinceEpic).toBe(!on ? 5 : best >= SURE[4]! ? 0 : 6);
      if (!on) { if (best === 9) myth++; else if (best === 8) legend++; else plain++; }
    }
    // All three were seen in Salvage chests.
    expect(Math.min(plain, legend, myth)).toBeGreaterThan(0);
  });
  it('never make a chest worth buying to sell', () => {
    // How often a chance of `p` a chest comes when it is certain within `n`: once in this many chests.
    const wait = (p: number, n: number) => p ? (1 - (1 - p) ** n) / p : n;
    const worth = (odds: readonly number[]) => odds.reduce((sum, p, i) => sum + p / 100 * SELL[i]!, 0);
    for (const crate of ['salvage', 'prime'] as const) CRATES[crate].cost.forEach((cost, level) => {
      const { odds, pieces, pity } = CRATES[crate], best = SURE[level]!;
      // Every find counts on top of the full ordinary contents, so the real return is a little lower.
      let back = pieces * worth(odds[level]!);
      if (pity) {
        const natural = 1 - (1 - odds[level]!.slice(best - 1).reduce((a, b) => a + b, 0) / 100) ** pieces;
        back += (1 - natural) ** (pity - 1) / wait(natural, pity) * SELL[best - 1]!;
      }
      const [legend, myth] = WONDER.odds[crate].map(p => p / 100) as [number, number], sure = crate === 'prime';
      // The first won stages have no Legendary yet, but the last of each chest level may.
      if (level * CHEST_STAGES + CHEST_STAGES > WONDER.from - 1) back += (sure ? 1 / wait(legend + myth, WONDER.within[0]) : legend) * SELL[7] + (sure ? 1 / wait(myth, WONDER.within[1]) : myth) * SELL[8];
      expect(back / cost, `${crate} at chest level ${level + 1}`).toBeLessThanOrEqual(RESALE);
    });
    // Still, a better one always brings more.
    SELL.forEach((price, i) => { if (i) expect(price).toBeGreaterThan(SELL[i - 1]!); });
  });
  it('keep the counters in a saved game and start old ones at zero', () => {
    const s = { ...late, bag: { 'rook-0:9': 1, 'isla-core:8': 2 }, worn: { ...late.worn, gun: 'rook-0:9' }, guns: ['rook-0'], sinceLegend: 31, sinceMyth: 122, luck: 9 } as Save;
    const kept = clean(JSON.parse(JSON.stringify(s)))!;
    expect(kept).toMatchObject({ sinceLegend: 31, sinceMyth: 122, luck: 9, bag: { 'rook-0:9': 1, 'isla-core:8': 2 } });
    const old: Partial<Save> = { ...late, bag: { 'hive-1:7': 2, 'nix-pack:3': 1 }, worn: { ...late.worn, gun: 'hive-1:7' }, guns: ['hive-1'] };
    for (const key of ['sinceLegend', 'sinceMyth', 'luck'] as const) Reflect.deleteProperty(old, key);
    const loaded = clean(JSON.parse(JSON.stringify(old)))!;
    expect(loaded).toMatchObject({ sinceLegend: 0, sinceMyth: 0, bag: { 'hive-1:7': 2, 'nix-pack:3': 1 }, worn: { gun: 'hive-1:7' } });
  });
  it('are neither used nor made by Merge all, only by hand and only once their tier is open', () => {
    const s = { ...newSave(), stagesWon: upTo(TIER_OPENS[8]), runs: 9, bag: { 'rook-core:7': 3, 'juno-core:8': 3, 'juno-core:6': 3 } } as Save;
    const after = apply(s, { kind: 'merge-all' })!;
    expect(after.bag['juno-core:8']).toBe(3);
    expect(Object.keys(after.bag).some(k => tierOf(k as ItemKey) === 9)).toBe(false);
    expect(after.bag['juno-core:7']! + (after.bag['rook-core:7'] ?? 0)).toBe(4);
    expect(apply(s, { kind: 'merge', item: 'rook-core:7' })!.bag['rook-core:8']).toBe(1);
    expect(apply(s, { kind: 'merge', item: 'juno-core:8' })!.bag['juno-core:9']).toBe(1);
    expect(mergeOf({ ...s, stagesWon: upTo(TIER_OPENS[7] - 1) }, 'rook-core:7')!.opensAt).toBe(TIER_OPENS[7]);
    expect(apply({ ...s, stagesWon: upTo(TIER_OPENS[7] - 1) }, { kind: 'merge', item: 'rook-core:7' })).toBeNull();
    expect(mergeOf({ ...s, bag: { 'rook-core:9': 3 } }, 'rook-core:9')).toMatchObject({ resultStars: 1, have: 2, need: 2 });
  });
  it('sleep at the highest open tier, but the power works at once', () => {
    const won = upTo(12), at = (tier: ItemTier) => ({ ...armed('juno-0', tier), stagesWon: won }), open = openTier(at(1));
    const plain = runConfig(at(open), options), early = runConfig(at(8), options), myth = runConfig(at(9), options);
    const powers = (tier: ItemTier) => powersOf({ set: 'juno', slot: 'gun', build: 0 }, tier).map(p => p.effect);
    expect(early.effects.filter(e => !powers(8).includes(e))).toEqual(plain.effects);
    expect(early.effects).toEqual(expect.arrayContaining(powers(8)));
    expect(myth.effects).toEqual(expect.arrayContaining(powers(9)));
    expect(early.gunTier).toBe(open);
    expect(power(at(8))).toBe(power(at(open)));
  });
});

describe('crates', () => {
  it.each([0, 1, 2, 3, 4, 5].flatMap(level => (['prime', 'salvage'] as const).map(crate => [crate, level] as const)))('matches %s odds at chest level %i over 20,000 openings before pity', (crate, level) => {
    const n = 20000, def = CRATES[crate], odds = def.odds[level]!, counts = ITEM_TIERS.map(() => 0);
    const s = { ...newSave(), stagesWon: STAGES.slice(0, level * 5).map(d => d.id), crates: { prime: 1, salvage: 1 } };
    for (let opened = 0; opened < n; opened++) {
      const { drops } = openCrate({ ...s, opened }, crate)!;
      for (const key of drops) counts[tierOf(key) - 1]!++;
    }
    expect(counts.reduce((a, b) => a + b)).toBe(n * def.pieces);
    expect(infoFor(s).chests).toMatchObject({ level: level + 1, better: level < 5 ? level * 5 + 5 : null });
    odds.forEach((chance, i) => {
      const percent = 100 * counts[i]! / (n * def.pieces);
      if (!chance) expect(percent).toBeLessThan(0.06);
      else expect(Math.abs(percent - chance)).toBeLessThan(0.8);
    });
  });

  it('repeats the same drops, equips empty slots immediately and never goes past pity', () => {
    const pity = CRATES.prime.pity!;
    let s = { ...newSave(), crates: { prime: 500, salvage: 1 } };
    const first = openCrate(s, 'prime')!;
    expect(first).toEqual(openCrate(s, 'prime'));
    expect(Object.values(first.save.worn)).toContain(first.drops[1]);
    // The weapon waits in the bag: his first one he chooses himself.
    expect(first.save.worn.gun).toBeNull();
    let forced = 0;
    while (s.crates.prime > 0) {
      const out = openCrate(s, 'prime')!, epic = out.drops.some(k => tierOf(k) >= SURE[0]!);
      expect(out.save.sinceEpic).toBe(epic ? 0 : s.sinceEpic + 1);
      if (s.sinceEpic === pity - 1) { forced++; expect(epic).toBe(true); }
      s = out.save;
    }
    expect(forced).toBeGreaterThan(0);
    expect(openCrate(s, 'salvage')!.save.sinceEpic).toBe(s.sinceEpic);
  });

  it('puts a weapon into every prime chest, often his own, never a special one', () => {
    const s = { ...armed('isla-1'), crates: { prime: 1, salvage: 1 } }, counts = new Map<string, number>();
    let all = 0;
    for (let opened = 0; opened < 6000; opened++) {
      const guns = openCrate({ ...s, opened }, 'prime')!.drops.filter(isGun);
      expect(guns.length).toBeGreaterThan(0);
      for (const key of guns) { all++; counts.set(kindOf(key), (counts.get(kindOf(key)) ?? 0) + 1); }
    }
    expect([...counts.keys()].sort()).toEqual([...PLAIN].sort());
    expect(100 * counts.get('isla-1')! / all).toBeGreaterThan(CHEST_GUN.held - 2);
    expect(100 * counts.get('isla-1')! / all).toBeLessThan(CHEST_GUN.held + 2);
    // With a special weapon in his hands he still finds only plain ones.
    const special = { ...armed('isla-2', 5), crates: { prime: 1, salvage: 1 } };
    for (let opened = 0; opened < 300; opened++) expect(openCrate({ ...special, opened }, 'prime')!.drops.some(key => /-2:/.test(key))).toBe(false);
  });
});

it('offers three weapons once after one run, and finds no backpack and only the weapon of a prime chest before', () => {
  const s: Save = { ...newSave(), runs: 2, crates: { prime: 1, salvage: 1 }, bag: { 'bram-core:1': 1 } }, empty = { ...s, crates: { prime: 0, salvage: 0 } };
  expect(apply(newSave(), { kind: 'first-gun', gun: 'juno-0' })).toBeNull();
  expect(apply(s, { kind: 'first-gun', gun: 'hive-0' })).toBeNull();
  expect(infoFor(empty)).toMatchObject({ gun: null, form: { form: 1, name: 'Scrap Rusty' }, next: { text: 'Choose your first weapon' } });
  expect(runConfig(s, options)).toMatchObject({ robot: 'rusty', gunTier: 0, loadout: ['popgun'], ready: [] });
  for (let opened = 0; opened < 100; opened++)
    expect(openCrate({ ...s, opened }, 'prime')!.drops.map(k => isGun(k) || k.includes('-pack:'))).toEqual([true, false, false]);
  // A weapon in the bag does not take the choice away, not even after a restart.
  const early = clean({ ...s, guns: ['hive-0'], bag: { ...s.bag, 'hive-0:1': 1 } })!;
  expect(early.worn.gun).toBeNull();
  expect(apply(early, { kind: 'first-gun', gun: 'juno-0' })).toMatchObject({ guns: ['hive-0', 'juno-0'], worn: { gun: 'juno-0:1' } });
  for (const gun of FIRST_GUNS) {
    const own = apply(s, { kind: 'first-gun', gun })!;
    expect(own).toMatchObject({ guns: [gun], worn: { gun: `${gun}:1`, pack: null }, bag: { [`${gun}:1`]: 1, 'bram-core:1': 1 } });
    expect(infoFor(own).gun).toBe(gun);
    expect(apply(own, { kind: 'first-gun', gun })).toBeNull();
    // From now on he always holds a real weapon.
    expect(apply(own, { kind: 'wear', slot: 'gun', item: null })).toBeNull();
    expect(apply(own, { kind: 'wear', item: `${gun}:1`, slot: 'core' })).toBeNull();
    expect(apply(own, { kind: 'wear', item: 'juno-core:1', slot: 'core' })).toBeNull();
    const chests = Array.from({ length: 60 }, (_, opened) => openCrate({ ...own, opened }, 'prime')!.drops).flat();
    expect(chests.some(k => k.includes('-pack:'))).toBe(true);
  }
});

describe('merging by hand', () => {
  it('raises the item he picked, with copies first, then spare ones, and the worn one last', () => {
    const a = 'juno-helmet:2', b = 'bram-helmet:2', c = 'nix-helmet:2';
    const s = bag({ [a]: 1, [b]: 3, [c]: 1 }, { helmet: c });
    expect(infoFor(s).mergeOf(a)).toEqual({ item: a, result: 'juno-helmet:3', uses: [b, b], have: 5, opensAt: null });
    const out = apply(s, { kind: 'merge', item: a })!;
    expect(out.bag).toEqual({ [b]: 1, [c]: 1, 'juno-helmet:3': 1 });
    expect(out.worn.helmet).toBe(c);
    expect(infoFor(out).slots.helmet.better).toBe('juno-helmet:3');
    expect(apply(out, { kind: 'merge', item: a })).toBeNull();
    expect(mergeOf(out, b)).toMatchObject({ uses: [c], have: 2 });
    const small = bag({ [a]: 1, [b]: 1, [c]: 1 }, { helmet: c });
    expect(apply(small, { kind: 'merge', item: a })).toMatchObject({ bag: { 'juno-helmet:3': 1 }, worn: { helmet: 'juno-helmet:3' } });
    expect(mergeOf(bag({ 'nix-helmet:9': 5 }), 'nix-helmet:9')).toMatchObject({ resultStars: 1, have: 4, need: 2 });
    expect(mergeOf(s, 'rook-core:1')).toBeNull();
  });

  it('keeps the kind of a weapon, makes Rusty grow, and takes weapons he will miss only when nothing else is left', () => {
    const s = armed('juno-0', 2, { bag: { 'juno-0:2': 1, 'hive-0:2': 1, 'nix-1:2': 3, 'juno-1:2': 1 } });
    expect(mergeOf(s, 'juno-0:2')!.uses).toEqual(['nix-1:2', 'nix-1:2']);
    const out = apply(s, { kind: 'merge', item: 'juno-0:2' })!;
    expect(out).toMatchObject({ form: 3, worn: { gun: 'juno-0:3' }, bag: { 'juno-0:3': 1, 'hive-0:2': 1, 'nix-1:2': 1, 'juno-1:2': 1 } });
    expect(infoFor(out).form.name).toBe('Iron Laser Rusty');
    expect(power(out)).toBeGreaterThan(power(s));
    expect(apply(s, { kind: 'merge', item: 'nix-1:2' })).toMatchObject({ form: 2, worn: { gun: 'juno-0:2' }, bag: { 'nix-1:3': 1, 'juno-0:2': 1, 'hive-0:2': 1 } });
  });

  it('puts the result into his hands when his own weapon was used up', () => {
    const s = armed('juno-0', 2, { bag: { 'juno-0:2': 1, 'hive-0:2': 2 } });
    expect(apply(s, { kind: 'merge', item: 'hive-0:2' })).toMatchObject({ form: 3, worn: { gun: 'hive-0:3' }, bag: { 'hive-0:3': 1 } });
  });
});

describe('merging everything', () => {
  it('keeps all six matching pieces even with stronger alternatives', () => {
    const s = bag({ ...full('rook', 1), 'hive-pack:4': 1, 'hive-core:4': 1, 'hive-0:4': 1, 'rook-glove:1': 3 },
      bySlot(slot => itemKey(place('rook', slot), 1)));
    const out = apply(s, { kind: 'merge-all' })!;
    expect(out.worn).toEqual({ ...s.worn, glove: 'rook-glove:2' });
  });

  it('goes up to SSS in one press, makes the set being collected, and wears what is better', () => {
    const s: Save = { ...bag({ 'rook-core:2': 2, 'isla-core:2': 1, 'bram-core:2': 1, 'rook-0:1': 3, 'juno-glove:5': 7, 'hive-glove:5': 2, 'hive-helmet:7': 3 },
      { core: 'isla-core:2', gun: 'rook-0:1' }), goal: 'hive' };
    const preview = infoFor(s);
    expect(preview.merges).toBe(6);
    // Three of SSS could make a Legendary piece, but one press never uses them.
    expect(preview.bag[0]).toMatchObject({ item: 'hive-helmet:7', merges: true });
    const out = apply(s, { kind: 'merge-all' })!;
    expect(out.counts.merges).toBe(preview.merges);
    expect(out.bag['isla-core:3']).toBe(1);
    expect(Object.entries(out.bag).filter(([key]) => key.includes('core')).reduce((n, [, count]) => n + count, 0)).toBe(2);
    expect(out.bag).toMatchObject({ 'rook-0:2': 1, 'hive-helmet:7': 3 });
    expect(out.worn).toMatchObject({ core: 'isla-core:3', gun: 'rook-0:2' });
    expect(tierOf(out.worn.glove)).toBe(7);
    expect(out.form).toBe(2);
    expect(infoFor(out).merges).toBe(0);
    expect(apply(out, { kind: 'merge-all' })).toBeNull();
  });

  it('never uses up a weapon that he could still want', () => {
    // One of each at his tier: every one may be the next favourite, so only he can decide.
    const each = armed('rook-0', 3, { bag: { 'rook-0:3': 1, 'juno-0:3': 1, 'hive-0:3': 1, 'nix-0:2': 1, 'bram-0:2': 1, 'isla-0:2': 1 } });
    expect(infoFor(each).merges).toBe(0);
    expect(infoFor(each).mergeOf('rook-0:3')!.uses).toHaveLength(2);
    // Old iron goes, but not the other half of his special weapon.
    const old = armed('rook-0', 5, { bag: { 'rook-0:5': 1, 'rook-1:2': 1, 'juno-0:2': 1, 'hive-0:2': 1, 'nix-0:2': 1 } });
    const out = apply(old, { kind: 'merge-all' })!;
    expect(out.bag['rook-1:2'] ?? out.bag['rook-1:3']).toBe(1);
    expect(out.worn.gun).toBe('rook-0:5');
    // Copies are always free.
    const copies = armed('rook-0', 3, { bag: { 'rook-0:3': 1, 'juno-0:3': 3 } });
    expect(apply(copies, { kind: 'merge-all' })).toMatchObject({ worn: { gun: 'rook-0:4' }, bag: { 'rook-0:4': 1, 'juno-0:3': 1 } });
  });

  it('never costs a set bonus', () => {
    const rook = Object.fromEntries((['helmet', 'armour', 'core', 'glove'] as const).map(k => [`rook-${k}:4`, k === 'glove' ? 3 : 1]));
    const s = { ...bag(rook as Save['bag'], { helmet: 'rook-helmet:4', armour: 'rook-armour:4', core: 'rook-core:4', glove: 'rook-glove:4' }), goal: 'hive' } as Save;
    const out = apply(s, { kind: 'merge-all' })!;
    expect(out.worn.glove).toBe('rook-glove:5');
    expect(infoFor(out).power).toBeGreaterThan(infoFor(s).power);
    const equal = { ...bag({ 'nix-core:2': 1, 'isla-core:2': 1, 'nix-glove:1': 3 }, { core: 'nix-core:2' }), goal: 'isla' } as Save;
    expect(apply(equal, { kind: 'merge-all' })!.worn.core).toBe('nix-core:2');
    expect(apply(equal, { kind: 'wear-best' })?.worn.core ?? equal.worn.core).toBe('nix-core:2');
  });

  it('never breaks up a special weapon, a pair that is ready for one, or a helper that is ready', () => {
    const special = apply(bag({ 'rook-0:6': 1, 'juno-2:4': 1, 'hive-0:4': 2 }, { gun: 'rook-0:6' }), { kind: 'merge-all' });
    // It goes up itself, with the two others.
    expect(special!.bag).toEqual({ 'rook-0:6': 1, 'juno-2:5': 1 });
    const pair = bag({ 'rook-0:4': 1, 'rook-1:4': 1, 'rook-1:6': 1, 'juno-0:4': 2 }, { gun: 'rook-0:4' });
    expect(infoFor(pair).specials[0]!.ready).toBe(4);
    expect(infoFor(apply(pair, { kind: 'merge-all' }) ?? pair).specials[0]!.ready).toBe(4);
    // With a third copy the pair stays and his own still goes up.
    expect(apply({ ...pair, bag: { ...pair.bag, 'rook-0:4': 2, 'juno-0:4': 3 } }, { kind: 'merge-all' })).toMatchObject({ bag: { 'rook-0:4': 1, 'rook-1:4': 1 }, worn: { gun: 'rook-0:5' } });
    // A piece that went up on the way is still promised to the helper.
    const risen = bag({ ...full('juno', 3), 'juno-core:3': 3, 'rook-core:4': 2 }, { gun: 'juno-0:3', core: 'rook-core:4' });
    expect(infoFor(apply(risen, { kind: 'merge-all' })!).heroes.find(h => h.set === 'juno')!.ready).toBe(true);
    const helper = bag({ ...full('juno', 3), 'hive-core:3': 2 }, { gun: 'juno-0:3', core: 'hive-core:3' });
    expect(infoFor(helper).heroes.find(h => h.set === 'juno')!.ready).toBe(true);
    const after = apply(helper, { kind: 'merge-all' }) ?? helper;
    expect(infoFor(after).heroes.find(h => h.set === 'juno')!.ready).toBe(true);
    // The weapon goes up first and finishes the helper. Then his only core must stay.
    const late = bag({ ...full('juno', 3), 'juno-0:3': 0, 'juno-0:2': 3, 'hive-core:3': 2 }, { gun: 'juno-0:2', core: 'hive-core:3' });
    expect(infoFor(late).heroes.find(h => h.set === 'juno')!.ready).toBe(false);
    expect(infoFor(apply(late, { kind: 'merge-all' })!).heroes.find(h => h.set === 'juno')!.ready).toBe(true);
  });

  it('finds a safe merge even when the first choice has nothing to use up', () => {
    const s = bag({ 'rook-0:5': 1, 'hive-0:5': 1, 'hive-0:4': 2, 'juno-0:4': 1 }, { gun: 'rook-0:5' });
    expect(infoFor(s).merges).toBe(1);
    expect(apply(s, { kind: 'merge-all' })!.bag).toEqual({ 'rook-0:5': 1, 'hive-0:5': 1, 'juno-0:5': 1 });
  });

  it('puts on at once everything that it promises', () => {
    const s = bag({ 'rook-0:1': 1, 'juno-armour:2': 1, 'juno-core:2': 1, 'juno-helmet:2': 1, 'rook-armour:3': 1, 'rook-core:3': 1 }, { gun: 'rook-0:1', armour: 'juno-armour:2', core: 'juno-core:2', helmet: 'juno-helmet:2' });
    const better = SLOTS.flatMap(slot => infoFor(s).slots[slot].better ?? []), after = apply(s, { kind: 'wear-best' })!;
    expect(better.length).toBeGreaterThan(0);
    for (const key of better) expect(Object.values(after.worn)).toContain(key);
    expect(SLOTS.every(slot => infoFor(after).slots[slot].better === null)).toBe(true);
  });

  it('leaves the first choice open even if a special weapon can be made', () => {
    const made = apply(bag({ 'rook-0:4': 1, 'rook-1:4': 1 }), { kind: 'fuse', set: 'rook', tier: 4 })!;
    expect(made).toMatchObject({ bag: { 'rook-2:4': 1 }, worn: { gun: null } });
    expect(apply(made, { kind: 'first-gun', gun: 'juno-0' })!.worn.gun).toBe('juno-0:1');
  });

  it('keeps a set bonus until something two tiers better comes', () => {
    const own = { ...bySlot(slot => itemKey(place('juno', slot), 3)), pack: itemKey('hive-pack', 3) }, s = bag({ ...full('juno', 3), 'hive-pack:3': 1, 'isla-core:4': 1 }, own);
    expect(apply(s, { kind: 'wear-best' })!.worn.core).toBe('juno-core:3');
    const better = { ...s.bag, 'isla-core:5': 1 };
    expect(apply({ ...s, bag: better }, { kind: 'wear-best' })!.worn.core).toBe('isla-core:5');
    // All six stay together, whatever comes. They rise by merging.
    const whole = bag({ ...full('juno', 3), ...better }, bySlot(slot => itemKey(place('juno', slot), 3)));
    expect((apply(whole, { kind: 'wear-best' }) ?? whole).worn).toEqual(whole.worn);
  });

  it('strengthens the gun that the backpack really brings', () => {
    const s = bag({ 'rook-0:7': 1, 'rook-pack:7': 1 }, { gun: 'rook-0:7', pack: 'rook-pack:7' }), { loadout, effects } = runConfig(s, options);
    expect(loadout.slice(0, 2)).toEqual(['siege-rocket', 'seeker-missiles']);
    const of = (weapon: string) => effects.flatMap(e => e.kind === 'weapon' && e.weapon === weapon ? [e.mul?.power ?? 1] : []).reduce((a, b) => a * b, 1);
    expect(of('seeker-missiles')).toBeCloseTo(3 * PACK_POWER.rook);
    expect(of('siege-rocket')).toBeCloseTo(EVEN.rook[0][6]);
  });

  it('never gains power by leaving a helper at home', () => {
    const s = { ...bag({ 'rook-0:3': 1 }, { gun: 'rook-0:3' }), heroes: { rook: 5, hive: 1 }, partner: 'hive' } as Save;
    expect(power(s)).toBeGreaterThanOrEqual(power(apply(s, { kind: 'partner', set: null })!));
  });

  it('leaves the choice of the weapon to him, but takes a better one of the same kind', () => {
    const s = armed('nix-0', 2, { bag: { 'nix-0:2': 1, 'nix-0:3': 1, 'hive-1:5': 1, 'rook-core:1': 1 } });
    expect(infoFor(s).slots.gun.better).toBe('nix-0:3');
    expect(apply(s, { kind: 'wear-best' })).toMatchObject({ form: 3, worn: { gun: 'nix-0:3', core: 'rook-core:1' } });
    const swapped = apply(s, { kind: 'wear', slot: 'gun', item: 'hive-1:5' })!;
    expect(swapped).toMatchObject({ form: 5, coins: s.coins, bag: s.bag });
    expect(infoFor(swapped)).toMatchObject({ gun: 'hive-1', outfit: { robot: 'hive', build: 1, form: 5 } });
    // Growing is for good.
    expect(apply(swapped, { kind: 'wear', slot: 'gun', item: 'nix-0:2' })!.form).toBe(5);
  });
});

describe('special weapons', () => {
  it.each(SETS)('%s: both weapons at the same tier, A or better, become one that is stronger', set => {
    const [a, b] = [`${set}-0`, `${set}-1`] as const;
    for (const tier of [1, 2, 3, 4, 5, 6, 7] as const) {
      const s = armed(a, tier, { bag: { [`${a}:${tier}`]: 1, [`${b}:${tier}`]: 1 } }), special = infoFor(s).specials.find(x => x.set === set)!;
      expect(special).toEqual({ set, gun: `${set}-2`, have: [tier, tier], ready: tier >= SPECIAL_FROM ? tier : null, wanted: tier >= SPECIAL_FROM });
      const out = apply(s, { kind: 'fuse', set, tier });
      if (tier < SPECIAL_FROM) { expect(out).toBeNull(); continue; }
      expect(out).toMatchObject({ bag: { [`${set}-2:${tier}`]: 1 }, worn: { gun: `${set}-2:${tier}` }, guns: [a, `${set}-2`], form: tier });
      expect(Object.keys(out!.bag)).toHaveLength(1);
      expect(power(out!)).toBeGreaterThan(power(s));
      expect(infoFor(s).powerAfter({ kind: 'fuse', set, tier })).toBe(power(out!));
      // It brings both halves at once.
      const run = runConfig(out!, options);
      expect(run.loadout).toHaveLength(2);
      expect(new Set(run.loadout).size).toBe(2);
      expect(run.loadout[0]).toBe(gunWeapon(set, 2));
      expect(run.effects).toContainEqual({ kind: 'weapon', weapon: run.loadout[1], mul: { power: EVEN[set][2][tier - 1] } });
    }
  });
  it('is suggested until he keeps both, and never when he has a better one', () => {
    const s = armed('rook-0', 4, { bag: { 'rook-0:4': 1, 'rook-1:4': 1 } }), wanted = (x: Save) => infoFor(x).specials[0]!.wanted;
    expect(wanted(s)).toBe(true);
    const kept = apply(s, { kind: 'seen', id: keepsBoth('rook', 4) })!;
    expect(infoFor(kept).specials[0]).toMatchObject({ ready: 4, wanted: false });
    expect(wanted({ ...kept, bag: { 'rook-0:5': 1, 'rook-1:5': 1 } })).toBe(true);
    expect(wanted({ ...s, bag: { ...s.bag, 'rook-2:5': 1 } })).toBe(false);
  });

  it('remembers what he has worn, so that nothing old is called new', () => {
    const s = bag({ 'rook-0:1': 1, 'nix-0:1': 1, 'isla-core:1': 1 }, { gun: 'rook-0:1' });
    const after = apply(apply(s, { kind: 'wear', slot: 'gun', item: 'nix-0:1' })!, { kind: 'wear', slot: 'core', item: 'isla-core:1' })!;
    expect(after.seen).toEqual(['gun-nix-0', 'item-isla-core']);
  });

  it('needs the same tier, grows like any weapon, and never replaces a better one in his hands', () => {
    const uneven = armed('nix-0', 5, { bag: { 'nix-0:5': 1, 'nix-1:4': 1 } });
    expect(infoFor(uneven).specials.find(x => x.set === 'nix')).toMatchObject({ have: [5, 4], ready: null });
    for (const tier of [4, 5] as const) expect(apply(uneven, { kind: 'fuse', set: 'nix', tier })).toBeNull();
    expect(apply(uneven, { kind: 'fuse', set: 'ghost' as SetId, tier: 5 })).toBeNull();
    const s = armed('nix-2', 4, { bag: { 'nix-2:4': 1, 'rook-0:4': 2 } });
    expect(apply(s, { kind: 'merge', item: 'nix-2:4' })).toMatchObject({ form: 5, worn: { gun: 'nix-2:5' }, bag: { 'nix-2:5': 1 } });
    const better = armed('hive-0', 6, { bag: { 'hive-0:6': 1, 'nix-0:4': 1, 'nix-1:4': 1 } });
    expect(apply(better, { kind: 'fuse', set: 'nix', tier: 4 })).toMatchObject({ worn: { gun: 'hive-0:6' }, bag: { 'nix-2:4': 1 } });
  });
});

describe('helpers and runs', () => {
  it('builds from owned armour with any weapon and backpack, up to the weakest place, and keeps everything', () => {
    const build = { kind: 'build-hero', set: 'hive' } as const;
    const gear = (set: SetId, tier: ItemTier) => ({ ...full('rook', tier), ...full(set, tier) });
    const partial = bag({ ...gear('hive', 5), 'hive-helmet:5': 0, 'hive-helmet:2': 1 });
    expect(apply(partial, build)).toBeNull();
    const s: Save = { ...bag({ ...full('rook', 5), ...gear('hive', 5), ...full('isla', 3) }), goal: 'hive' };
    const out = apply(s, build)!;
    expect(out.bag).toEqual(s.bag);
    expect(out).toMatchObject({ heroes: { hive: 3 }, partner: 'hive' });
    const hero = (save: Save, set: SetId) => infoFor(save).heroes.find(x => x.set === set);
    expect(hero(out, 'hive')).toMatchObject({ needs: 6, done: 0, ready: false });
    expect(apply(out, build)).toBeNull();
    // Any set may fly along, also the one of his weapon.
    expect(apply(apply(out, { ...build, set: 'rook' })!, { kind: 'partner', set: 'rook' })!.partner).toBe('rook');
    const another = apply(out, { ...build, set: 'isla' })!;
    expect(another).toMatchObject({ partner: 'hive', heroes: { hive: 3, isla: 1 } });
    expect(infoFor(another).heroBonus).toBe('+16%');
    expect(apply(another, { kind: 'partner', set: 'nix' })).toBeNull();
    const alone = apply(another, { kind: 'partner', set: null })!;
    const ready = { ...alone, bag: gear('hive', 7) };
    const raised = apply(ready, build)!;
    expect(raised.partner).toBeNull();
    expect(hero(raised, 'hive')).toMatchObject({ rank: 5, needs: null, ready: false });
    expect(power(raised)).toBeGreaterThan(power(alone));
  });

  it('never offers a helper before helpers are open', () => {
    const early: Save = { ...bag(full('hive', 3)), runs: 3, stagesWon: [] };
    const offered = infoFor(early).heroes.some(h => h.ready);
    expect(offered && !apply(early, { kind: 'build-hero', set: 'hive' })).toBe(false);
  });

  it('refuses old text without any progress in it', () => {
    for (const v of [{ version: 3, gear: {} }, { version: 2, paths: {} }, { version: 3, parts: { barrel: {} } }, { version: 4, levels: { core: null } }, { version: 5, levels: { core: null } }, { version: 6, levels: { core: null } }]) expect(clean(v)).toBeNull();
  });

  it('never carries a weapon twice, whatever he combines', () => {
    for (const gun of RACK) for (const pack of [null, ...SETS]) for (const partner of [null, ...SETS]) for (const tier of isSpecial(gun) ? [4, 7] as const : [1, 5, 7] as const) {
      const own = armed(gun, tier), key = pack && itemKey(`${pack}-pack`, 3);
      const s: Save = { ...own, bag: { ...own.bag, ...(key && { [key]: 1 }) }, worn: { ...own.worn, pack: key }, heroes: partner ? { [partner]: 1 } : {}, partner };
      const { loadout, ready } = runConfig(s, options), third = tier >= 5 || isSpecial(gun);
      expect(new Set(loadout).size).toBe(loadout.length);
      expect(loadout.length, `${gun} ${pack} ${partner} ${tier}`).toBeGreaterThanOrEqual(1 + Number(!!pack) + Number(third));
      expect(ready!.map(r => r.weapon)).toEqual(loadout.slice(1));
      expect(loadout[0]).toBe(gunWeapon(...gunParts(gun)));
    }
  });

  it('can bring together the two weapons of every pair with some weapon, backpack and helper', () => {
    const loadouts = RACK.flatMap(gun => SETS.flatMap(pack => [null, ...SETS].map(partner => {
      const s = armed(gun, 7), key = itemKey(`${pack}-pack`, 7);
      return runConfig({ ...s, bag: { ...s.bag, [key]: 1 }, worn: { ...s.worn, pack: key }, heroes: partner ? { [partner]: 1 } : {}, partner }, options).loadout;
    })));
    for (const { id, needs } of PAIRS) expect(loadouts.some(l => needs!.weapons!.every(w => l.includes(w))), id).toBe(true);
  });

  it('adds what each item is good at in its tier, and every damage share once on top of bought damage', () => {
    const s = apply({ ...bag(full('rook', 7)), worn: { ...newSave().worn, gun: 'rook-0:7' } }, { kind: 'wear-best' })!;
    const run = runConfig({ ...s, form: 7, losses: { 1: 2 }, heroes: { hive: 2, bram: 1 } }, options);
    const trophies = STAGES.map(d => d.trophy.effect);
    const stats = (id: string) => run.effects.filter(e => !trophies.includes(e)).flatMap(e => e.kind === 'stat' && e.stat === id ? e.amount : []);
    expect(stats('power-size')).toEqual([1]);
    expect(stats('splash-radius').sort()).toEqual([0.25, 0.45]);
    expect(stats('damage')).toHaveLength(2);
    expect(infoFor(s).sets).toEqual([{ set: 'rook', pieces: 6 }]);
    const shares = FORMS.slice(0, 7).reduce((sum, f) => sum + f.share, 0) + 0.25 + 0.25 + WHOLE.rook[0] + 3 * HERO.share + lessonOf(2);
    expect(stats('damage')[1]! / shares).toBeCloseTo(1 + run.effects.slice(0, -1).flatMap(e => e.kind === 'all' ? e.effects : [e]).reduce((sum, e) => sum + (e.kind === 'stat' && e.stat === 'damage' ? e.amount : 0), 0), 5);
  });

  it('raises power when a higher tier breaks a small bonus, and says so when it breaks a whole set', () => {
    // A new weapon tier is worth more than any set.
    for (const slot of SLOTS) if (slot !== 'gun') {
      const item: ItemKey = itemKey(place('nix', slot), 4), own = bySlot(k => itemKey(place('juno', k), 3)), wear = { kind: 'wear', slot, item } as const;
      const whole = bag({ ...full('juno', 3), [item]: 1 }, own);
      expect(infoFor(whole).powerAfter(wear), slot).toBeLessThan(power(whole));
      const other = slot === 'pack' ? 'glove' : 'pack', mixed = bag({ ...whole.bag, [itemKey(place('hive', other), 3)]: 1 }, { ...own, [other]: itemKey(place('hive', other), 3) });
      expect(infoFor(mixed).powerAfter(wear), slot).toBeGreaterThan(power(mixed));
    }
  });
});

describe('the rack', () => {
  it('gives every weapon the same power, its own name and its own words from the first tier', () => {
    const seen = new Set<string>(), values = PLAIN.map(gun => {
      const s = armed(gun), { loadout, effects } = runConfig(s, options);
      seen.add(JSON.stringify([loadout[0], effects]));
      return power(s);
    });
    expect(new Set(values).size).toBe(1);
    expect(seen.size).toBe(PLAIN.length);
    const { guns } = infoFor(armed('rook-0', 3, { guns: ['rook-0', 'isla-1'] }));
    expect(new Set(guns.map(g => g.name)).size).toBe(RACK.length);
    expect(guns.filter(g => g.found).map(g => [g.gun, g.best])).toEqual([['rook-0', 'rook-0:3'], ['isla-1', null]]);
    expect(guns.filter(g => g.stage === null).map(g => g.gun)).toEqual(RACK.filter(isSpecial));
  });

  it('gets a weapon from the boss once, in the tier of his own, and a chest if he has had it', () => {
    const fresh = armed('juno-0', 3, { runs: 4, stagesWon: [] });
    const beat = (s: Save, stage: number, won = true) => finishRun(s, {
      config: runConfig(s, { ...options, stage }), won, wavesCleared: 15, ticks: 1, level: 1, kills: 1, hp: 0, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0,
      maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {}, coins: 0,
    });
    expect(infoFor(fresh).stages[0]!.gun).toBe('hive-0');
    expect(beat(fresh, 1, false).rewards.gun).toBeNull();
    const first = beat(fresh, 1);
    expect(first.rewards.gun).toBe('hive-0');
    expect(first.rewards.items.at(-1)).toBe('hive-0:1');
    expect(first.save.guns).toContain('hive-0');
    expect(gunTier(first.save, 'hive-0')).toBe(1);
    // A tier that is not open yet would lie asleep, so the prize never comes above it.
    expect(beat({ ...fresh, stagesWon: [2, 3, 4] }, 1).rewards.items.at(-1)).toBe('hive-0:3');
    expect(heldGun(first.save)).toBe('juno-0');
    expect(infoFor(first.save).stages[0]!.gun).toBeNull();
    expect(beat(first.save, 1).rewards.gun).toBeNull();
    const again = beat({ ...first.save, stagesWon: [1, 2, 3, 4, 5, 6] }, 7).rewards;
    expect(again.gun).toBeNull();
    expect(again.crates).toContainEqual({ crate: 'prime', why: 'You have the boss’s weapon' });
  });
});

describe('the save before weapons were items', () => {
  const v4 = { ...newSave(), version: 4, runs: 40, coins: 77, form: 4, way: 'missile', robot: 0, side: 1, build: 0, guns: ['rook-0', 'isla-1', 'nix-0'], goal: 'hive', heroes: { isla: 2 }, partner: 'isla',
    worn: { ...newSave().worn, gun: 'rook-gun:5', pack: 'rook-pack:4', core: 'juno-core:3' }, bag: { 'rook-gun:5': 1, 'rook-gun:2': 2, 'rook-pack:4': 1, 'juno-core:3': 2, 'ghost-gun:2': 4 } };
  it('keeps the weapon in his hands, gives the others two tiers lower, and loses nothing', () => {
    const s = clean(v4)!;
    expect(s).toMatchObject({ version: 6, coins: 77, form: 5, guns: ['rook-0', 'isla-1', 'nix-0'], heroes: { isla: 2 }, partner: 'isla', worn: { gun: 'rook-0:5', pack: 'rook-pack:4', core: 'juno-core:3' } });
    expect(s.bag).toEqual({ 'rook-0:5': 1, 'rook-0:2': 2, 'isla-1:3': 1, 'nix-0:3': 1, 'rook-pack:4': 1, 'juno-core:3': 2 });
    expect(clean(s)).toEqual(s);
    expect(s).not.toHaveProperty('way');
  });
  it('knows every road, and never lets him become smaller', () => {
    (['missile', 'laser', 'blade'] as const).forEach((way, w) => {
      for (const robot of [0, 1] as const) for (const build of [0, 1, null] as const) {
        const set = [['rook', 'hive'], ['juno', 'isla'], ['nix', 'bram']][w]![robot]!, key = `${set}-gun:3`;
        const s = clean({ ...v4, way, robot, build, form: 7, guns: [`${set}-${build ?? 0}`], worn: { gun: key }, bag: { [key]: 1 } })!;
        expect(s).toMatchObject({ form: 7, worn: { gun: `${set}-${build ?? 0}:3` } });
      }
    });
  });
  it('finds the weapons of beaten bosses if the rack was not saved yet, and takes the best gun into empty hands', () => {
    const s = clean({ ...v4, stagesWon: [1, 2, 3], guns: undefined, worn: { ...v4.worn, gun: null } })!;
    expect([...s.guns].sort()).toEqual(['hive-0', 'juno-1', 'nix-0', 'rook-0']);
    expect(s.worn.gun).toBe('rook-0:5');
  });
  it('leaves an unarmed player unarmed', () => {
    const s = clean({ ...v4, runs: 1, form: 1, way: null, robot: null, build: null, guns: [], worn: {}, bag: { 'isla-core:1': 1 }, heroes: {}, partner: null })!;
    expect(s).toMatchObject({ form: 1, guns: [], worn: { gun: null }, bag: { 'isla-core:1': 1 } });
  });
  it('repairs a save that names weapons it does not own', () => {
    const s = clean({ ...newSave(), runs: 9, guns: ['ghost', 'isla-1', 'isla-1'], worn: { gun: 'nix-0:4' }, form: 99 })!;
    expect(s).toMatchObject({ guns: ['isla-1'], worn: { gun: 'isla-1:1' }, bag: { 'isla-1:1': 1 }, form: 9 });
  });
});

it('hands out the first twelve weapons by stage 15, and Cosmo’s two in space', () => {
  expect(new Set(Object.values(GUN_STAGES))).toEqual(new Set(PLAIN));
  const stages = Object.keys(GUN_STAGES).map(Number).sort((a, b) => a - b);
  expect(Math.max(...stages.slice(0, -2))).toBeLessThanOrEqual(15);
  expect([GUN_STAGES[26], GUN_STAGES[28]]).toEqual(['cosmo-0', 'cosmo-1']);
  expect(SET_DEFS.every(d => d.builds.length === 3)).toBe(true);
});

describe('what the campaign has opened', () => {
  const won = (n: number) => ({ stagesWon: STAGES.slice(0, n).map(d => d.id) });

  it('opens a tier every few stages, and says when the next one comes', () => {
    expect([0, 1, 2, 3, 5, 6, 10, 11, 16, 17, 23, 24, 30].map(n => infoFor({ ...newSave(), ...won(n) }).limits.tier)).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7]);
    expect(infoFor(newSave()).limits).toMatchObject({ next: 1, level: 8, wall: 4 });
    expect(infoFor({ ...newSave(), ...won(30) }).limits).toMatchObject({ next: 35, level: 60, wall: 20 });
    const all = (n: number) => ({ stagesWon: Array.from({ length: n }, (_, i) => i + 1) });
    expect([34, 35, 44, 45, 50].map(n => openTier(all(n)))).toEqual([7, 8, 8, 9, 9]);
  });

  it('lets a mighty old save start the campaign like everybody else, and keeps all of it for later', () => {
    const high = Object.fromEntries(SLOTS.map(slot => [slot, itemKey(place('hive', slot), 6)])) as Save['worn'];
    const low = Object.fromEntries(SLOTS.map(slot => [slot, itemKey(place('hive', slot), 1)])) as Save['worn'];
    const mighty: Save = { ...bag(full('hive', 6), high), ...won(0), form: 6, levels: bySlot(() => 40) };
    const modest: Save = { ...bag(full('hive', 1), low), ...won(0), form: 1, levels: bySlot(() => 8) };
    // The owned barrel can shine immediately. Every combat input stays identical.
    const { barrelTier, ...combat } = runConfig(mighty, options);
    expect(barrelTier).toBe(6);
    expect(combat).toEqual(runConfig(modest, options));
    expect(infoFor(mighty).outfit).toEqual(infoFor(modest).outfit);
    expect(infoFor(mighty).slots.gun).toMatchObject({ level: 40, cost: null, item: 'hive-0:6', now: infoFor(modest).slots.gun.now });
    expect(clean(mighty)).toMatchObject({ worn: high, form: 6, levels: mighty.levels });
    const strength = [0, 1, 3, 6, 11, 17].map(n => power({ ...mighty, ...won(n) }));
    expect(strength).toEqual([...strength].sort((a, b) => a - b));
    expect(new Set(strength).size).toBe(6);
  });

  it('makes no special weapon before its tier is open, and one that is already his works like an ordinary one', () => {
    const parts = { 'hive-0:4': 1, 'hive-1:4': 1 } as const, s = (n: number): Save => ({ ...bag(parts, { gun: 'hive-0:4' }), ...won(n) });
    expect(apply(s(5), { kind: 'fuse', set: 'hive', tier: 4 })).toBeNull();
    expect(infoFor(s(5)).specials.every(d => d.ready === null)).toBe(true);
    expect(apply(s(6), { kind: 'fuse', set: 'hive', tier: 4 })!.worn.gun).toBe('hive-2:4');
    const early: Save = { ...armed('hive-2', 6), ...won(2) }, plain: Save = { ...armed('hive-0', 6), ...won(2) };
    expect(runConfig(early, options)).toEqual(runConfig(plain, options));
    expect(power(early)).toBe(power(plain));
    expect(clean(early)!.worn.gun).toBe('hive-2:6');
  });

  it('never breaks a set bonus for a tier that still sleeps', () => {
    const worn = { armour: 'juno-armour:1', glove: 'juno-glove:1' } as const;
    const s: Save = { ...bag({ 'juno-armour:1': 1, 'juno-glove:1': 1, 'bram-glove:3': 1 }, worn), ...won(0) };
    expect((apply(s, { kind: 'wear-best' }) ?? s).worn.glove).toBe('juno-glove:1');
    expect(apply({ ...s, ...won(3) }, { kind: 'wear-best' })!.worn.glove).toBe('bram-glove:3');
    // More of the same kind costs nothing, so it goes on at once.
    expect(apply({ ...s, bag: { ...s.bag, 'juno-glove:2': 1 } }, { kind: 'wear-best' })!.worn.glove).toBe('juno-glove:2');
  });

  it('builds a helper only when it can work, and shows the bonus that counts now', () => {
    const s = (n: number): Save => ({ ...bag(full('hive', 4)), ...won(n) });
    expect(infoFor(s(2)).heroes.find(h => h.set === 'hive')).toMatchObject({ done: 6, ready: false, opensAt: 3 });
    expect(apply(s(2), { kind: 'build-hero', set: 'hive' })).toBeNull();
    expect(apply(s(3), { kind: 'build-hero', set: 'hive' })!.heroes).toEqual({ hive: 1 });
    expect(infoFor({ ...s(0), heroes: { hive: 5 } }).heroBonus).toBe('+0%');
    expect(infoFor({ ...s(6), heroes: { hive: 5 } }).heroBonus).toBe('+8%');
  });

  it('shows what a wall gun of an old save really does', () => {
    const s = (n: number): Save => ({ ...newSave(), ...won(n), turrets: { 'spark-pole': 20 } });
    const now = (n: number) => infoFor(s(n)).turrets.find(t => t.id === 'spark-pole')!;
    expect(now(5)).toMatchObject({ level: 20, now: infoFor({ ...s(5), turrets: { 'spark-pole': 9 } }).turrets.find(t => t.id === 'spark-pole')!.now });
    expect(now(5).now).not.toBe(now(30).now);
  });

  it('leaves nothing to merge after one press, and counts it all', () => {
    const s: Save = { ...bag({ 'rook-0:1': 2, 'juno-1:2': 3, 'nix-core:1': 1, 'hive-core:4': 1, 'bram-0:1': 1, 'bram-glove:2': 2 }, { gun: 'juno-1:2', core: 'nix-core:1' }) };
    const { merges } = infoFor(s), after = apply(s, { kind: 'merge-all' })!;
    expect(infoFor(after).merges).toBe(0);
    expect((after.counts.merges ?? 0) - (s.counts.merges ?? 0)).toBe(merges);
  });

  it('never sells the very last weapon', () => {
    const s = bag({ 'juno-0:1': 1, 'nix-core:1': 1 });
    expect(apply(s, { kind: 'sell', item: 'juno-0:1', count: 1 })).toBeNull();
    expect(apply({ ...s, bag: { 'juno-0:1': 2 } }, { kind: 'sell', item: 'juno-0:1', count: 1 })!.bag).toEqual({ 'juno-0:1': 1 });
  });

  it('gives early Claws a higher finish threshold than the level 5 weapon', () => {
    for (const tier of [1, 2, 3, 4] as const) {
      const glove = itemKey('nix-glove', tier);
      const s = bag({ [glove]: 1 }, { glove });
      const effects = runConfig({ ...s, levels: { ...s.levels, gun: 5 } }, options).effects;
      const finishes = effects.flatMap(e => e.kind === 'behaviour' && e.hook === 'execute' ? [e.params.share] : []);
      expect(finishes).toEqual([0.06, [0.08, 0.1, 0.12, 0.14][tier - 1]]);
    }
  });

  it('spreads recipes across stages and agrees in the bag, the recipe and both merge actions', () => {
    for (const slot of SLOTS) for (const tier of ITEM_TIERS.slice(0, -1)) {
      const at = MERGE_OPENS[slot].at(tier)!;
      expect(at).toBeGreaterThanOrEqual(TIER_OPENS.at(tier)!);
      const item = itemKey(place('rook', slot), tier);
      const s = { ...bag({ [item]: 3 }, { [slot]: item }), ...won(at - 1) };
      const action = { kind: 'merge', item } as const;
      expect(infoFor(s).bag[0]!.merges).toBe(false);
      expect(mergeOf(s, item)?.opensAt).toBe(at);
      expect(apply(s, action)).toBeNull();
      expect(apply(s, { kind: 'merge-all' })).toBeNull();
      const open = { ...s, ...won(at) };
      expect(infoFor(open).bag[0]!.merges).toBe(true);
      expect(tierOf(apply(open, action)!.worn[slot])).toBe(tier + 1);
      expect(!!apply(open, { kind: 'merge-all' })).toBe(tier + 1 < WONDER_TIER);
    }
  });

  it('leaves a place to earn after each gate even with saved chests', () => {
    for (const tier of ITEM_TIERS.slice(1)) {
      const at = TIER_OPENS[tier - 1]!;
      expect(MERGE_OPENS.glove[tier - 1]!).toBeGreaterThan(at);
      const s = { ...armed('rook-0'), ...won(at), crates: { prime: 1, salvage: 1 }, sinceEpic: 9, sinceMyth: 149 };
      for (let opened = 0; opened < 100; opened++) {
        for (const crate of ['prime', 'salvage'] as const) {
          const { drops } = openCrate({ ...s, opened }, crate)!;
          expect(drops.some(key => key.includes('-glove:') && tierOf(key) >= tier)).toBe(false);
        }
      }
    }
  });

  it('keeps S out of early chests even on a guaranteed opening', () => {
    for (const n of [0, 5, WONDER.from - 2]) {
      const s = { ...armed('rook-0'), ...won(n), crates: { prime: 1, salvage: 1 }, sinceEpic: 9, sinceMyth: 149 };
      for (let opened = 0; opened < 200; opened++) {
        expect(openCrate({ ...s, opened }, 'prime')!.drops.every(k => tierOf(k) < 5)).toBe(true);
      }
    }
  });

  it('suggests the worn SSS piece and leaves the choice to the player', () => {
    const item = 'rook-core:7';
    const s = { ...bag({ [item]: 3, 'rook-0:1': 1 }, { core: item, gun: 'rook-0:1' }), ...won(35) };
    expect(handMerge(s)).toBe(item);
    expect(infoFor(s).next.text).toMatch(/^Merge /);
    expect(apply(s, { kind: 'merge-all' })).toBeNull();
    expect(apply(s, { kind: 'merge', item })!.worn.core).toBe('rook-core:8');
  });

  it('merges only into tiers that are open', () => {
    const s: Save = { ...bag({ 'hive-core:1': 9 }), ...won(1) }, once = apply(s, { kind: 'merge-all' })!;
    expect(infoFor(s).merges).toBe(3);
    expect(once.bag).toEqual({ 'hive-core:2': 3 });
    expect(apply(once, { kind: 'merge-all' })).toBeNull();
    expect(apply(once, { kind: 'merge', item: 'hive-core:2' })).toBeNull();
    expect(infoFor(once).mergeOf('hive-core:2')).toMatchObject({ opensAt: 3, have: 3 });
    expect(infoFor(once)).toMatchObject({ merges: 0, bag: [{ merges: false }] });
    expect(apply({ ...once, ...won(3) }, { kind: 'merge', item: 'hive-core:2' })!.bag).toEqual({ 'hive-core:3': 1 });
  });
});

describe('the Star chest', () => {
  const rich = { ...newSave(), runs: 60, coins: 1e6, stagesWon: STAGES.slice(0, 20).map(s => s.id), bag: { 'rook-0:1': 1 }, worn: { ...newSave().worn, gun: 'rook-0:1' as const } };
  it('can be bought only when Legendary items are open, and costs about four Prime chests', () => {
    expect(apply({ ...rich, stagesWon: STAGES.slice(0, 8).map(s => s.id) }, { kind: 'buy-crate', crate: 'star' })).toBeNull();
    const s = apply(rich, { kind: 'buy-crate', crate: 'star' })!;
    expect(s.crates.star).toBe(1);
    expect(rich.coins - s.coins).toBe(4 * infoFor(rich).crateCost.prime);
    expect(clean(s)!.crates.star).toBe(1);
  });
  it('keeps both promises, holds a weapon, and leaves the Prime promise alone', () => {
    let s: ReturnType<typeof clean> = { ...rich, crates: { salvage: 0, prime: 0, star: 400 }, sinceLegend: 7, sinceMyth: 9 }, legend = 0, myth = 0, legends = 0, myths = 0;
    for (let i = 0; i < 400; i++) {
      const out = openCrate(s!, 'star')!, best = Math.max(...out.drops.map(tierOf));
      expect(out.drops.some(k => isGun(k))).toBe(true);
      legend = best >= 8 ? 0 : legend + 1; myth = best >= 9 ? 0 : myth + 1;
      legends += Number(best === 8); myths += Number(best === 9);
      expect(legend).toBeLessThan(6); expect(myth).toBeLessThan(25);
      s = clean(out.save);
    }
    expect(s!.sinceLegend).toBe(7);
    expect(legends / 400).toBeGreaterThan(.12); expect(legends / 400).toBeLessThan(.32);
    expect(myths / 400).toBeGreaterThan(.04); expect(myths / 400).toBeLessThan(.12);
  });
});
