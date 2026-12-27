import { awakeEffect } from '../../data/quirks';
import { expect, it, vi } from 'vitest';
import type { RunConfig, SimEvent, SimState, WeaponId } from '../../contracts';
import { HOOKS } from '../../contracts';
import { applyEffect, weaponStats } from '../build';
import { CARDS, CROWD_ONLY, ENEMIES, FAMILIES, ITEMS, kindOf, purpose, PAIRS, TUNING, WEAPONS } from '../../data';
import { Rng } from '../rng';
import type { Run } from '../run';
import { draft as real } from './index';

// Exercise the general prerequisite rule independently of the current catalogue.
vi.mock('../../data', async original => {
  const data = await original<typeof import('../../data')>();
  const gated = { ...data.CARDS.find(c => c.id === 'power')!, id: 'after-repair', needs: { cards: ['repair'] } };
  // What `exhaust` takes out of the pool was never picked, so it completes no family.
  const familyCounts = (cards: readonly string[]) => data.familyCounts(cards.slice((cards as { gone?: number }).gone ?? 0));
  const familySteps = (run: Parameters<typeof data.familySteps>[0]) => run.steps ?? familyCounts(run.cards);
  return { ...data, familyCounts, familySteps, CARDS: [...data.CARDS, gated] };
});

const loadout: WeaponId[] = ['seeker-missiles', 'lance-laser', 'cryo-beam', 'siege-rocket', 'arc-coil'];
function weapon(weapon: WeaponId, rank = 1) {
  return { weapon, rank, cooldown: 0, targets: [], ramp: 0, end: null };
}

function makeRun(seed = 1, weapons = loadout, level = 2, picksOwed = 1, revision23 = false) {
  const config: RunConfig = { revision23, seed, loadout: weapons, robot: 'rook', stage: 1, ascension: 0, effects: [], turrets: [], endless: false, gunTier: 1 };
  const events: SimEvent[] = [];
  const state: SimState = {
    config, tick: 1200, wave: 1, waveTick: 1200, kills: 0, phase: 'combat', hp: 50, maxHp: 100,
    light: 0, lightNeeded: TUNING.energyFirstLevel + level * TUNING.energyPerLevel, level, picksOwed, spared: 0, cards: [], plan: null, stops: {}, road: null, roadsPaid: [], fusions: [],
    weapons: [weapon(weapons[0]!)], draft: null, boost: null, rerollsLeft: TUNING.rerolls, bansLeft: TUNING.bans,
    aim: { x: TUNING.gun.x, y: 0, auto: false, handUntil: 0 }, coins: 0,
    enemies: { count: 0, kind: new Uint16Array(1) } as SimState['enemies'], projectiles: {} as SimState['projectiles'], ground: {} as SimState['ground'],
    turrets: [], power: { kind: 'rocket', charge: 1, shots: 0, windup: 0, to: null, waited: 0, rush: 0, flights: [] }, threats: [], skill: { id: 'barrage', uses: 1, usesMax: 1, cooldown: 0, cooldownMax: 1, active: 0 }, barrier: null, boss: null, cores: 0,
  };
  const run: Run = {
    state, build: draft.createBuild(config), draftRng: new Rng(seed), combatRng: new Rng(seed),
    emit: event => events.push(event), crossroads: () => [], takeRoad() {},
  };
  return { ...run, events };
}

/** One card at a time, as if a wave ended after each: these tests are about what is offered. */
const draft = {
  ...real,
  open(run: Run) {
    const owed = run.state.picksOwed;
    run.state.picksOwed = Math.min(1, owed);
    real.open(run);
    if (run.state.draft) run.state.picksOwed = owed;
  },
  command(run: Run, command: Parameters<typeof real.command>[1]) {
    real.command(run, command);
    if (!run.state.draft && run.state.picksOwed > 0) this.open(run);
  },
};
const offers = (run: Run) => run.state.draft!.offers;
const builds = (run: Run) => offers(run).filter(id => id.startsWith('build-'));
const progresses = (run: Run) => offers(run).some(id => /^(build|rank)-/.test(id));
const byId = new Map(CARDS.map(c => [c.id, c]));
function exhaust(run: Run, ...except: string[]) {
  for (const c of CARDS) {
    if (!except.includes(c.id)) run.state.cards.push(...Array<string>(c.maxCopies).fill(c.id));
  }
  Object.assign(run.state.cards, { gone: run.state.cards.length });
}

