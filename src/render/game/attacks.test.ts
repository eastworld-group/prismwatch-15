import { drawMuzzle } from './muzzle';
import { config } from '../../sim/core/fixtures';
import { describe, expect, it, vi } from 'vitest';
import type { BoostState, ProjectilePool, WeaponState } from '../../contracts/sim';
import { BOOST_IDS } from '../../contracts/sim';
import { WEAPONS } from '../../data/weapons';
import { FORM_NAMES } from '../../data/words';
import { formsFor } from './forms';
import { TUNING } from '../../data/tuning';
import { Arcs, RAIL, TRACER } from './arcs';
import { SETS } from '../../contracts/ids';
import type { Atlas } from './atlas';
import { Beams } from './beams';
import { BOOST, Boost } from './boost';
import { Effects } from './effects';
import type { Enemies } from './enemies';
import { Ground } from './ground';
import { GREEN, type Layers, type Painter, type Pic } from './paint';
import { tamed } from './dress';
import { SLUG, CHARGE, WAVE, BLADE, BOULDER, BOUNCE, MINI, MISSILE, QUEEN, RING, ROCKET, Shots, rocketScale } from './shots';
import { Lettering } from './text';

const atlas = new Proxy({}, { get: (_, name) => ({ name, w: 24, h: 32 }) }) as Atlas;
const name = (pic: Pic) => (pic as Pic & { name: string }).name;
const paint = () => ({ sprite: vi.fn<Painter['sprite']>(), line: vi.fn<Painter['line']>(), quad: vi.fn<Painter['quad']>() });
function setup() {
  const layers = { ground: paint(), shots: paint(), fx: paint(), trails: paint(), marks: paint(), under: paint(), foeLight: paint() };
  const board = layers as unknown as Layers;
  const effects = new Effects(atlas, board.fx, board.ground), shots = new Shots(atlas, board, effects);
  const draw = (pool: ProjectilePool) => shots.draw(pool, 1, 1 / 60, vi.fn());
  const sprites = (layer: keyof typeof layers, key: string) => layers[layer].sprite.mock.calls.filter(([pic]) => name(pic) === key);
  const wipe = () => { for (const painter of Object.values(layers)) for (const f of Object.values(painter)) f.mockClear(); };
  return { layers, board, effects, shots, draw, sprites, wipe };
}
function pool(...kinds: number[]): ProjectilePool {
  const count = kinds.length, f = (v = 0) => new Float64Array(count).fill(v);
  return { count, capacity: count, id: Uint32Array.from(kinds, (_, i) => i + 1), kind: Uint16Array.from(kinds),
    x: f(122), y: f(300), prevX: f(122), prevY: f(300), vx: f(), vy: f(-8), damage: f(1), target: new Uint32Array(count).fill(19) };
}

