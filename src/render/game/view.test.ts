import type { CharacterArt, Motion } from '../../contracts/art';
import { getHelperArt } from '../../art/steam/helpers';
import { Helper, PERCH } from './helper';
import { Robot, robotPose, STAND } from './robot';
import { describe, expect, it, vi } from 'vitest';
import type { BossState, EnemyPool, ProjectilePool, SimState } from '../../contracts/sim';
import { BOSS, BOSSES, restingBoss, restingTrait, TAPS } from '../../data/bosses';
import { ENEMIES } from '../../data/enemies';
import { TUNING } from '../../data/tuning';
import { TURRET } from '../../data/turrets';
import { Aim, angleTo } from './aim';
import { Arcs } from './arcs';
import type { Atlas } from './atlas';
import { Beams } from './beams';
import { previewLoadout, previewMain, previewOutfit } from './preview';
import { Bosses, bossDefs } from './bosses';
import { Rig } from './rig';
import { CHUNKS, Effects, POPS, SPARKS } from './effects';
import { Enemies } from './enemies';
import { PUFFS } from './fallers';
import { DamageNumbers, numberCap } from './numbers';
import { extent, settings, type Layers, type Painter } from './paint';
import { SCARS, Scars } from './scars';
import { Shots, SLUG } from './shots';
import { Lettering } from './text';
import { Warnings } from './warnings';

const atlas = new Proxy({}, { get: (_, name) => ({ name, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, w: 10, h: 10 }) }) as Atlas;
interface Seen { pic: string; x: number; y: number; tint?: number }
function board() {
  const seen: Record<string, Seen[]> = {};
  const painter = (name: string): Painter => {
    const list: Seen[] = (seen[name] = []);
    const add = (pic: unknown, x: number, y: number) => list.push({ pic: (pic as { name: string }).name, x, y });
    return { sprite(pic, x, y, _sx, _sy, _angle, tint) { add(pic, x, y); if (tint !== undefined) list.at(-1)!.tint = tint; }, line: add, quad: add };
  };
  const names = ['ground', 'under', 'bodies', 'trails', 'shots', 'fx', 'foeLight', 'foes', 'marks', 'screen', 'warn'] as const;
  const layers = Object.fromEntries(names.map((n) => [n, painter(n)])) as unknown as Layers;
  return { layers, seen, wipe: () => { for (const list of Object.values(seen)) list.length = 0; } };
}
const f = () => new Float64Array(8);
const base = () => ({ count: 0, capacity: 8, id: new Uint32Array(8), kind: new Uint16Array(8), x: f(), y: f(), prevX: f(), prevY: f() });
const enemyPool = (): EnemyPool => ({ ...base(), hp: f().fill(10), maxHp: f().fill(10), shield: f(), slow: f().fill(1), timer: f(), vx: f(), lit: new Uint8Array(8), elite: new Uint8Array(8), link: new Uint32Array(8), wrap: new Uint32Array(8), drummed: new Uint8Array(8) });
const shotPool = (): ProjectilePool => ({ ...base(), vx: f(), vy: f().fill(-5), target: new Uint32Array(8), damage: f() });

type Attack = NonNullable<BossState['attack']>;
type AttackMark = Attack['marks'][number];