it('retires ordinary family cards at six, including plan and copier offers', () => {
  const swarm = CARDS.filter(c => c.family === 'swarm' && !c.spare && !c.visitor && !c.needs?.weapons && c.effect.kind !== 'build').map(c => c.id);
  const shown = (held: number) => {
    let n = 0;
    for (let seed = 0; seed < 60; seed++) {
      const r = makeRun(seed, loadout, 8, 4);
      r.state.plan = 'swarm';
      r.state.cards.push(...Array<string>(held).fill('escort'));
      real.open(r, 'copier');
      n += r.state.draft!.offers.filter(id => swarm.includes(id)).length;
      r.state.draft = null;
      draft.open(r);
      expect(offers(r)).toHaveLength(3);
      n += offers(r).filter(id => swarm.includes(id)).length;
    }
    return n;
  };
  expect(shown(5)).toBeGreaterThan(60);
  expect(shown(6)).toBe(0);
});

it('applies passive and permanent stats additively and pays several levels without opening', () => {
  const run = makeRun(1, loadout, 1, 0);
  const build = draft.createBuild({ ...run.state.config, effects: [{ kind: 'stat', stat: 'energy', amount: 0.5 }, { kind: 'stat', stat: 'splash-radius', amount: 0.1 }] });
  expect(build.stats['splash-radius']).toBeCloseTo(1.25);
  expect(build.stats.damage).toBe(1);
  draft.gainEnergy({ ...run, build }, 30);
  expect(run.state).toMatchObject({ light: 45 - 3 * TUNING.energyFirstLevel - 6 * TUNING.energyPerLevel, lightNeeded: TUNING.energyFirstLevel + 4 * TUNING.energyPerLevel, level: 4, picksOwed: 3, phase: 'combat', draft: null });
  draft.open(run);
  draft.command(run, { kind: 'pick', card: builds(run)[0]! });
  expect(run.state.draft?.level).toBe(4);
  expect(run.state.weapons[1]).toEqual(weapon(run.state.cards[0]!.slice(6) as WeaponId));
  draft.command(run, { kind: 'skip' });
  draft.command(run, { kind: 'skip' });
  expect(run.state).toMatchObject({ hp: 50 + 2 * TUNING.skipRepair, picksOwed: 0, draft: null, phase: 'combat' });
  expect(run.events.map(e => e.kind)).toEqual(['draft-open', 'draft-close', 'draft-open', 'draft-close', 'draft-open', 'draft-close']);
});

it('offers distinct live cards, repeats deterministically and reserves builds across seeds', () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 200; seed++) {
    const run = makeRun(seed, ['lance-laser', 'cryo-beam', 'siege-rocket'], 4, 3);
    const twin = makeRun(seed, [...run.state.config.loadout], 4, 3);
    twin.combatRng.float();
    for (const r of [run, twin]) {
      r.state.cards.push('power', 'power', 'power', 'power');
      draft.open(r);
      expect(builds(r)).toHaveLength(2);
    }
    for (let i = 0; i < 3; i++) {
      expect(offers(run)).toEqual(offers(twin));
      expect(new Set(offers(run)).size).toBe(TUNING.offers);
      expect(progresses(run)).toBe(true);
      expect(offers(run).some(id => !id.startsWith('rank-') && byId.get(id)?.needs?.weapons?.includes('lance-laser'))).toBe(true);
      for (const c of offers(run)) seen.add(c);
      for (const r of [run, twin]) draft.command(r, { kind: 'skip' });
    }
  }
  for (const id of ['build-cryo-beam', 'build-siege-rocket', 'rank-lance-laser', 'laser-split']) expect(seen.has(id)).toBe(true);
  for (const id of seen) {
    const { effect, needs } = byId.get(id)!;
    if (effect.kind === 'build') expect(['cryo-beam', 'siege-rocket']).toContain(effect.weapon);
    for (const w of needs?.weapons ?? []) expect(w).toBe('lance-laser');
    for (const colour of needs?.colours ?? []) expect(colour).toBe('red');
    expect(id).not.toBe('power');
  }
});