describe('missiles', () => {
  it('draws a larger queen, a smaller mini and a glowing trail that follows the curve and fades out', () => {
    const { draw, wipe, sprites, layers } = setup(), p = pool(MISSILE, MINI, QUEEN);
    draw(p);
    const [regular, queen] = sprites('shots', 'missile');
    expect(queen![3]).toBeCloseTo(regular![3] * 1.5);
    expect(sprites('shots', 'mini-missile')[0]![3]).toBeLessThan(regular![3]);
    expect(sprites('trails', 'glow')[2]![3]).toBeGreaterThan(sprites('trails', 'glow')[0]![3] * 1.3);
    p.count = 1;
    for (let i = 1; i <= 14; i++) { wipe(); p.x[0] = 122 + i * i; p.y[0] = 300 - i * 10; draw(p); }
    const trail = () => layers.trails!.quad.mock.calls, light = trail().map(q => q[11] as number);
    expect(trail().length).toBeGreaterThan(5);
    for (const q of trail()) {
      const x = ((q[5] as number) + (q[7] as number)) / 2, y = ((q[6] as number) + (q[8] as number)) / 2;
      expect(Math.abs(x - 122 - ((300 - y) / 10) ** 2)).toBeLessThan(0.01);
    }
    // Thin and dark at its end, bright at the missile, and no smoke.
    expect(light).toEqual([...light].sort((a, b) => a - b));
    expect(sprites('ground', 'smoke')).toHaveLength(0);
    p.count = 0;
    for (let i = 0; i < 10; i++) { wipe(); draw(p); }
    expect(trail()).toHaveLength(0);
  });

  it('replaces a group of hits with one larger round pop and leaves later beats separate', () => {
    const { draw, effects, sprites, wipe } = setup(), p = pool(...Array(20).fill(MISSILE));
    draw(p); effects.beginFrame(1);
    for (let i = 0; i < 20; i++) effects.hit(124, 291, 1, false, 19);
    p.count = 0; draw(p); effects.draw(0.08);
    expect(sprites('fx', 'shock')).toHaveLength(1);
    expect(sprites('fx', 'flare')).toHaveLength(0);
    expect(sprites('fx', 'disc')[0]![3]).toBeGreaterThan(30 / 80);
    wipe(); effects.hit(124, 291, 1, false, 19); effects.missile(124, 291, 19, false); effects.draw(0);
    expect(sprites('fx', 'shock')).toHaveLength(2);
  });

  it('retains bodies and queen impacts at x4 and in a full pool even with all new ids', () => {
    const { draw, shots, effects, wipe, sprites } = setup();
    for (const n of [2, 200, TUNING.maxProjectiles]) {
      const p = pool(...Array(n).fill(MISSILE));
      effects.beginFrame(n === 2 ? 4 : 1, 0, false, n > 160);
      shots.quiet = effects.quiet;
      for (let i = 0; i < 3; i++) {
        wipe(); draw(p); effects.draw(0.016);
        expect(sprites('shots', 'missile')).toHaveLength(n);
        expect(sprites('ground', 'smoke')).toHaveLength(0);
        expect(sprites('fx', 'shock')).toHaveLength(0);
        for (let j = 0; j < n; j++) p.id[j]! += n;
      }
      shots.clear();
    }
    const p = pool(QUEEN); draw(p); p.count = 0; draw(p); effects.draw(0);
    expect(sprites('fx', 'shock')).toHaveLength(1);
  });

  it('keeps a queen shock on the true splash centre and skips discarded missiles', () => {
    const { sprites, wipe, effects, draw } = setup(), p = pool(MISSILE, QUEEN);
    effects.beginFrame(2); draw(p);
    effects.splash(138, 276, 102, 1);
    p.count = 0; draw(p); effects.draw(0.2);
    wipe(); effects.draw(0);
    expect(sprites('fx', 'shock')).toHaveLength(1);
    expect(sprites('fx', 'shock')[0]!.slice(1, 4)).toEqual([138, 276, 102 / 80]);
  });

  it('spins a bouncing slug without another launch and sparks exactly three times', () => {
    const { shots, effects, layers, sprites } = setup(), p = pool(BOUNCE), launch = vi.fn();
    for (let i = 0; i < 2; i++) shots.draw(p, 1, 0.02, launch);
    expect(launch).not.toHaveBeenCalled();
    const [a, b] = sprites('shots', 'slug');
    expect(a![5]).not.toBe(b![5]);
    expect(layers.trails.line.mock.calls[0]![2]).toBe(334);
    effects.bounce(100, 120, 1); effects.draw(0);
    expect(sprites('fx', 'star')).toHaveLength(1);
    expect(sprites('fx', 'ring')).toHaveLength(1);
    expect(layers.fx.line).toHaveBeenCalledTimes(3);
  });
});

