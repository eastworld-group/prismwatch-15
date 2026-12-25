import { expect, it } from 'vitest';
import { SETS, TICKS_PER_SECOND, type GunBuild, type ItemTier, type SetId, type SimEvent } from '../../contracts';
import { gunWeapon } from '../../data/items';
import { EVOLUTION, PATTERN } from '../../data/signatures';
import { createBattle } from '../core/battle';
import { addEnemy, config, stub } from '../core/fixtures';
import { strength } from './damage';
import { worth } from './power';
import { signature } from './signatures';

// Offsets from the front scout. Leave survivors on both flanks, the next row,
// the column, both diagonals and the extra inner ray of Winter sun.
const pack = [
  [0, 0], [64, 0], [-72, -47], [0, -109], [110, -110], [0, -218],
  [-185, 0], [82, -218], [-70, -110], [-115, -115], [185, 0],
] as const;

const shapes = {
  rook: ['down ring down ring', 'row ring', 'ring ring ring'],
  juno: ['diagonal', 'ring diagonal diagonal', 'diagonal diagonal'],
  nix: ['down', 'ring', 'diagonal diagonal'],
  hive: ['diagonal diagonal diagonal', 'diagonal diagonal diagonal row', 'down down down down'],
  isla: ['diagonal up diagonal', 'ring', 'diagonal diagonal up diagonal diagonal'],
  bram: ['row', 'down ring', 'row row'],
  cosmo: ['ring', 'ring ring', 'up ring'],
} as const;

function shape(e: Extract<SimEvent, { kind: 'signature' }>) {
  if (e.radius) return 'ring';
  if (e.fromY === e.y) return 'row';
  if (e.fromX !== e.x) return 'diagonal';
  return e.fromY < e.y ? 'down' : 'up';
}

const period = TICKS_PER_SECOND * 4; // One real second at 4×.
const delay = period / 5;

function trial(robot: SetId, gunBuild: GunBuild, gunTier: ItemTier, revision17?: boolean) {
  const run = createBattle({
    ...config, robot, gunBuild, gunTier, loadout: [gunWeapon(robot, gunBuild)],
    ...(revision17 === undefined ? {} : { revision17 }),
  }, stub);
  for (const [dx, dy] of pack) addEnemy(run, 270 + dx, 390 + dy, 1e6);
  run.grid.rebuild();

  const beats: number[] = [], crowns: number[] = [];
  const firstTargets: number[] = [];
  const mythic = revision17 && gunTier === 9;
  const cycles = mythic ? 6 : 3;
  const crownTicks = mythic ? [2 * period + delay, 5 * period + delay] : [];
  for (let tick = 0; tick < cycles * period; tick++) {
    run.state.tick = tick;
    run.events.length = 0;
    signature(run);
    if (!run.events.length) continue;
    const strokes = run.events.filter(e => e.kind === 'signature');
    if (!strokes.length) continue; // Tracers have their own clock.
    beats.push(tick);
    const finish = tick % period === delay;
    const crown = crownTicks.includes(tick);
    for (const stroke of strokes) {
      expect(stroke.finish).toBe(finish);
      if (stroke.crown) {
        crowns.push(tick);
        expect(stroke.radius).toBe(EVOLUTION.crown);
      }
    }
    const hits = run.events.filter(e => e.kind === 'hit');
    const targets = hits.map(e => e.target);
    expect(targets).toContain(run.state.enemies.id[0]);
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets.length).toBeLessThanOrEqual(5);

    // damage.report merges same-tick hits. Check the actual amount as well
    // so an intersection or crown cannot silently double-hit a scout.
    const seconds = PATTERN.seconds[Number(finish)]! + (crown ? EVOLUTION.bonus : 0);
    const oneHit = worth(run, seconds) * strength(run, 0);
    for (const hit of hits) expect(hit.amount).toBeCloseTo(oneHit, 6);

    if (finish) {
      const build = revision17 ? gunBuild : robot === 'hive' ? 1 : 0;
      expect(strokes.filter(e => !e.crown).map(shape).join(' ')).toBe(shapes[robot][build]);
      if (tick === delay) firstTargets.push(...targets);
    }
  }
  const starts = Array.from({ length: cycles }, (_, i) => i * period);
  expect(beats).toEqual(gunTier < 6 ? [] : gunTier === 6 ? starts : starts.flatMap(t => [t, t + delay]));
  expect(crowns).toEqual(crownTicks);
  if (!mythic) expect(run.combat.progress.clocks).not.toHaveProperty('crown');
  return firstTargets;
}

for (const set of SETS) {
  const builds = [0, 1, 2] as const;
  for (const build of builds) {
    it(`${set}-${build} gates each beat and every third Mythic crown at 4×`, () => {
      for (const tier of [5, 6, 8, 9] as const) trial(set, build, tier, true);
    });

    it(`${set}-${build} preserves the family follow-up on pre-17 and opted-out runs`, () => {
      const legacy = trial(set, build, 9);
      expect(trial(set, build, 9, false)).toEqual(legacy);
      expect(trial(set, build, 7)).toEqual(legacy);
    });
  }

  it(`${set} changes the live target sequence for each SSS build`, () => {
    const targets = builds.map(build => trial(set, build, 7, true));
    expect(targets[0]).not.toEqual(targets[1]);
    expect(targets[0]).not.toEqual(targets[2]);
    expect(targets[1]).not.toEqual(targets[2]);
  });
}

