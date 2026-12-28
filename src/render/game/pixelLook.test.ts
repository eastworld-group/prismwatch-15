import { describe, expect, it, vi } from 'vitest';
import { SPRITES } from '../../art/pixel/manifest';
import { FIELD_H, FIELD_W } from '../../contracts/ids';
import type { BossState, EnemyPool, ProjectilePool, SimState } from '../../contracts/sim';
import { BOSSES, restingBoss, restingTrait } from '../../data/bosses';
import { TUNING } from '../../data/tuning';
import { Aim, JOIN } from './aim';
import { Arcs } from './arcs';
import type { Atlas } from './atlas';
import { Bosses, facing } from './bosses';
import { Effects } from './effects';
import { Enemies } from './enemies';
import { extent, type Layers, type Painter, type Pic } from './paint';
import { machineBody, machineOf, paintPixelBoss } from './pixelFoes';
import { grid, setSheet } from './pixels';
import { type Pose, Rig } from './rig';
import { RING, Shots, SLUG, WAVE } from './shots';
import { Lettering } from './text';

const atlas = new Proxy({}, { get: (_, name) => ({ name, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, w: 10, h: 10 }) }) as Atlas;
const names = ['ground', 'under', 'bodies', 'trails', 'shots', 'fx', 'foeLight', 'foes', 'marks', 'screen', 'warn'] as const;
function board() {
  const spies = Object.fromEntries(names.map((n) => [n, { sprite: vi.fn<Painter['sprite']>(), line: vi.fn<Painter['line']>(), quad: vi.fn<Painter['quad']>() }])) as Record<typeof names[number], { sprite: ReturnType<typeof vi.fn<Painter['sprite']>>; line: ReturnType<typeof vi.fn<Painter['line']>>; quad: ReturnType<typeof vi.fn<Painter['quad']>> }>;
  return { spies, layers: spies as unknown as Layers, wipe: () => { for (const s of Object.values(spies)) for (const f of Object.values(s)) f.mockClear(); } };
}
/** As if every sheet with this kind of picture had been loaded. */
const load = (start: string) => { for (const [name, s] of Object.entries(SPRITES)) if (name.startsWith(start)) setSheet(s.sheet, 1024, 1024); };
const f = (n: number, v = 0) => new Float64Array(n).fill(v);
const { gun } = TUNING;

describe('the guide of the gun', () => {
  const muzzle = { x: gun.x - 70, y: gun.y - 40 };
  it.each([0, 0.6, -1.1])('is one straight line, and the slugs fly on it, aiming at %s', turn => {
    const { spies, layers } = board(), dx = Math.sin(turn), dy = -Math.cos(turn), aim = { x: gun.x + dx * 400, y: gun.y + dy * 400, auto: false, handUntil: 0 };
    new Aim(atlas, layers).draw(aim, muzzle, false, true, false, 0, 0.016);
    const beam = spies.under.line.mock.calls, end = { x: gun.x + dx * JOIN, y: gun.y + dy * JOIN }, long = Math.hypot(end.x - muzzle.x, end.y - muzzle.y);
    /** How far a point lies beside the straight line from the muzzle to where the slugs reach the line of fire. */
    const beside = (x: number, y: number) => Math.abs((x - muzzle.x) * (end.y - muzzle.y) - (y - muzzle.y) * (end.x - muzzle.x)) / long;
    expect(beam.length).toBeGreaterThan(4);
    for (const [, x, y, x2, y2] of beam) { expect(beside(x, y)).toBeLessThan(0.01); expect(beside(x2, y2)).toBeLessThan(0.01); }
    // The cone lies evenly round the same straight line.
    for (const [, ax, ay, bx, by] of spies.under.quad.mock.calls) { expect(beside(ax, ay)).toBeLessThan(0.01); expect(beside(bx, by)).toBeLessThan(0.01); }
    for (const away of [40, 150, 300, 480, JOIN]) {
      const at = board(), shots = new Shots(atlas, at.layers), tx = gun.x + dx * away, ty = gun.y + dy * away;
      const pool: ProjectilePool = { count: 1, capacity: 1, id: Uint32Array.of(1), kind: Uint16Array.of(SLUG), x: f(1, tx), y: f(1, ty), prevX: f(1, tx), prevY: f(1, ty), vx: f(1, dx * 9), vy: f(1, dy * 9), damage: f(1), target: new Uint32Array(1) };
      shots.draw(pool, 1, 0.016, vi.fn(), muzzle);
      const [, sx, sy] = at.spies.shots.sprite.mock.calls[0]!;
      expect(beside(sx, sy)).toBeLessThan(1);
    }
  });
});

