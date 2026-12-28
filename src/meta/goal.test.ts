import { expect, it } from 'vitest';
import { SETS, SLOTS, type ItemKey, type RunResult, type Save, type SetId } from '../contracts';
import { STAGES } from '../data';
import { chosenGoal } from '../data/goal';
import { goalView, suggestion } from '../ui/menu/inventory';
import { apply, finishRun, runConfig } from './index';
import { infoFor } from './info';
import { setOf } from './items';
import { clean, newSave } from './save';

function player(worn: Partial<Save['worn']>, spares: Save['bag'] = {}, won = 50): Save {
  const s = newSave(), bag = { ...spares };
  for (const key of Object.values(worn)) if (key) bag[key] = (bag[key] ?? 0) + 1;
  return { ...s, runs: 20, stagesWon: STAGES.slice(0, won).map(d => d.id), guns: ['rook-0'], bag, worn: { ...s.worn, ...worn } };
}
const base = () => player({ gun: 'rook-0:4', helmet: 'nix-helmet:4' }, { 'juno-helmet:4': 1, 'hive-helmet:4': 2 });
const goal = (s: Save, set: SetId = 'juno') => apply(s, { kind: 'goal', set })!;

it('keeps the picked goal through a reload, and has none before', () => {
  expect(chosenGoal(base())).toBeNull();
  expect(chosenGoal(clean(JSON.parse(JSON.stringify(goal(base()))))!)).toBe('juno');
});

it('lifts the goal piece first when merging, without using up the worn one', () => {
  const before = apply(base(), { kind: 'merge-all' })!, after = apply(goal(base()), { kind: 'merge-all' })!;
  expect(before.bag['juno-helmet:5' as ItemKey]).toBeUndefined();
  expect(after.bag['juno-helmet:5' as ItemKey]).toBe(1);
  expect(after.bag['nix-helmet:4' as ItemKey]).toBe(1);
});

it('never feeds the best goal piece of a place to another set', () => {
  const s = player({ gun: 'rook-0:4', pack: 'rook-pack:4' }, { 'juno-pack:4': 1, 'hive-pack:4': 1 });
  expect(apply(goal(s), { kind: 'merge-all' })?.bag['juno-pack:4' as ItemKey] ?? goal(s).bag['juno-pack:4' as ItemKey]).toBe(1);
});

it('prefers the goal between equals, but never breaks a set bonus for it', () => {
  const s = player({ gun: 'rook-0:4', helmet: 'nix-helmet:4' }, { 'juno-helmet:4': 1 });
  expect(infoFor(s).slots.helmet.better).toBeNull();
  expect(infoFor(goal(s)).slots.helmet.better).toBe('juno-helmet:4');
  const pair = player({ gun: 'rook-0:4', helmet: 'nix-helmet:4', core: 'nix-core:4' }, { 'juno-helmet:4': 1 });
  expect(infoFor(goal(pair)).slots.helmet.better).toBeNull();
});

it('brings a missing piece of the goal in every battle with a find', () => {
  const s = goal(player({ gun: 'rook-0:4' }, {}, 12));
  for (let seed = 1; seed <= 40; seed++) {
    const config = runConfig(s, { stage: 13, endless: false, seed });
    const result: RunResult = { won: false, wavesCleared: 9, ticks: 5000, level: 3, kills: 60, hp: 0, maxHp: 85, bombs: { popped: 0, landed: 0 }, perfects: 0, powerDamage: 0,
      damageByWeapon: {}, damageByTurret: {}, fusions: [], cards: [], elites: 0, bosses: [], blocked: 0, coins: 0, config };
    const { rewards } = finishRun(s, result);
    expect(rewards.items.some(key => setOf(key) === 'juno')).toBe(true);
  }
});