it('does not count a follow-up lost on a wave change toward the next crown', () => {
  const run = createBattle({ ...config, robot: 'rook', gunTier: 9, gunBuild: 2, loadout: [gunWeapon('rook', 2)], revision17: true }, stub);
  addEnemy(run, 270, 390, 1e6);
  run.grid.rebuild();
  for (let tick = 0; tick < period * 4; tick++) {
    run.state.tick = tick;
    if (tick === period + delay) run.state.wave++;
    signature(run);
  }
  const finishes = run.events.filter(e => e.kind === 'signature').filter(e => e.finish);
  expect([...new Set(finishes.map(e => e.tick))]).toEqual([delay, 2 * period + delay, 3 * period + delay]);
  expect(finishes.filter(e => e.crown).map(e => e.tick)).toEqual([3 * period + delay]);
});

it('shares the five-hit cap with the crown when the anchor is last in a dense pack', () => {
  const run = createBattle({ ...config, robot: 'nix', gunTier: 9, gunBuild: 0, loadout: [gunWeapon('nix', 0)], revision17: true }, stub);
  for (const x of [150, 190, 230, 310, 350]) addEnemy(run, x, 340, 1e6);
  const anchor = addEnemy(run, 270, 390, 1e6);
  run.grid.rebuild();
  for (let tick = 0; tick <= period * 2 + delay; tick++) {
    run.state.tick = tick;
    signature(run);
  }
  const hits = run.events.filter(e => e.kind === 'hit');
  expect(hits.filter(e => e.tick === delay).map(e => e.target)).toContain(run.state.enemies.id[anchor]);
  const crowned = hits.filter(e => e.tick === period * 2 + delay);
  expect(crowned).toHaveLength(5);
  expect(crowned[0]!.target).toBe(run.state.enemies.id[anchor]);
  expect(new Set(crowned.map(e => e.target)).size).toBe(5);
});

for (const robot of SETS) for (const gunBuild of [0, 1, 2] as const) {
  it(`adds a bounded Legendary relay and Mythic pulse to ${robot}-${gunBuild}`, () => {
    for (const gunTier of [7, 8, 9] as const) {
      const run = createBattle({ ...config, revision17: true, revision18: true, robot, gunBuild, gunTier, loadout: [gunWeapon(robot, gunBuild)] }, stub);
      for (const [x, y] of [[270, 430], [270, 355], [270, 290], [292, 201], [230, 271], [370, 200]] as const) {
        addEnemy(run, x, y, 1e7);
      }
      run.grid.rebuild();
      for (let tick = 0; tick <= 2 * period + delay; tick++) {
        run.state.tick = tick;
        signature(run);
      }
      const first = run.events.filter(e => e.tick === PATTERN.markDelay);
      const relay = first.filter(e => e.kind === 'tracer' && e.relay);
      expect(relay).toHaveLength(gunTier < 8 ? 0 : [1, 2, 1][gunBuild]!);
      const marked = first.filter(e => e.kind === 'hit').map(e => e.target);
      expect(new Set(marked).size).toBe(marked.length);
      const final = run.events.filter(e => e.tick === 2 * period + delay);
      expect(final.filter(e => e.kind === 'signature' && e.crown)).toHaveLength(gunTier === 9 ? 1 : 0);
      const hit = final.filter(e => e.kind === 'hit').map(e => e.target);
      expect(hit.length).toBeLessThanOrEqual(PATTERN.cap);
      expect(new Set(hit).size).toBe(hit.length);
    }
  });
}

it('gives every SS gun a distinct opening stroke on the same formation at 4×', () => {
  const paths = new Set<string>();
  for (const robot of SETS) for (const gunBuild of [0, 1, 2] as const) {
    const run = createBattle({ ...config, revision17: true, revision18: true, revision20: true, robot,
      gunBuild, gunTier: 6, loadout: [gunWeapon(robot, gunBuild)] }, stub);
    for (const [dx, dy] of pack) addEnemy(run, 270 + dx, 390 + dy, 1e6);
    run.grid.rebuild();
    signature(run);
    const events = run.events.filter(e => e.kind === 'signature');
    expect(events.length).toBeGreaterThan(0);
    paths.add(JSON.stringify(events.map(e => [e.fromX, e.fromY, e.x, e.y, e.radius])));
    const hits = run.events.filter(e => e.kind === 'hit');
    expect(hits[0]!.target).toBe(run.state.enemies.id[0]);
    expect(hits.length).toBeLessThanOrEqual(PATTERN.cap);
    for (const hit of hits) expect(hit.amount).toBeCloseTo(worth(run, PATTERN.seconds[0]) * strength(run, 0), 6);
  }
  expect(paths.size).toBe(21);
});

it('keeps all special shots locked when only the shiny barrel is earned', () => {
  const run = createBattle({ ...config, robot: 'rook', revision20: true, gunBuild: 0,
    gunTier: 4, barrelTier: 9, loadout: [gunWeapon('rook', 0)] }, stub);
  addEnemy(run, 270, 390, 1e6);
  run.grid.rebuild();
  for (let tick = 0; tick < period * 2; tick++) {
    run.state.tick = tick;
    signature(run);
  }
  expect(run.events.filter(e => e.kind === 'signature' || e.kind === 'tracer' || e.kind === 'hit')).toEqual([]);
});
