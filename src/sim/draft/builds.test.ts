import { expect, it } from 'vitest';
import type { FamilyId, RunConfig } from '../../contracts';
import { CARDS, familySteps, FAMILIES, PLANS } from '../../data';
import { createBattle, type Battle } from '../core/battle';
import { config } from '../core/fixtures';
import { hash } from '../core/hash';
import { draft } from './index';

const start = (change: Partial<RunConfig> = {}) => createBattle({ ...config, plans: true, revision20: true, revision23: true, revision24: true, ...change }, draft);
const family = (id: string) => CARDS.find(c => c.id === id)!.family;
const offers = (run: Battle) => run.state.draft?.offers ?? [];
/** One choice of cards that counts `worth` times. */
function choose(run: Battle, worth: number, want: (id: string) => boolean = () => true) {
  run.state.picksOwed = worth;
  draft.open(run);
  const card = offers(run).find(want) ?? offers(run)[0]!;
  draft.command(run, { kind: 'pick', card });
  return card;
}

it('gives one step for a pick, however often the card counts', () => {
  const run = start({ seed: 4 });
  const card = choose(run, 3, id => !!family(id)), own = family(card)!;
  expect(run.state.cards.length).toBeGreaterThanOrEqual(3);
  expect(run.state.picked).toEqual([card]);
  expect(run.state.steps![own]).toBe(1);
  expect(Object.values(run.state.steps!).reduce((a, b) => a + b)).toBe(1);
  expect(familySteps(run.state)).toBe(run.state.steps);
});

it('leaves the older rule alone for runs without the new one', () => {
  const run = start({ seed: 4, revision24: false });
  const card = choose(run, 3, id => !!family(id));
  expect(run.state.steps).toBeUndefined();
  expect(familySteps(run.state)[family(card)!]).toBe(3);
});

it('always brings a started build back until it is finished', () => {
  for (const { id } of FAMILIES) for (let seed = 1; seed <= 6; seed++) {
    const run = start({ seed, wish: id });
    draft.open(run, 'planner');
    expect(offers(run)).toContain(`plan-${id}`);
    draft.command(run, { kind: 'pick', card: `plan-${id}` });
    expect(run.state.steps![id]).toBe(1);
    let picks = 0;
    while (run.state.steps![id] < 6 && picks < 12) {
      run.state.wave = 2 + picks++;
      choose(run, 1 + picks % 3, card => family(card) === id);
    }
    // At most one hand on the way may be without it.
    expect(picks, `${id} ${seed}`).toBeLessThanOrEqual(6);
  }
});

it('offers three different choices after the first wave, the wanted build first', () => {
  let trades = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const run = start({ seed, wish: 'ice' });
    draft.open(run, 'planner');
    const plans = offers(run).map(id => PLANS.find(p => `plan-${p.id}` === id)!);
    expect(new Set(plans).size).toBe(3);
    expect(plans[0]!.family).toBe('ice');
    expect(plans[1]!.family).not.toBeNull();
    trades += Number(!plans[2]!.family);
  }
  expect(trades).toBeGreaterThan(8);
  expect(trades).toBeLessThan(35);
});

it('replays the same way', () => {
  const play = () => { const run = start({ seed: 9, wish: 'shock' as FamilyId }); draft.open(run, 'planner'); draft.command(run, { kind: 'pick', card: 'plan-shock' }); for (let i = 0; i < 6; i++) choose(run, 3); return hash(run); };
  expect(play()).toBe(play());
});