describe('the rings and waves of a helper', () => {
  it.each([['ray-gun', RING], ['sonic-horn', WAVE]] as const)('leave its own gun one by one with the %s', (weapon, kind) => {
    const { spies, layers, wipe } = board(), shots = new Shots(atlas, layers), launched = vi.fn(), muzzle = { x: 150, y: 830 };
    const size = f(2), pool = { count: 2, capacity: 2, id: Uint32Array.of(1, 2), kind: Uint16Array.of(kind, kind), x: f(2, gun.x), y: f(2, gun.y), prevX: f(2, gun.x), prevY: f(2, gun.y), vx: f(2), vy: f(2, -8), damage: f(2), target: new Uint32Array(2), size, source: Uint16Array.of(1, 1) };
    const draw = () => { wipe(); shots.draw(pool, 1, 0.05, launched, gun, 1, muzzle, weapon); const xs = kind === RING ? spies.shots.sprite.mock.calls.map(c => c[1]) : spies.fx.quad.mock.calls.flatMap((c) => [c[1], c[3], c[5], c[7]]); return (Math.min(...xs) + Math.max(...xs)) / 2; };
    const fly = (i: number) => { pool.prevY[i] = pool.y[i]!; pool.y[i]! -= 8; size[i]! += 20; };
    draw();
    expect(launched).not.toHaveBeenCalled(); expect(spies.fx.quad).not.toHaveBeenCalled();
    fly(0);
    expect(Math.abs(draw() - muzzle.x)).toBeLessThan(6); expect(launched.mock.calls).toEqual([[150, 830, kind, true]]);
    for (let i = 0; i < 4; i++) { fly(0); draw(); }
    expect(Math.abs(draw() - gun.x)).toBeLessThan(6);
    // The second one still waits. It starts from the helper as well, however long that took.
    size[0] = 0; fly(1);
    expect(Math.abs(draw() - muzzle.x)).toBeLessThan(6); expect(launched).toHaveBeenCalledTimes(2);
  });
});

/** A warning of a boss at (x, y), laid out as the battle does it. */
function warning(def: typeof BOSSES[number], side: number, x: number, y: number, tick = 0): NonNullable<BossState['attack']> {
  const a = def.attacks[0]!, p = tick / a.warnTicks;
  return { id: a.id, tick, warnTicks: a.warnTicks, rule: a.rule ?? 'all', real: 0, marks: a.marks.map((m) => {
    const mx = x + (m.x + ((m.to ?? m).x - m.x) * p) * side, my = y + (m.y + ((m.to ?? m).y - m.y) * p);
    return { x: mx, y: my, radius: m.radius, need: m.need, lit: 0, open: true, gesture: m.gesture ?? 'tap', path: m.path ? [{ x: mx, y: my }, ...m.path.map((q) => ({ x: mx + q.x * side, y: my + q.y }))] : null };
  }) };
}
const lopsided = BOSSES.find((d) => d.attacks[0]!.marks.some((m) => Math.abs(m.x) > 20) && d.attacks[0]!.marks.length === 1 && d.attacks[0]!.rule !== 'true-one')!;

