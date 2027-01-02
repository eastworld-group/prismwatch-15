import { drawing, poses as rocketPoses } from '../../art/pixel/rocketStart';
import type Phaser from 'phaser';
import { JOIN } from './aim';
import { expect, it, vi } from 'vitest';
import { SPRITES } from '../../art/pixel/manifest';
import type { PixelSprite } from '../../art/pixel/types';
import type { PowerState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import { STAND } from './robot';
import { BLADE, BOULDER, CHARGE, MISSILE, QUEEN, RING, ROCKET, SLUG, WAVE } from './shots';
import type { Atlas } from './atlas';
import { grid, setSheet, snap } from './pixels';
import type { Layers, Painter } from './paint';
import { Beams } from './beams';
import type { Effects } from './effects';
import type { Enemies } from './enemies';
import { PixelRusty } from './pixelRusty';

const stamped: string[] = [];
const lights: [number, number][] = [];
vi.mock('./quads', () => ({ QuadLayer: class {
  clear() { stamped.length = lights.length = 0; }
  destroy() {}
  sprite(pic: { sheet?: string }, x: number, y: number) {
    if (pic.sheet) stamped.push(pic.sheet);
    else lights.push([x, y]);
  }
  quad(pic: { sheet?: string }) { if (pic.sheet) stamped.push(pic.sheet); }
} }));

const atlas = new Proxy({}, { get: (_, name) => ({ name, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, w: 10, h: 10 }) }) as Atlas;
const load = async (name: string, calm = false) => {
  for (const suffix of ['', '!', '^', '^!']) {
    const s = SPRITES[name + suffix];
    if (!s) continue;
    setSheet(s.sheet, 1000, 1000);
    if (s.scarf) setSheet(s.scarf.sheet, 1000, 1000);
  }
  return (await PixelRusty.load({ textures: { exists: () => true } } as unknown as Phaser.Scene, name, atlas, 'atlas', () => calm))!;
};
/** Seconds with an empty hand while this runs, in steps of a sixtieth. */
function bare(rusty: PixelRusty, seconds: number, each?: (frame: number) => void, heat = 0): number {
  const inside = rusty as unknown as { empty: number };
  let frames = 0;
  for (let i = 0; i < seconds * 60; i++) { each?.(i); rusty.draw(i / 60, 1 / 60, 0, heat, 'combat'); if (inside.empty > 0) frames++; }
  return frames / 60;
}

it('empties his hand only for the weapon he throws', async () => {
  const rusty = await load('rusty/nix');
  // A second weapon, a skill, a charged power and a beam leave it alone.
  expect(bare(rusty, 1.5, (i) => { if (i % 15 === 0) rusty.shoot(); if (i === 30) rusty.skill(); if (i === 60) rusty.launch(true); }, 1)).toBe(0);
  // And so the next true throw is seen.
  rusty.main(); rusty.shoot();
  expect(bare(rusty, 1)).toBeGreaterThan(0.15);
});

it('begins a new run with a full hand that can throw at once', async () => {
  const rusty = await load('rusty/nix');
  rusty.main();
  expect(bare(rusty, 0.1)).toBeGreaterThan(0);
  rusty.clear();
  expect(bare(rusty, 0.1)).toBe(0);
  rusty.clear();
  rusty.main();
  expect(bare(rusty, 0.1)).toBeGreaterThan(0);
});

/** Distinct sheets and muzzle marks make the actual drawn picture observable without a renderer. */
async function poses(name: string, variants = ['!', '^', '^!'], calm = false) {
  const sprites = SPRITES as Record<string, PixelSprite>, saved = new Map<string, PixelSprite | undefined>();
  for (const [i, suffix] of ['', '!', '^', '^!'].entries()) {
    const key = name + suffix;
    saved.set(key, sprites[key]);
    if (!suffix || variants.includes(suffix)) {
      sprites[key] = { sheet: 'picture' + suffix, box: [0, 0, 60, 70], belt: 40, pivot: [30, 70], faces: -1, muzzle: [5 + i * 5, 20 - i * 5] };
    } else delete sprites[key];
  }
  try { return await load(name, calm); }
  finally {
    for (const [key, s] of saved) { if (s) sprites[key] = s; else delete sprites[key]; }
  }
}

function show(rusty: PixelRusty, degrees: number, dt: number, heat = 0): string {
  rusty.draw(0, dt, degrees * Math.PI / 180, heat, 'combat', true);
  expect(new Set(stamped).size).toBe(1);
  return stamped[0]!.slice('px-picture'.length);
}

it('chooses by angle, keeping the last choice across the six-degree band and for at least 150 ms', async () => {
  const rusty = await poses('rusty/rook');
  expect(show(rusty, -27, 0)).toBe('^');
  expect(show(rusty, -30, 0.2)).toBe('^');
  expect(show(rusty, -32, 0.01)).toBe('');
  expect(show(rusty, -10, 0.14)).toBe('');
  expect(show(rusty, -26, 0.02)).toBe('');
  expect(show(rusty, 24, 0.01)).toBe('^');
  expect(show(rusty, -45, 0.14)).toBe('^');
  expect(show(rusty, -45, 0.02)).toBe('');
  rusty.clear();
  expect(show(rusty, 29, 0)).toBe('');
});

it('turns around calmly while auto aim jumps from side to side, and quickly for a machine far to the side', async () => {
  const rusty = await poses('rusty/rook');
  show(rusty, -14, 0);
  let turns = 0, facing = rusty.facing;
  // Three seconds with a new target every fourth frame, as at ×4.
  for (let i = 0; i < 180; i++) {
    show(rusty, (i >> 2) % 2 ? 14 : -14, 1 / 60, 1);
    if (rusty.facing !== facing) { turns++; facing = rusty.facing; }
  }
  expect(turns).toBeLessThanOrEqual(3);
  rusty.clear();
  show(rusty, -50, 0);
  const before = rusty.facing;
  let frames = 0;
  while (rusty.facing === before && frames < 60) { show(rusty, 50, 1 / 60, 1); frames++; }
  expect(frames).toBeLessThan(24);
});

/** The barrel kicks, turns after its target and moves with the chest, but it stays in his hands. */
const near = (rusty: PixelRusty, x: number, y: number, room = 14) => {
  expect(Math.abs(rusty.muzzle.x - snap(STAND.x) - x * grid.unit)).toBeLessThan(room * grid.unit);
  expect(Math.abs(rusty.muzzle.y - snap(STAND.y) - y * grid.unit)).toBeLessThan(room * grid.unit);
};

it('uses the firing barrel for the kick, flash and beam, on either side', async () => {
  const rusty = await poses('rusty/rook');
  for (const side of [1, -1]) {
    rusty.clear();
    rusty.shoot(1.6);
    // The raised firing drawing of this launcher has a hole in its tube, so the raised one kicks instead.
    expect(show(rusty, side * 15, 0)).toBe('^');
    near(rusty, side * 9.5, -64.5);
    expect(rusty.lit).toBeGreaterThan(0);
    expect(show(rusty, side * 15, 0.3, 1)).toBe('^');
    expect(show(rusty, side * 50, 0.01, 1)).toBe('^');
    expect(show(rusty, side * 50, 0.08, 1)).toBe('!');
    near(rusty, side * 19.5, -54.5);
  }
});

it('stays at the chosen angle with partial art, down to the master alone', async () => {
  for (const [variants, rest, shot] of [[[], '', ''], [['!'], '', '!'], [['!', '^!'], '', '!'], [['!', '^'], '^', '^']] as const) {
    const rusty = await poses('rusty/rook', [...variants]);
    expect(show(rusty, 0, 0)).toBe(rest);
    rusty.shoot();
    expect(show(rusty, 0, 0.01)).toBe(shot);
  }
});

it('winds up, releases, shows an empty hand and takes the next weapon', async () => {
  for (const name of ['rusty/nix', 'rusty/plain-bram-saw', 'rusty/legendary-rook-boulder', 'rusty/bram-hammer']) {
    const rusty = await poses(name);
    for (let i = 0; i < 3; i++) { rusty.main(); rusty.shoot(); bare(rusty, i === 2 ? 0.85 : 1); }
    expect(show(rusty, 45, 0)).toBe('^');
    rusty.main(); rusty.shoot();
    expect(show(rusty, 45, 0.08)).toBe('^!');
    expect(show(rusty, 45, 0.1)).toBe(name.endsWith('hammer') ? '' : '!');
    expect(show(rusty, 45, 0.1)).toBe('');
  }
});

it('skips a fast wind-up and falls back to the old empty hand', async () => {
  const rusty = await poses('rusty/nix', ['!', '^']);
  for (let i = 0; i < 3; i++) { rusty.main(); rusty.shoot(); bare(rusty, 0.35); }
  expect(show(rusty, 0, 0)).toBe('');
  rusty.main(); rusty.shoot();
  expect(show(rusty, 0, 0.08)).toBe('!');
});

it('keeps a still picture and muzzle with reduced motion', async () => {
  const rusty = await poses('rusty/rook', undefined, true);
  expect(show(rusty, 17, 0)).toBe('^');
  const still = { ...rusty.muzzle };
  rusty.main(); rusty.skill(); rusty.flinch(1);
  expect(show(rusty, 17, 0.1, 1)).toBe('^');
  expect(rusty.muzzle).toEqual(still);
});

it('starts hand shots at release and leaves them independent of the next pose and the live pool', async () => {
  const rusty = await poses('rusty/rook');
  show(rusty, -45, 0);
  const kinds = [BLADE, BOULDER, CHARGE, MISSILE, QUEEN, RING, ROCKET, SLUG, WAVE, ROCKET, MISSILE];
  const count = kinds.length, column = (n = 0) => new Float64Array(count).fill(n);
  const pool = {
    count, capacity: count, id: Uint32Array.from(kinds, (_, i) => i + 1), kind: Uint16Array.from(kinds),
    x: column(TUNING.gun.x), prevX: column(TUNING.gun.x), y: column(TUNING.gun.y - 4), prevY: column(TUNING.gun.y),
    source: new Uint16Array(count), secondary: new Uint8Array(count), size: column(1), vx: column(), vy: column(-4),
    target: new Uint32Array(count), damage: column(),
  };
  pool.source[count - 2] = 1; pool.secondary[count - 1] = 1;
  const release = rusty.launches.shots(pool), start = { ...rusty.muzzle };
  for (let i = 0; i < count - 2; i++) {
    expect(release.x[i]).toBeCloseTo(start.x);
    expect(release.y[i]).toBeCloseTo(start.y);
  }
  expect(release.x.slice(-2)).toEqual(pool.x.slice(-2));
  expect(pool.x).toEqual(column(TUNING.gun.x));
  show(rusty, 45, 0.2);
  expect(rusty.launches.shots(pool).x[0]).toBeCloseTo(start.x);
  pool.y.fill(TUNING.gun.y - JOIN - 30);
  expect(rusty.launches.shots(pool).x).toEqual(pool.x);
  pool.y.fill(TUNING.gun.y - 50);
  expect(rusty.launches.shots(pool).x[kinds.indexOf(BLADE)]).toBe(TUNING.gun.x);
});

it('starts a Power Shot at the airborne muzzle and keeps the returning disc on its path', async () => {
  const rusty = await poses('rusty/nix');
  rusty.shoot(2.6);
  show(rusty, 0, 0.05);
  const { x, y } = TUNING.gun;
  const flight = { id: 1, x, y: y - 6, prevX: x, prevY: y, vx: 0, vy: -6, radius: 20, damage: 1, perfect: false, age: 1, back: false, cut: [] };
  const power: PowerState = { kind: 'disc', charge: 0, shots: 1, windup: 0, to: null, waited: 0, rush: 0, flights: [flight] };
  const drawn = rusty.launches.power(power).flights[0]!;
  expect(drawn.prevX).toBeCloseTo(rusty.muzzle.x);
  expect(drawn.prevY).toBeCloseTo(rusty.muzzle.y);
  expect(flight.prevX).toBe(x);
  flight.back = true;
  expect(rusty.launches.power(power).flights[0]).toBe(flight);
});

it('keeps the beam and flash on the sampled muzzle through ignition, brace, mirroring and recovery', async () => {
  const rusty = await load('rusty/plain-juno-laser');
  const fx = { line: vi.fn<Painter['line']>(), sprite: vi.fn<Painter['sprite']>() };
  const layers = { fx, under: fx } as unknown as Layers;
  const beams = new Beams(atlas, layers, {} as Effects);
  const w = { weapon: 'lance-laser' as const, end: { x: 270, y: 0 }, cooldown: 0, rank: 1, ramp: 0.6, targets: [] };
  for (const speed of [1, 2, 4]) {
    rusty.clear();
    const poses = new Set<string>();
    let last: { x: number; y: number } | null = null, still = 0;
    for (let i = 0; i < 100; i++) {
      const time = i / 60, on = i < 80;
      rusty.prepare(w, speed, false);
      rusty.draw(time, 1/60, i < 40 ? 0.2 : -0.2, Number(on), 'combat');
      const { x, y } = rusty.muzzle;
      // It glides: small steps in nearly every frame, and never a jump, not even while he turns around.
      if (last) expect(Math.hypot(x - last.x, y - last.y)).toBeLessThan(14);
      if (last && Math.hypot(x - last.x, y - last.y) < 0.001) still++;
      last = { x, y }; poses.add(x + ',' + y);
      fx.line.mockClear(); fx.sprite.mockClear();
      rusty.light(layers);
      if (on) beams.draw([w], {} as Enemies, rusty.muzzle, time, 1/60);
      if (on) expect(fx.line.mock.calls.length).toBeGreaterThanOrEqual(3);
      if (on) expect(fx.line.mock.calls[0]!.slice(1, 3)).toEqual([x, y]);
      if (on) expect(fx.line.mock.calls.some(line => line[1] === x && line[2] === y && line[5] > 10)).toBe(true);
      expect(fx.line.mock.calls.length + fx.sprite.mock.calls.length).toBeLessThan(260);
    }
    expect(poses.size).toBeGreaterThan(60);
    expect(still).toBeLessThan(20);
  }
});

it('keeps new lights off in calm mode, including charge and landing', async () => {
  const rusty = await load('rusty/plain-rook-rocket', true);
  const fx = { line: vi.fn(), sprite: vi.fn() };
  rusty.prepare(undefined, 4, true);
  rusty.skill();
  for (let i = 0; i < 60; i++) {
    rusty.draw(i / 60, 1 / 60, 0, 1, 'combat');
    rusty.light({ fx, under: fx } as unknown as Layers);
    expect(rusty.lit).toBe(0);
  }
  expect(fx.line).not.toHaveBeenCalled();
  expect(fx.sprite).not.toHaveBeenCalled();
});

it('leaves the winding picture on the release frame, even with a long charge', async () => {
  for (const name of ['rusty/plain-bram-hammer', 'rusty/plain-nix-blade']) {
    const rusty = await poses(name);
    for (const speed of [1, 2, 4]) {
      rusty.clear();
      for (let i = 30; i >= 0; i--) {
        rusty.prepare({ weapon: 'buzz-blade', rank: 1, end: null, ramp: 0, targets: [], cooldown: i * speed * 0.6 }, speed, false);
        if (!i) { rusty.main(); rusty.shoot(1.6); }
        const picture = show(rusty, 0, 0.01);
        if (i === 1) expect(picture).toBe('^');
        if (i === 0) expect(picture).toBe('^!');
      }
    }
  }
});

it('starts rockets, blades and beams on the visible Rocket starter barrel at ×4 in five directions', async () => {
  setSheet('rocket-start', 400, 800);
  const rusty = await load('rusty/plain-rook-rocket');
  const fx = { line: vi.fn<Painter['line']>(), sprite: vi.fn<Painter['sprite']>() };
  const beams = new Beams(atlas, { fx, under: fx } as unknown as Layers, {} as Effects);
  const w = { weapon: 'lance-laser' as const, end: { x: 270, y: 0 }, cooldown: 0, rank: 1, ramp: .6, targets: [] };
  const pair = (n = 0) => new Float64Array([n, n]);
  for (const [i, angle] of [-1, -.4, 0, .4, 1].entries()) {
    rusty.clear();
    for (let step = 0; step < 4; step++) rusty.draw(step / 12, 1 / 12, angle, 0, 'combat');
    rusty.prepare(w, 4, false);
    rusty.main(); rusty.launch(true);
    rusty.draw(1 / 12, 1 / 12, angle, 1, 'combat');
    expect(new Set(stamped)).toEqual(new Set(['px-rocket-start']));
    const [mx, my] = drawing(rocketPoses.shoot[1]!, 2 + Math.sign(angle) * Number(Math.abs(angle) > .5), i).muzzle;
    const x = snap(STAND.x) + (mx + .5) * grid.unit, y = snap(STAND.y) + (my + .5) * grid.unit;
    const shots = rusty.launches.shots({
      count: 2, capacity: 2, id: new Uint32Array([1, 2]), kind: new Uint16Array([ROCKET, BLADE]),
      x: pair(TUNING.gun.x), y: pair(TUNING.gun.y - 8), prevX: pair(TUNING.gun.x), prevY: pair(TUNING.gun.y),
      source: new Uint16Array(2), size: pair(1), vx: pair(), vy: pair(-8), target: new Uint32Array(2), damage: pair(),
    });
    for (let j = 0; j < 2; j++) expect(Math.hypot(shots.x[j]! - x, shots.y[j]! - y)).toBeLessThan(2);
    fx.line.mockClear();
    beams.draw([w], {} as Enemies, rusty.muzzle, 1 / 12, 1 / 12);
    expect(fx.line.mock.calls.length).toBeGreaterThanOrEqual(3);
    for (const line of fx.line.mock.calls.slice(0, 3)) expect(Math.hypot(line[1] - x, line[2] - y)).toBeLessThan(2);
  }
});
