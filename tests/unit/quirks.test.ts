import { expect, it, vi } from 'vitest';
import { FIELD_W, PROJECTILE_KINDS, SETS, SLOTS, TICKS_PER_SECOND, type ItemTier, type Save, type SetId, type WeaponId } from '../../src/contracts';
import { COMBAT, ITEMS, SET_DEFS, STAGES, SWARM, TUNING, itemKey } from '../../src/data';
import { awakeEffect, full, Q, quirkText, trait, type QuirkKey } from '../../src/data/quirks';
import { getOutfitArt } from '../../src/art/registry';
import { outfit, runConfig, wornSets } from '../../src/meta/config';
import { infoFor } from '../../src/meta/info';
import { createItems } from '../../src/ui/menu/items';
import type { Ctx } from '../../src/ui/menu/parts';
import { newSave } from '../../src/meta/save';
import { applyEffect } from '../../src/sim/build';
import { createBattle } from '../../src/sim/core/battle';
import { addEnemy, config, stub } from '../../src/sim/core/fixtures';
import { hash } from '../../src/sim/core/hash';
import { step } from '../../src/sim/core/step';
import { damage } from '../../src/sim/combat/damage';
import { baseHits, resolveDeaths } from '../../src/sim/combat/deaths';
import { jump } from '../../src/sim/combat/fusions';
import { blast } from '../../src/sim/combat/ground';
import { launch } from '../../src/sim/combat/launch';
import { worth } from '../../src/sim/combat/power';
import { flyProjectiles } from '../../src/sim/combat/projectiles';
import { appetite, beamHit, bladeHit, collisions, dive, finishSkill, front, killed, markHit, openingRate, opposite, powerQuirk, rock, skillQuirk, skillRate, spin, tickQuirks, traits, wallRate } from '../../src/sim/combat/quirks';
import { absorb, mend, onBaseHit } from '../../src/sim/combat/skills';
import { alight, statsOf, WALL } from '../../src/sim/combat/state';
import { chill, expireSlows, freeze, setAlight } from '../../src/sim/combat/statuses';
import { fireTurrets } from '../../src/sim/combat/turrets';