describe('weapon sizes', () => {
  it('scales the rock and teeth from the supplied stats and keeps every rocket small', () => {
    const { shots, draw, sprites } = setup(), p = pool(BOULDER, BLADE, ROCKET);
    shots.roll = 44; shots.blade = 37; shots.splash = 54; draw(p);
    shots.roll = 120; shots.blade = 110; shots.splash = 129.6; draw(p);
    // The stone stays inside its fire: smaller than the hit, and it still grows with the stats.
    const [pebble, stone] = sprites('shots', 'boulder').map(c => c[3] * 96);
    expect(pebble).toBeGreaterThan(44 * 0.5); expect(pebble).toBeLessThan(44 * 0.85);
    // Big ones are drawn smaller than they reach. Huge pictures hide the machines and slow phones down.
    expect(stone! / pebble!).toBeCloseTo(tamed(120, 96) / 44);
    expect(sprites('shots', 'blade')[0]![3] * 48).toBeCloseTo(37);
    expect(sprites('shots', 'saw')[0]![3] * 48).toBeCloseTo(tamed(110, 72));
    const [small, large] = sprites('shots', 'rocket');
    expect(large![3]).toBeGreaterThan(small![3]);
    expect(rocketScale(5000)).toBeLessThanOrEqual(1.2);
  });

  it('keeps the pull and blast rims at their radius even under load', () => {
    const { board, effects, sprites, wipe } = setup();
    const f = Float64Array.of(120);
    new Ground(atlas, board).draw({ count: 1, capacity: 1, kind: Uint16Array.of(2), x: f, y: f, radius: f, remaining: Uint16Array.of(90) }, 0, 0.2);
    expect(sprites('fx', 'ring')[0]![3]).toBe(1.5);
    wipe(); effects.beginFrame(4, 30); effects.splash(120, 120, 120, 1); effects.draw(0.146);
    wipe(); effects.draw(0);
    expect(sprites('fx', 'ring')[0]![3] * 80).toBeCloseTo(120, 0);
  });

  it('draws light into an open black hole and flattens the shock ring on impact', () => {
    const { board, layers, effects, sprites, wipe } = setup(), ground = new Ground(atlas, board);
    const f = Float64Array.of(80);
    ground.draw({ count: 1, capacity: 1, kind: Uint16Array.of(2), x: f, y: f, radius: f, remaining: Uint16Array.of(20) }, 0.2);
    expect(ground.atField(80, 80)).toBe(true);
    expect(layers.under.line.mock.calls.length).toBeGreaterThan(0);
    const far = (x: number, y: number) => Math.hypot(x - 80, y - 80);
    for (const [, x0, y0, x1, y1] of layers.under.line.mock.calls) { expect(far(x1, y1)).toBeLessThan(far(x0, y0)); expect(far(x0, y0)).toBeLessThanOrEqual(80.01); }
    // Its heart is dark, and a second hole on the same spot adds no light.
    const drawn = layers.fx.sprite.mock.calls.length;
    expect(sprites('shots', 'disc')).toHaveLength(1);
    wipe();
    const two = Float64Array.of(80, 84);
    ground.draw({ count: 2, capacity: 2, kind: Uint16Array.of(2, 2), x: two, y: two, radius: Float64Array.of(80, 80), remaining: Uint16Array.of(20, 20) }, 0.2);
    expect(layers.fx.sprite).toHaveBeenCalledTimes(drawn);
    expect(ground.atField(84, 84)).toBe(true);
    wipe();
    effects.slam(80, 80, 80);
    effects.draw(0.08);
    const rim = sprites('fx', 'ring')[0]!;
    expect(rim[4]).toBeLessThan(rim[3] * 0.3);
  });

  it('keeps rapid bonus rails narrow and fixed at ×4, with no muzzle flash', () => {
    const { layers, board, wipe } = setup(), arcs = new Arcs(atlas, board);
    for (let i = 0; i < 4; i++) arcs.add(RAIL, 270, 850, 130 + 60 * i, 50, GREEN);
    for (let frame = 0; frame < 3; frame++) {
      wipe();
      arcs.draw(0.04, false, true);
      expect(layers.fx.sprite).not.toHaveBeenCalled();
      expect(layers.fx.line).toHaveBeenCalledTimes(8);
      for (const line of layers.fx.line.mock.calls) {
        expect(line[5]).toBeLessThanOrEqual(14);
        expect(line[5]).toBe(line[6]);
        expect(line[4]).toBe(50);
      }
    }
  });

  it('narrows each lightning jump and starts a fresh bolt at full width', () => {
    const { layers, board } = setup(), arcs = new Arcs(atlas, board);
    for (let i = 0; i < 4; i++) arcs.lightning(10, i * 40, 100, i * 40 + 40, 100, 1, i % 3 === 0);
    // One jump after the other, not all at once.
    arcs.draw(0);
    expect(layers.fx.line.mock.calls.some(c => Math.hypot(c[1] - 80, c[2] - 100) < 6)).toBe(false);
    for (let i = 0; i < 4; i++) arcs.draw(0.03);
    // The widest line that starts in a bolt's first point is its halo.
    const widths = [0, 1, 2, 3].map(i => Math.max(...layers.fx.line.mock.calls.filter(c => Math.hypot(c[1] - i * 40, c[2] - 100) < 6).map(c => c[5])));
    expect(widths[0]).toBeGreaterThan(widths[1]!);
    expect(widths[1]).toBeGreaterThan(widths[2]!);
    expect(widths[3]).toBeCloseTo(widths[0]!);
  });

  it('lets the sky of a storm strike twice a second at most, and never for calm eyes', () => {
    const strikes = (calm: boolean) => {
      const { layers, board } = setup(), arcs = new Arcs(atlas, board);
      formsFor(atlas, board).sizeFrom({ weapons: [{ weapon: 'arc-coil', rank: 4 }] });
      arcs.calm = calm;
      arcs.sizeFrom({ config: {}, weapons: [{ weapon: 'arc-coil', rank: 4 }] } as unknown as Parameters<Arcs['sizeFrom']>[0]);
      const add = vi.spyOn(arcs as unknown as { add: (...a: number[]) => void }, 'add');
      // Two seconds in which the gun fires in every frame.
      for (let f = 0; f < 120; f++) { arcs.lightning(f * 4, 270, 800, 200, 300, GREEN, true); arcs.draw(1 / 60, true, true); }
      expect(layers.fx.line).toHaveBeenCalled();
      return add.mock.calls.length - 120;
    };
    expect(strikes(false)).toBeGreaterThan(1); expect(strikes(false)).toBeLessThanOrEqual(5); expect(strikes(true)).toBe(0);
  });

  it('draws the full flame reach and follows a fourth target when a card adds a cone', () => {
    const { board, layers, effects } = setup(), beams = new Beams(atlas, board, effects);
    const w: WeaponState = { weapon: 'scorch-jet', rank: 1, ramp: 0, cooldown: 0, targets: [1, 2, 3, 4], end: null };
    const enemies = { find: (id: number) => ({ x: 302 + (id - 2.5) * 100, y: 690 }) } as unknown as Enemies;
    beams.jets = 4; beams.half = 0.3; beams.far = 460;
    beams.draw([w], enemies, TUNING.gun, 0, 0.016);
    // One faint fan per flame shows where it burns, all the way out. The fire itself is a tight stream.
    expect(layers.fx.quad).toHaveBeenCalledTimes(4);
    const [, , , , , x, y] = layers.fx.quad.mock.calls[0]!;
    expect(Math.hypot(x - TUNING.gun.x, y - TUNING.gun.y)).toBeCloseTo(790);
  });

  it('keeps the aimed beam, splits to other targets and grows with tier', () => {
    const { board, layers, effects, wipe } = setup(), beams = new Beams(atlas, board, effects);
    const w: WeaponState = { weapon: 'lance-laser', rank: 1, ramp: 1, cooldown: 0, targets: [1, 2, 3], end: { x: 302, y: 250 } };
    const enemies = { find: (id: number) => ({ x: id === 1 ? 302 : id * 50, y: 250, size: 10 }) } as unknown as Enemies;
    const draw = (tier: number) => {
      wipe(); beams.tier = tier; beams.draw([w], enemies, TUNING.gun, 0, 0);
      // One rich beam. The two that split off it are three plain strips each.
      const lines = layers.fx.line.mock.calls, ends = (x: number) => lines.filter(c => c[3] === x && c[4] === 250).length;
      expect([ends(100), ends(150)]).toEqual([3, 3]);
      expect(lines.length).toBeLessThan(260);
      return lines[0]![5];
    };
    expect(draw(7)).toBeGreaterThan(draw(1));
  });
});