describe('boss warnings', () => {
  const spot = (x: number, more: Partial<AttackMark> = {}): AttackMark => ({ x, y: 260, radius: 36, need: 30, lit: 0, gesture: 'tap', path: null, open: true, ...more });
  const warned = (marks: AttackMark[], more: Partial<Attack> = {}): BossState => ({ boss: 'rivetmaw', id: 1, second: false, stunned: 0, mini: false, ...restingBoss(), trait: restingTrait(), attack: { id: 'cannon', warnTicks: 120, tick: 60, rule: 'all', real: 0, marks, ...more } });
  const setup = () => { const it = board(), effects = new Effects(atlas, it.layers.fx, it.layers.bodies); return { ...it, warnings: new Warnings(atlas, it.layers, effects) }; };
  const ahead = { x: TUNING.gun.x, y: 0 };
  const word = (seen: Record<string, Seen[]>) => seen['warn']!.filter((q) => q.pic.startsWith('small:')).map((q) => q.pic.slice(6)).join('');

  it('shows just the stationary tap count and sockets until the interrupt closes', () => {
    const { warnings, seen, wipe } = setup();
    const tap: NonNullable<Attack['tap']> = { x: 65, y: 225, radius: TAPS.burst.radius, need: TAPS.burst.count,
      lit: 0, open: true, gesture: 'tap', path: null };
    const draw = (dt: number) => {
      wipe();
      warnings.draw(warned([spot(270, { gesture: 'hold' }), spot(405)], { tap, rule: 'mirror' }),
        ahead, 290, 200, 90, 270, 40, 30, 1, dt, true);
    };
    for (let lit = 0; lit < 3; lit++) {
      tap.lit = lit;
      draw(lit ? 1 / 60 : 0);
      expect(warnings.centre()).toEqual({ x: 65, y: 225 });
      expect(seen['warn']!.filter(q => q.pic.startsWith('big:'))).toMatchObject([{ x: 65, y: 225, pic: 'big:' + (3 - lit) }]);
      expect(seen['warn']!.filter(q => q.tint === 0x70fff1)).toHaveLength(lit);
      expect(seen['warn']!.filter(q => q.tint === 0xffca72)).toHaveLength(3 - lit);
      expect(seen['warn']!.every(q => q.x >= 0 && q.x < 130)).toBe(true);
    }
    tap.open = false; draw(1 / 60);
    expect(seen['warn']).toHaveLength(0);
    expect(warnings.centre()).toBeNull();
  });

  it('are drawn on the top layer only, and leave their places behind for the blow', () => {
    const { seen, warnings } = setup();
    warnings.draw(warned([spot(120, { lit: 10 }), spot(420, { lit: 30 })]), ahead, 270, 210, 92, 270, 5, 0, 1, 0.016);
    expect(seen['warn']!.length).toBeGreaterThan(0);
    for (const [name, list] of Object.entries(seen)) if (name !== 'warn') expect(list, name).toHaveLength(0);
    expect(seen['warn']!.filter((q) => q.pic === 'tick').map((q) => q.x)).toEqual([425]);
    expect(warnings.places().map((m) => m.x)).toEqual([125, 425]);
    warnings.draw(null, ahead, 270, 210, 92, 270, 0, 0, 1, 0.016);
    expect(warnings.centre()).toBeNull();
  });

  it('send the eye to the open mark, without a word: nobody has to aim', () => {
    const { seen, wipe, warnings } = setup(), draw = (a: boolean, b: boolean) => { wipe(); warnings.draw(warned([spot(150, { open: a }), spot(390, { open: b })]), ahead, 270, 210, 92, 270, 0, 0, 1, 0.1); };
    const gripped = () => seen['warn']!.filter((q) => q.pic === 'lock2').map((q) => q.x);
    draw(true, false); expect(gripped()).toEqual([150]); expect(word(seen)).toBe('');
    draw(false, true); expect(gripped()).toEqual([390]);
    const next = setup();
    next.warnings.draw(warned([spot(150, { open: false })]), ahead, 270, 210, 92, 270, 0, 0, 1, 0.1);
    expect(word(next.seen)).toBe('');
  });

  it('draw the mirrored line through the mark when the gun points at its reflection', () => {
    const { seen, warnings } = setup(), middle = 300, mark = spot(446), { gun } = TUNING, x = 2 * middle - mark.x;
    const aim = { x: gun.x + (x - gun.x) * 1.5, y: gun.y + (mark.y - gun.y) * 1.5 };
    warnings.draw(warned([mark], { rule: 'mirror' }), aim, middle, 210, 92, middle, 0, 0, 1, 1);
    const ghost = seen['warn']!.find((q) => q.pic === 'ghost')!, dots = seen['warn']!.filter((q) => q.pic === 'disc' && Math.abs(q.x - mark.x) > 5 && q.y > mark.y + 40);
    expect(ghost.x).toBe(2 * middle - gun.x);
    expect(dots.length).toBeGreaterThan(20);
    for (const d of dots) expect((d.x - ghost.x) / (gun.y - d.y)).toBeCloseTo((mark.x - ghost.x) / (gun.y - mark.y), 3);
  });

  it('moves the arrow by length along a slide and lights only the next number', () => {
    const { warnings, seen, wipe } = setup();
    const draw = (marks: AttackMark[]) => { wipe(); warnings.draw(warned(marks), ahead, 270, 210, 92, 270, 0, 0, 1, 0.2); };
    draw([spot(90, { gesture: 'slide', lit: 15, path: [{ x: 90, y: 260 }, { x: 190, y: 260 }, { x: 190, y: 460 }] })]);
    expect(warnings.centre()).toEqual({ x: 190, y: 310 });
    expect(seen['warn']!.some(q => q.pic === 'spark' && q.y >= 250)).toBe(true);
    const marks = [120, 270, 420].map(x => spot(x, { gesture: 'order' }));
    draw(marks);
    expect(seen['warn']!.filter(q => q.pic.startsWith('big:')).map(q => q.pic)).toEqual(['big:1', 'big:2', 'big:3']);
    expect(seen['warn']!.filter(q => q.pic === 'ring' && q.x === 120)).toHaveLength(1);
    marks[0]!.lit = 30;
    draw(marks);
    expect(seen['warn']!.some(q => q.pic === 'tick' && q.x === 120)).toBe(true);
    expect(seen['warn']!.some(q => q.pic === 'big:2')).toBe(true);
    expect(seen['warn']!.length).toBeLessThan(1600);
    draw([spot(270, { gesture: 'hold' })]);
    expect(seen['warn']!.some(q => q.pic === 'charge')).toBe(true);
  });

  it('keeps two notches on Twinpane after the opening signal in calm mode', () => {
    const { seen, warnings } = setup();
    const fight = warned([spot(120), spot(420)], { rule: 'true-one', real: 1, tick: 80 });
    warnings.draw({ ...fight, boss: 'twinpane' }, ahead, 270, 210, 40, 270, 0, 0, 1, 0.3, true);
    expect(seen['warn']!.filter(q => q.tint === 0xffdc72 && q.x > 270)).toHaveLength(2);
    expect(seen['warn']!.filter(q => q.tint === 0xffdc72 && q.x < 270)).toHaveLength(0);
  });

  it('show the real one only at the start, and give nothing away after that', () => {
    const { seen, wipe, warnings } = setup(), draw = (tick: number) => { wipe(); warnings.draw(warned([spot(120), spot(270), spot(420)], { rule: 'true-one', real: 2, tick }), ahead, 270, 210, 40, 270, 0, 0, 1, 0.3); };
    const round = (x: number) => seen['warn']!.filter((q) => Math.abs(q.x - x) < 60 && Math.abs(q.y - 260) < 50).map((q) => `${q.pic} ${Math.round(q.x - x)} ${Math.round(q.y)}`);
    draw(12); expect(round(420)).not.toEqual(round(120));
    draw(60); draw(61);
    expect(round(420)).toEqual(round(120)); expect(word(seen)).toBe('');
  });
});