it('draws in proportion to weight, checks minLevel and stops at the last rank', () => {
  let common = 0;
  for (let seed = 0; seed < 1000; seed++) {
    const r = makeRun(seed, ['seeker-missiles'], 6);
    exhaust(r, 'rank-seeker-missiles', 'free-missile', 'power', 'repair', 'execute');
    r.state.weapons[0]!.rank = 4;
    draft.open(r);
    expect(offers(r)[0]).toBe('free-missile');
    if (offers(r)[1] === 'power') common++;
    expect(offers(r)).not.toContain('rank-seeker-missiles');
  }
  // After the guaranteed weapon card, Heavy rounds has weight 7 of 18.
  expect(common).toBeGreaterThan(345);
  expect(common).toBeLessThan(435);
  const r = makeRun(1, ['seeker-missiles'], 5);
  exhaust(r, 'free-missile', 'last-stand');
  draft.open(r);
  expect(offers(r)).toEqual(['last-stand']);
});

it('unlocks a dependent card only after its prerequisite is picked', () => {
  const r = makeRun(1, loadout, 3, 2);
  exhaust(r, 'repair', 'after-repair');
  draft.open(r);
  expect(offers(r)).toEqual(['repair']);
  draft.command(r, { kind: 'pick', card: 'repair' });
  expect(offers(r)).toContain('after-repair');
});

it('guarantees fusions immediately at the fusion rank and until chosen or banned', () => {
  for (let seed = 0; seed < 100; seed++) {
    const r = makeRun(seed, loadout, 9, 5);
    r.state.weapons = [weapon('seeker-missiles', TUNING.fusion.rank), weapon('lance-laser', TUNING.fusion.rank - 1), weapon('siege-rocket')];
    exhaust(r, 'rank-lance-laser', 'build-cryo-beam', 'fusion-yellow', 'repair');
    draft.open(r);
    expect(offers(r)).not.toContain('fusion-yellow');
    draft.command(r, { kind: 'pick', card: 'rank-lance-laser' });
    expect(r.state.weapons[1]!.rank).toBe(TUNING.fusion.rank);
    expect(offers(r)).toContain('fusion-yellow');
    draft.command(r, { kind: 'skip' });
    draft.command(r, { kind: 'reroll' });
    expect(offers(r)).toContain('fusion-yellow');
    expect(progresses(r)).toBe(true);
    const kind = seed % 2 ? 'ban' : 'pick';
    draft.command(r, { kind, card: 'fusion-yellow' });
    expect(offers(r)).not.toContain('fusion-yellow');
    expect(r.state.fusions).toEqual(kind === 'pick' ? ['yellow'] : []);
    expect(r.events.filter(e => e.kind === 'fusion')).toEqual(
      kind === 'pick' ? [{ kind: 'fusion', tick: 1200, colour: 'yellow' }] : []);
  }
  const r = makeRun(42, loadout, 10, 3);
  r.state.weapons = loadout.map(id => weapon(id, 3));
  draft.open(r);
  const seen = new Set<string>();
  for (let i = 0; i < 3; i++) {
    expect(offers(r).filter(c => c.startsWith('pair-'))).toHaveLength(1);
    expect(progresses(r)).toBe(true);
    for (const id of offers(r)) seen.add(id);
    draft.command(r, { kind: 'skip' });
  }
  for (const id of ['fusion-yellow', 'fusion-cyan', 'fusion-magenta']) expect(seen.has(id)).toBe(true);
});

