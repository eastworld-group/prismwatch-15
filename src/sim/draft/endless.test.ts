import { expect, it } from 'vitest';
import type { RunConfig } from '../../contracts';
import { CARDS, TUNING } from '../../data';
import { createBattle } from '../core/battle';
import { config } from '../core/fixtures';
import { hash } from '../core/hash';
import { send, step } from '../core/step';
import { draft } from './index';

function reward(wave: number, options: Partial<RunConfig> = {}) {
  const run = createBattle({ ...config, endless: true, revision17: true, revision18: true, ...options }, draft);
  Object.assign(run.state, { wave, waveTick: 900, picksOwed: 5, cores: 4, plan: 'swarm', hp: 75, maxHp: 100 });
  draft.open(run);
  return run;
}

function trade(wave: number) {
  const run = reward(wave, { mobileRevision: true });
  draft.command(run, { kind: 'skip' });
  run.state.hp = 75;
  return run;
}

it.each([30, 60, 90])('keeps the normal reward and random stream before the optional wave %i trade', wave => {
  const old = reward(wave), run = reward(wave, { mobileRevision: true });
  expect(run.state.draft).toEqual(old.state.draft);
  const card = old.state.draft!.offers[0]!;
  for (const r of [old, run]) draft.command(r, { kind: 'pick', card });
  expect(old.state.phase).toBe('combat');
  expect(run.state.draft).toMatchObject({ visitor: 'planner', worth: 1 });
  const { offers } = run.state.draft!;
  expect(offers).toHaveLength(2);
  expect(offers.every(id => CARDS.some(c => c.id === id))).toBe(true);
  expect(run.state.cards).toEqual(old.state.cards);
  expect(run.state.picksOwed).toBe(5 - TUNING.cardsPerPick);
  expect(run.state.cores).toBe(old.state.cores);
  const before = hash(run);
  draft.command(run, { kind: 'reroll' });
  draft.command(run, { kind: 'ban', card: offers[0]! });
  draft.command(run, { kind: 'pick', card: 'plan-collector' });
  expect(hash(run)).toBe(before);
  draft.command(run, { kind: 'skip' });
  expect(run.state).toMatchObject({ draft: null, phase: 'combat', hp: old.state.hp, plan: 'swarm' });
  expect(run.build.stats).toEqual(old.build.stats);
  expect(run.draftRng.state).toBe(old.draftRng.state);
});

it('never adds a stop to campaign, unflagged saves or other boss clears', () => {
  for (const run of [reward(30, { endless: false, mobileRevision: true }), reward(60), reward(90, { mobileRevision: false }),
    ...[15, 45, 75, 120].map(wave => reward(wave, { mobileRevision: true }))]) {
    draft.command(run, { kind: 'skip' });
    expect(run.state.phase).toBe('combat');
  }
});

it('scales the current build once, including the price, without replacing the original plan', () => {
  const fortress = trade(30), glass = trade(30);
  draft.command(fortress, { kind: 'pick', card: 'plan-fortress' });
  expect(fortress.state).toMatchObject({ hp: 110, maxHp: 135, plan: 'swarm', cards: [], draft: null });
  expect(fortress.build.stats['fire-rate']).toBeCloseTo(0.9);
  glass.build.stats.damage = 12;
  glass.state.hp = 12;
  draft.command(glass, { kind: 'pick', card: 'plan-glass' });
  expect(glass.state).toMatchObject({ hp: 1, maxHp: 75, plan: 'swarm', cards: [], draft: null });
  expect(glass.build.stats.damage).toBeCloseTo(12 * 1.18);
  expect(glass.state.endlessBonuses?.damage).toBeCloseTo(12 * 0.18);

  const hunter = trade(60), gun = trade(60);
  draft.command(hunter, { kind: 'pick', card: 'plan-boss-hunter' });
  expect(hunter.build.stats).toMatchObject({ 'boss-damage': 1.45, 'power-rate': 0.75 });
  draft.command(gun, { kind: 'pick', card: 'plan-big-gun' });
  expect(gun.build.stats).toMatchObject({ 'boss-damage': 0.85, 'power-rate': 1.55 });

  const patch = trade(90), hot = trade(90);
  draft.command(patch, { kind: 'pick', card: 'patch-up' });
  expect(patch.state).toMatchObject({ hp: 135, maxHp: 160 });
  expect(patch.build.stats.damage).toBeCloseTo(0.85);
  draft.command(hot, { kind: 'pick', card: 'hot-goods' });
  expect(hot.build.stats).toMatchObject({ 'fire-rate': 1.25, 'power-rate': 0.6 });
});

it('replays consecutive picks at the same tick and advances exactly one wave on Auto', () => {
  const play = () => {
    const run = reward(60, { mobileRevision: true });
    const { tick } = run.state;
    run.state.aim.auto = true;
    send(run, { tick, seq: 0, kind: 'pick', card: run.state.draft!.offers[0]! });
    step(run);
    expect(run.state).toMatchObject({ tick, phase: 'draft', wave: 60 });
    const open = hash(run);
    send(run, { tick, seq: 1, kind: 'pick', card: run.state.draft!.offers[0]! });
    step(run);
    expect(run.state).toMatchObject({ tick, phase: 'combat', wave: 61, aim: { auto: true } });
    return [open, hash(run)];
  };
  expect(play()).toEqual(play());
});