it.each(BOOST_IDS)('flies, announces and expires %s, including a paused catch', id => {
  const { board, effects, sprites, wipe, layers } = setup();
  const heart = { x: 270, y: 860 }, boost = new Boost(atlas, board, new Lettering(atlas), heart);
  const b: BoostState = { boost: id, x: 400, y: 200, wait: 60, flight: 60, left: 120, total: 120 };
  boost.draw(b, 0, 0, false);
  expect(sprites('marks', 'capsule')[0]!.slice(1, 3)).toEqual([400, 200]);
  b.wait = 30; wipe(); boost.draw(b, 0, 0, false);
  expect(sprites('marks', 'capsule')[0]![2]).toBeLessThan(530);
  b.wait = 0; wipe(); boost.catch(id, effects, false); boost.draw(b, 0, 0, false);
  expect(layers.marks.sprite.mock.calls.slice(1).map(([pic]) => name(pic).slice(4)).join('')).toBe(BOOST[id].name.replace(' ', ''));
  expect(sprites('fx', 'glow')[0]![6]).toBe(BOOST[id].tint);
  boost.draw(b, 0, 2, false); b.left = 0; wipe(); boost.draw(b, 0, 0, false);
  expect(layers.marks.sprite).not.toHaveBeenCalled();
  expect(layers.fx.sprite).not.toHaveBeenCalled();
});