const options = { stage: 1, seed: 88, endless: false };
function suit(sets: readonly SetId[], tier: ItemTier = 4): Save {
  const s = newSave();
  const worn = Object.fromEntries(SLOTS.map((slot, i) => [slot, itemKey(`${sets[i % sets.length]!}-${slot === 'gun' ? 0 : slot}`, tier)])) as Save['worn'];
  return { ...s, stagesWon: Array.from({ length: 45 }, (_, i) => STAGES[i % STAGES.length]!.id), worn };
}
const ordinary = ITEMS.filter(i => i.build !== 2);
it('has fourteen gun and thirty-five gear quirks, each named and short', () => {
  expect(ordinary.filter(i => i.slot === 'gun')).toHaveLength(14);
  expect(new Set(ordinary.map(i => i.quirk!.name)).size).toBe(49);
  for (const item of ITEMS) for (const tier of [3, 8]) {
    expect(quirkText(item.quirk!, tier).split(/\s+/).length).toBeLessThanOrEqual(12);
  }
});
it.each(ordinary)('$kind sleeps below its tier, doubles at Legendary and stops there', item => {
  const q = item.quirk!, from = item.slot === 'gun' ? 3 : 4;
  expect(q.from).toBe(from);
  const s = suit([item.set]);
  const make = (tier: ItemTier) => runConfig({ ...s, worn: { ...newSave().worn, [item.slot]: itemKey(item.kind, tier) } }, options);
  const cfg = make((from - 1) as ItemTier);
  const a = createBattle(cfg, stub), b = createBattle({ ...cfg, effects: cfg.effects.filter(e => e.kind !== 'behaviour' || e.hook !== 'quirk') }, stub);
  expect(traits(a)).toBeUndefined();
  for (let j = 0; j < 100; j++) { step(a); step(b); }
  expect(hash(a)).toEqual(hash(b));
  for (const tier of [from, 7, 8, 9] as const) {
    const active = traits(createBattle(make(tier), stub))!;
    expect(Object.values(active)).toEqual([tier >= 8 ? 2 : 1]);
    expect(make(tier).effects).toContainEqual(awakeEffect(q, tier));
  }
});
it.each(SETS)('%s requires all six and keeps both armour thresholds', set => {
  const s = suit([set]), bonus = SET_DEFS.find(d => d.id === set)!.bonuses[2]!.effect;
  // Every set changes its own weapons. All but the Laser set bring a power beside it.
  const parts = bonus.kind === 'all' ? bonus.effects : [];
  expect(parts.filter(e => e.kind === 'weapon').length).toBeGreaterThan(0);
  if (set !== 'juno') expect(parts).toContainEqual(trait(full[set][0]));
  expect(wornSets(s)).toEqual([{ set, pieces: 6 }]);
  const cfg = runConfig(s, options);
  expect(cfg.effects).toContainEqual(bonus);
  for (const slot of SLOTS) {
    const less = { ...s, worn: { ...s.worn, [slot]: null } };
    const effects = runConfig(less, options).effects;
    expect(effects).not.toContainEqual(bonus);
    expect(wornSets(less)[0]!.pieces).toBe(slot === 'gun' || slot === 'pack' ? 4 : 3);
  }
  const a = createBattle(cfg, stub), b = createBattle(cfg, stub);
  for (let i = 0; i < 500; i++) { step(a); step(b); }
  expect(hash(a)).toBe(hash(b));
  expect(a.state.projectiles.count).toBeLessThanOrEqual(a.state.projectiles.capacity);
  expect(SET_DEFS.find(d => d.id === set)!.bonuses.map(b => b.pieces)).toEqual([2, 4, 6]);
});
it('Odd Socks needs six distinct sets and pays five times per four triggers', () => {
  for (let n = 1; n <= 6; n++) expect(
    runConfig(suit(SETS.slice(0, n)), options).effects.some(e => e.kind === 'behaviour' && e.params.odd)).toBe(n === 6);
  const r = arena(['wing', 'odd']);
  for (let j = 0; j < 4; j++) powerQuirk(r, 200, 400, false);
  expect(r.state.projectiles.count).toBe(20);
});