it('rerolls without repeats, bans in place for the run and ignores invalid or spent commands', () => {
  for (let seed = 0; seed < 100; seed++) {
    const r = makeRun(seed, loadout, 5, 3);
    draft.open(r);
    draft.command(r, { kind: 'skip' });
    const first = offers(r);
    draft.command(r, { kind: 'pick', card: 'bogus' });
    draft.command(r, { kind: 'ban', card: 'bogus' });
    draft.command(r, { kind: 'skill' });
    expect(offers(r)).toEqual(first);
    draft.command(r, { kind: 'reroll' });
    const second = offers(r);
    const repeats = second.filter(id => first.includes(id));
    // The five-weapon loadout leaves enough choices for a fresh roll.
    expect(repeats).toEqual([]);
    const card = second[0]!;
    const hash = draft.hash(r, 123);
    draft.command(r, { kind: 'ban', card });
    expect(draft.hash(r, 123)).not.toBe(hash);
    const third = offers(r);
    expect(third.slice(1)).toEqual(second.slice(1));
    expect(new Set(third).size).toBe(3);
    expect(progresses(r)).toBe(true);
    draft.command(r, { kind: 'ban', card: third[1]! });
    draft.command(r, { kind: 'reroll' });
    expect(offers(r)).toEqual(third);
    expect(third).not.toContain(card);
    draft.command(r, { kind: 'skip' });
    expect(offers(r)).not.toContain(card);
  }
});

it('offers three different kinds of card as long as there are three', () => {
  const kind = (id: string) => kindOf(byId.get(id)!);
  let same = 0;
  for (let seed = 0; seed < 200; seed++) {
    const r = makeRun(seed, loadout, 5, 4);
    r.state.weapons = loadout.map(id => weapon(id));
    draft.open(r);
    for (let i = 0; i < 3; i++) {
      draft.command(r, { kind: 'skip' });
      if (new Set(offers(r).map(kind)).size < 3) same++;
    }
  }
  expect(same).toBe(0);
});

it('offers a short pool, repeats only as needed and skips empty drafts including after ban', () => {
  const r = makeRun(1, loadout, 4, 3);
  exhaust(r, 'repair', 'execute');
  draft.open(r);
  draft.command(r, { kind: 'reroll' });
  expect([...offers(r)].sort()).toEqual(['execute', 'repair']);
  draft.command(r, { kind: 'pick', card: 'execute' });
  expect(offers(r)).toEqual(['repair']);
  r.state.hp = 99;
  draft.command(r, { kind: 'ban', card: 'repair' });
  expect(r.state).toMatchObject({ picksOwed: 0, hp: 100, phase: 'combat', draft: null });
});

it('gives one strong damage choice when a triple Rare runs out', () => {
  const r = makeRun(0, loadout, 6, 0);
  Object.assign(r.state, { config: { ...r.state.config, endless: true } });
  exhaust(r);
  real.open(r, 'wreck');
  real.command(r, { kind: 'pick', card: 'wreck-button' });
  expect(r.state.draft).toMatchObject({ worth: 3, offers: ['rare-damage'] });
  expect(byId.get('rare-damage')).toMatchObject({ name: 'Extra damage', rarity: 'rare' });
  const before = r.build.stats.damage;
  real.command(r, { kind: 'pick', card: 'rare-damage' });
  expect(r.build.stats.damage - before).toBeCloseTo(1.2);
});