describe('a boss of true pixels', () => {
  const fight = () => {
    load('boss/');
    const it = board(), effects = new Effects(atlas, it.layers.fx, it.layers.ground);
    const stage = { wash: vi.fn(), hold: vi.fn(), alarm: vi.fn() };
    const boss: BossState = { boss: lopsided.id, id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait: restingTrait() };
    const enemies = { count: 1, capacity: 1, id: Uint32Array.of(1), kind: new Uint16Array(1), x: f(1, 270), y: f(1, 210), prevX: f(1, 270), prevY: f(1, 210), hp: f(1, 4), maxHp: f(1, 10), shield: f(1), slow: f(1, 1), timer: f(1), vx: f(1), lit: new Uint8Array(1), elite: new Uint8Array(1), link: new Uint32Array(1) } as EnemyPool;
    const state = { boss, enemies, tick: 0, aim: { x: 350, y: 100, auto: false, handUntil: 0 } } as unknown as SimState;
    const all = new Enemies(atlas, it.layers), bosses = new Bosses(atlas, it.layers, effects, new Arcs(atlas, it.layers), new Lettering(atlas), stage);
    all.draw(enemies, 1, 0, 0.05, 1, 1);
    const draw = (dt: number) => { it.wipe(); bosses.draw(state, all, 1, dt, true); const pic = it.spies.bodies.sprite.mock.calls.find(([p]) => (p as Pic).sheet)![0]; return pic; };
    return { boss, bosses, draw };
  };
  const mirrored = (pic: Pic) => pic.uv.u0 > pic.uv.u1;
  /** Whether this cut comes from the picture of the attack. */
  const striking = (pic: Pic) => { const s = SPRITES[`boss/${lopsided.id}!`]!, u = Math.min(pic.uv.u0, pic.uv.u1) * 1024, v = (1 - pic.uv.v1) * 1024, [x, y, w, h] = s.box; return pic.sheet === `px-${s.sheet}` && u >= x! - 0.01 && u < x! + w! && v > y! && v <= y! + h! + 0.01; };

  it('knows the side a warning was laid out on, even if the boss passed half its health since', () => {
    for (const def of BOSSES) for (const tick of [0, 30]) {
      const at = (second: boolean, side: number) => facing({ boss: def.id, second, mini: false, attack: warning(def, side, 250, 200, tick) } as BossState, 250, 200);
      expect(at(false, 1)).toBe(1); expect(at(true, -1), def.id).toBe(-1);
      const marks = def.attacks[0]!.marks;
      if (marks.length === 1 && Math.abs(marks[0]!.x) > 5) expect(at(true, 1), def.id).toBe(1);
    }
  });

  it('turns round in the same frame as its marks, and in the first frame of a paused fight', () => {
    const { boss, draw } = fight();
    expect(mirrored(draw(0.016))).toBe(false);
    boss.second = true;
    expect(mirrored(draw(0.016))).toBe(false);
    boss.attack = warning(lopsided, -1, 270, 210);
    expect(mirrored(draw(0.016))).toBe(true);
    for (const side of [1, -1]) {
      const stored = fight();
      stored.boss.second = true; stored.boss.attack = warning(lopsided, side, 270, 210, 20);
      expect(mirrored(stored.draw(0))).toBe(side < 0);
    }
  });

  it('shows no attack after one that was stopped, not even on its name card', () => {
    const { boss, bosses, draw } = fight();
    bosses.start(boss.boss, 1, false);
    for (let i = 0; i < 6; i++) draw(0.08);
    expect(striking(draw(0.08))).toBe(true);
    bosses.warning();
    expect(striking(draw(0.02))).toBe(false);
    bosses.struck(lopsided.attacks[0]!.id, false, 270, 210, true);
    expect(striking(draw(0.02))).toBe(true);
    bosses.struck(lopsided.attacks[0]!.id, true, 270, 210, true);
    expect(striking(draw(0.02))).toBe(false);
  });

  it('draws only the pieces that are still on the screen when it bursts', () => {
    load('boss/');
    const { spies, layers, wipe } = board(), rig = new Rig(atlas, layers), pose = { t: 0, turn: 1, health: 0 } as Pose;
    rig.x = 270; rig.y = 210; rig.scale = 1;
    const count = (apart: number) => { wipe(); rig.apart = apart; paintPixelBoss('rivetmaw', rig, pose, false); return spies.bodies.sprite.mock.calls; };
    const all = count(0.01).length, late = count(1.5);
    expect(all).toBeGreaterThan(200);
    expect(late.length).toBeLessThan(all / 3);
    for (const [pic, x, y] of late) {
      const w = (pic.w * grid.unit) / 2 + 17, h = (pic.h * grid.unit) / 2 + 17;
      expect(x > -w && x < FIELD_W + w && y > -extent.sky - h && y < FIELD_H + h).toBe(true);
    }
  });
});

it('cuts the pieces of a machine only once', () => {
  load('machine/');
  for (const id of ['scout', 'swarmer', 'bomber']) {
    const m = machineOf(id, '', false)!, on = { sprite: vi.fn<Painter['sprite']>(), line: vi.fn(), quad: vi.fn() };
    const round = () => { on.sprite.mockClear(); for (let step = 0; step < 4; step++) for (const lean of [-1, 0, 1]) machineBody(on, m, m.slants[0]!, 100, 100, step, lean, 0xffffff, 1, 0); return on.sprite.mock.calls.map(([pic]) => pic); };
    const first = round(), again = round();
    expect(first.length).toBeGreaterThan(12);
    again.forEach((pic, i) => expect(pic).toBe(first[i]));
    // A mirrored propeller is not mistaken for the other one.
    if (id === 'scout') expect(new Set(first.map((p) => p.uv.u0 > p.uv.u1)).size).toBe(2);
  }
});
