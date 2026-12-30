import { describe, expect, it } from 'vitest';
import { ITEM_TIERS } from '../../contracts/ids';
import { WEAPONS } from '../../data/weapons';
import type { Atlas } from './atlas';
import { Dress, drift, type Flying, paletteOf, type Stage, stageOf, tamed } from './dress';
import type { Layers, Painter } from './paint';

const atlas = new Proxy({}, { get: () => ({ w: 64, h: 64, uv: { u0: 0, v0: 0, u1: 1, v1: 1 } }) }) as unknown as Atlas;
function stage() {
  const seen: { x: number; y: number; alpha: number; tint: number }[] = [];
  const painter: Painter = {
    sprite: (_p, x, y, _sx, _sy, _r, tint, alpha) => { seen.push({ x, y, alpha, tint }); },
    line: (_p, x0, y0, x1, y1, _w0, _w1, tint, a0, a1) => { seen.push({ x: x0, y: y0, alpha: a0, tint }, { x: x1, y: y1, alpha: a1, tint }); },
    quad: () => {},
  };
  return { seen, dress: new Dress(new Proxy({}, { get: () => painter }) as unknown as Layers, atlas) };
}
const KINDS: Flying[] = ['rocket', 'missile', 'blade', 'rock', 'hole', 'planet', 'wave', 'dart'];
const far = (a: number, b: number) => Math.max(...[16, 8, 0].map((s) => Math.abs((a >> s & 255) - (b >> s & 255))));

describe('the dress of a shot', () => {
  it('starts at A, and every better tier has a look of its own', () => {
    expect(ITEM_TIERS.map(stageOf)).toEqual([0, 0, 0, 1, 2, 3, 4, 5, 6]);
    expect(stageOf(0)).toBe(0);
  });

  it('adds nothing below A and something else with every step, close to the shot and within its budget', () => {
    for (const kind of KINDS) {
      const looks = new Set<string>();
      for (const s of [0, 1, 2, 3, 4, 5, 6] as Stage[]) {
        const { seen, dress } = stage();
        dress.wear(s, paletteOf(undefined));
        dress.flying(kind, s, 0, 0, 0.3, 0.4, 7, 30, 0x5ab8ff, 1.5, 1, false);
        if (!s) { expect(seen).toHaveLength(0); continue; }
        expect(seen.length).toBeGreaterThan(0);
        expect(seen.length).toBeLessThan(140);
        for (const p of seen) {
          expect(Math.hypot(p.x, p.y)).toBeLessThan(260);
          expect(p.alpha).toBeGreaterThanOrEqual(0);
          expect(p.alpha).toBeLessThanOrEqual(1.2);
        }
        looks.add(seen.map((p) => [p.x.toFixed(), p.y.toFixed(), p.tint].join()).join('|'));
      }
      expect(looks.size, kind).toBe(6);
    }
  });

  it('never flickers: Mythic light changes by a hair from one picture to the next', () => {
    for (const w of WEAPONS) for (let t = -1; t < 11; t += 1 / 60) expect(far(drift(t, paletteOf(w.id)), drift(t + 1 / 60, paletteOf(w.id)))).toBeLessThan(6);
  });

  it('gives every tier from S on a colour that can be told from the one before', () => {
    for (const w of WEAPONS) {
      const p = paletteOf(w.id), steps = [...p.rise, 0xffb022, p.dark[0]];
      for (let i = 1; i < steps.length; i++) if (steps[i] !== steps[i - 1]) expect(far(steps[i]!, steps[i - 1]!), w.id).toBeGreaterThan(40);
    }
  });

  it('draws what would get huge smaller than it reaches', () => {
    expect(tamed(60, 72)).toBe(60);
    expect(tamed(180, 72)).toBeLessThan(100);
    expect(tamed(180, 72)).toBeGreaterThan(tamed(120, 72));
  });
});
