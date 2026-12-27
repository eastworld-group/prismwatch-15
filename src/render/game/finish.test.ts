import { expect, it, vi } from 'vitest';
import { ITEM_TIERS, SETS, type Marvel } from '../../contracts';
import { finishSample } from './preview';
import type { Atlas } from './atlas';
import { FINISH, WeaponLight } from './finish';
import { Marvels } from './legends';
import type { Layers, Painter } from './paint';

const atlas = new Proxy({}, { get: (_, name) => ({ name, w: 64, h: 64 }) }) as Atlas;
function board() {
  const pen = { sprite: vi.fn<Painter['sprite']>(), line: vi.fn<Painter['line']>(), quad: vi.fn<Painter['quad']>() };
  const layers = new Proxy({}, { get: () => pen }) as Layers;
  return { pen, layers, light: new WeaponLight(atlas, layers) };
}

it.each(SETS)('%s grows at the muzzle, along the shot and on contact at every tier and build', robot => {
  for (const gunBuild of [0, 1, 2] as const) {
    let prior = [0, 0, 0, 0, 0, 0, 0];
    for (const gunTier of ITEM_TIERS) {
      const { pen, light } = board();
      light.begin({ robot, gunBuild, gunTier }, [], 1, 0, false, false, false);
      light.flash(0, 100, 0, .05);
      const flash = pen.sprite.mock.calls[0]!;
      pen.sprite.mockClear();
      light.trail(0, 50, 0, 100);
      const trail = pen.line.mock.calls[0]!;
      pen.sprite.mockClear();
      light.hit(0, 0);
      light.drawHits(.04);
      const hit = pen.sprite.mock.calls[0]!;
      const values = [flash[3], flash[7], trail[6], trail[9], hit[3], hit[7], FINISH[gunTier].ms];
      values.forEach((v, i) => expect(v).toBeGreaterThan(prior[i]!));
      prior = values;
    }
  }
});

const gun = { robot: 'cosmo', gunTier: 9, gunBuild: 2 } as const;
it('caps 600 shots and hits, suppressing all new accents during warnings', () => {
  for (const [count, fast, warning, paths, impacts] of [
    [1, false, false, 5, 9], [24, false, false, 120, 60], [600, false, false, 16, 6],
    [600, true, false, 16, 6], [600, true, true, 0, 0],
  ] as const) {
    const { pen, light } = board();
    light.begin(gun, [], count, 0, false, fast, warning);
    for (let i = 0; i < count; i++) {
      light.trail(i, 80, 0, 100);
      light.hit(i * 40, 0);
    }
    expect(pen.line.mock.calls.length + pen.sprite.mock.calls.length).toBeLessThanOrEqual(paths);
    pen.sprite.mockClear();
    light.drawHits(0);
    expect(pen.sprite.mock.calls.length).toBeLessThanOrEqual(impacts);
    if (!warning) expect(pen.sprite.mock.calls.length).toBeGreaterThan(0);
  }
});

it('keeps the halo, shot and all twelve powers still in calm mode with no smoke', () => {
  const kinds: Marvel['kind'][] = ['geyser', 'star', 'bird', 'carousel', 'portal', 'finale', 'orb', 'mirror', 'palace', 'train', 'crown', 'dance'];
  const list = kinds.map((kind, id) => ({ kind, id, x: 270, y: 300, dx: .6, dy: -.8, n: 5, size: 70, age: 30, left: 25 }));
  function picture(time: number) {
    const { light, layers, pen } = board();
    light.begin(gun, [], 1, time, true, false, false);
    light.aura(pen, 240, 800, 265, 765, 1);
    light.flash(20, 40, .5, .04);
    light.trail(10, 20, 1, 90);
    light.hit(40, 90);
    light.drawHits(0);
    new Marvels(atlas, layers).draw(list, time % 1, time, true);
    return JSON.stringify([pen.sprite.mock.calls, pen.line.mock.calls, pen.quad.mock.calls]);
  }
  const still = picture(0);
  expect(still).not.toContain('smoke');
  expect(picture(3.8)).toBe(still);
});

it('accents both barrels of a swapped special, excluding unrelated colours and slots', () => {
  const { light, pen } = board();
  const weapons = (['siege-rocket', 'cryo-beam', 'seeker-missiles'] as const)
    .map(weapon => ({ weapon, rank: 1, targets: [], cooldown: 0, ramp: 0, end: null }));
  // Mythic adds two stars that fly off, so count the centres at the tier below.
  light.begin({ ...gun, robot: 'rook', gunTier: 8 }, weapons, 1, 0, false, false, false);
  expect(weapons.map((_, i) => light.owns(i))).toEqual([true, false, true]);
  light.hit(10, 10, 'blue');
  light.hit(60, 10, 'green');
  light.hit(110, 10, 'red');
  light.drawHits(.03);
  expect(new Set(pen.sprite.mock.calls.map(call => call[1]))).toEqual(new Set([60, 110]));
});

it('paints each sample layer with the real atlas art for all builds', () => {
  // Exercise the Canvas calls and catch missing atlas stamps without a browser.
  const gradient = { addColorStop() {} };
  const painted: number[] = [];
  vi.stubGlobal('document', { createElement: () => {
    const canvas = {
      className: '', draws: 0, setAttribute() {},
      getContext() {
        const paint = () => { canvas.draws++; };
        return new Proxy({ drawImage: paint, fill: paint }, {
          get: (obj, key) => Reflect.get(obj, key) ?? (() => gradient),
        });
      },
      append(child: { draws: number }) { painted.push(child.draws); },
    };
    return canvas;
  } });
  try {
    for (const set of SETS) for (const build of [0, 1, 2] as const) for (const tier of ITEM_TIERS) {
      painted.length = 0;
      finishSample(set, build, tier);
      expect(painted).toHaveLength(3);
      for (const count of painted) expect(count).toBeGreaterThan(0);
    }
  } finally { vi.unstubAllGlobals(); }
});