describe('bosses', () => {
  const setup = () => {
    const it = board(), effects = new Effects(atlas, it.layers.fx, it.layers.bodies), stage = { jolt: vi.fn(), wash: vi.fn(), hold: vi.fn(), alarm: vi.fn() };
    return { ...it, stage, effects, enemies: new Enemies(atlas, it.layers), bosses: new Bosses(atlas, it.layers, effects, new Arcs(atlas, it.layers), new Lettering(atlas), stage) };
  };
  const field = (boss: BossState, y: number): SimState => {
    const enemies = enemyPool(); enemies.count = 1; enemies.id[0] = 1; enemies.x[0] = enemies.prevX[0] = 270; enemies.y[0] = enemies.prevY[0] = y; enemies.elite[0] = boss.mini ? 1 : 0;
    return { boss, enemies, aim: { x: 350, y: 100, auto: false, handUntil: 0 } } as unknown as SimState;
  };

  it('keeps boss, mini and attack labels readable at 320 by 568, and warning and stagger colours steady', () => {
    const pixels = 568 / 960;
    const before = { ...extent };
    extent.pixels = pixels;
    try {
      for (const large of [false, true]) {
        settings.largeText = large;
        const { bosses, enemies, layers } = setup();
        const marks = vi.spyOn(layers.marks, 'sprite'), warn = vi.spyOn(layers.warn, 'sprite');
        const state = field({ boss: 'rivetmaw', id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait: restingTrait() }, 240);
        // A restored fight opens paused and must be complete on its only frame.
        bosses.draw(state, enemies, 0, 0, true);
        expect(warn.mock.calls.some(([pic]) => (pic as { name?: string }).name === 'small:R')).toBe(true);
        bosses.clear();
        enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
        const check = (on: typeof marks, letter: string) => {
          const first = on.mock.calls.find(([pic]) => (pic as { name?: string }).name === 'small:' + letter);
          expect(first![4] * 18 * pixels).toBeCloseTo(large ? 14 : 12);
          return first![6];
        };
        bosses.start('rivetmaw', 1, true);
        bosses.draw(state, enemies, 0, .05, true);
        check(marks, 'R');
        bosses.start('rivetmaw', 1, false);
        for (let i = 1; i <= 24; i++) {
          marks.mockClear(); warn.mockClear();
          bosses.draw(state, enemies, i * .05, .05, true);
          check(warn, 'R');
          expect(check(marks, 'W')).toBe(0xff6a4a);
          expect(marks.mock.calls.map(([pic]) => (pic as { name?: string }).name ?? '').filter(n => n.startsWith('big:')).map(n => n.slice(4)).join('')).toBe('BOSSFIGHT');
        }
        state.boss!.attack = { id: 'cannon', tick: 110, warnTicks: 120, real: 0, rule: 'all', marks: [] };
        warn.mockClear();
        bosses.draw(state, enemies, 1.3, .05, true);
        check(warn, 'C');
        state.boss!.attack = null;
        state.boss!.stunned = 1;
        for (const time of [.08, .24]) {
          warn.mockClear();
          bosses.draw(state, enemies, time, .05, true);
          expect(warn.mock.calls[3]![6]).toBe(0xff6a4a);
        }
      }
    } finally { Object.assign(extent, before); settings.largeText = false; }
  });

  it('snaps across a blink even with an interpolated enemy and suppresses calm flickers', () => {
    for (const calm of [true, false]) {
      const { bosses, enemies, effects, seen, wipe } = setup();
      const trait = restingTrait();
      const state = field({ boss: 'dead-channel', id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait }, 230);
      enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
      bosses.draw(state, enemies, 0, 0.05, calm);
      wipe();
      state.tick = 124;
      trait.blinked = 120;
      state.enemies.x[0] = 410;
      // The scene draws the boss before refreshing enemy positions.
      const pop = vi.spyOn(effects, 'pop');
      bosses.draw(state, enemies, 1, 0.05, calm);
      expect(seen['under']!.some(q => q.x === 410)).toBe(true);
      expect(pop.mock.calls.filter(c => c[6] === 0x93ebff).map(c => c[1])).toEqual(calm ? [] : [270, 410, 270, 410, 270, 410]);
    }
  });

  it('fits both countdown tracks and the learned weapon beside the bar within budget', () => {
    const { bosses, enemies, seen, wipe } = setup();
    const trait = restingTrait();
    const state = field({ boss: 'first-machine', id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait }, 240);
    enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
    const draw = () => { wipe(); bosses.draw(state, enemies, 0, 0.05, true); return Object.values(seen).flat().length; };
    const baseline = draw();
    Object.assign(trait, { count: 0.8, stopped: 0.5, learned: 'buzz-blade' });
    expect(draw() - baseline).toBeLessThanOrEqual(40);
    expect(seen['foes']!.filter(q => q.pic === 'solid')).toHaveLength(28);
    expect(seen['warn']!.some(q => q.pic === 'blade')).toBe(true);
    trait.count = 0;
    draw();
    expect(seen['foes']!.filter(q => q.pic === 'solid')).toHaveLength(0);
  });

  it('links at most eight living machines, never missiles or overtime escorts', () => {
    const { bosses, enemies, seen, wipe } = setup();
    const state = field({ boss: 'scrap-surgeon', id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait: restingTrait() }, 220);
    const pool = state.enemies;
    pool.hp[0] = 5;
    enemies.draw(pool, 1, 0, 0.05, 1, 1);
    Object.assign(state, { config: { ascension: 0 }, waveTick: 200 });
    Object.assign(pool, { count: 14, id: Uint32Array.from({ length: 14 }, (_, i) => i + 1),
      hp: new Float64Array(14).fill(5), kind: new Uint16Array(14).fill(ENEMIES.findIndex(e => e.id === 'scout')),
      x: Float64Array.from({ length: 14 }, (_, i) => i ? i : 270), y: new Float64Array(14).fill(220) });
    pool.hp[1] = 0;
    pool.kind[2] = ENEMIES.findIndex(e => e.id === 'dart');
    const links = () => { wipe(); bosses.draw(state, enemies, 0, 0.05); return seen['under']!.filter(q => q.pic === 'solid').map(q => q.x); };
    expect(links()).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
    state.waveTick = BOSS.overtime;
    expect(links()).toEqual([]);
  });

  it('breaks glass once at its rim and skips sparks in reduced motion', () => {
    for (const calm of [false, true]) {
      const { bosses, enemies, effects, seen } = setup();
      const state = field({ boss: 'prism-idol', id: 1, second: false, mini: false, attack: null, stunned: 0, ...restingBoss(), trait: restingTrait() }, 230);
      state.enemies.shield[0] = 10;
      enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
      const draw = () => bosses.draw(state, enemies, 1, 0.05, calm);
      draw();
      expect(seen['foes']!.filter(q => q.pic === 'cell')).toHaveLength(6);
      const burst = vi.spyOn(effects, 'burst');
      state.enemies.shield[0] = 0;
      draw(); draw();
      expect(burst).toHaveBeenCalledTimes(calm ? 0 : 6);
    }
  });

  it('keeps stop feedback at the boss and suppresses repeat captions and reduced flashes', () => {
    const { bosses, enemies, effects, seen, wipe, stage } = setup();
    const state = field({ boss: 'shuttlewight', id: 1, second: false, stunned: 0, mini: true, attack: null, ...restingBoss(), trait: restingTrait() }, 190);
    enemies.draw(state.enemies, 1, 1, 0.05, 1, 1);
    const draw = (dt: number) => {
      wipe(); bosses.draw(state, enemies, 1, dt); effects.draw(dt);
      return seen['marks']!.filter(q => q.pic === 'small:S' && q.tint === 0xffe07a);
    };
    draw(0.05);
    bosses.struck('test', true, 270, 190);
    expect(draw(0.05)[0]!.y).toBeLessThan(310);
    expect(draw(0.6)).toHaveLength(0);
    bosses.struck('test', true, 270, 190);
    expect(draw(0.2)).toHaveLength(0);
    expect(seen['marks']!.some(q => q.pic === 'star')).toBe(true);
    bosses.struck('test', true, 270, 190, true);
    expect(draw(0.2)).toHaveLength(0);
    expect(seen['marks']!.some(q => q.pic === 'star')).toBe(false);
    expect(stage.wash).not.toHaveBeenCalled();
  });

  it('all draw every attack, large and small, and one that nobody has drawn yet', () => {
    for (const def of BOSSES) for (const mini of [false, true]) for (const attack of [...def.attacks, ...def.second.attacks, { ...def.attacks[0]!, id: 'something-new' }]) for (const second of mini ? [false] : [false, true]) {
      const { seen, enemies, bosses } = setup(), size = mini ? BOSS.miniSize : 1;
      const state = field({ boss: def.id, id: 1, second, stunned: 0, mini, ...restingBoss(), trait: restingTrait(), attack: { id: attack.id, warnTicks: 100, tick: 0, rule: attack.rule ?? 'all', real: 0, marks: attack.marks.map((m) => ({ x: 270 + m.x * size, y: def.y + m.y * size, radius: m.radius * size, need: m.need, lit: 3, gesture: 'tap', path: null, open: true })) } }, def.y);
      for (let i = 0; i < 100; i += 9) { state.boss!.attack!.tick = i; enemies.draw(state.enemies, 1, i / 60, 0.05, 1, 1); bosses.draw(state, enemies, i / 60, 0.05); }
      expect(seen['bodies']!.length, `${def.id} ${attack.id}`).toBeGreaterThan(30);
      for (const list of Object.values(seen)) expect(list.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)), `${def.id} ${attack.id}`).toBe(true);
    }
  });

  it.each(['dash', 'stomp'] as const)('brakes once at the end of a %s and respects reduced motion', move => {
    const index = bossDefs.findIndex(d => d.id === 'rivetmaw'), def = bossDefs[index]!;
    bossDefs[index] = { ...def, move };
    try {
      for (const calm of [false, true]) {
        const { stage, bosses, enemies } = setup();
        const state = field({ ...restingBoss(), boss: def.id, id: 1, mini: false, second: false, stunned: 0, trait: restingTrait(), attack: null }, 240);
        enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
        const axis = move === 'dash' ? state.enemies.prevX : state.enemies.prevY;
        axis[0]! -= 10;
        bosses.draw(state, enemies, 1, 0.05, calm);
        axis[0]! += 10;
        bosses.draw(state, enemies, 1.05, 0.05, calm);
        bosses.draw(state, enemies, 1.1, 0.05, calm);
        expect(stage.jolt).toHaveBeenCalledTimes(calm ? 0 : 1);
      }
    } finally { bossDefs[index] = def; }
  });

  it('lands each broad piece once and caps the horizon impacts', () => {
    const rig = new Rig(atlas, board().layers), crash = vi.fn();
    rig.crash = crash; rig.x = 270; rig.y = 160;
    const pic = { ...atlas.ram, w: 78, h: 130 };
    for (let i = 1; i <= 43; i++) {
      rig.apart = i / 20; rig.begin();
      for (let j = 0; j < 12; j++) rig.put(pic, (j - 6) * 12, 5);
    }
    expect(crash).toHaveBeenCalledTimes(6);
    for (const [x, y] of crash.mock.calls) {
      expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(540);
      expect(y).toBeGreaterThanOrEqual(755); expect(y).toBeLessThanOrEqual(825);
    }
  });

  it('shows a timed weak bolt, tap damage, fading combo and the burning last phase', () => {
    const { seen, wipe, enemies, bosses, stage } = setup();
    const boss = { ...restingBoss(), id: 1, boss: 'rivetmaw', mini: false, second: true, stunned: 60, attack: null, trait: restingTrait() } satisfies BossState;
    boss.spots.push({ x: 230, y: 248, id: 3, left: 10, total: 40, radius: 25 });
    const state = field(boss, 240);
    enemies.draw(state.enemies, 1, 0, 0.05, 1, 1);
    const draw = () => {
      wipe(); bosses.draw(state, enemies, 1, 0.05);
      return seen['warn']!.filter(q => q.pic.startsWith('big:')).map(q => q.pic.slice(4)).join('');
    };
    draw();
    expect(seen['warn']!.some(q => q.pic === 'cell' && q.x === 230)).toBe(true);
    boss.spots.length = 0;
    boss.combo.count = 7; boss.combo.left = 10;
    bosses.tap({ kind: 'boss-tap', tick: 1, x: 230, y: 248, combo: 7, amount: 63, on: 'spot' }, false);
    bosses.combo(1); draw();
    expect(draw()).toContain('63X7SUPER');
    expect(seen['warn']!.some(q => q.pic === 'cell' && q.x !== 230)).toBe(true);
    expect(stage.wash).toHaveBeenCalled();
    boss.combo.left = 0;
    for (let i = 0; i < 20; i++) draw();
    expect(draw()).toBe('');
    boss.last = true;
    bosses.overheat(); draw();
    expect(draw()).toContain('OVERHEATED');
    expect(seen['warn']!.some(q => q.pic === 'flame')).toBe(true);
    expect(seen['ground']!.some(q => q.pic === 'solid')).toBe(true);
  });

  it.each([true, false])('darkens the wall left to right and shows only a lethal boss (%s)', lethal => {
    const { seen, wipe, enemies, bosses } = setup();
    const state = field({ ...restingBoss(), boss: 'rivetmaw', id: 1, mini: false, second: false, stunned: 0, trait: restingTrait(), attack: null }, 240);
    state.phase = 'lost'; state.hp = 0;
    if (!lethal) state.boss = null;
    const draw = () => { wipe(); bosses.draw(state, enemies, 0, 0.05); };
    for (let i = 0; i < 10; i++) draw();
    const lit = seen['foes']!.filter(q => q.pic === 'solid');
    expect(lit.length).toBeGreaterThan(0);
    expect(lit.every(q => q.x > 140)).toBe(true);
    expect(seen['bodies']!.length > 0).toBe(lethal);
    for (let i = 0; i < 40; i++) draw();
    const letters = seen['warn']!.map(q => q.pic.split(':')[1]).join('');
    expect(letters).toContain('THECITYFELL');
    expect(letters.includes('BOSSHP10LEFT')).toBe(lethal);
    expect(seen['foes']).toHaveLength(0);
    expect(seen['bodies']).toHaveLength(0);
  });

  it('flies the small boss away on engines and clears it before play continues', () => {
    const { seen, wipe, enemies, bosses } = setup();
    const state = field({ ...restingBoss(), boss: 'rivetmaw', id: 1, mini: true, second: false, stunned: 0, trait: restingTrait(), attack: null }, 240);
    state.boss = null;
    bosses.leave('rivetmaw', 270, 240);
    const draw = () => { wipe(); bosses.draw(state, enemies, 1, 0.05); };
    for (let i = 0; i < 10; i++) draw();
    expect(seen['foeLight']!.some(q => q.pic === 'flame')).toBe(true);
    expect(seen['warn']!.map(q => q.pic.split(':')[1]).join('')).toBe('GOTAWAY');
    for (let i = 0; i < 18; i++) draw();
    expect(bosses.ending).toBe(false);
    expect(seen['bodies']).toHaveLength(0);
  });

  it('let the small one come without a card, and end with a small bang', () => {
    const { seen, wipe, stage, enemies, bosses } = setup(), state = field({ boss: 'shuttlewight', id: 1, second: false, stunned: 0, mini: true, attack: null, ...restingBoss(), trait: restingTrait() }, 190);
    const frame = () => { wipe(); enemies.draw(state.enemies, 1, 1, 0.05, 1, 1); bosses.draw(state, enemies, 1, 0.05); }, loud = () => Object.values(seen).flat().filter((q) => q.pic.startsWith('big:'));
    bosses.start('shuttlewight', 1, true); frame(); frame();
    expect(bosses.small).toBe(true); expect(loud()).toHaveLength(0); expect(seen['bodies']!.length).toBeGreaterThan(30);
    bosses.die(270, 190); state.boss = null; state.enemies.count = 0;
    for (let i = 0; i < 80; i++) { frame(); expect(loud()).toHaveLength(0); }
    expect(bosses.ending).toBe(false); expect(stage.wash).not.toHaveBeenCalled();
  });
});