it('rotates Endless choices after the last card and gives one tactical bonus per bundle', () => {
  const open = (wave: number) => {
    const r = makeRun(1, loadout, 6, 3);
    Object.assign(r.state, { wave, skill: null, config: { ...r.state.config, endless: true, revision17: true } });
    exhaust(r);
    real.open(r);
    return r;
  };
  const r = open(226), ids = r.state.draft!.offers;
  expect(ids).not.toEqual(open(227).state.draft!.offers);
  expect(ids).not.toContain('spare-swarm');
  expect(ids).not.toContain('spare-force');
  const drill = Array.from({ length: 6 }, (_, j) => open(226 + j)).find(s => s.state.draft!.offers.includes('spare-blast'))!;
  const { damage, 'boss-damage': boss } = drill.build.stats;
  real.command(drill, { kind: 'pick', card: 'spare-blast' });
  expect(drill.build.stats.damage - damage).toBeCloseTo(0.6);
  expect(drill.build.stats['boss-damage'] - boss).toBeCloseTo(0.04);
});

it('never runs out of cards in an endless run', () => {
  const r = makeRun();
  Object.assign(r.state, { config: { ...r.state.config, endless: true } });
  exhaust(r);
  draft.open(r);
  const { offers } = r.state.draft!;
  expect(new Set(offers).size).toBe(TUNING.offers);
  expect(offers.every(id => CARDS.find(c => c.id === id)!.spare)).toBe(true);
  // A banned one does not come back, and new ones come first.
  const gone = offers[0]!;
  draft.command(r, { kind: 'ban', card: gone });
  expect(r.state.draft!.offers).not.toContain(gone);
  const before = [...r.state.draft!.offers];
  draft.command(r, { kind: 'reroll' });
  expect(r.state.draft!.offers.filter(id => before.includes(id))).toEqual([]);
});

it('uses every fresh option before repeating a card in a small pool', () => {
  for (let seed = 0; seed < 50; seed++) {
    const r = makeRun(seed);
    exhaust(r, 'repair', 'execute', 'power', 'sharp-lock');
    draft.open(r);
    const first = offers(r);
    draft.command(r, { kind: 'reroll' });
    expect(new Set([...first, ...offers(r)]).size).toBe(4);
    expect(new Set(offers(r)).size).toBe(3);
  }
});

it('stacks hooks and adds the new health and lock damage immediately', () => {
  const r = makeRun(1, loadout, 4, 4);
  exhaust(r, 'repair', 'sharp-lock');
  draft.open(r);
  for (const card of ['repair', 'sharp-lock', 'repair', 'sharp-lock']) draft.command(r, { kind: 'pick', card });
  expect(r.build.hooks.get('repair')).toMatchObject({ copies: 2, params: { max: 20, perWave: 4 } });
  expect(r.state).toMatchObject({ hp: 90, maxHp: 140 });
  expect(r.build.stats['lock-bonus']).toBeCloseTo(3);
});

it('covers all hooks and gives every weapon four personal choices beyond builds and ranks', () => {
  expect(CARDS.length).toBeGreaterThanOrEqual(85);
  expect(CARDS.filter(c => c.text.length >= 60)).toEqual([]);
  // The rest are only on items.
  const worn = ITEMS.flatMap(i => [...i.focus.effect, ...i.perks.flatMap(p => p.effect ?? []), ...(i.legend?.effect ?? []), ...(i.quirk ? [awakeEffect(i.quirk, 9)!] : [])]);
  const hooks = [...CARDS.map(c => c.effect), ...worn, ...FAMILIES.flatMap(f => f.steps.map(s => s.effect))].flatMap(e => e.kind === 'all' ? e.effects : [e]).flatMap(e => e.kind === 'behaviour' ? [e.hook] : []);
  expect(new Set(hooks)).toEqual(new Set(HOOKS));
  expect(CARDS.filter(c => ['weapon', 'behaviour', 'all'].includes(c.effect.kind)).length).toBeGreaterThanOrEqual(50);
  for (const { id: w } of WEAPONS) {
    expect(CARDS.filter(c => c.effect.kind === 'weapon' && c.effect.weapon === w && c.needs?.weapons?.includes(w)).length)
      .toBeGreaterThanOrEqual(4);
  }
  for (const { id } of WEAPONS.slice(1)) expect(PAIRS.filter(p => p.needs?.weapons?.includes(id)).length).toBeGreaterThanOrEqual(2);
});