function arena(keys: QuirkKey[], weapon: WeaponId = 'siege-rocket') {
  const r = createBattle({ ...config, gunTier: 4, loadout: [weapon], effects: keys.map(k => trait(k)),
    turrets: [{ pad: 0, level: 1, turret: 'chatter-gun' }] }, stub);
  r.state.hp -= 40;
  addEnemy(r, 302, 610, 10000);
  addEnemy(r, 302, 640, 10000);
  r.grid.rebuild();
  return r;
}
it('Big Talk caps at ten, Payback doubles, both are spent once, Brickwork counts five', () => {
  const r = arena(['talk', 'wide', 'brick']);
  for (let i = 0; i < 12; i++) killed(r, 0, false, 0);
  onBaseHit(r);
  for (let i = 0; i < 3; i++) addEnemy(r, 300, 630);
  r.grid.rebuild();
  const hp = r.state.hp;
  for (let i = 0; i < 2; i++) blast(r, 0, 302, 620, 10, 1, 'red');
  expect(r.events.flatMap(e => e.kind === 'splash' && e.colour === 'red' ? [e.radius] : [])).toEqual([Math.min(Q.maxFlash, 20 * (1 + 10 * Q.talk)), 10]);
  expect(r.state.hp).toBe(hp + 1);
});
it('Snowball grows, Appetite counts the crowd, Second Wind boosts a lost target once', () => {
  const r = arena(['snow', 'eat', 'wind']);
  launch(r, 0, 'boulder', 0, 10, 1, 302, 815);
  rock(r, 0, 10, 40);
  const p = r.state.projectiles;
  expect(p.size[0]).toBe(40 + Q.grow);
  expect(appetite(r, 302, 610, 40, 100)).toBe(100 * (1 + Q.eat * 2));
  expect(dive(r, 0, 999)).toBeGreaterThan(1);
  const hit = p.damage[0];
  dive(r, 0, 998);
  expect(p.damage[0]).toBe(hit);
});
it('Homesick only on return, Drum Roll only the fourth hit, Overtime only at a side', () => {
  const r = arena(['home', 'drum', 'saw'], 'buzz-blade');
  launch(r, 0, 'blade', 0, 10, 1, 302, 815);
  for (let j = 0; j < 3; j++) bladeHit(r, 0, 0, false);
  expect(r.state.enemies.hp[0]).toBe(10000);
  bladeHit(r, 0, 0, true);
  expect(r.state.enemies.hp[0]).toBe(9980);
  spin(r, 0, true, 40);
  const saw = () => r.combat.progress.blades[r.state.projectiles.id[0]!]!.spun;
  expect(saw()).toBeUndefined();
  r.state.projectiles.x[0] = 1;
  spin(r, 0, true, 40);
  expect(saw()).toBeGreaterThan(0);
  // The width stays what the weapon says.
  expect(r.state.projectiles.size[0]).toBe(0);
});
it('Afterglow waits, White Light needs three hits and High Noon waits ten seconds after damage', () => {
  const r = arena(['glow', 'white', 'noon'], 'lance-laser'), e = r.state.enemies;
  for (let j = 0; j < 2; j++) beamHit(r, 0, 0, 10);
  expect(e.hp[0]).toBe(10000);
  beamHit(r, 0, 0, 10);
  expect(e.hp[0]).toBeLessThan(10000);
  r.state.tick = Q.delay;
  tickQuirks(r);
  expect(e.hp[1]).toBeLessThan(10000);
  r.state.tick = Q.noon;
  beamHit(r, 0, 1, 10);
  const hp = e.hp[1];
  onBaseHit(r);
  beamHit(r, 0, 1, 10);
  expect(e.hp[1]).toBe(hp);
  expect(hp).toBeCloseTo(10000 - 30 * Q.glow - 10 * Q.heat);
});
it('Popcorn ignites neighbours but the burst cannot pop a second time', () => {
  const r = arena(['pop'], 'scorch-jet');
  addEnemy(r, 300, 650, 10000);
  r.grid.rebuild();
  r.state.enemies.hp[0] = r.state.enemies.hp[1] = 1;
  setAlight(r, 0, 0, { burnDps: 10 });
  damage(r, 0, 0, 2, false);
  resolveDeaths(r);
  expect(r.state.kills).toBe(2);
  expect(alight(r, 0)).toBe(true);
  expect(r.events.filter(e => e.kind === 'splash')).toHaveLength(1);
});
it('Grudge doubles the final jump and Icicles strike below', () => {
  const r = arena(['grudge', 'ice'], 'arc-coil');
  jump(r, 0, 302, 610, 0, 10, 2, 100, 'green', statsOf(r, 0));
  expect(r.state.enemies.hp[1]).toBe(9980);
  freeze(r, 0, 0, 30);
  expect(r.state.enemies.hp[1]).toBeLessThan(9980);
  expect(r.state.enemies.hp[0]).toBe(10000);
});
it('Encore returns once, Dominoes hurts both after a push', () => {
  const r = arena(['encore', 'domino'], 'ray-gun');
  launch(r, 0, 'ring', 0, 10, 1, 302, 1, false, 1, 0, -1);
  flyProjectiles(r);
  // Its centre has crossed the edge, but the growing rim is still in play.
  expect(r.state.projectiles.y[0]).toBeLessThan(0);
  expect(r.state.projectiles.vy[0]).toBeLessThan(0);
  for (let j = 0; j < 180; j++) flyProjectiles(r);
  expect(r.state.projectiles.count).toBe(0);
  expect(r.state.enemies.hp[0]).toBeCloseTo(10000 - Q.encore * 10);
  front(r, 0, true, 30);
  r.state.enemies.y[1] = 610;
  collisions(r, 30, 10);
  expect(r.state.enemies.hp[1]).toBeCloseTo(10000 - (Q.encore + Q.domino) * 10);
  expect(r.state.enemies.hp[0]).toBe(r.state.enemies.hp[1]);
});

