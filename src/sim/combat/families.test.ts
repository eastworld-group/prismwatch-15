import { expect, it } from 'vitest';
import { CARDS, FAMILIES, familyCounts, TUNING } from '../../data';
import type { FamilyId } from '../../contracts';
import { applyEffect } from '../build';
import { createBattle, type Battle } from '../core/battle';
import { addEnemy, config } from '../core/fixtures';
import { hash } from '../core/hash';
import { step } from '../core/step';
import { draft } from '../draft';
import { joinFamily } from './families';
import { directHit } from './fusions';
import { startBoss } from '../foes/boss';
import { onBaseHit } from './skills';
import { damage } from './damage';

function field() {
  const run = createBattle({ ...config, robot: 'juno', loadout: ['popgun'] }, draft);
  run.quiet = true;
  run.empty = true;
  run.state.weapons[0]!.cooldown = 1e9;
  run.state.hp = run.state.maxHp = 1000;
  return run;
}
const steps = (run: Battle, n: number) => { for (let i = 0; i < n; i++) step(run); };
const byFamily = (f: FamilyId) => CARDS.filter(c => c.family === f);
const take = (run: Battle, family: FamilyId, n: number) => {
  const card = byFamily(family)[0]!;
  for (let i = 0; i < n; i++) { run.state.cards.push(card.id); joinFamily(run, card); }
};
const effect = (run: Battle, id: string) => applyEffect(run.build, CARDS.find(c => c.id === id)!.effect);

it('gives every card one short word, and enough of each family to every robot', () => {
  for (const c of CARDS) {
    expect(c.word.length, c.id).toBeGreaterThan(2);
    expect(c.word.length, c.id).toBeLessThanOrEqual(13);
  }
  for (const { id } of FAMILIES) {
    // Rusty never sees Epic cards, and has only the Popgun. Both powers must still be within reach.
    const open = byFamily(id).filter(c => c.effect.kind !== 'build' && (c.rarity === 'common' || c.rarity === 'rare') && (c.needs?.weapons ?? ['popgun']).includes('popgun'));
    expect(open.reduce((n, c) => n + c.maxCopies, 0), id).toBeGreaterThanOrEqual(6);
  }
  expect(familyCounts(['burn-rounds', 'kindling', 'repair', 'rank-popgun'])).toMatchObject({ fire: 2, city: 1, force: 1 });
});

it('unlocks a power at exactly three and six cards', () => {
  const run = field();
  take(run, 'swarm', 2);
  expect(run.build.hooks.has('wingmen')).toBe(false);
  take(run, 'swarm', 1);
  expect(run.build.hooks.get('wingmen')!.params.count).toBe(3);
  take(run, 'swarm', 5);
  expect(run.build.hooks.get('wingmen')!.params).toMatchObject({ count: 6, every: 90 });
  expect(run.events.flatMap(e => e.kind === 'family' ? [[e.family, e.step]] : [])).toEqual([['swarm', 0], ['swarm', 1]]);
});

it.each([['ice', 300], ['shock', 180], ['blast', 360], ['swarm', 120]] as const)('%s strikes by its own clock', (family, every) => {
  const run = field();
  take(run, family, 3);
  for (let n = 0; n < 6; n++) addEnemy(run, 200 + n * 20, 150, 1e6);
  steps(run, every - 1);
  const e = run.state.enemies, hurt = () => Array.from(e.hp.subarray(0, 6)).filter(hp => hp < 1e6).length;
  expect(hurt()).toBe(0);
  steps(run, family === 'swarm' ? 140 : 2);
  if (family === 'ice') expect(Array.from(e.frozenUntil.subarray(0, 6)).filter(Boolean)).toHaveLength(3);
  else expect(hurt()).toBeGreaterThanOrEqual(family === 'swarm' ? 1 : 4);
});