it.each(PAIRS)('$name needs both rank threes and changes both weapons when taken', pair => {
  const [a, b] = pair.needs!.weapons!;
  const r = makeRun(5, [a!, b!], 10, 4, true);
  r.state.weapons = [weapon(a!, 3), weapon(b!, 2)];
  draft.open(r);
  expect(offers(r)).not.toContain(pair.id);
  r.state.weapons[1]!.rank++;
  draft.command(r, { kind: 'skip' });
  expect(offers(r)).toContain(pair.id);
  draft.command(r, { kind: 'reroll' });
  expect(offers(r)).toContain(pair.id);
  const before = [a!, b!].map(w => weaponStats(r.build, w, 3));
  draft.command(r, { kind: 'pick', card: pair.id });
  expect(offers(r)).not.toContain(pair.id);
  for (const [i, w] of [a!, b!].entries()) expect(weaponStats(r.build, w, 3)).not.toEqual(before[i]);
});

it('spends one core per choice, keeps rarity through replacements and caps extra slots', () => {
  for (const extra of [0, 1, 2, 3]) {
    const r = makeRun(20, loadout, 4, 3);
    r.state.cores = 2;
    r.build.flats.offers = extra;
    const check = (cores: number) => {
      expect(r.state.cores).toBe(cores);
      expect(offers(r)).toHaveLength(Math.min(5, 3 + extra));
      expect(progresses(r)).toBe(true);
      for (const id of offers(r)) expect(byId.get(id)!.rarity).not.toBe('common');
    };
    draft.open(r);
    check(1);
    draft.command(r, { kind: 'reroll' });
    check(1);
    draft.command(r, { kind: 'ban', card: offers(r)[0]! });
    check(1);
    draft.command(r, { kind: 'skip' });
    check(0);
    exhaust(r, 'power');
    draft.command(r, { kind: 'skip' });
    expect(offers(r)).toEqual(['power']);
  }
});

it('reserves a missing fusion rank even after the weapon family is full', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = makeRun(seed, ['lance-laser', 'seeker-missiles'], 6, 3);
    r.state.weapons.push(weapon('seeker-missiles', TUNING.fusion.rank));
    r.state.cards.push(...Array<string>(6).fill('spare-fire'));
    draft.open(r);
    expect(offers(r)).toContain('rank-lance-laser');
    draft.command(r, { kind: 'pick', card: 'rank-lance-laser' });
    expect(offers(r)).toContain('fusion-yellow');
    real.open(r, 'copier');
    expect(offers(r)).toContain('rank-lance-laser');
  }
});

it('keeps builds, ranks, personal upgrades and pairs after six cards', () => {
  const r = makeRun(7, ['lance-laser', 'arc-coil'], 8, 6);
  r.state.cards.push(...Array<string>(6).fill('spare-shock'));
  r.state.weapons[0]!.rank = 3;
  draft.open(r);
  expect(offers(r)).toContain('build-arc-coil');
  draft.command(r, { kind: 'pick', card: 'build-arc-coil' });
  expect(offers(r)).toContain('rank-arc-coil');
  draft.command(r, { kind: 'pick', card: 'rank-arc-coil' });
  draft.command(r, { kind: 'pick', card: 'fusion-yellow' });
  r.state.weapons[0]!.rank = 4;
  draft.command(r, { kind: 'skip' });
  draft.command(r, { kind: 'pick', card: 'rank-arc-coil' });
  expect(offers(r)).toContain('pair-live-wire');
  exhaust(r, 'arc-fork', 'shock-rounds');
  r.state.cards.push(...Array<string>(6).fill('spare-shock'));
  r.state.picksOwed = 1;
  draft.open(r);
  expect(offers(r)).toEqual(['arc-fork']);
});