it('helmets respond to one Power Shot, including golden shots and the third shot', () => {
  const r = arena(['ball', 'spare', 'wing', 'signal']);
  for (let i = 1; i <= 3; i++) {
    powerQuirk(r, 302, 610, i === 3);
    expect(r.state.projectiles.count).toBe(i * 4 + 2 * Number(i === 3));
    expect([...r.state.projectiles.kind.slice(0, r.state.projectiles.count)].filter(k => PROJECTILE_KINDS[k] === 'rocket')).toHaveLength(Number(i === 3));
  }
  expect(PROJECTILE_KINDS[r.state.projectiles.kind[9]!]).toBe('blade');
  r.state.turrets[0]!.cooldown = 100;
  fireTurrets(r);
  expect(r.state.projectiles.count).toBeGreaterThan(14);
});
it.each(['trail', 'bounce', 'mist'] as const)('%s adds a damaging line or lingering mist', key => {
  const r = arena([key]);
  powerQuirk(r, 302, 610, false);
  tickQuirks(r);
  expect(r.state.enemies.hp[0]).toBeLessThan(10000);
  if (key === 'mist') expect(r.state.enemies.frozenUntil[0]).toBeGreaterThan(0);
  if (key === 'trail') {
    const hp = r.state.enemies.hp[0]!;
    r.state.tick = 6;
    tickQuirks(r);
    expect(r.state.enemies.hp[0]).toBeLessThan(hp);
  }
});
it('Illusion stops one hit per wave. Sting and Thin Ice react to damage', () => {
  const r = arena(['trick', 'sting', 'winter']);
  for (let w = 1; w <= 2; w++) {
    r.state.wave = w;
    expect(absorb(r, 5, 200)).toBe(0);
    expect(absorb(r, 5, 200)).toBe(5);
    onBaseHit(r);
    expect(r.state.projectiles.count).toBe(3);
    expect(r.state.enemies.frozenUntil[1]).toBeGreaterThan(0);
    r.state.enemies.frozenUntil[1] = 0;
    onBaseHit(r);
    expect(r.state.enemies.frozenUntil[1]).toBe(0);
    r.state.projectiles.count = 0;
  }
});
it('Rivets requires actual wall kills. Firebreak ignites only low machines', () => {
  const r = arena(['plate', 'hot']);
  tickQuirks(r);
  expect(alight(r, 0)).toBe(false);
  expect(alight(r, 1)).toBe(true);
  killed(r, 1, false, 0);
  for (let i = 0; i < 19; i++) killed(r, 1, true, 0);
  expect(r.state.barrier).toBeNull();
  killed(r, 1, true, 0);
  expect(r.state.barrier!.hp).toBeGreaterThan(0);
});
it('counts burning and frozen kills independently, awards energy, and repairs marks', () => {
  const r = arena(['ash', 'hat', 'thaw', 'mark', 'oil']);
  const hp = r.state.hp;
  setAlight(r, 0, 0, { burnDps: 20 });
  freeze(r, 0, 1, 60);
  for (let j = 0; j < 20; j++) killed(r, 1, false, 0);
  expect(r.state.hp).toBe(hp + 2);
  expect(wallRate(r)).toBeGreaterThan(1);
  for (let j = 0; j < 25; j++) killed(r, 0, false, 0);
  expect(r.state.hp).toBe(hp + 4);
  expect(r.state.light).toBeGreaterThan(0);
  markHit(r);
  expect(r.state.hp).toBe(hp + 6);
  r.state.tick = Q.oil;
  expect(wallRate(r)).toBe(1);
  mend(r, 1);
  expect(wallRate(r)).toBeGreaterThan(1);
});
it('skill leaves a pull and only one final blast, hardens the city and slows machines', () => {
  const r = arena(['last', 'hole', 'steel', 'slow']);
  skillQuirk(r, 290, 600);
  tickQuirks(r);
  expect(r.state.enemies.x[0]).toBeLessThan(302);
  expect(r.state.enemies.slow[0]).toBeLessThan(1);
  expect(absorb(r, 10, 200)).toBeLessThan(10);
  finishSkill(r);
  const hp = r.state.enemies.hp[0];
  expect(hp).toBeLessThan(10000);
  finishSkill(r);
  expect(r.state.enemies.hp[0]).toBe(hp);
  r.state.tick = Q.steel;
  expect(absorb(r, 10, 200)).toBe(10);
});
it('Tempered makes the shield last longer as well', () => {
  const left = (keys: QuirkKey[]) => {
    const r = arena(keys);
    r.state.barrier = { hp: 70, maxHp: 70 };
    skillQuirk(r, 290, 600);
    expect(absorb(r, 50, 200)).toBe(0);
    return r.state.barrier.hp;
  };
  expect(left(['last'])).toBe(20);
  expect(left(['steel'])).toBeCloseTo(70 - 50 * (1 - Q.hard));
});
it('Deep Cold leaves the rest of a longer weapon slow intact', () => {
  const r = arena(['slow']);
  chill(r, 0, 0, { slow: 0.1, slowTicks: Q.slow + 60 });
  skillQuirk(r, 302, 610);
  tickQuirks(r);
  expect(r.state.enemies.slow[0]).toBeCloseTo(1 - Q.chill);
  r.state.tick = Q.slow;
  expireSlows(r);
  expect(r.state.enemies.slow[0]).toBeCloseTo(0.9);
  expect(r.state.enemies.slow[1]).toBe(1);
});
it('Steady Aim needs 30 ticks on one target and resets on a switch or gap', () => {
  const r = arena(['hold']), e = r.state.enemies;
  for (const i of [0, 1]) {
    e.lit.fill(0);
    e.lit[i] = 1;
    for (let j = 1; j <= 30; j++) {
      r.state.tick++;
      expect(skillRate(r)).toBe(j === 30 ? 1 + Q.hold : 1);
    }
  }
  r.state.tick += 2;
  expect(skillRate(r)).toBe(1);
});
it('Showdown speeds up skill loading during a boss', () => {
  const r = arena(['boss']);
  r.state.boss = { id: 1 } as NonNullable<typeof r.state.boss>;
  expect(skillRate(r)).toBe(1.25);
});
it('Worker drones accumulate for this wave only. Head Start lasts five seconds', () => {
  const r = arena(['worker', 'start']);
  skillQuirk(r, 200, 600);
  skillQuirk(r, 200, 600);
  tickQuirks(r);
  expect(r.state.projectiles.count).toBe(2);
  expect(openingRate(r)).toBeGreaterThan(1);
  r.state.waveTick = 300;
  expect(openingRate(r)).toBe(1);
  r.state.wave++;
  r.state.waveTick = 0;
  tickQuirks(r);
  flyProjectiles(r);
  expect(r.state.projectiles.count).toBe(0);
});
it('Double Take mirrors alternate shots, Queen Bee promotes the tenth missile', () => {
  const r = arena(['mirror', 'giant']);
  for (let j = 1; j <= 2; j++) {
    opposite(r, 10, 0, -100);
    expect(r.state.enemies.hp[0]! < 10000).toBe(j === 2);
  }
  for (let j = 0; j < 10; j++) launch(r, 0, 'missile', 0, 1, 1, 302, 815, true);
  expect(PROJECTILE_KINDS[r.state.projectiles.kind[8]!]).toBe('missile');
  expect(PROJECTILE_KINDS[r.state.projectiles.kind[9]!]).toBe('queen');
});
it.each(['nurse', 'puff', 'float', 'box', 'drop', 'comet', 'castle', 'order'] as const)('%s waits for its clock', key => {
  const r = arena([key]), s = r.state, before = s.hp;
  s.enemies.hp[1] = 20000;
  if (key === 'order') launch(r, 0, 'drone', 0, 3, 1, 200, 300, true);
  const period = key === 'float' ? Q.drop : key === 'castle' || key === 'comet' ? Q[key] / 2 : Q[key];
  for (let j = 1; j < period; j++) tickQuirks(r);
  expect(s.hp).toBe(before);
  expect(s.enemies.hp[1]).toBe(20000);
  tickQuirks(r);
  if (key === 'order') expect(s.projectiles.target[0]).toBe(s.enemies.id[1]);
  else if (key === 'nurse') expect(s.hp).toBe(before + 1);
  else if (key === 'float') expect(s.enemies.frozenUntil[1]).toBe(60);
  else if (key === 'puff') expect(s.enemies.y[1]).toBeLessThan(640);
  else expect(s.enemies.hp[1]).toBeLessThan(20000);
  if (key === 'castle') expect(r.events.filter(e => e.kind === 'splash')).toHaveLength(3);
});
it('Giant Blades waits for 60 kills, Ice Storm catches new arrivals, Giant Waves shoves', () => {
  const r = arena(['finale', 'zero', 'moon']);
  for (let j = 0; j < 59; j++) killed(r, 0, false, 0);
  expect(r.events).toHaveLength(0);
  killed(r, 0, false, 0);
  expect(r.events.filter(e => e.kind === 'arc')).toHaveLength(Q.curtain);
  r.state.waveTick = 17;
  const moon = addEnemy(r, TUNING.gun.x - Q.orbit, TUNING.baseLine - Q.altitude, 10000);
  r.grid.rebuild();
  tickQuirks(r);
  expect(r.state.enemies.frozenUntil[moon]).toBe(103);
  expect(r.state.enemies.y[moon]).toBeLessThan(TUNING.baseLine - Q.altitude);
});
it('every firing wall gun gets a second barrel', () => {
  const a = arena([]), b = arena(['barrels']);
  fireTurrets(a);
  fireTurrets(b);
  expect(a.state.projectiles.count).toBeGreaterThan(0);
  expect(b.state.projectiles.count).toBe(2 * a.state.projectiles.count);
});