describe('entities are followed by id', () => {
  it('leaves the boss to its own painter, but still knows where it is', () => {
    const { layers, seen } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    pool.count = 1; pool.id[0] = 9; pool.x[0] = 270; pool.y[0] = 210;
    enemies.draw(pool, 1, 0, 0.016, 1, 9);
    expect(seen['bodies']).toHaveLength(0);
    expect(enemies.find(9)).toMatchObject({ boss: true, x: 270, y: 210 });
  });

  it('adds a steady outlined marker at the last quarter of the descent', () => {
    const { layers, seen, wipe } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    pool.kind[0] = ENEMIES.findIndex(e => e.id === 'scout');
    pool.count = 1; pool.id[0] = 5; pool.x[0] = 100;
    pool.y[0] = TUNING.baseLine * 0.75 - 1;
    enemies.draw(pool, 1, 0, 0.016, 0);
    expect(seen['warn']).toHaveLength(0);
    pool.y[0] += 1;
    enemies.draw(pool, 1, 1, 0.016, 0);
    const marker = seen['warn']!.slice();
    expect(marker).toHaveLength(2);
    wipe(); enemies.draw(pool, 1, 2, 0.016, 1);
    expect(seen['warn']).toEqual(marker);
  });

  it('draws a new enemy where it is, and a known one between its last two ticks', () => {
    const { layers, seen, wipe } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    pool.kind.fill(ENEMIES.findIndex((e) => e.id === 'scout'));
    pool.count = 1; pool.id[0] = 5; pool.x[0] = 100; pool.y[0] = 50; pool.prevX[0] = 90; pool.prevY[0] = 50;
    enemies.draw(pool, 0.5, 0, 0.016, 1);
    expect(seen['bodies']![0]).toMatchObject({ x: 100, y: 50 });
    wipe();
    enemies.draw(pool, 0.5, 0, 0.016, 1);
    expect(seen['bodies']![0]).toMatchObject({ x: 95, y: 50 });
  });

  it('keeps a trail with its missile when the slots are swapped', () => {
    const { layers, seen, wipe } = board(), shots = new Shots(atlas, layers), pool = shotPool(), launched = vi.fn();
    pool.count = 2; pool.id[0] = 11; pool.id[1] = 12; pool.x[0] = 100; pool.x[1] = 400; pool.y[0] = pool.y[1] = 700;
    const fly = () => { for (let i = 0; i < pool.count; i++) { pool.prevX[i] = pool.x[i]!; pool.prevY[i] = pool.y[i]!; pool.y[i]! -= 12; } wipe(); shots.draw(pool, 1, 0.016, launched); };
    for (let i = 0; i < 6; i++) fly();
    // Missile 11 lands. Missile 12 moves into its slot.
    pool.count = 1; pool.id[0] = 12; pool.x[0] = pool.x[1]!; pool.y[0] = pool.y[1]!;
    fly();
    const trail = seen['trails']!.filter((q) => q.pic === 'soft');
    // The old trail glows on where it was, and no piece crosses from one missile to the other.
    expect(trail.every((q) => Math.abs(q.x - 100) < 10 || Math.abs(q.x - 400) < 10)).toBe(true);
    expect(trail.some((q) => Math.abs(q.x - 100) < 10)).toBe(true);
    for (let i = 0; i < 20; i++) fly();
    expect(seen['trails']!.some((q) => Math.abs(q.x - 100) < 10)).toBe(false);
    expect(launched).toHaveBeenCalledTimes(2);
    expect(shots.tracked).toBe(1);
  });
});