it('makes first hits hard, burning machines spread fire, and raises a shield', () => {
  const run = field();
  for (const x of [100, 400]) addEnemy(run, x, 300, 1000);
  damage(run, 0, 0, 10, false);
  take(run, 'force', 3);
  damage(run, 0, 1, 10, false);
  const plain = 1000 - run.state.enemies.hp[0]!;
  expect(1000 - run.state.enemies.hp[1]!).toBeCloseTo(plain + 300);
  // Once each, also for a machine whose shield took it.
  damage(run, 0, 1, 10, false);
  expect(1000 - run.state.enemies.hp[1]!).toBeCloseTo(2 * plain + 300);

  const hot = field();
  take(hot, 'fire', 3); effect(hot, 'burn-rounds');
  addEnemy(hot, 200, 300, 1000);
  directHit(hot, 0, 0, 1);
  damage(hot, 0, 0, 1e6, true);
  step(hot);
  expect(hot.fires.count).toBe(1);

  const safe = field();
  take(safe, 'city', 3);
  step(safe);
  expect(safe.state.barrier!.hp).toBeCloseTo(250);
});

it('lets any weapon burn, slow, jump and burst', () => {
  const shot = (id: string) => {
    const run = field();
    effect(run, id);
    addEnemy(run, 200, 300, 1000); addEnemy(run, 235, 300, 1000);
    run.grid.rebuild();
    directHit(run, 0, 0, 10);
    return run;
  };
  expect(shot('ice-rounds').state.enemies.slow[0]).toBeCloseTo(0.75);
  expect(shot('shock-rounds').state.enemies.hp[1]).toBeLessThan(1000);
  expect(shot('blast-rounds').state.enemies.hp[1]).toBeLessThan(1000);
  const run = shot('burn-rounds'), hp = run.state.enemies.hp[0]!;
  steps(run, 30);
  expect(run.state.enemies.hp[0]).toBeLessThan(hp);
});

it('replays the same way with every family', () => {
  const play = () => {
    const run = createBattle({ ...config, robot: 'bram', seed: 5 }, draft);
    run.state.aim.auto = true;
    for (const f of FAMILIES) take(run, f.id, 6);
    steps(run, 760);
    return hash(run);
  };
  expect(play()).toBe(play());
});

it('gives Force ordinary boss damage without cutting a share off bosses', () => {
  const run = field();
  run.state.wave = TUNING.waves;
  startBoss(run);
  const e = run.state.enemies;
  const hit = () => {
    e.hp[0] = 0.1 * e.maxHp[0]!;
    const before = e.hp[0]!;
    damage(run, 0, 0, 10, false);
    return before - e.hp[0]!;
  };
  const start = hit();
  take(run, 'force', 3);
  expect(hit()).toBeCloseTo(start * 1.08);
  take(run, 'force', 3);
  expect(hit()).toBeCloseTo(start * 1.16);
  expect(run.build.hooks.get('execute')!.params.share).toBe(0.2);
});

it('counters city hits at six with a cooldown, even on repeated hits', () => {
  const run = field();
  take(run, 'city', 6);
  step(run);
  expect(run.state.barrier!.hp).toBeCloseTo(550);
  onBaseHit(run);
  onBaseHit(run);
  expect(run.state.projectiles.count).toBe(6);
  run.state.tick += 240;
  onBaseHit(run);
  expect(run.state.projectiles.count).toBe(12);
});

it('unlocks a single Quick cycle on the sixth card for new S+ runs only', () => {
  for (const mobileRevision of [false, true]) for (const gunTier of [4, 5, 6, 7, 8, 9] as const) {
    const run = createBattle({ ...config, mobileRevision, gunTier }, draft);
    take(run, 'fire', 5);
    take(run, 'shock', 1);
    expect(run.build.quickCycle).toBeUndefined();
    take(run, 'fire', 1);
    expect(!!run.build.quickCycle).toBe(mobileRevision && gunTier >= 5);
    take(run, 'shock', 5);
    expect(!!run.build.quickCycle).toBe(mobileRevision && gunTier >= 5);
  }
});