it('adding the sixth piece lights the scarf and changes the texture key', () => {
  const s = suit(['rook']);
  const all = getOutfitArt(outfit(s));
  const five = getOutfitArt(outfit({ ...s, worn: { ...s.worn, pack: null } }));
  expect(all.id).toMatch(/-full$/);
  expect(five.id).not.toMatch(/-full$/);
  const head = (art: typeof all) => art.parts.find(p => p.name === 'head')!.svg;
  expect(head(all).length).toBeGreaterThan(head(five).length);
});
it('kills in the extra blast width cannot charge Big Talk again', () => {
  const r = arena(['talk']);
  for (let i = 0; i < Q.cap; i++) killed(r, 0, false, 0);
  blast(r, 0, 302, 570, 20, 100000, 'red');
  expect(r.deaths.count).toBe(2);
  resolveDeaths(r);
  expect(r.combat.progress.clocks.kills).toBe(0);
});

it.each(['castle', 'comet', 'box', 'drop', 'order'] as const)('%s waits for a visible target without banking attacks', key => {
  const r = arena([key]), e = r.state.enemies;
  e.y[0] = e.y[1] = -1;
  r.grid.rebuild();
  r.combat.progress.clocks[key] = Q[key] - 1;
  tickQuirks(r);
  tickQuirks(r);
  expect(r.events).toHaveLength(0);
  e.y[1] = 300;
  r.grid.rebuild();
  tickQuirks(r);
  const count = r.events.length;
  expect(count).toBeGreaterThan(0);
  tickQuirks(r);
  expect(r.events).toHaveLength(count);
  expect(r.combat.progress.clocks[key]).toBe(1);
});