describe('a helper beside Rusty', () => {
  it('previews full and mixed sets and gives the partner the first unused weapon', () => {
    const outfit = previewOutfit(new URLSearchParams('items=r3&partner=rook:2'));
    expect(Object.values(outfit.items)).toEqual(Array(6).fill({ set: 'rook', tier: 3 }));
    expect(outfit.partner).toEqual({ set: 'rook', rank: 2 });
    const loadout = [previewMain(outfit)];
    expect(previewLoadout(outfit, loadout)).toEqual([{ weapon: 'seeker-missiles', rank: 1 }, { weapon: 'arc-coil', rank: 1 }]);
    expect(loadout).toEqual(['siege-rocket', 'seeker-missiles', 'arc-coil']);
    const mixed = previewOutfit(new URLSearchParams('items=j7i3000b1&partner=nix:6'));
    expect(mixed.items.glove).toEqual({ set: 'bram', tier: 1 });
    expect(mixed.items.core).toBeNull();
    expect(mixed.weapons).toEqual(['cryo-beam', 'gravity-charge']);
    expect(mixed.partner).toBeNull();
  });

  it('hovers over the wall guns, clear of Rusty and his gun', () => {
    for (const pad of TURRET.pads) expect(PERCH.y).toBeLessThan(pad.y - 40);
    expect(STAND.x - PERCH.x).toBeGreaterThan(80);
    expect(PERCH.height).toBeLessThan(STAND.height * STAND.scale * 0.65);
  });

  it('moves only the partner volley, then rejoins the simulation even after the gun turns', () => {
    const { layers, seen, wipe } = board(), shots = new Shots(atlas, layers), launched = vi.fn();
    const pool = { ...shotPool(), source: new Uint16Array([0, 2, 32768]) };
    pool.count = 3;
    pool.id.set([9, 10, 11]);
    pool.x.set([302, 239, 132]); pool.y.set([815, 810, 883]);
    const muzzle = { x: 194, y: 834 };
    const draw = () => {
      wipe();
      shots.draw(pool, 1, 0.025, launched, TUNING.gun, 2, muzzle, 'seeker-missiles');
      return seen['shots']!.map(s => s.x);
    };
    expect(draw()).toEqual([302, 194, 132]);
    expect(launched).toHaveBeenNthCalledWith(2, 194, 834, 0, true);
    muzzle.x = 390;
    expect(draw()[1]).toBeGreaterThan(194);
    expect(draw()[1]).toBeLessThan(239);
    draw();
    expect(draw()).toEqual([302, 239, 132]);
    expect(pool.x[1]).toBe(239);
    expect(pool.y[1]).toBe(810);
    expect(launched).toHaveBeenCalledTimes(3);
  });

  it('draws concurrent beams from separate barrels without sharing heat', () => {
    const { layers, seen, wipe } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    const effects = new Effects(atlas, layers.fx, layers.ground);
    pool.count = 1; pool.id[0] = 4; pool.x[0] = 220; pool.y[0] = 310;
    enemies.draw(pool, 1, 0, 0.016, 1);
    const weapons = (['lance-laser', 'cryo-beam'] as const).map(weapon => ({ weapon, targets: [4], rank: 1, cooldown: 0, ramp: 1, end: null }));
    const main = new Beams(atlas, layers, effects), partner = new Beams(atlas, layers, effects);
    wipe();
    main.draw(weapons, enemies, TUNING.gun, 0, 0.016, 1);
    expect(seen['fx']![0]).toMatchObject(TUNING.gun);
    wipe();
    partner.draw(weapons, enemies, { x: 191, y: 830 }, 0, 0.016, 1, true);
    expect(seen['fx']![0]).toMatchObject({ x: 191, y: 830 });
    expect(main.heat).toBeGreaterThan(partner.heat);
    expect(partner.heat).toBeGreaterThan(0);
  });
});

