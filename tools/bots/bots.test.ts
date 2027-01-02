import { expect, it } from 'vitest';
import { createMeta } from '../../src/meta';
import { createSim } from '../../src/sim';
import { newSave, toText } from '../../src/meta/save';
import { planOf, career, careerReport, spend } from './career';
import { simulate } from './play';

const fresh = () => createMeta({ getItem: () => null, setItem() {} }).runConfig({ stage: 1, endless: false, seed: 7 });

it('plays the same run twice with the same end', () => {
  expect(simulate(createSim, 'human', fresh())).toEqual(simulate(createSim, 'human', fresh()));
});
it('a new player loses the first runs but always comes home with something to buy', () => {
  const { runs, error } = career(createSim, 1, 4, 'random');
  expect(error).toBeUndefined();
  expect(runs[0]!.won).toBe(false);
  for (const run of runs) expect(run.bought).toBeGreaterThan(0);
  expect(runs[3]!.power).toBeGreaterThan(runs[0]!.power);
});

it.each([1, 2, 4] as const)('delays the human turn by 0.2 real seconds at x%i', speed => {
  const turns: number[] = [];
  simulate(config => {
    const sim = createSim(config);
    return {
      ...sim,
      send(c) {
        if (c.kind === 'aim') turns.push(c.tick);
        sim.send(c);
      },
    };
  }, 'human', fresh(), speed);
  expect(turns.length).toBeGreaterThan(2);
  const interval = 30 * speed;
  // Before the first card choice, where no boss has changed the clock.
  expect(turns.slice(0, 3).every(tick => tick % interval === 12 * speed)).toBe(true);
  expect(turns.some((tick, i) => i && tick - turns[i - 1]! === interval)).toBe(true);
});

// This report runs four complete three-run careers alongside the build.
// The separate simulation speed gate measures throughput in isolation.
it('gives every player a favourite of the twelve weapons, records the timing and compares campaigns by weapon', { timeout: 15_000 }, () => {
  const players = Array.from({ length: 4 }, (_, i) => career(createSim, i + 1, 3, 'lazy'));
  expect(new Set(players.map(p => p.plan.gun)).size).toBe(4);
  expect(new Set(Array.from({ length: 24 }, (_, i) => planOf(i + 1).gun)).size).toBe(12);
  expect(players.every(c => !c.error && c.gunAt === 1)).toBe(true);
  const report = careerReport(players, 'lazy', 3, 1);
  expect(report).toContain('First weapon after run | 1 / 1 / 1');
  for (const name of ['Likes Rocket', 'Likes Prism', 'Likes Staff', 'Special weapon after run']) expect(report).toContain(name);
  for (const tier of ['B', 'A', 'S', 'SS', 'SSS']) expect(report).toContain('tier ' + tier + ' ');
  expect(report).toContain('First helper');
  expect(report).toContain('Won in run');
});

it('chooses the goal, builds immediately, moves on and spends on useful upgrades', () => {
  const meta = createMeta({ getItem: () => null, setItem() {} });
  meta.importText(toText({ ...newSave(), runs: 2 }));
  const blade = planOf(3);
  spend(meta, blade);
  expect(blade.gun).toBe('nix-0');
  expect(meta.save.worn.gun).toBe('nix-0:1');
  meta.act({ kind: 'goal', set: 'bram' });
  meta.importText(toText({ ...meta.save, runs: 15, stagesWon: [1, 2, 3, 4, 5], coins: 50000,
    crates: { prime: 2, salvage: 1 }, bag: { ...meta.save.bag, 'nix-0:3': 1, 'nix-pack:3': 1, 'bram-core:3': 1,
      'bram-helmet:3': 1, 'bram-armour:3': 1, 'bram-glove:3': 1, 'isla-helmet:1': 5 } }));
  const before = meta.info.power;
  expect(spend(meta, blade)).toBeGreaterThan(0);
  expect(meta.save).toMatchObject({ partner: 'bram', heroes: { bram: 1 }, crates: { prime: 0, salvage: 0 } });
  expect(meta.save.counts.merges).toBeGreaterThan(0);
  expect(meta.info.power).toBeGreaterThan(before);
  expect(meta.info.affordable.slots).toEqual([]);
  expect(meta.runConfig({ seed: 1, stage: 1, endless: false }).turrets).toHaveLength(4);
});

it('spends a one-upgrade budget on the largest power gain per coin', () => {
  const meta = createMeta({ getItem: () => null, setItem() {} });
  meta.importText(toText({ ...newSave(), runs: 1, coins: 18, levels: { ...newSave().levels, gun: 2 } }));
  const { info } = meta;
  const best = info.affordable.slots.map(slot => {
    const gain = info.powerAfter({ kind: 'level-slot', slot })! - info.power;
    return { slot, score: gain / info.slots[slot].cost! };
  }).sort((a, b) => b.score - a.score)[0]!;
  expect(spend(meta, planOf(2))).toBe(1);
  expect(meta.save.levels[best.slot]).toBe(info.slots[best.slot].level + 1);
});
