import { expect, it } from 'vitest';
import type { RunConfig } from '../../contracts';
import { CARDS, CROWD_ONLY, purpose, TUNING } from '../../data';
import { createBattle } from '../core/battle';
import { config } from '../core/fixtures';
import type { Run } from '../run';
import { draft } from './index';

function start(seed: number, options: Partial<RunConfig> = {}) {
  const r = createBattle({ ...config, seed, gunTier: 2, revision20: true, ...options }, draft);
  r.state.level = 6;
  return r;
}
const offers = (r: Run) => r.state.draft!.offers;
const card = (id: string) => CARDS.find(c => c.id === id)!;
function open(r: Run) {
  r.state.picksOwed = 1;
  draft.open(r);
  return offers(r);
}

it('preserves the pre-revision deal, reroll, ban, next hand and replay hashes', () => {
  for (const revision20 of [undefined, false]) {
    const r = start(45, { revision20 });
    expect(open(r)).toEqual(['build-lance-laser', 'build-cryo-beam', 'undertow']);
    expect(draft.hash(r, 123)).toBe(2063647137);
    draft.command(r, { kind: 'reroll' });
    expect(offers(r)).toEqual(['rank-seeker-missiles', 'static', 'power-big']);
    draft.command(r, { kind: 'ban', card: 'static' });
    expect(offers(r)).toEqual(['rank-seeker-missiles', 'backfill', 'power-big']);
    expect(draft.hash(r, 123)).toBe(1815154942);
    draft.command(r, { kind: 'skip' });
    expect(open(r)).toEqual(['build-lance-laser', 'extra-missiles', 'giant-hunter']);
    expect([draft.hash(r, 123), r.draftRng.state]).toEqual([3007408989, 3790224678]);
  }
});

it('keeps both recent hands fresh through rerolls and in-place bans, independently of combat RNG', () => {
  function play(seed: number, advance: boolean) {
    const r = start(seed, { ready: config.loadout.slice(1).map(weapon => ({ weapon, rank: 1 })) });
    if (advance) r.combatRng.float();
    const first = open(r), hash = draft.hash(r, 123);
    draft.command(r, { kind: 'reroll' });
    expect(draft.hash(r, 123)).not.toBe(hash);
    const rolled = offers(r);
    draft.command(r, { kind: 'ban', card: rolled[1]! });
    const changed = offers(r);
    expect(changed[0]).toBe(rolled[0]);
    expect(changed[2]).toBe(rolled[2]);
    draft.command(r, { kind: 'skip' });
    const next = open(r);
    expect(new Set([...first, ...rolled, changed[1], ...next]).size).toBe(10);
    for (const hand of [first, rolled, changed, next]) {
      expect(hand.some(id => id.startsWith('rank-'))).toBe(true);
      expect(new Set(hand.map(id => purpose(card(id)))).size).toBe(3);
    }
    return [first, rolled, changed, next, draft.hash(r, 123)];
  }
  for (let seed = 0; seed < 24; seed++) expect(play(seed, false)).toEqual(play(seed, true));
});

it('keeps Double Barrel and its guaranteed rank while rotating the other two choices', () => {
  const r = start(1, { robot: 'rusty', loadout: ['popgun'], gunTier: 0 });
  draft.begin(r, ['rank-popgun']);
  expect(r.state.weapons[0]!.rank).toBe(2);
  const seen = new Set<string>();
  for (let i = 0; i < 3; i++) {
    const hand = open(r);
    expect(hand).toContain('rank-popgun');
    for (const id of hand) {
      expect(['common', 'rare']).toContain(card(id).rarity);
      expect(id).not.toBe('quick-charge');
      seen.add(id);
    }
    draft.command(r, { kind: 'skip' });
  }
  expect(seen.size).toBe(7);
});

it('favours a reachable family step without making it the only rank offered across seeds', () => {
  function iceRanks(worth: number) {
    let count = 0;
    for (let seed = 0; seed < 40; seed++) {
      const r = start(seed, { loadout: ['seeker-missiles', 'cryo-beam'], ready: [{ weapon: 'cryo-beam', rank: 1 }] });
      draft.begin(r, ['ice-rounds']);
      r.state.picksOwed = worth;
      draft.open(r);
      if (offers(r)[0] === 'rank-cryo-beam') count++;
    }
    return count;
  }
  const singles = iceRanks(1), doubles = iceRanks(2);
  expect(doubles).toBeGreaterThan(singles);
  expect(doubles).toBeLessThan(40);
});

it('keeps plan, progression, core rarity and a ready fusion even on a reroll', () => {
  const r = start(5, { ready: [{ weapon: 'lance-laser', rank: TUNING.fusion.rank }] });
  r.state.weapons[0]!.rank = TUNING.fusion.rank;
  r.state.plan = 'city';
  r.state.cores = 1;
  open(r);
  for (let i = 0; i < 2; i++) {
    const hand = offers(r);
    expect(hand).toContain('fusion-yellow');
    expect(hand.some(id => card(id).family === 'city')).toBe(true);
    expect(hand.some(id => /^(rank|build)-/.test(id))).toBe(true);
    expect(hand.every(id => card(id).rarity !== 'common')).toBe(true);
    if (!i) draft.command(r, { kind: 'reroll' });
  }
});

it('removes wasted heals and checks live effects at the copier even beyond the copy cap', () => {
  const r = start(4, { robot: 'juno', loadout: ['scorch-jet'] });
  draft.open(r, 'mechanic');
  expect(offers(r)).toEqual(['open-hood', 'good-parts']);
  draft.command(r, { kind: 'skip' });
  r.state.hp--;
  draft.open(r, 'mechanic');
  expect(offers(r)).toContain('patch-up');
  draft.command(r, { kind: 'skip' });
  r.state.cards.push('firebreak', 'shatter', 'giant-hunter', 'giant-hunter');
  r.state.wave = TUNING.waves - 1;
  draft.open(r, 'copier');
  expect(offers(r)).toEqual(['giant-hunter']);
  draft.command(r, { kind: 'skip' });
  r.state.cards.length = 0;
  expect(open(r).some(id => CROWD_ONLY.has(id) || id === 'firebreak')).toBe(false);
});

it('uses every available Endless fallback before repeating, with no skill or turrets', () => {
  const r = start(17, { endless: true, revision17: true, revision18: true, gunTier: 0 });
  for (const c of CARDS) if (!c.visitor && !c.spare) r.state.cards.push(...Array<string>(c.maxCopies).fill(c.id));
  const first = open(r);
  draft.command(r, { kind: 'skip' });
  const second = open(r);
  expect(new Set([...first, ...second])).toEqual(new Set(['spare-blast', 'spare-city', 'spare-fire', 'spare-ice', 'spare-shock', 'spare-plain']));
  draft.command(r, { kind: 'reroll' });
  expect([...offers(r)].sort()).toEqual([...first].sort());
});
