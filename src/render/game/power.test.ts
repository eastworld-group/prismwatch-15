import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SPRITES } from '../../art/pixel/manifest';
import type { PixelSprite } from '../../art/pixel/types';
import { GROUND_KINDS, type PowerState, type ThreatState } from '../../contracts/sim';
import { groundPool } from '../../sim/core/pools';
import { Arcs } from './arcs';
import type { Atlas } from './atlas';
import { Boost } from './boost';
import { Effects } from './effects';
import { Ground } from './ground';
import type { Layers, Painter, Pic } from './paint';
import { grid, setSheet } from './pixels';
import { Power } from './power';
import type { Lettering } from './text';

vi.mock('../../art/pixel/manifest', () => ({ SPRITES: {} }));
const sprites = SPRITES as Record<string, PixelSprite>;
const atlas = Object.fromEntries(['solid', 'chunk', 'courier', 'mine', 'capsule'].map(name => [name, { w: 8, h: 8 }])) as unknown as Atlas;
const sprite = vi.fn<Painter['sprite']>();
const on: Painter = { sprite, line: vi.fn(), quad: vi.fn() };
const layers = { foes: on, marks: on, shots: on, ground: on, fx: on, foeLight: on, trails: on } as Layers;
const origin = { x: 0, y: 0 };
const state: PowerState = { kind: 'rocket', charge: 0, shots: 0, windup: 0, waited: 0, rush: 0, to: null, flights: [] };
const courier: ThreatState = { kind: 'courier', id: 1, x: 50, y: 45, prevX: 51, prevY: 45, vx: -1, vy: 0, age: 12 };

function add(name: string, move = true) {
  sprites['bit/' + name] = { sheet: 'battle', box: [0, 0, 20, 14], pivot: [10, 7] };
  if (move) sprites['bit/' + name + '+'] = { sheet: 'battle', box: [40, 0, 20, 14], pivot: [10, 7] };
}

describe('battle bits', () => {
  beforeEach(() => {
    for (const key of Object.keys(sprites)) delete sprites[key];
    setSheet('battle', 100, 100);
    sprite.mockClear();
  });

  it('keeps the courier until supply arrives, mirrors it and holds the first pose in reduced motion', () => {
    const effects = new Effects(atlas, on, on);
    const power = new Power(atlas, layers, effects, new Arcs(atlas, layers));
    function show(time: number, calm = false): Pic {
      effects.beginFrame(1, 0, calm);
      power.draw(state, [courier], origin, origin, 1, time, 0);
      return sprite.mock.calls.at(-1)![0];
    }
    expect(show(0)).toBe(atlas.courier);
    add('supply', false);
    const first = show(0);
    expect(first.sheet).toBe('px-battle');
    expect(first.uv.u0).toBeGreaterThan(first.uv.u1);
    expect(sprite.mock.calls.at(-1)!.slice(3, 6)).toEqual([grid.unit, grid.unit, 0]);
    expect(show(0.2)).toBe(first);
    add('supply');
    expect(show(0.2).uv.u0).toBe(0.6);
    expect(show(0.2, true)).toBe(first);
  });

  it('uses both mine and boost poses and freezes the boost', () => {
    const ground = new Ground(atlas, layers), pool = groundPool();
    pool.count = 1;
    pool.kind[0] = GROUND_KINDS.indexOf('mine');
    const boost = new Boost(atlas, layers, {} as Lettering, origin);
    const capsule = { boost: 'rain', x: 50, y: 10, wait: 8, flight: 10, left: 0, total: 10 } as const;
    ground.draw(pool, 0);
    boost.draw(capsule, 0, 0, false);
    expect(sprite.mock.calls.map(call => call[0])).toContain(atlas.mine);
    expect(sprite.mock.calls.at(-1)![0]).toBe(atlas.capsule);
    add('mine');
    add('boost-rain');
    sprite.mockClear();
    for (const t of [0, 0.2]) {
      ground.draw(pool, t);
      boost.draw(capsule, t, 0, false);
    }
    boost.draw(capsule, 0.2, 0, true);
    expect(sprite.mock.calls.map(([p]) => Math.min(p.uv.u0, p.uv.u1))).toEqual([0, 0, 0.4, 0.4, 0]);
  });

  it('keeps the scrap count with a mixture of shards and old chunks', () => {
    add('shard-1');
    add('shard-2');
    const effects = new Effects(atlas, on, on);
    effects.scrap(10, 20, 6, 100, 1);
    effects.draw(0.2);
    expect(sprite).toHaveBeenCalledTimes(6);
    expect(sprite.mock.calls.filter(([p]) => p === atlas.chunk)).toHaveLength(2);
    expect(sprite.mock.calls.filter(([p]) => p.sheet === 'px-battle')).toHaveLength(4);
  });
});