describe('black holes', () => {
  it('stay dark in the middle and dim only where several fly on one spot', () => {
    const { shots, draw, sprites, wipe } = setup(), p = pool(CHARGE, CHARGE, CHARGE);
    draw(p);
    const light = () => sprites('fx', 'ring').map(c => c[7]!);
    expect(sprites('shots', 'disc').every(c => c[6] === 0x04010a)).toBe(true);
    expect(Math.min(...light())).toBeLessThan(Math.max(...light()) * 0.5);
    wipe(); shots.clear();
    draw({ ...p, x: Float64Array.of(100, 250, 400), prevX: Float64Array.of(100, 250, 400) });
    const apart = light().filter((_, i) => i % 2 === 0);
    expect(new Set(apart).size).toBe(1);
  });
});

describe('ringed planets', () => {
  const FX = 5200, planets = (count: number, size = 120): ProjectilePool => ({ ...pool(...Array<number>(count).fill(RING)), size: new Float64Array(count).fill(size) });
  it('reach exactly as far to each side as they hit, at every speed', () => {
    for (const quiet of [false, true]) {
      const { board, shots, draw, sprites } = setup();
      formsFor(atlas, board).sizeFrom({ weapons: [{ weapon: 'ray-gun', rank: 4 }] });
      shots.quiet = quiet;
      draw({ ...planets(5), size: Float64Array.of(18, 42, 0, 90, 120) });
      const rings = sprites('fx', 'orbit');
      // One flat ring each. Hoops inside hoops were only noise.
      expect(rings.map(c => c[3] * 72)).toEqual([18, 42, 90, 120].map(v => expect.closeTo(v)));
      for (const c of rings) expect(c[4]! / c[3]).toBeLessThan(0.4);
      expect(sprites('shots', 'planet')).toHaveLength(4);
    }
  });
  it('stay readable and leave room for everything else when the sky is full of them', () => {
    for (const n of [43, 82, 140, 250]) {
      const { draw, layers, sprites } = setup();
      draw(planets(n));
      expect(layers.fx.quad.mock.calls.length + layers.fx.line.mock.calls.length + layers.fx.sprite.mock.calls.length, `${n} planets`).toBeLessThan(FX * 0.72);
      expect(sprites('shots', 'planet').length).toBeLessThanOrEqual(Math.ceil(n / 3));
      // The ones between them are still there, as moons.
      expect(sprites('shots', 'planet').length + sprites('fx', 'star').length).toBeGreaterThanOrEqual(n);
    }
  });
});

