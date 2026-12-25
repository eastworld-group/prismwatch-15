import { expect, it } from 'vitest';
import { SETS, type TurretId, type WeaponId } from '../../contracts';
import { CARDS, carried, gunWeapon, PAIRS, STAGES, TUNING, TURRETS } from '../../data';
import { marketPrice, WALL_FAMILY } from '../../data/runSkills';
import { weaponStats } from '../build';
import { hurt } from '../combat/deaths';
import { createBattle } from '../core/battle';
import { config } from '../core/fixtures';
import { step } from '../core/step';
import { leaveBoss } from '../foes/boss';
import { draft } from './index';

function build(revision23 = true, turret?: TurretId, seed = 81) {
  const r = createBattle({ ...config, revision20: true, revision23, weakPoints: true, seed, robot: 'hive',
    loadout: ['seeker-missiles', 'arc-coil'], ready: [{ weapon: 'arc-coil', rank: 1 }], gunTier: 7,
    turrets: turret ? [{ turret, level: 5, pad: 0 }] : [] }, draft);
  r.empty = r.quiet = true;
  r.state.level = 6;
  r.state.wave = STAGES[0]!.waves.findIndex(w => !!w.mini) + 1;
  r.state.picksOwed = 1;
  return r;
}
function winMini(mode: 'clean' | 'damaged' | 'escape' | 'old' = 'clean') {
  const r = build(mode !== 'old'), s = r.state;
  step(r);
  expect(s.boss?.mini).toBe(true);
  if (mode === 'damaged') { hurt(r, 1, 'bomb'); s.hp++; }
  if (mode === 'escape') leaveBoss(r);
  else {
    const i = s.enemies.id.indexOf(s.boss!.id);
    s.enemies.hp[i] = 0;
    r.removeEnemy(i);
  }
  s.waveTick = TUNING.waveTicks - 1;
  step(r);
  return r;
}
it.each(['damaged', 'escape', 'old'] as const)('no market for %s', mode => {
  const s = winMini(mode).state;
  expect(s.market).toBeUndefined();
  expect(s.draft?.visitor).toBeNull();
});
it('a clean kill offers real Epics, charges once and preserves the earned hand', () => {
  const r = winMini(), s = r.state;
  const { hp, maxHp, picksOwed, cores } = s;
  expect(s.market).toBe('open');
  const offers = s.draft!.offers;
  expect(offers.length).toBeGreaterThan(0);
  for (const id of offers) expect(CARDS.find(c => c.id === id)!.rarity).toBe('epic');
  draft.command(r, { kind: 'pick', card: 'pair-thunder-hive' });
  expect(s.hp).toBe(hp);
  draft.command(r, { kind: 'pick', card: offers[0]! });
  const cost = marketPrice(maxHp);
  expect(s).toMatchObject({ market: 'done', hp: hp - cost, maxHp: maxHp - cost, picksOwed, draft: { visitor: null } });
  expect(s.cards).toContain(offers[0]);
  expect(s.cores).toBe(Math.max(0, cores - s.draft!.worth));
  draft.command(r, { kind: 'skip' });
  expect(s.maxHp).toBe(maxHp - cost);
});
it('skipping keeps both HP and earned cards, and cannot pay for a free repair', () => {
  const r = winMini(), s = r.state;
  s.hp -= 14;
  const { hp, maxHp, picksOwed } = s;
  draft.command(r, { kind: 'skip' });
  expect(s).toMatchObject({ hp, maxHp, picksOwed, market: 'done', draft: { visitor: null } });
});
it('never offers a lethal trade or displaces a road', () => {
  const r = build(), s = r.state;
  s.market = 'earned';
  draft.open(r, 'crossroads');
  expect(s.draft?.visitor).toBe('crossroads');
  draft.command(r, { kind: 'skip' });
  s.hp = marketPrice(s.maxHp);
  draft.open(r);
  expect(s.draft?.visitor).toBeNull();
});
it('reserves a finishing rank and keeps Thunder Hive out of pre-update replays', () => {
  for (const modern of [false, true]) {
    const r = build(modern), s = r.state;
    s.weapons[0]!.rank = 3;
    s.weapons[1]!.rank = 2;
    draft.open(r);
    if (modern) expect(s.draft!.offers).toContain('rank-arc-coil');
    draft.command(r, { kind: 'skip' });
    s.weapons[1]!.rank = 3;
    s.picksOwed = 1;
    draft.open(r);
    expect(s.draft!.offers.includes('pair-thunder-hive')).toBe(modern);
  }
});
it.each(TURRETS)('links $name to its family, caps its boost and keeps the run isolated', ({ id }) => {
  const r = build(true, id), t = r.state.turrets[0]!;
  const idOf = CARDS.find(c => c.family === WALL_FAMILY[id] && c.spare)!.id;
  draft.begin(r, [idOf, idOf, idOf]);
  expect(t.link).toBe(1.15);
  draft.begin(r, [idOf, idOf, idOf, idOf]);
  expect(t.link).toBe(1.3);
  expect(build(true, id).state.turrets[0]!.link).toBeUndefined();
});
it('changes offers for the equipped wall while still allowing a weapon upgrade', () => {
  const hands = new Set<string>();
  for (const { id } of TURRETS) {
    const r = build(true, id);
    draft.open(r);
    const ids = r.state.draft!.offers;
    hands.add(ids.join(','));
    expect(ids.some(i => i.startsWith('rank-'))).toBe(true);
    expect(ids.some(i => CARDS.find(c => c.id === i)!.family === WALL_FAMILY[id])).toBe(true);
  }
  expect(hands.size).toBeGreaterThan(1);
});
it('Hailstorm improves missile power only after the paired unlock in new runs', () => {
  for (const modern of [true, false]) {
    const r = build(modern);
    const power = () => weaponStats(r.build, 'seeker-missiles', 3).power!;
    const before = power();
    draft.begin(r, ['pair-hail']);
    expect(power()).toBeCloseTo(before * (modern ? 1.3 : 1));
  }
});

it('offers the main weapon evolution first in all 105 matching high-tier loadouts', () => {
  for (const set of SETS) for (const path of [0, 1, 2] as const) for (const tier of [5, 6, 7, 8, 9] as const) {
    const main = gunWeapon(set, path);
    const side = carried({ set, tier, build: path }, set).filter((w): w is WeaponId => w !== null);
    const r = createBattle({
      ...config, robot: set, gunTier: tier, gunBuild: path, revision20: true, revision23: true,
      loadout: [main, ...side], ready: side.map(weapon => ({ weapon, rank: 1 })),
    }, draft);
    r.state.weapons.forEach(w => { w.rank = 3; });
    r.state.picksOwed = 1;
    draft.open(r);
    const hands = r.state.draft!.offers;
    expect(PAIRS.some(c => hands.includes(c.id) && c.needs!.weapons!.includes(main)), set + '-' + path + ' ' + tier).toBe(true);
  }
});
