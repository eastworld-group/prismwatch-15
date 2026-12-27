import { describe, expect, it } from 'vitest';
import type { RunConfig, WeaponId } from '../../contracts';
import { CARDS, ROADS } from '../../data';
import { createSim } from '../../sim';
import { planFits, roadPrize, skipRepair } from './logic';
import { FORM_NAMES, rankBenefit } from '../../data/words';
import { GOALS, rankPicture, changesOf, goalOf, targetOf, weaponOf } from './preview';

const config: RunConfig = { seed: 3, stage: 1, robot: 'rook', gunTier: 6, loadout: ['seeker-missiles', 'siege-rocket', 'arc-coil'], effects: [], turrets: [], endless: false, ascension: 0 };
const card = (id: string) => CARDS.find((c) => c.id === id)!;
const state = (cards: string[] = [], weapons: [WeaponId, number][] = [['seeker-missiles', 1]]) => ({ ...createSim(config).state, cards, weapons: weapons.map(([weapon, rank]) => ({ weapon, rank, cooldown: 0, targets: [], ramp: 0, end: null })) });

describe('what a card says about itself', () => {
  it('names what every normal card works on and what it is good for', () => {
    for (const c of CARDS) {
      if (c.visitor) continue;
      expect(targetOf(c), c.id).not.toBe('');
      const goal = goalOf(c.effect);
      if (c.effect.kind !== 'rank') expect(GOALS[goal!], c.id).toBeDefined();
    }
  });
  it('puts a card with the one weapon it improves', () => {
    expect(weaponOf(card('backfill'))).toBe('seeker-missiles');
    expect(weaponOf(card('rank-arc-coil'))).toBe('arc-coil');
    expect(weaponOf(card('cluster'))).toBe('seeker-missiles');
    expect(weaponOf(card('power'))).toBeNull();
    expect(weaponOf(card('pair-hail'))).toBeNull();
  });
  it('previews the final rank and never runs beyond the last one', () => {
    const rank = card('rank-seeker-missiles');
    expect(changesOf(rank, state(), 2)).toEqual([{ label: 'Missiles', from: '4', to: '6' }, { label: 'Damage', from: '2.8', to: '4' }]);
    expect(changesOf(rank, state([], [['seeker-missiles', 3]]), 3)[0]?.to).toBe('4.8');
    expect(changesOf(rank, state([], [['seeker-missiles', 4]]), 3)).toEqual([]);
  });
  it('counts matching ranks twice at the smith and includes trade bonuses in both totals', () => {
    const rank = card('rank-seeker-missiles');
    const smith = { ...state(), draft: { visitor: 'smith' as const, level: 1, worth: 2, offers: [rank.id] } };
    expect(changesOf(rank, { ...smith, plan: 'swarm' })[1]).toEqual({ label: 'Damage', from: '2.8', to: '5.6' });
    expect(changesOf(rank, { ...smith, plan: 'glass' })[1]).toEqual({ label: 'Damage', from: '5', to: '7.2' });
  });
  it('uses the draft multiplier for shots, stat totals and skip repairs', () => {
    const triple = { ...state(), draft: { visitor: null, level: 1, worth: 3, offers: [] } };
    expect(changesOf(card('extra-missiles'), triple)[0]?.to).toBe('10');
    expect(changesOf(card('sharp-lock'), triple)[0]?.to).toBe('+50%');
    expect(skipRepair(triple)).toBe(3 * skipRepair(state()));
  });
  it('shows real numbers, before and after, with everything taken so far', () => {
    expect(changesOf(card('rank-seeker-missiles'), state())).toEqual([{ label: 'Missiles', from: '4', to: '5' }, { label: 'Damage', from: '2.8', to: '3.5' }]);
    expect(changesOf(card('sharp-lock'), state(['sharp-lock']))).toEqual([{ label: 'Total', from: '+25%', to: '+50%' }]);
    const plain = changesOf(card('rank-seeker-missiles'), state([], [['seeker-missiles', 2]]))[1]!;
    const strong = changesOf(card('rank-seeker-missiles'), state(['power', 'power'], [['seeker-missiles', 2]]))[1]!;
    expect(plain.label).toBe('Damage');
    expect(Number(strong.to)).toBeCloseTo(Number(plain.to) * 2.2, 0);
  });
  it('counts what behaviours add to their weapon', () => {
    expect(changesOf(card('extra-missiles'), state())).toEqual([{ label: 'Shots', from: '4', to: '6' }]);
    expect(changesOf(card('rank-seeker-missiles'), state(['extra-missiles']))).toEqual([{ label: 'Missiles', from: '6', to: '7' }, { label: 'Damage', from: '2.8', to: '3.5' }]);
    expect(changesOf(card('laser-split'), state([], [['lance-laser', 2]]))[0]).toEqual({ label: 'Beams', from: '1', to: '2' });
  });
  it('never shows one shot more as a loss', () => {
    for (const id of ['sidewind', 'third-barrel']) {
      const weapon = weaponOf(card(id))!;
      for (const [rank, worth] of [[1, 1], [3, 3]] as const) {
        const [first] = changesOf(card(id), state([], [[weapon, rank]]), worth);
        if (first) expect(Number(first.to), id).toBeGreaterThan(Number(first.from));
      }
    }
    expect(changesOf(card('sidewind'), state([], [['siege-rocket', 1]]))[0]?.label).toBe('All shots');
  });
  it('counts fire rate in damage per second, and damage in burns', () => {
    const at = (cards: string[], id: string, w: [WeaponId, number]) => changesOf(card(id), state(cards, [w])).find((c) => c.label.endsWith('/s'))!;
    const plain = at([], 'rank-cryo-beam', ['cryo-beam', 1]), fast = at(['fast-loader'], 'rank-cryo-beam', ['cryo-beam', 1]);
    expect(Number(fast.from)).toBeGreaterThan(Number(plain.from));
  });
  it('keeps the per-second units and both values in compact previews', () => {
    const laser = state([], [['lance-laser', 1]]);
    expect(changesOf(card('rank-lance-laser'), laser)[0]).toEqual({ label: 'Damage/s', from: '15', to: '18' });
    expect(changesOf(card('afterimage'), laser)[0]).toEqual({ label: 'Burn/s', from: '0', to: '8' });
  });
  it('never shows two equal numbers, and never more than two rows', () => {
    const all = state([], config.loadout.map((w) => [w, 2]));
    for (const c of CARDS) {
      const rows = changesOf(c, all);
      expect(rows.length).toBeLessThanOrEqual(2);
      for (const r of rows) expect(r.from, c.id).not.toBe(r.to);
    }
  });
  it('leads with the shots that a level unlocks, and counts the whole volley', () => {
    const swarm = { ...config, revision26: true, effects: [{ kind: 'weapon', weapon: 'seeker-missiles', add: { count: 12 } }] } as RunConfig;
    const rows = [1, 2, 3].map(rank => changesOf(card('rank-seeker-missiles'), { ...state([], [['seeker-missiles', rank]]), config: swarm }));
    expect(rows.map(r => r[0]!.label)).toEqual(['Missiles', 'Missiles', 'Missiles']);
    for (const [first] of rows) expect(Number(first!.to)).toBeGreaterThanOrEqual(Number(first!.from) + 3);
    for (const row of rows) for (const c of row) expect(Number(c.to), c.label).toBeGreaterThan(Number(c.from));
  });
  it('counts the bonus of a finished road', () => {
    const [, before] = changesOf(card('rank-seeker-missiles'), state()), [, after] = changesOf(card('rank-seeker-missiles'), { ...state(), roadsPaid: ['nest'] });
    expect(Number(after!.from)).toBeCloseTo(Number(before!.from) * 1.4, 0);
  });
  it('prints what a road pays on this stage', () => {
    const at = (id: string, stage: number) => roadPrize(ROADS.find((r) => r.id === id)!, { config: { ...config, stage } as RunConfig });
    expect(at('supply', 1)).toBe('30 coins');
    expect(at('supply', 11)).toBe('90 coins');
    expect(at('quiet', 1)).toBe('Repairs 20% of the city');
    expect(at('quiet', 18)).toBe('Repairs 4% of the city');
    expect(at('nest', 18)).toBe('+40% damage for this run');
  });
  it('tells which plan fits a weapon he carries', () => {
    const { weapons } = state([], [['seeker-missiles', 1], ['siege-rocket', 1]]);
    expect(planFits('swarm', weapons)).toBe('Fits your main weapon');
    expect(planFits('blast', weapons)).toBe('Fits Siege Rocket');
    expect(planFits('ice', weapons)).toBe('');
    expect(planFits(null, weapons)).toBe('');
  });
});