it('keeps both tips, the centre and a trailing echo of a 4× sound wave', () => {
  const { shots, draw, layers } = setup();
  shots.quiet = true;
  draw({ ...pool(WAVE), size: Float64Array.of(100) });
  const crest = layers.fx.quad.mock.calls;
  expect(crest.every(c => name(c[0]) === 'waveFront')).toBe(true);
  expect(crest[0]![1]).toBeCloseTo(22);
  expect(crest.at(-1)![5]).toBeCloseTo(222);
  const middle = crest[crest.length / 2]!;
  expect((middle[2] + middle[4]) / 2).toBeCloseTo(300);
  expect(layers.trails.quad).toHaveBeenCalled();
  expect(crest.length + layers.trails.quad.mock.calls.length).toBeLessThanOrEqual(24);
});

it('pops hand and rack missiles up, accelerates onto the live path and leaves wall shots alone', () => {
  const { draw, wipe, sprites, shots } = setup();
  const p = { ...pool(MISSILE, MISSILE, MISSILE), source: new Uint16Array([0, 1, 0x8000]) };
  p.y.fill(815); p.x.fill(270);
  draw(p);
  expect(sprites('shots', 'missile')[0]![2]).toBe(815);
  for (let i = 1; i <= 10; i++) {
    wipe(); p.y.fill(815 - 8 * i); draw(p);
    const [gun, pack, wall] = sprites('shots', 'missile');
    expect(wall![2]).toBe(p.y[0]);
    expect(pack![2]).toBe(gun![2]);
    if (i === 1) expect(gun![2]).toBeLessThan(815);
    if (i === 3) expect(gun![2]).toBeGreaterThan(p.y[0]!);
    if (i >= 8) expect(gun![2]).toBe(p.y[0]);
  }
  shots.clear(); shots.calm = true; wipe(); draw(p);
  expect(sprites('fx', 'glow')).toHaveLength(0);
});