it('checks actual freeze sources and excludes kill and freeze effects at the boss', () => {
  const r = makeRun(10, ['cryo-beam'], 10, 3);
  exhaust(r, 'ice-shards', 'thermal-debt', 'ice-coffin', 'spare-heart', 'salvage', 'scavenger');
  applyEffect(r.build, { kind: 'behaviour', hook: 'spare-heart', params: { hp: 20 } });
  draft.open(r);
  expect(offers(r)).toContain('ice-coffin');
  expect(offers(r)).not.toContain('thermal-debt');
  draft.command(r, { kind: 'pick', card: 'ice-coffin' });
  expect(offers(r).some(id => id === 'ice-shards' || id === 'thermal-debt')).toBe(true);
  r.state.wave = TUNING.waves - 1;
  draft.command(r, { kind: 'skip' });
  expect(offers(r)).toEqual(['spare-heart']);
});

it('keeps distinct uses through plans, rerolls and bans on the last wave', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const r = makeRun(seed, loadout, 20);
    r.state.weapons = loadout.map(id => weapon(id, 4));
    r.state.wave = TUNING.waves - 1;
    r.state.plan = 'ice';
    const check = () => {
      expect(offers(r)).toHaveLength(3);
      expect(offers(r).filter(id => CROWD_ONLY.has(id))).toEqual([]);
      expect(new Set(offers(r).map(id => purpose(byId.get(id)!))).size).toBeGreaterThan(1);
    };
    draft.open(r);
    check();
    draft.command(r, { kind: 'reroll' });
    check();
    draft.command(r, { kind: 'ban', card: offers(r)[0]! });
    check();
  }
});

it('offers armour removal only while there is armour left to strip', () => {
  const r = makeRun(22, ['lance-laser'], 10, 2);
  exhaust(r, 'armour-break', 'power');
  r.state.wave = TUNING.waves - 1;
  draft.open(r);
  expect(offers(r)).toEqual(['power']);
  // The crowd is gone before the last boss lands, so a hulk that is left does not count then.
  r.state.enemies.count = 1;
  r.state.enemies.kind[0] = ENEMIES.findIndex(e => e.id === 'hulk');
  draft.command(r, { kind: 'skip' });
  expect(offers(r)).not.toContain('armour-break');
  r.state.wave = 1;
  r.state.picksOwed = 1;
  draft.open(r);
  expect(offers(r)).toContain('armour-break');
});

it('keeps permanent reroll and ban adjustments above the lower bound', () => {
  const { state } = makeRun();
  const { flats } = draft.createBuild({ ...state.config, effects: [
    { kind: 'flat', flat: 'rerolls', amount: -5 }, { kind: 'flat', flat: 'bans', amount: -5 },
  ] });
  expect(TUNING.rerolls + flats.rerolls).toBe(0);
  expect(TUNING.bans + flats.bans).toBe(0);
});

it('reserves a weapon card among three fusions when all weapons are maxed', () => {
  const r = makeRun(1, ['rail-driver', 'lance-laser', 'cryo-beam'], 10, 3);
  r.state.weapons = r.state.config.loadout.map(id => weapon(id, 4));
  draft.open(r);
  for (let n = 0; n < 3; n++) {
    expect(offers(r).some(id => byId.get(id)!.needs?.weapons?.length)).toBe(true);
    expect(offers(r).filter(id => id.startsWith('fusion-'))).toHaveLength(2);
    draft.command(r, { kind: 'skip' });
  }
});

it('never offers a card that would weaken the same rule from worn gear', () => {
  const only = CARDS.find(c => c.effect.kind === 'behaviour' && c.effect.hook === 'tenth-shot')!;
  const seen = (worn: boolean) => {
    const run = makeRun();
    exhaust(run, only.id);
    if (worn) applyEffect(run.build, { kind: 'behaviour', hook: 'tenth-shot', params: { every: 9, multiplier: 8 } });
    draft.open(run);
    // With nothing left to offer there is no draft at all.
    return run.state.draft?.offers.includes(only.id) ?? false;
  };
  expect([seen(false), seen(true)]).toEqual([true, false]);
});

