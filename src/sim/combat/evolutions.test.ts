import { expect, it } from 'vitest';
import { PROJECTILE_KINDS, SETS, type WeaponId } from '../../contracts';
import { CARDS, carried, COMBAT, gunWeapon, PAIRS, TUNING, WEAPONS } from '../../data';
import { EVOLUTIONS } from '../../data/pairs';
import { applyEffect } from '../build';
import { addEnemy, arena } from '../core/fixtures';
import { burn } from './ground';
import { flyProjectiles } from './projectiles';
import { fireWeapons } from './weapons';

const builds = [0, 1, 2] as const;

it('appends the new Legendary recipes after the legacy deck in both card lists', () => {
  const ids = EVOLUTIONS.map(c => c.id);
  expect(CARDS.at(-ids.length - 1)!.id).toBe('wreck-button');
  expect(CARDS.slice(-ids.length).map(c => c.id)).toEqual(ids);
  expect(PAIRS.slice(-ids.length).map(c => c.id)).toEqual(ids);
  expect(new Set(PAIRS.map(c => c.needs!.weapons!.slice().sort().join('/'))).size).toBe(PAIRS.length);
  for (const card of EVOLUTIONS) {
    expect(card.rarity).toBe('legendary');
    expect(card.name.length).toBeLessThanOrEqual(13);
    expect(card.text.length).toBeLessThanOrEqual(48);
  }
});

it('gives each matching S through Mythic loadout a named pair for its main gun without crew', () => {
  for (const set of SETS) for (const build of builds) for (const tier of [5, 6, 7, 8, 9] as const) {
    const main = gunWeapon(set, build);
    const loadout = [main, ...carried({ set, build, tier }, set)];
    const pair = PAIRS.find(({ needs }) => needs!.weapons!.includes(main) && needs!.weapons!.every(w => loadout.includes(w)));
    expect(pair?.name, `${set}-${build} tier ${tier}`).toBeTruthy();
  }
});

it('covers all nine SSS gun and pack combinations without a prior pair or colour fusion', () => {
  const legacy = PAIRS.filter(p => !EVOLUTIONS.some(c => c.id === p.id));
  const fusions = CARDS.filter(c => c.effect.kind === 'fusion');
  let gaps = 0;
  for (const set of SETS) for (const build of builds) for (const pack of SETS) {
    const loadout = [gunWeapon(set, build), ...carried({ set, build, tier: 7 }, pack)];
    const colours = WEAPONS.filter(w => loadout.includes(w.id)).map(w => w.colour);
    if (fusions.some(c => c.needs!.colours!.every(k => colours.includes(k)))) continue;
    if (legacy.some(c => c.needs!.weapons!.every(w => loadout.includes(w)))) continue;
    gaps++;
    expect(EVOLUTIONS.some(c => c.needs!.weapons!.every(w => loadout.includes(w))), `${set}-${build} + ${pack}`).toBe(true);
  }
  expect(gaps).toBe(9);
});

// Fire one side at a time so the partner cannot account for any extra hits.
const x = TUNING.gun.x, y = 600;
function fire(id: string, weapon: WeaponId, ...others: [number, number][]) {
  const run = arena(weapon, 3);
  applyEffect(run.build, EVOLUTIONS.find(c => c.id === 'pair-' + id)!.effect);
  addEnemy(run, x, y);
  for (const [dx, dy] of others) addEnemy(run, x + dx, y + dy);
  run.grid.rebuild();
  fireWeapons(run);
  const { projectiles: p } = run.state;
  // Stop at impact to inspect any spawned missiles before they hit.
  while (p.count && !p.secondary[0] && run.state.tick < 120) {
    run.state.tick++;
    flyProjectiles(run);
  }
  return run;
}

it('Thunder Hive arcs from the missile impact to just one neighbour and launches coil missiles', () => {
  const run = fire('thunder-hive', 'seeker-missiles', [75, 0], [115, 0]);
  expect(run.events.filter(e => e.kind === 'arc')).toMatchObject([
    { from: { x, y }, to: { x: x + 75, y }, rail: false },
  ]);
  expect(run.state.enemies.hp[1]).toBeLessThan(100);
  expect(run.state.enemies.hp[2]).toBe(100);
  const p = fire('thunder-hive', 'arc-coil').state.projectiles;
  expect(p.count).toBe(2);
  expect(PROJECTILE_KINDS[p.kind[0]!]).toBe('mini-missile');
});

it('Bomb Bay scatters four missiles and adds splash to ordinary seekers', () => {
  const p = fire('bomb-bay', 'siege-rocket', [180, 0]).state.projectiles;
  expect(p.count).toBe(4);
  expect(PROJECTILE_KINDS[p.kind[0]!]).toBe('mini-missile');
  expect(fire('bomb-bay', 'seeker-missiles', [30, 0]).state.enemies.hp[1]).toBeLessThan(100);
});

it('Sun Forge ignites the laser target and pierces two foes beyond flame range', () => {
  expect(fire('sun-forge', 'lance-laser').combat.burns.burnUntil[0]).toBe(120);
  const e = fire('sun-forge', 'scorch-jet', [0, -180], [0, -250], [0, -320]).state.enemies;
  expect(e.hp[1]).toBeLessThan(100);
  expect(e.hp[2]).toBeLessThan(100);
  expect(e.hp[3]).toBe(100);
});

it('Vortex pulls nearby foes with the blade and repeats half the slam damage', () => {
  expect(fire('vortex', 'buzz-blade', [95, 0]).state.enemies.x[1]).toBeLessThan(x + 95);
  const run = fire('vortex', 'gravity-charge');
  const { enemies: e } = run.state;
  for (let i = 0; i < COMBAT.gravity.ticks; i++) { burn(run); run.state.tick++; }
  const slam = 100 - e.hp[0]!;
  expect(slam).toBeGreaterThan(0);
  for (let i = 0; i < COMBAT.echoTicks; i++) { burn(run); run.state.tick++; }
  expect(100 - e.hp[0]!).toBeCloseTo(slam * 1.5);
});

it('Ice Prism slows with the laser and chains twice from each of two cryo beams', () => {
  expect(fire('ice-prism', 'lance-laser').state.enemies.slow[0]).toBeCloseTo(0.6);
  const run = fire('ice-prism', 'cryo-beam', [60, 0], [120, 0]);
  expect(run.events.filter(e => e.kind === 'arc')).toHaveLength(4);
  expect(run.state.enemies.hp[2]).toBeLessThan(100);
});

it('Razor Wall bursts on blade impact and adds three shield per charge', () => {
  const run = fire('razor-wall', 'buzz-blade');
  expect(run.events.some(e => e.kind === 'splash')).toBe(true);
  expect(fire('razor-wall', 'shield-pylon').state.barrier?.hp).toBe(12);
});

it('Storm Bell sends a jump outside the wave and adds a blast to the coil strike', () => {
  const run = fire('storm-bell', 'sonic-horn', [100, 0]);
  expect(run.events.filter(e => e.kind === 'arc')).toHaveLength(1);
  expect(run.state.enemies.hp[1]).toBeLessThan(100);
  expect(fire('storm-bell', 'arc-coil').events.some(e => e.kind === 'splash')).toBe(true);
});