describe('rank forms', () => {
  const kinds = { popgun: SLUG, 'seeker-missiles': MISSILE, 'siege-rocket': ROCKET, 'ray-gun': RING,
    'gravity-charge': CHARGE, 'buzz-blade': BLADE, 'sonic-horn': WAVE };
  it.each(WEAPONS)('has four distinct drawings for $id', ({ id }) => {
    const { board, layers, draw, wipe, sprites } = setup(), forms = formsFor(atlas, board);
    const drawings = new Set<string>();
    let thick = 0;
    for (let rank = 1; rank <= 4; rank++) {
      forms.clear(); forms.sizeFrom({ weapons: [{ weapon: id, rank }] }); forms.begin(0, true, false); wipe();
      if (id in kinds) draw({ ...pool(kinds[id as keyof typeof kinds]), size: Float64Array.of(52) });
      else if (id === 'shield-pylon') forms.wall(rank, 0, 0, 1);
      else if (id === 'scorch-jet') forms.jet(rank, 0, 0, 0, 0.45, 320, 1, 0);
      else forms.beam(id, rank, 0, 360, 0, 0, 0.22, 1, true);
      const calls = Object.values(layers).flatMap(p => Object.values(p).flatMap(f => f.mock.calls.map(c => name(c[0]))));
      // One laser, never several lines. Its white core gets thicker instead.
      if (id === 'lance-laser') {
        const cores = layers.fx.line.mock.calls.filter(c => c[7] === 0xffffff);
        expect(cores).toHaveLength(1);
        calls.push(String(cores[0]![5]));
        expect(cores[0]![5]).toBeGreaterThan(thick * 1.3);
        thick = cores[0]![5];
      }
      drawings.add(calls.join());
      const title = FORM_NAMES[id][rank - 1]!;
      if (!(id in kinds) && /^(Double|Triple|Twin Rail|Twin Frost)/.test(title)) {
        const ends = layers.fx.line.mock.calls.filter(c => c[3] === 0 && c[4] === 0 && c[7] === 0xffffff);
        expect(ends.length).toBe(rank);
      }
      if (id === 'seeker-missiles') expect(sprites('shots', 'missile')).toHaveLength(rank === 4 ? 5 : rank);
      if (id === 'siege-rocket') expect(sprites('shots', 'voltBomb')).toHaveLength(rank === 4 ? 1 : 0);
    }
    expect(drawings.size).toBe(4);
  });

  it('keeps a shared 120 extra quad limit through a crowded volley, shield, label and impacts', () => {
    const { board, layers, wipe } = setup(), forms = formsFor(atlas, board);
    const total = () => Object.values(layers).reduce((n, p) => n + p.sprite.mock.calls.length + p.line.mock.calls.length + p.quad.mock.calls.length, 0);
    for (const busy of [false, true]) {
      forms.clear();
      forms.sizeFrom({ weapons: [{ weapon: 'seeker-missiles', rank: 1 }] });
      forms.sizeFrom({ weapons: [{ weapon: 'seeker-missiles', rank: 4 }] });
      forms.begin(0, false, busy);
      forms.shot(pool(MISSILE), 0, 0, 0, 0, 0.1, 0, true);
      for (let i = 0; i < 30; i++) forms.impact(0, 0, GREEN);
      wipe(); forms.begin(0.016, false, busy);
      forms.wall(4, 100, 100, 1);
      for (let i = 0; i < 200; i++) forms.flight('seeker-missiles', 4, 0, 0, 0, 1, 0, 1, false);
      for (let i = 0; i < 12; i++) forms.beam('lance-laser', 3, 0, 800, i * 30, 70, 1, 1, true);
      expect(total() - 12 * 9).toBeLessThanOrEqual(120);
      expect(layers.marks.sprite.mock.calls.map(c => name(c[0]).slice(6)).join('')).toBe('MISSILESTORM');
      wipe(); forms.begin(0.9, false, busy);
      expect(layers.marks.sprite).not.toHaveBeenCalled();
    }
  });

  it('keeps every stacked beam path but shares a single bright impact at ×4', () => {
    const { board, layers, wipe, sprites } = setup(), forms = formsFor(atlas, board);
    const draw = (busy: boolean, count: number) => {
      wipe(); forms.begin(1 / 60, false, busy);
      for (let i = 0; i < count; i++) forms.beam(i % 2 ? 'cryo-beam' : 'lance-laser', 4, 270, 810, 270, 210, 0.2, 1, true);
      return layers.fx.line.mock.calls.filter(c => c[7] === 0xffffff);
    };
    const normal = draw(false, 1)[0]!;
    const beams = draw(true, 10);
    expect(beams).toHaveLength(10);
    expect(beams[0]![5]).toBeLessThan(normal[5]);
    expect(beams[9]![8]).toBeLessThan(beams[0]![8] / 5);
    expect(sprites('fx', 'flare')).toHaveLength(1);
    expect(layers.fx.sprite.mock.calls.length + layers.fx.line.mock.calls.length).toBeLessThan(32);
    expect(draw(false, 1)[0]).toEqual(normal);
  });

  it('keeps the mega core and mantle still under reduced motion', () => {
    const { board, layers, wipe } = setup(), forms = formsFor(atlas, board);
    const frame = (t: number) => {
      wipe(); forms.begin(0, true, false);
      forms.beam('cryo-beam', 4, 0, 600, 12, 38, t, 1, true);
      return JSON.stringify([layers.fx.line.mock.calls, layers.fx.sprite.mock.calls]);
    };
    expect(frame(0.09)).toBe(frame(0.76));
  });
});