describe('shots from the wall', () => {
  it('leave from their own gun, while the robot\'s slugs start at its muzzle', () => {
    const { layers, seen } = board(), shots = new Shots(atlas, layers), pool = shotPool(), { gun } = TUNING, pad = TURRET.pads[2]!;
    pool.kind.fill(SLUG); pool.count = 2; pool.id[0] = 1; pool.id[1] = 2;
    pool.x[0] = pool.prevX[0] = gun.x; pool.y[0] = pool.prevY[0] = gun.y - 5;
    pool.x[1] = pool.prevX[1] = pad.x; pool.y[1] = pool.prevY[1] = pad.y - 5;
    shots.draw(pool, 1, 0.016, vi.fn(), { x: gun.x + 30, y: gun.y });
    const [own, wall] = seen['shots']!;
    expect(own!.x).toBeGreaterThan(gun.x + 25);
    expect(wall!.x).toBe(pad.x);
  });
});

describe('damage numbers', () => {
  const live = (n: DamageNumbers) => n.slots.filter((s) => s.live);

  it('adds up hits on one enemy for a moment, then starts a new number', () => {
    const n = new DamageNumbers(atlas, board().layers.marks);
    n.hit(1, 0, 0, 5, false, false, 1); n.hit(1, 0, 0, 6, true, false, 1); n.hit(2, 0, 0, 1, false, false, 1);
    expect(live(n).map((s) => s.amount)).toEqual([11, 1]);
    expect(live(n)[0]!.focused).toBe(true);
    n.draw(0.2);
    n.hit(1, 0, 0, 7, false, false, 1);
    expect(live(n).map((s) => s.amount)).toEqual([11, 1, 7]);
  });

  it('omits an entire damage total behind a machine and keeps the next clear total', () => {
    const { layers, seen, wipe } = board(), foes = new Enemies(atlas, layers), pool = enemyPool();
    pool.count = 1; pool.id[0] = 7; pool.x[0] = 225; pool.y[0] = 281;
    foes.draw(pool, 1, 1, 0, 1);
    const n = new DamageNumbers(atlas, layers.bodies, (x, y, w, h) => foes.coversLabel(x, y, w, h));
    wipe();
    n.hit(1, 225, 300, 9999, true, false, 4);
    n.hit(2, 400, 300, 5555, true, false, 4);
    n.draw(0, 4, true);
    expect(seen['bodies']!.map(q => q.pic)).toEqual(['n5', 'n5', 'n5', 'n5']);
  });

  it('reserves overlapping space for the biggest hit and skips chip damage when busy', () => {
    const { layers, seen } = board(), n = new DamageNumbers(atlas, layers.marks);
    for (let i = 0; i < 6; i++) n.hit(i, i * 60, 100, i === 3 ? 800 : 1, false, false, 1);
    n.hit(8, 180, 100, 9999, true, false, 1);
    n.hit(9, 180, 100, 8888, true, false, 1);
    n.draw(0.016);
    expect(seen['marks']!.map(q => q.pic)).toEqual(['n9', 'n9', 'n9', 'n9']);
  });

  it('rechecks label bounds when a merge grows and when the pace changes', () => {
    const { layers, seen, wipe } = board(), n = new DamageNumbers(atlas, layers.marks);
    for (let i = 0; i < 6; i++) n.hit(i, 50 + i * 13, 100, 8, false, false, 1);
    n.draw(0, 4);
    expect(seen['marks']).toHaveLength(4);
    wipe();
    n.hit(0, 50, 100, 24, true, false, 1);
    n.draw(0);
    expect(seen['marks']!.map(q => q.pic)).toEqual(['n2', 'n3', 'n8', 'n8', 'n8', 'n8']);
  });

  it('never shows more than the cap, and fewer at x4', () => {
    const n = new DamageNumbers(atlas, board().layers.marks);
    for (let i = 0; i < 300; i++) n.hit(i, 0, 0, 5, false, false, 4);
    expect(live(n).length).toBe(numberCap(4));
    expect(numberCap(4)).toBeLessThan(numberCap(1));
    n.draw(1);
    expect(live(n).length).toBe(0);
  });
});