function fireOrder(r: ReturnType<typeof arena>) {
  r.state.enemies.hp[1] = 20000;
  r.combat.progress.clocks.order = Q.order - 1;
  tickQuirks(r);
}

it('Endless Swarm boosts the whole volley but only its last missile sets off fireworks', () => {
  const r = arena(['order'], 'seeker-missiles'), p = r.state.projectiles;
  applyEffect(r.build, { kind: 'behaviour', hook: 'legend-finale', params: { reach: 1, rings: 1, sparks: 1, wait: 1 } });
  for (let i = 0; i < 2; i++) {
    launch(r, 0, 'missile', 0, 10, 1, 302, 640);
    p.age[i] = SWARM.coast;
  }
  p.size[1] = 1;
  fireOrder(r);
  expect([p.size[0], p.size[1]]).toEqual([0, 1]);
  expect([p.damage[0], p.damage[1]]).toEqual([10 * Q.queen, 10 * Q.queen]);
  flyProjectiles(r);
  expect(r.combat.progress.marvels.filter(m => m.kind === 'finale')).toHaveLength(1);
});

it('Second Wind and Endless Swarm share one missile boost in either order', () => {
  const r = arena(['order', 'wind'], 'seeker-missiles'), p = r.state.projectiles;
  for (let i = 0; i < 2; i++) launch(r, 0, 'missile', 0, 10, 1, 302, 815);
  dive(r, 0, 999);
  const first = p.damage[0];
  fireOrder(r);
  expect(p.last[1]).toBe(r.state.enemies.id[1]);
  dive(r, 1, 999);
  fireOrder(r);
  expect([p.damage[0], p.damage[1]]).toEqual([first, 10 * Q.queen]);
});