it('gives each working S+ tier its own barrel silhouette with bounded draw cost', () => {
  const { layers, wipe } = setup();
  const draw = (gunTier: typeof config.gunTier, age = 0) => {
    wipe();
    drawMuzzle(layers.fx, atlas, { ...config, gunTier }, 150, 710, 0, age, 2, false);
    return layers.fx.sprite.mock.calls.length + layers.fx.line.mock.calls.length;
  };
  expect(([4, 5, 6, 7, 8, 9] as const).map(t => draw(t))).toEqual([0, 1, 3, 5, 6, 10]);
  expect(draw(9, 0.24)).toBe(0);
  drawMuzzle(layers.fx, atlas, { ...config, gunTier: 1, barrelTier: 6 }, 150, 710, 0, 0, 2, false);
  expect(layers.fx.sprite.mock.calls.length + layers.fx.line.mock.calls.length).toBe(3);
});

it('distinguishes all 21 S shots without colour, with at most six extra quads and still poses in calm mode', () => {
  const { layers: { fx }, wipe } = setup(), shapes = new Set<string>();
  for (const robot of SETS) for (const gunBuild of [0, 1, 2] as const) {
    const frame = (time: number, calm: boolean, gunTier: 4 | 5 | 9 = 5) => {
      wipe();
      drawMuzzle(fx, atlas, { ...config, robot, gunBuild, gunTier }, 150, 710, 0, 0, time, calm);
      // Drop tint and opacity. A recolour by itself must not pass.
      return JSON.stringify([
        ...fx.sprite.mock.calls.map(c => c.slice(0, 6)),
        ...fx.line.mock.calls.map(c => c.slice(0, 7)),
        ...fx.quad.mock.calls.map(c => c.slice(0, 9)),
      ]);
    };
    expect(frame(0, false, 4)).toBe('[]');
    const start = frame(0, false);
    shapes.add(start);
    expect(frame(4 / 60, false)).not.toBe(start);
    expect(frame(0, true)).toBe(frame(1, true));
    frame(1, false, 9);
    expect(fx.sprite.mock.calls.length + fx.line.mock.calls.length + fx.quad.mock.calls.length).toBeLessThanOrEqual(16);
    expect(fx.sprite.mock.calls.filter(([pic]) => name(pic) === 'star')).toHaveLength(3);
  }
  expect(shapes.size).toBe(21);
});

it('moves one accent onto the first real needle at 4× while the tier ring stays on the gun', () => {
  const { board, layers, sprites, wipe } = setup(), arcs = new Arcs(atlas, board);
  const gun = { ...config, gunTier: 5, robot: 'rook', gunBuild: 1 } as const;
  const draw = (calm = false) => drawMuzzle(layers.shots, atlas, gun, 150, 710, 0, 0, 2, calm, arcs.tracerHead);
  arcs.add(TRACER, 10, 50, 20, 80, 1); // Return or relay.
  arcs.draw(1.7 / 60);
  expect(arcs.tracerHead).toBeUndefined();
  for (const x of [200, 270, 340]) arcs.add(TRACER, x, 700, x + 90, 100, 1, 1, true);
  arcs.draw(1.7 / 60);
  for (let i = 0; i < 4; i++) {
    wipe();
    draw();
    arcs.draw(1.7 / 60);
    const [, needle] = sprites('fx', 'star');
    expect(sprites('shots', 'chunk')).toHaveLength(1);
    expect(sprites('shots', 'chunk')[0]!.slice(1, 3)).toEqual(needle!.slice(1, 3));
    expect(sprites('shots', 'ring')[0]!.slice(1, 3)).toEqual([150, 704]);
    wipe();
    draw(true);
    expect(sprites('shots', 'chunk')[0]!.slice(1, 3)).toEqual([150, 689]);
  }
  expect(arcs.tracerHead).toBeUndefined();
});