it('tells for each place what to do next', () => {
  const save = player({ gun: 'juno-0:4', helmet: 'nix-helmet:4', armour: 'nix-armour:4' }, { 'juno-helmet:4': 1, 'juno-armour:2': 1 });
  const view = goalView({ save, info: infoFor(save) }, 'juno'), of = Object.fromEntries(view.slots.map(s => [s.slot, s.state]));
  expect(of).toEqual({ gun: 'on', pack: 'find', core: 'find', glove: 'find', helmet: 'ready', armour: 'raise' });
  expect(view.done).toBe(1);
});

it('has a goal for every set, with a full power of its own', () => {
  for (const set of SETS) {
    const save = goalSave(set);
    expect(goalView({ save, info: infoFor(save) }, set)).toMatchObject({ done: 6, armour: 4 });
  }
});
const goalSave = (set: typeof SETS[number]) => player(Object.fromEntries(SLOTS.map(slot => [slot, `${set}-${slot === 'gun' ? 0 : slot}:4`])) as Save['worn']);

it('completes the set in one press, though each swap alone would break a small bonus', () => {
  const worn = { gun: 'juno-0:5', pack: 'juno-pack:5', core: 'juno-core:5', glove: 'juno-glove:5', armour: 'rook-armour:5', helmet: 'rook-helmet:5' } as const;
  const bag = { 'juno-armour:5': 1, 'juno-helmet:5': 1 }, s = player(worn, bag);
  expect((apply(s, { kind: 'wear-best' }) ?? s).worn).toEqual(s.worn);
  const ready = goal(s);
  expect(suggestion({ save: ready, info: infoFor(ready) })).toEqual({ kind: 'wear-best', title: 'Complete your Laser set', whole: true });
  const after = apply(ready, { kind: 'wear-best' })!;
  expect(goalView({ save: after, info: infoFor(after) }, 'juno').done).toBe(6);
  expect(infoFor(after).power).toBeGreaterThan(infoFor(ready).power);
  expect((apply(after, { kind: 'wear-best' }) ?? after).worn).toEqual(after.worn);
});

it('takes the weapon of the set only as the last piece, and never one of a lower tier', () => {
  const rest = { pack: 'bram-pack:5', core: 'bram-core:5', glove: 'bram-glove:5', armour: 'bram-armour:5' } as const;
  const last = goal(player({ gun: 'nix-2:5', ...rest, helmet: 'bram-helmet:5' }, { 'bram-0:5': 1 }), 'bram');
  expect(suggestion({ save: last, info: infoFor(last) })).toMatchObject({ title: 'Complete your Fortress set' });
  expect(apply(last, { kind: 'wear-best' })!.worn.gun).toBe('bram-0:5');
  const early = goal(player({ gun: 'nix-2:5', ...rest, helmet: 'rook-helmet:5' }, { 'bram-0:5': 1 }), 'bram');
  expect((apply(early, { kind: 'wear-best' }) ?? early).worn.gun).toBe('nix-2:5');
  const lower = goal(player({ gun: 'nix-2:5', ...rest, helmet: 'bram-helmet:5' }, { 'bram-0:4': 1 }), 'bram');
  expect((apply(lower, { kind: 'wear-best' }) ?? lower).worn.gun).toBe('nix-2:5');
});

it('gives up nothing bigger for the goal: no tier, and no bonus of four pieces', () => {
  const four = player({ gun: 'juno-0:5', pack: 'juno-pack:5', core: 'rook-core:5', glove: 'rook-glove:5', armour: 'rook-armour:5', helmet: 'rook-helmet:5' }, { 'juno-armour:5': 1, 'juno-helmet:5': 1 });
  expect((apply(goal(four), { kind: 'wear-best' }) ?? four).worn).toEqual(four.worn);
  const lower = player({ gun: 'juno-0:5', pack: 'juno-pack:5', core: 'juno-core:5', glove: 'juno-glove:5', armour: 'rook-armour:5', helmet: 'rook-helmet:5' }, { 'juno-armour:5': 1, 'juno-helmet:4': 1 });
  expect(apply(goal(lower), { kind: 'wear-best' })?.worn.helmet ?? 'rook-helmet:5').toBe('rook-helmet:5');
});