it('Endless Swarm leaves wall missiles and drones alone', () => {
  const r = arena(['order']), p = r.state.projectiles;
  for (const kind of ['missile', 'drone'] as const) launch(r, WALL, kind, 0, 10, 1, 302, 815);
  const before = [p.vy[0], p.vy[1]];
  fireOrder(r);
  expect([p.vy[0], p.vy[1]]).toEqual(before);
  for (const j of [0, 1]) {
    expect(p.target[j]).toBe(r.state.enemies.id[0]);
    expect(p.damage[j]).toBe(10);
  }
});

it('Thin Ice resolves an icicle kill before another machine hits the city or changes slots', () => {
  const r = arena(['winter', 'ice'], 'cryo-beam'), e = r.state.enemies;
  e.y[0] = TUNING.baseLine;
  e.y[1] = TUNING.baseLine + 1;
  e.hp[1] = 0.01;
  const victim = e.id[1];
  addEnemy(r, 302, TUNING.baseLine - 10);
  const survivor = e.id[addEnemy(r, 100, 100)];
  r.grid.rebuild();
  baseHits(r);
  expect(r.events.filter(ev => ev.kind === 'base-hit')).toHaveLength(1);
  expect(r.events.flatMap(ev => ev.kind === 'death' ? [ev.id] : [])).toEqual([victim]);
  expect(r.deaths.count).toBe(0);
  expect([...e.id.slice(0, e.count)]).toContain(survivor);
});
it('a machine with no health cannot hit the city', () => {
  const r = arena([]);
  r.state.enemies.hp[0] = 0;
  r.state.enemies.y[0] = TUNING.baseLine;
  const hp = r.state.hp;
  baseHits(r);
  expect(r.state.hp).toBe(hp);
});

it('plain card blasts keep their radius and leave Big Talk, Payback and Brickwork untouched', () => {
  const r = arena(['talk', 'wide', 'brick']), hp = r.state.hp;
  for (let j = 0; j < 3; j++) addEnemy(r, 302, 620);
  r.grid.rebuild();
  killed(r, 0, false, 0);
  onBaseHit(r);
  blast(r, 0, 302, 620, 25, 1, 'red', -1, 0, true);
  expect(r.state.hp).toBe(hp);
  expect(r.combat.progress.clocks).toMatchObject({ kills: 1, wideLeft: 1 });
  blast(r, 0, 302, 620, 25, 1, 'red');
  expect(r.events.flatMap(ev => ev.kind === 'splash' && ev.colour === 'red' ? [ev.radius] : []))
    .toEqual([25, 25 * (1 + Q.talk) * 2]);
  expect(r.state.hp).toBe(hp + 1);
});
it('Brickwork repairs only once per tick', () => {
  const r = arena(['brick']), hp = r.state.hp;
  for (let j = 0; j < 3; j++) addEnemy(r, 302, 620);
  r.grid.rebuild();
  const hit = () => blast(r, 0, 302, 620, 40, 1, 'red');
  hit();
  hit();
  expect(r.state.hp).toBe(hp + 1);
  r.state.tick++;
  hit();
  expect(r.state.hp).toBe(hp + 2);
});

it('Snowball adds starting damage for ten steps per rock and stops at half the field', () => {
  const r = arena(['snow']), p = r.state.projectiles;
  for (const amount of [10, 20]) launch(r, 0, 'boulder', 0, amount, 1, 302, 815);
  p.size[1] = FIELD_W / 2 - 1;
  for (let j = 0; j < 100; j++) rock(r, 0, p.damage[0]!, 90);
  rock(r, 1, p.damage[1]!, 90);
  expect(p.size[0]).toBe(90 + Q.grow * 10);
  expect(p.damage[0]).toBeCloseTo(10 * (1 + Q.snow * 10));
  expect(p.size[1]).toBe(FIELD_W / 2);
  expect(p.damage[1]).toBeCloseTo(20 * (1 + Q.snow));
});

