import { describe, expect, it, vi } from 'vitest';
import type { WeaponState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { Arcs } from './arcs';
import type { Atlas } from './atlas';
import { Beams } from './beams';
import type { Effects } from './effects';
import type { Enemies } from './enemies';
import { formsFor } from './forms';
import { GREEN, type Layers, type Painter } from './paint';

const atlas = new Proxy({}, { get: (_, key) => key }) as unknown as Atlas;
const layer = (strength = 1) => ({ strength, line: vi.fn<Painter['line']>(), sprite: vi.fn<Painter['sprite']>(), quad: vi.fn<Painter['quad']>() });
const gun = TUNING.gun, enemies = { find: () => undefined } as unknown as Enemies;
const laser = (x: number, y = 0, rank = 1): WeaponState => ({ weapon: 'lance-laser', rank, ramp: 1, cooldown: 0, targets: [], end: { x, y } });

function setup(strength = 1) {
  const fx = layer(strength), under = layer(), rest = layer();
  const layers = { fx, under, foeLight: under, trails: rest, ground: rest, shots: rest, bodies: rest, marks: rest } as unknown as Layers;
  const wipe = () => { for (const l of [fx, under, rest]) { l.line.mockClear(); l.sprite.mockClear(); } };
  return { fx, under, layers, wipe, beams: new Beams(atlas, layers, { burst: vi.fn() } as unknown as Effects), arcs: new Arcs(atlas, layers) };
}
const light = (l: ReturnType<typeof layer>) => l.sprite.mock.calls.reduce((sum, c) => sum + c[7], 0);

describe('the living laser', () => {
  it('lies on the line of its damage right after a jump, except close to the barrel', () => {
    const { beams, fx, wipe } = setup();
    for (let i = 0; i < 20; i++) beams.draw([laser(0, 0, 3)], enemies, gun, i / 60, 1 / 60);
    wipe();
    beams.draw([laser(540, 0, 3)], enemies, gun, 0.4, 1 / 60);
    // The mantle of the beam: the widest strips, one after the other.
    const wide = fx.line.mock.calls.filter(c => c[5] > 30 && c[8] > 0.35);
    expect(wide.length).toBeGreaterThan(5);
    const [, , , x1, y1] = wide.at(-1)!, d = Math.hypot(x1 - gun.x, y1 - gun.y);
    for (const c of wide) {
      const away = Math.abs((c[3] - gun.x) * (y1 - gun.y) - (c[4] - gun.y) * (x1 - gun.x)) / d;
      expect(away).toBeLessThan(Math.hypot(c[3] - gun.x, c[4] - gun.y) > 190 ? 0.5 : 24);
    }
  });

  it('leaves nothing behind in calm mode, even while paused', () => {
    const { beams, fx, under, wipe } = setup(), clean = setup();
    for (let i = 0; i < 20; i++) beams.draw([laser(i % 2 * 400)], enemies, gun, i / 60, 1 / 60);
    beams.calm = clean.beams.calm = true;
    wipe();
    beams.draw([laser(270)], enemies, gun, 1, 0);
    clean.beams.draw([laser(270)], enemies, gun, 1, 0);
    expect(fx.line.mock.calls.length).toBe(clean.fx.line.mock.calls.length);
    expect(under.sprite).not.toHaveBeenCalled();
  });

  it('stands complete in a paused run that is opened again', () => {
    const { beams, fx, under } = setup();
    beams.draw([laser(270)], enemies, gun, 0, 0);
    expect(Math.min(...fx.line.mock.calls.map(c => c[4]))).toBeLessThan(5);
    expect(light(under)).toBeGreaterThan(0.5);
  });

  it('dims its light on the city with the effects setting', () => {
    const [full, low] = [1, 0.3].map(strength => {
      const { beams, under, wipe } = setup(strength);
      for (let i = 0; i < 40; i++) { wipe(); beams.draw([laser(270)], enemies, gun, i / 60, 1 / 60); }
      return light(under);
    });
    expect(low! / full!).toBeCloseTo(0.3);
  });

  it('grows visibly with every level', () => {
    const widths = [1, 2, 3, 4].map(rank => {
      const { beams, fx, wipe } = setup();
      for (let i = 0; i < 40; i++) { wipe(); beams.draw([laser(270, 0, rank)], enemies, gun, i / 60, 1 / 60); }
      return Math.max(...fx.line.mock.calls.map(c => c[5]));
    });
    for (let i = 1; i < 4; i++) expect(widths[i]).toBeGreaterThan(widths[i - 1]! * 1.1);
  });
});

describe('the light of lightning on the city', () => {
  const storm = (rank: number) => { const s = setup(); formsFor(atlas, s.layers).sizeFrom({ weapons: [{ weapon: 'arc-coil', rank }] }); return s; };

  it('glides in place, colour and strength, however fast he strikes left and right', () => {
    const { arcs, under, wipe } = storm(3);
    let last: Parameters<Painter['sprite']> | undefined;
    for (let i = 0; i < 180; i++) {
      if (i % 5 === 0) arcs.lightning(i, gun.x, gun.y, i % 2 ? 500 : 40, 400, GREEN, true);
      wipe(); arcs.draw(1 / 60);
      const now = under.sprite.mock.calls[1];
      if (last && now) {
        expect(Math.abs(now[1] - last[1])).toBeLessThan(25);
        expect(Math.abs(now[7] - last[7])).toBeLessThan(0.1);
        for (const shift of [16, 8, 0]) expect(Math.abs((now[6] >> shift & 255) - (last[6] >> shift & 255))).toBeLessThan(16);
      }
      last = now;
    }
    expect(last).toBeDefined();
  });

  it('is gone for good once calm mode was on', () => {
    const { arcs, under, wipe } = storm(1);
    arcs.lightning(1, gun.x, gun.y, 300, 400, GREEN, true);
    for (let i = 0; i < 6; i++) arcs.draw(1 / 60);
    arcs.calm = true;
    arcs.lightning(2, gun.x, gun.y, 300, 400, GREEN, true);
    for (let i = 0; i < 90; i++) arcs.draw(1 / 60);
    arcs.calm = false; wipe(); arcs.draw(1 / 60);
    expect(under.sprite).not.toHaveBeenCalled();
  });

  it('comes with a bolt whose strands all grow out of the gun together', () => {
    const { arcs, fx } = storm(4);
    arcs.lightning(1, gun.x, gun.y, 270, 100, GREEN, true);
    arcs.draw(1 / 60);
    const own = fx.line.mock.calls.filter(c => c[2] > 700).length;
    expect(own).toBeGreaterThan(0);
    expect(Math.min(...fx.line.mock.calls.map(c => c[4]))).toBeGreaterThan(300);
  });
});