it('pairs each rank picture with the exact offered name, including double picks', () => {
  for (const c of CARDS) {
    if (c.effect.kind !== 'rank') continue;
    const id = c.effect.weapon, names = FORM_NAMES[id];
    for (const from of [1, 2, 3]) for (const worth of [1, 2]) {
      const to = Math.min(4, from + worth);
      expect(rankPicture(c, state([], [[id, from]]), worth)).toMatchObject({
        id, before: { rank: from, name: names[from - 1] }, after: { rank: to, name: names[to - 1] },
      });
      expect(rankBenefit(id, to)).toMatch(/^.{1,34}$/);
    }
  }
  for (const names of Object.values(FORM_NAMES)) {
    expect(new Set(names).size).toBe(4);
    for (const name of names) expect(name).toMatch(/^(?=.{1,14}$)[A-Za-z]+( [A-Za-z]+)?$/);
  }
});

it('shows the rolling variant on a rocket rank', () => {
  const s = state([], [['siege-rocket', 3]]);
  expect(rankPicture(card('rank-siege-rocket'), { ...s, config: { ...config, effects: [
    { kind: 'weapon', weapon: 'siege-rocket', add: { roll: 90 } },
  ] } })).toMatchObject({ after: { rank: 4, name: 'Star Rock', rock: true, width: 90 } });
});
