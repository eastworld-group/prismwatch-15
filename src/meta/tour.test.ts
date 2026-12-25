import { describe, expect, it } from 'vitest';
import type { RunResult, Save } from '../contracts';
import { ACHIEVEMENTS, ASCENSION, MILESTONES, STAGES } from '../data';
import { endlessPay, TOUR } from '../data/tour';
import { apply, createMeta, finishRun, runConfig } from './index';
import { clean, newSave, pack, unpack } from './save';
import { beaten, nextWorld } from './tour';
import { loadRun, REPLAY_VERSION, storeRun } from './run';

const all = STAGES.map(d => d.id);
const ready = clean({
  ...newSave(), stagesWon: all, ascension: 1, runs: 200, bag: { 'rook-0:9': 1 }, worn: { gun: 'rook-0:9' },
  stars: Object.fromEntries(all.map(id => [id, [0, 1, 2]])), achievements: ACHIEVEMENTS.map(a => a.id),
  milestones: all.flatMap(id => MILESTONES.map(m => `${id}:${m.wave}`)),
})!;

function run(s: Save, stage = 50, endlessWave = 0, seed = 19): RunResult {
  return {
    config: runConfig(s, { stage, seed, endless: !!endlessWave }), won: !endlessWave, wavesCleared: endlessWave ? endlessWave - 1 : 15,
    ticks: 1, level: 1, kills: 1, hp: 0, maxHp: 85, cards: [], bosses: [], blocked: 0, coins: 0, fusions: [], elites: 0,
    bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0, damageByWeapon: {}, damageByTurret: {},
  };
}

describe('Ascension tours', () => {
  it('starts after the first campaign finish, follows gaps and never pays for a repeat or loss', () => {
    const before = { ...ready, stagesWon: all.slice(0, -1), ascension: 0 };
    const opened = finishRun(before, run(before)).save;
    expect(opened.ascension).toBe(1);
    expect(nextWorld(opened)).toBe(5);
    const first = finishRun(opened, run(opened));
    expect(first.save.ascensionBest).toBe(0);
    expect(first.rewards.crates).toEqual([{ crate: 'prime', why: 'Ascension 1 · Stage 50' }]);
    const s = first.save;
    for (const r of [run(s), run(s, 4), { ...run(s, 5), won: false }]) {
      const out = finishRun(s, r);
      expect(out.save.tourWins).toEqual([50]);
      expect(out.rewards.crates).toEqual([]);
    }
    const five = finishRun(s, run(s, 5)).save;
    const plain = apply(five, { kind: 'ascension', level: 0 })!;
    expect(nextWorld(plain)).toBeUndefined();
    expect(nextWorld(apply(unpack(pack(plain))!, { kind: 'ascension', level: 1 })!)).toBe(10);
  });

  it('pays ten Primes and one sure piece per level in reverse order, then stops', () => {
    let s = ready;
    for (let level = 1; level <= ASCENSION.length; level++) {
      for (const stage of [...TOUR].reverse()) {
        const out = finishRun(s, run(s, stage));
        expect(out.rewards.crates.filter(c => c.why.startsWith('Ascension')).map(c => c.crate)).toEqual(['prime']);
        expect(out.rewards.items.filter(k => /:[89]$/.test(k)).map(k => k.at(-1))).toEqual(stage === 5 ? [level < 5 ? '8' : '9'] : []);
        s = unpack(pack(out.save))!;
      }
      expect(s.ascensionBest).toBe(level);
      expect(s.ascension).toBe(Math.min(level + 1, 10));
      expect(s.tourWins).toBeUndefined();
    }
    expect(beaten(s)).toEqual(TOUR);
    expect(finishRun(s, run(s)).rewards.crates).toEqual([]);
    expect(apply(s, { kind: 'ascension', level: 11 })).toBeNull();
  });

  it('resumes the saved seed, settles with the win and cannot repay a closed run', () => {
    const data = new Map<string, string>();
    const box = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => data.set(k, v) };
    const s = { ...ready, tourWins: TOUR.slice(0, -1), luck: 421 };
    const r = run(s);
    box.setItem('prismwatch.v6.a', pack(s));
    expect(storeRun(box, { version: REPLAY_VERSION, config: r.config, tick: 100, wave: 1, commands: [], hash: 0 })).toBe(true);
    const restored = createMeta(box);
    expect(restored.finish({ ...r, config: loadRun(box)!.config }, 19)).toEqual(finishRun(s, r).rewards);
    const again = createMeta(box);
    expect(again.finish(r, 19)).toBeNull();
    expect(again.save.ascensionBest).toBe(1);
    expect(again.save.bag).toEqual(restored.save.bag);
  });

  it('keeps old wins and repairs partial tours without merging levels', () => {
    const old = clean({ ...ready, ascensionBest: 4, ascension: 3 })!;
    expect(beaten(old)).toEqual(TOUR);
    expect(finishRun(old, run(old)).rewards.crates).toEqual([]);
    const s = clean({ ...old, ascension: 99, tourWins: [5, 5, 14, 0, 55, '15', 30, null] })!;
    expect(s).toMatchObject({ ascension: 5, ascensionBest: 4, tourWins: [5, 30] });
    expect(clean({ ...s, ascensionBest: 10 })!.tourWins).toBeUndefined();
    expect(clean({ ...s, tourWins: {} })!.tourWins).toBeUndefined();
  });
});