it('a second Trapdoor bursts the first at its old position exactly once', () => {
  const r = arena(['hole']), e = r.state.enemies;
  e.x[1] = 50;
  r.grid.rebuild();
  skillQuirk(r, 302, 610);
  r.state.tick++;
  skillQuirk(r, 50, 640);
  const hp = e.hp[0];
  expect(hp).toBeLessThan(10000);
  expect(e.hp[1]).toBe(10000);
  r.state.tick = COMBAT.pullTicks;
  tickQuirks(r);
  expect(e.hp[0]).toBe(hp);
  expect(e.hp[1]).toBeLessThan(10000);
});

it('Second Wind, Overtime and Ice Storm name their damage in twelve words or fewer', () => {
  const text = (name: string) => ITEMS.find(item => item.quirk?.name === name)!.quirk!.text;
  expect(text('Second Wind')).toBe('Missiles that lose their target dive faster and hit much harder.');
  expect(text('Overtime')).toBe('Each bounce off the sides makes the saw hit harder.');
  expect(full.isla[2]).toMatch(/damage/);
  for (const [, , line] of Object.values(full)) expect(line.split(/\s+/).length).toBeLessThanOrEqual(12);
});

it('Items shows Odd Socks only when a worn quirk is awake in the run', () => {
  const words: string[] = [];
  vi.stubGlobal('document', { createElement: () => ({
    dataset: {}, style: { setProperty() {} }, classList: { add() {} },
    setAttribute() {}, addEventListener() {}, replaceChildren() {},
    append(...nodes: unknown[]) { for (const node of nodes) if (typeof node === 'string') words.push(node); },
  }) });
  try {
    const mixed = suit(SETS.slice(0, 6));
    const bag = Object.fromEntries(Object.values(mixed.worn).map(key => [key, 1]));
    for (const won of [0, 3]) {
      const save: Save = { ...mixed, bag, stagesWon: STAGES.slice(0, won).map(s => s.id) };
      const active = runConfig(save, options).effects.some(e => e.kind === 'behaviour' && e.params.odd);
      expect(active).toBe(won === 3);
      words.length = 0;
      createItems({ meta: { save, info: infoFor(save) } } as unknown as Ctx).draw();
      expect(words.some(s => s.includes('Odd Socks'))).toBe(active);
    }
  } finally { vi.unstubAllGlobals(); }
});

it.each([[-1, 1], [1, -1]])('Dominoes ignores a pair with one machine above the sky (%i, %i)', (a, b) => {
  const r = arena(['domino']), e = r.state.enemies;
  e.y[0] = a + 10;
  e.y[1] = b;
  front(r, 0, true, 10);
  e.y[0] = a;
  collisions(r, 10, 20);
  expect([e.hp[0], e.hp[1]]).toEqual([10000, 10000]);
});

it('Giant Blasts picks three distinct targets even in one tight crowd', () => {
  const r = arena(['castle']);
  addEnemy(r, 302, 670, 10000);
  r.grid.rebuild();
  r.combat.progress.clocks.castle = Q.castle - 1;
  tickQuirks(r);
  const hits = r.events.flatMap(ev => ev.kind === 'arc' ? [ev.to.y] : []);
  expect(new Set(hits).size).toBe(3);
});

it('Giant Blasts repeats at one third against a lone machine', () => {
  const r = arena(['castle']);
  r.state.enemies.y[1] = -1;
  r.grid.rebuild();
  r.combat.progress.clocks.castle = Q.castle - 1;
  tickQuirks(r);
  expect(10000 - r.state.enemies.hp[0]!).toBeCloseTo(worth(r, Q.shell) * (1 + 2 / 3));
});

it('Toolbox caps a lone target at fifteen percent of one firing period', () => {
  const r = arena(['box']);
  r.state.enemies.y[1] = -1;
  r.grid.rebuild();
  r.combat.progress.clocks.box = Q.box - 1;
  tickQuirks(r);
  expect(10000 - r.state.enemies.hp[0]!).toBeCloseTo(worth(r, Q.box / TICKS_PER_SECOND * 0.15));
});