it('makes one choice count for up to three cards owed, and keeps the rest for the next wave', () => {
  const r = makeRun(1, loadout, 6, 5);
  exhaust(r, 'power');
  real.open(r);
  expect(r.state.draft).toMatchObject({ worth: TUNING.cardsPerPick, offers: ['power'] });
  const before = r.build.stats.damage;
  real.command(r, { kind: 'pick', card: 'power' });
  expect(r.state).toMatchObject({ phase: 'combat', draft: null, picksOwed: 2 });
  expect(r.state.cards.slice(-3)).toEqual(['power', 'power', 'spare-force']);
  // Two copies at most, so the third is plain damage.
  expect(r.build.stats.damage - before).toBeCloseTo(0.6 + 0.6 + 0.2);
  const s = makeRun(1, loadout, 6, 3);
  real.open(s);
  real.command(s, { kind: 'skip' });
  expect(s.state).toMatchObject({ hp: 50 + 3 * TUNING.skipRepair, picksOwed: 0 });
});

it('turns what fits only once into plain damage of the same family', () => {
  const r = makeRun(1, loadout, 6, 3);
  real.open(r);
  const card = builds(r)[0]!, before = r.build.stats.damage;
  real.command(r, { kind: 'pick', card });
  const family = byId.get(card)!.family, rest = r.state.cards.slice(1);
  expect(r.state.weapons).toHaveLength(2);
  expect(rest).toHaveLength(2);
  for (const id of rest) expect(byId.get(id)).toMatchObject({ spare: true, family });
  expect(r.build.stats.damage).toBeGreaterThanOrEqual(before + 0.39);
});

it('stops a rank at the last one, however much a card counts', () => {
  const r = makeRun(1, loadout, 6, 3);
  r.state.weapons[0]!.rank = 3;
  exhaust(r, `rank-${loadout[0]}`);
  real.open(r);
  real.command(r, { kind: 'pick', card: `rank-${loadout[0]}` });
  expect(r.state.weapons[0]!.rank).toBe(4);
  expect(r.state.cards.slice(-2).every(id => byId.get(id)!.spare)).toBe(true);
});

it('offers to shake armour loose only while there is armour left', () => {
  const r = makeRun(22, ['sonic-horn'], 10, 2);
  exhaust(r, 'loose-screws', 'power');
  r.state.wave = TUNING.waves - 1;
  draft.open(r);
  expect(offers(r)).toEqual(['power']);
  draft.command(r, { kind: 'skip' });
  r.state.wave = 1;
  r.state.picksOwed = 1;
  draft.open(r);
  expect(offers(r)).toContain('loose-screws');
});

it('mixes late Power cards by seed and doubles only the perk on bounty clears', () => {
  function late(seed: number, wave: number, revision18 = true) {
    const r = makeRun(seed, loadout, 6, 3);
    Object.assign(r.state, { wave, skill: null, config: { ...r.state.config, endless: true, revision17: true, revision18 } });
    exhaust(r);
    real.open(r);
    return r;
  }
  const offers = (seed: number) => late(seed, 60).state.draft!.offers;
  expect(offers(10)).toEqual(offers(10));
  expect(new Set([1, 2, 3, 4].map(seed => offers(seed).join())).size).toBeGreaterThan(1);
  for (const wave of [45, 59, 60, 61, 75]) {
    const r = Array.from({ length: 16 }, (_, i) => late(i, wave)).find(r => r.state.draft!.offers.includes('spare-blast'))!;
    const { damage, 'boss-damage': boss } = r.build.stats;
    real.command(r, { kind: 'pick', card: 'spare-blast' });
    expect(r.build.stats.damage - damage).toBeCloseTo(0.6);
    expect(r.build.stats['boss-damage'] - boss).toBeCloseTo(wave === 60 || wave === 75 ? 0.08 : 0.04);
  }
  expect(late(1, 60, false).state.draft!.offers).toEqual(late(10, 60, false).state.draft!.offers);
});