describe('Endless', () => {
  it('pays on reaching each goal, including crossed goals, only once across reloads', () => {
    const go = (s: Save, wave: number) => finishRun(s, run(s, 50, wave));
    expect(go(ready, 14).rewards.crates).toEqual([]);
    const first = go(ready, 15);
    expect(first.rewards.crates.map(c => c.crate)).toEqual(['salvage']);
    expect(go(first.save, 15).rewards.crates).toEqual([]);
    const rest = go(unpack(pack(first.save))!, 100);
    expect(rest.rewards.crates.map(c => c.crate)).toEqual(['salvage', 'prime', 'prime', 'prime', 'prime']);
    const extra = go(unpack(pack(rest.save))!, 120);
    expect(extra.rewards.crates.map(c => c.crate)).toEqual(['prime']);
    expect(go(extra.save, 120).rewards.crates).toEqual([]);
    expect(rest.save.tourWins).toBeUndefined();
  });

  it('bounds repeatable pay even with extreme field income and many blocks', () => {
    const s = { ...ready, ascension: 0, bestEndless: 120 };
    const pay = (wave: number) => finishRun(s, { ...run(s, 50, wave), coins: 999999, blocked: 9999, elites: 1 }).rewards;
    const campaign = finishRun(s, run(s)).rewards;
    expect(pay(16).coins).toBeLessThan(campaign.coins);
    expect(pay(16).items.length).toBeLessThan(campaign.items.length);
    expect(pay(121).coins).toBeGreaterThan(pay(61).coins);
    expect(pay(227).coins).toBeGreaterThan(pay(226).coins);
    expect(pay(227).coins).toBeLessThan(999999);
    expect(pay(121).items).toEqual(pay(61).items);
    expect(run(s, 50, 1).config.smoothEndless).toBe(true);
  });
});

it('keeps the Endless payout in sync with the HUD beyond wave 60 and leaves item drops bounded', () => {
  const s = { ...ready, ascension: 0, orders: [], bestEndless: 300 };
  for (const wave of [1, 15, 16, 30, 31, 45, 46, 60, 61, 120, 225, 226]) {
    const r = { ...run(s, 50, wave + 1), coins: 2300, blocked: 40 };
    const { rewards, save } = finishRun(s, r);
    const expected = endlessPay(50, wave, r.coins, r.blocked, r.config.revision21);
    expect(rewards.coins).toBe(expected.total);
    expect(save.coins - s.coins).toBe(expected.total);
    expect(rewards.parts.find(p => p.label === wave + (wave === 1 ? ' wave' : ' waves'))?.amount).toBe(expected.pay);
    expect(rewards.crates).toEqual([]);
  }
});

it('banks cleared waves without kills and only awards milestones actually entered', () => {
  const save = { ...ready, ascension: 0, orders: [], bestEndless: 0 };
  const result = { ...run(save, 50, 15), kills: 0, cashedOut: true, cashOutWave: 14 };
  const draft = finishRun(save, result);
  expect(draft.save.bestEndless).toBe(14);
  expect(draft.rewards.coins).toBe(endlessPay(50, 14, 0, 0).total);
  expect(draft.rewards.crates).toEqual([]);
  const combat = finishRun(save, { ...result, cashOutWave: 15 });
  expect(combat.save.bestEndless).toBe(15);
  expect(combat.rewards.crates.map(c => c.crate)).toEqual(['salvage']);
});

it('repeats the boss bounty without repeating chests or adding gear beyond 60 clears', () => {
  const s = { ...ready, ascension: 0, orders: [], bestEndless: 300 };
  const collect = (save: Save, clears: number) => finishRun(save, run(save, 50, clears + 1));
  // Isolate the run quote from new missions assigned after the first clear.
  const first = collect(s, 75), repeat = collect({ ...first.save, orders: [] }, 75);
  expect(repeat.rewards.coins).toBe(first.rewards.coins);
  expect(repeat.rewards.coins - collect(s, 74).rewards.coins).toBe(810);
  expect(repeat.rewards.crates).toEqual([]);
  // The guaranteed catch-up slot can change when the first run adds gear.
  expect(repeat.rewards.items).toHaveLength(collect(s, 60).rewards.items.length);
});