describe('effects', () => {
  it('shrinks and dims new rings across frames and recovers when the field clears', () => {
    const { layers } = board(), sprite = vi.spyOn(layers.fx, 'sprite');
    const effects = new Effects(atlas, layers.fx, layers.ground);
    const ring = () => effects.pop(atlas.ring, 0, 0, 1, 1, 0.4, 0xffffff, 1);
    effects.beginFrame(1);
    for (let i = 0; i < 12; i++) ring();
    effects.draw(0.01);
    const first = sprite.mock.calls[0]!, last = sprite.mock.calls[11]!;
    expect(last[3]).toBeLessThan(first[3]); expect(last[7]).toBeLessThan(first[7]);
    effects.beginFrame(1);
    const strength = effects.strength;
    expect(strength).toBeLessThan(1);
    effects.beginFrame(1, 4);
    expect(effects.strength).toBeLessThan(strength);
    effects.draw(1); effects.beginFrame(1);
    expect(effects.strength).toBe(1);
  });

  it('stay within their fixed pools however much explodes', () => {
    const { layers, seen } = board(), effects = new Effects(atlas, layers.fx, layers.bodies);
    effects.beginFrame(1);
    for (let i = 0; i < 500; i++) { effects.death(100, 100, 40, true, atlas.hulk0, 1, 0, 1); effects.splash(1, 1, 50, 1); effects.hit(1, 1, 1, true); }
    effects.draw(0.016);
    expect(seen['fx']!.length + seen['bodies']!.length).toBeLessThanOrEqual(SPARKS + CHUNKS + POPS);
  });
});

describe('falling missiles', () => {
  const fall = (enemies: Enemies, pool: EnemyPool, frame: number) => {
    for (let i = 0; i < pool.count; i++) { pool.prevX[i] = pool.x[i]!; pool.prevY[i] = pool.y[i]!; pool.x[i]! += 2; pool.y[i] = pool.y[i]! > 840 ? 45 : pool.y[i]! + 6; }
    enemies.draw(pool, 1, frame / 60, 1 / 60, 1);
  };

  it('mark the place where they will land, on their own path, only near the end', () => {
    const { layers, seen, wipe } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    pool.count = 1; pool.id[0] = 3; pool.x[0] = 100; pool.y[0] = 200;
    fall(enemies, pool, 1); fall(enemies, pool, 2);
    expect(seen['foes']!.filter((q) => q.pic === 'ring')).toHaveLength(0);
    pool.x[0] = 100; pool.y[0] = 700;
    fall(enemies, pool, 3); wipe(); fall(enemies, pool, 4);
    expect(seen['foes']!.find((q) => q.pic === 'ring')!.x).toBeCloseTo(100 + (TUNING.baseLine - 700) / 3, 0);
  });

  it('never have more smoke than the budget', () => {
    const { layers, seen, wipe } = board(), enemies = new Enemies(atlas, layers), pool = enemyPool();
    pool.count = 8;
    for (let i = 0; i < 8; i++) { pool.id[i] = i + 1; pool.x[i] = 60 * i; pool.y[i] = 50 + 90 * i; }
    for (let i = 0; i < 900; i++) { wipe(); fall(enemies, pool, i); }
    expect(seen['ground']!.length).toBeGreaterThan(50);
    expect(seen['ground']!.length).toBeLessThanOrEqual(PUFFS);
  });

  it('leave a limited number of scars, and hits close together share one', () => {
    const scars = new Scars(atlas, board().layers);
    scars.hit(100, 1); scars.hit(110, 1);
    expect(scars.places).toHaveLength(1);
    for (let i = 0; i < 40; i++) scars.hit((i * 97) % 540, 0.5);
    expect(scars.places.length).toBeLessThanOrEqual(SCARS);
    scars.clear();
    expect(scars.places).toHaveLength(0);
  });
});

describe('the aim line', () => {
  it('runs from the gun through the aim point', () => {
    const { layers, seen } = board(), { gun } = TUNING, at = { x: gun.x + Math.sin(0.5) * 500, y: gun.y - Math.cos(0.5) * 500 };
    new Aim(atlas, layers).draw({ ...at, auto: false, handUntil: 0 }, gun, false, true, false, 0, 0.016);
    const dashes = [...seen['under']!, ...seen['light'] ?? []].filter((q) => q.pic === 'solid' && q.y < gun.y - 60);
    expect(angleTo(at.x, at.y)).toBeCloseTo(0.5, 2);
    expect(dashes.length).toBeGreaterThan(5);
    for (const d of dashes) expect(Math.abs((d.x - gun.x) / (gun.y - d.y) - Math.tan(0.5))).toBeLessThan(0.05);
  });
});

describe('robot motion', () => {
  const bases = ['walk', 'roll', 'sway', 'crawl', 'float', 'stand'] as const;
  const idle = { gun: 0, rack: 0, spin: 0, skill: 0 };
  const fired = { ...idle, gun: 2.6, rack: 1.6 };
  const still: Motion = { base: 'stand', wings: 'still', weight: 1 };
  const neutral = { x: 0, y: 0, turn: 0, sx: 1, sy: 1 };

  it('keeps stand and still at rest even when firing and defaults to both', () => {
    const pose = robotPose(undefined, 2, 1, fired, 0, 0);
    expect(pose).toEqual(robotPose(still, 2, 1, fired, 0, 0));
    expect(pose.legs).toEqual(neutral);
    expect(pose.wings).toEqual(neutral);
  });

  it('moves every active base and keeps the hip within five units of the torso', () => {
    for (const base of bases) {
      const profile = { ...still, base };
      if (base !== 'stand') expect(robotPose(profile, 1, 1, fired, 0, 0).legs, base).not.toEqual(neutral);
      let gap = 0;
      for (let i = 0; i < 360; i++) {
        const { bodyX, bodyY, legs } = robotPose(profile, i / 60, Math.sin(i) * 1.5, fired, 0, i / 360);
        gap = Math.max(gap, Math.hypot(legs.x - bodyX, legs.y - bodyY));
      }
      expect(gap, base).toBeLessThanOrEqual(5);
    }
  });

  it('cycles each active wing, beats harder, fans out and folds on defeat', () => {
    for (const wings of ['beat', 'flicker', 'spin', 'fan'] as const) {
      const profile = { ...still, wings };
      expect(robotPose(profile, 1, 0, idle, 0, 0).wings).not.toEqual(robotPose(profile, 0, 0, idle, 0, 0).wings);
      const lost = robotPose(profile, 1, 0, idle, 0, 1);
      expect(lost.wings.sx).toBeLessThan(0.7);
      expect(lost.legs.y).toBeGreaterThan(0);
    }
    const beat = { ...still, wings: 'beat' } as const, fan = { ...still, wings: 'fan' } as const;
    expect(robotPose(beat, 0.1, 0, fired, 0, 0).wings.sx).toBeGreaterThan(robotPose(beat, 0.1, 0, idle, 0, 0).wings.sx);
    expect(robotPose(fan, 0, 0, { ...idle, skill: 1 }, 0, 0).wings.sx).toBeGreaterThan(1);
    expect(robotPose(fan, 0, 0, idle, 1, 0).wings.sx).toBeGreaterThan(1);
  });

  it('breathes slower, kicks and hops less and lands harder with weight', () => {
    const at = (weight: number, t: number) => robotPose({ ...still, weight }, t, 0, fired, 1, 0);
    const heavy = at(2, 0.2), light = at(0.5, 0.2);
    expect(heavy.breath).toBeLessThan(light.breath);
    expect(heavy.recoil).toBeLessThan(light.recoil);
    expect(heavy.hop).toBeLessThan(light.hop);
    expect(at(2, 0).squash).toBeGreaterThan(at(0.5, 0).squash);
  });

  it('keeps the original muzzle path and padded wing size through repeated turns', async () => {
    class ImageStub {
      originX = 0; originY = 0; scaleX = 1; scaleY = 1; rotation = 0;
      constructor(public x = 0, public y = 0) {}
      setPosition(x: number, y: number) { this.x = x; this.y = y; return this; }
      setOrigin(x: number, y: number) { this.originX = x; this.originY = y; return this; }
      setScale(x: number, y: number) { this.scaleX = x; this.scaleY = y; return this; }
      setDisplaySize(x: number, y: number) { return this.setScale(x / 127, y / 145); }
      setDepth() { return this; }
      setAlpha() { return this; }
      setBlendMode() { return this; }
      texture = '';
      setTexture(key: string) { this.texture = key; return this; }
      add() {}
    }
    const images: ImageStub[] = [];
    const scene = { textures: { exists: () => true }, add: {
      container: () => new ImageStub(),
      image: (x: number, y: number) => { const image = new ImageStub(x, y); images.push(image); return image; },
    } } as unknown as Parameters<typeof Robot.load>[0];
    const rig = async (motion?: Motion) => {
      images.length = 0;
      const art: CharacterArt = {
        id: 'test', name: 'Test', author: 'codex', idea: '', sockets: { muzzle: { x: 173, y: 22 }, racks: [{ x: 30, y: 12 }] },
        parts: [{ name: 'prop', pivot: { x: 152, y: 170 }, svg: '', z: 5 }],
        ...(motion && { motion, parts: [
          { name: 'wings', pivot: { x: 92, y: 108 }, bleed: 45, svg: '', z: -1 },
          { name: 'legs', pivot: { x: 100, y: 155 }, svg: '', z: 1 },
          { name: 'prop', pivot: { x: 152, y: 170 }, svg: '', z: 5 },
        ] }),
      };
      const robot = await Robot.load(scene, art, 'test', 1);
      return { robot, wing: images[0]! };
    };
    const plain = await rig(), { robot, wing } = await rig({ ...still, base: 'float', wings: 'spin' });
    for (const aim of [-1, 0, 1]) {
      for (const r of [plain.robot, robot]) { r.shoot(); r.draw(aim + 2, 0.02, aim, 0, 'combat'); }
      expect(robot.muzzle).toEqual(plain.robot.muzzle);
    }
    expect(wing.rotation).toBeGreaterThan(3 * 0.55);
    expect(wing.originX).toBeCloseTo(137 / 290);
    expect(wing.originY).toBeCloseTo(153 / 330);
    expect(wing.scaleX * 127).toBeCloseTo(290 * STAND.height / 240);
    expect(wing.scaleY * 145).toBeCloseTo(330 * STAND.height / 240);

    // The helper shares the drawing code, but hovers and aims on its own.
    const helper = await Helper.load(scene, getHelperArt('hive', 1), 'helper', 1);
    const aim = helper.angleTo(TUNING.gun.x, 150);
    expect(aim).toBeGreaterThan(0);
    helper.draw(0, 0, 0, 0, 'combat');
    const idle = { ...helper.muzzle };
    expect(idle.x).toBeLessThan(STAND.x - 60);
    helper.shoot();
    helper.draw(0, 0, 0, 0, 'combat');
    expect(helper.muzzle.y).toBeGreaterThan(idle.y);
    helper.draw(0, 0.02, aim, 0, 'combat');
    expect(helper.muzzle.x).toBeGreaterThan(idle.x);
    // Tilted and out of place, its gun still points at the target.
    helper.draw(0.7, 0, helper.turn, 0, 'combat');
    const line = helper.angleTo(300, 200);
    helper.draw(0.7, 0, line, 0, 'combat');
    expect(Math.atan2(300 - helper.muzzle.x, helper.muzzle.y - 200)).toBeCloseTo(line, 2);
    // Without motion it holds still.
    const at = (time: number) => { helper.draw(time, 0, 0, 0, 'combat', 0, true); return { ...helper.muzzle }; };
    expect(at(1)).toEqual(at(2.3));
    // Its face follows the fight.
    const face = (phase: 'combat' | 'won' | 'lost', time = 1, calm = false) => {
      helper.draw(time, 1, 0, 0, phase, 0, calm);
      return images.map(i => i.texture).find(t => t.endsWith(':head'));
    };
    expect(face('won')).toBe('helper:happy:head');
    expect(face('lost')).toBe('helper:worried:head');
    helper.clear();
    expect(face('combat')).toBe('helper:calm:head');
    expect(face('combat', 3.75)).toBe('helper:blink:head');
    expect(face('combat', 3.75, true)).toBe('helper:calm:head');
    helper.worried = true;
    expect(face('combat')).toBe('helper:worried:head');
  });
});
