import type Phaser from 'phaser';
import { POSES, posture, type Move, type Piece } from '../../art/pixel/pose';
import { gripOf } from '../../art/pixel/looks';
import { STAND } from './robot';
import { PixelRusty } from './pixelRusty';
import { describe, expect, it, vi } from 'vitest';
import { SPRITES } from '../../art/pixel/manifest';
import type { PixelSprite } from '../../art/pixel/types';
import { ENEMIES, FOES } from '../../data/enemies';
import { enemyPool } from '../../sim/core/pools';
import type { Atlas } from './atlas';
import { Enemies } from './enemies';
import type { Layers, Painter, Pic } from './paint';
import { BEAT, type BossMood, bossPicture, fallerOf, looksOf, machineOf, machinePicture, paintPixelBoss, slanted, ticked } from './pixelFoes';
import { grid, setSheet, snap } from './pixels';
import { type Pose, Rig } from './rig';

const atlas = new Proxy({}, { get: (_, name) => ({ name, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, w: 10, h: 10 }) }) as Atlas;
const mood: BossMood = { t: 0, heavy: false, second: false, warned: false, waits: false, strikes: false, stun: 0, still: false };
/** How often a picture changes in ten seconds, seen 60 times a second. */
function changes(show: (t: number) => unknown): number {
  let n = 0;
  for (let i = 1; i <= 600; i++) if (show(i / 60) !== show((i - 1) / 60)) n++;
  return n;
}
/** A second picture, as if it had been drawn: wider than the first, but standing on the same point. */
function draw(name: string, plus: string): void {
  const s = SPRITES[name]!, [x, y, w, h] = s.box as [number, number, number, number], [px, py] = s.pivot as [number, number];
  (SPRITES as Record<string, PixelSprite>)[plus] = { sheet: 'second', box: [x, y, w + 7, h + 3], pivot: [px + 5, py + 2] };
  setSheet(s.sheet, 1024, 1024); setSheet('second', 1024, 1024);
}

describe('the picture of a boss', () => {
  it('changes two to five times a second: slowly when heavy, faster when hurt or about to strike', () => {
    const often = (more: Partial<BossMood>) => changes((t) => bossPicture({ ...mood, ...more, t })) / 10;
    expect(often({ heavy: true })).toBeCloseTo(2, 0); expect(often({})).toBeCloseTo(4, 0);
    for (const heavy of [true, false]) {
      expect(often({ heavy, second: true })).toBeGreaterThan(often({ heavy }));
      expect(often({ heavy, warned: true })).toBeGreaterThan(often({ heavy }));
      for (const second of [true, false]) for (const warned of [true, false]) {
        const n = often({ heavy, second, warned });
        expect(n).toBeGreaterThanOrEqual(1.9); expect(n).toBeLessThanOrEqual(5);
      }
    }
  });
  it('holds still for a mark that waits, a stun and reduced motion, and the strike goes before all', () => {
    for (const more of [{ waits: true }, { stun: 1 }, { still: true }]) {
      expect(changes((t) => bossPicture({ ...mood, ...more, t }))).toBe(0);
      expect(bossPicture({ ...mood, ...more, t: 0.3 })).toBe('stand');
      expect(bossPicture({ ...mood, ...more, strikes: true })).toBe('strike');
    }
  });

  const id = 'belt-hydra', layers = Object.fromEntries(['ground', 'under', 'bodies', 'foeLight'].map((n) => [n, { sprite: vi.fn<Painter['sprite']>(), line: vi.fn(), quad: vi.fn() }]));
  const rig = new Rig(atlas, layers as unknown as Layers), rest = { t: 0, turn: 1, health: 1, wind: 0, strike: 0, stun: 0, second: 0, sunk: 0, lean: 0, heavy: false, beat: 0 } as Pose;
  rig.x = 270; rig.y = 210;
  setSheet(SPRITES[`boss/${id}`]!.sheet, 1024, 1024);
  type Row = readonly [pic: Pic, x: number, y: number, sx: number, sy: number, turn: number];
  const rows = (more: Partial<Pose>, calm = false, picture: 'stand' | 'move' = 'stand') => { const on = layers['bodies']!.sprite; on.mockClear(); paintPixelBoss(id, rig, { ...rest, ...more }, calm, picture); return on.mock.calls.filter(([p]) => p.sheet) as unknown as Row[]; };
  /** Where the middle rows lie, and the left edge of everything, in sprite pixels. */
  const left = ([pic, x]: Row) => x / grid.unit - pic.w / 2, top = ([pic, , y]: Row) => y / grid.unit - pic.h / 2;

  it('moves only by whole pixels, twelve times a second at most, and is never turned or stretched', () => {
    let last = '', steps = 0;
    const heads = new Set<number>(), tails = new Set<number>();
    for (let i = 0; i < 600; i++) {
      const all = rows({ beat: i / 60 }), base = left(all.at(0)!), now = all.map((r) => `${left(r).toFixed(2)},${top(r).toFixed(2)}`).join(' ');
      for (const r of all) { expect(r[5]).toBe(0); expect(r[3]).toBe(grid.unit); expect(r[4]).toBe(grid.unit); expect(Math.abs((left(r) - base) - Math.round(left(r) - base))).toBeLessThan(1e-6); }
      if (now !== last) steps++;
      last = now; heads.add(Math.round(left(all.at(-1)!) * 2)); tails.add(Math.round(left(all[0]!) * 2));
    }
    expect(steps).toBeLessThanOrEqual(10 * BEAT + 1); expect(steps).toBeGreaterThan(20);
    // The head sways three pixels to each side, what hangs down two.
    expect(heads.size).toBe(7); expect(tails.size).toBe(5);
  });
  it('stands on the same point in both pictures, and quite still with reduced motion', () => {
    for (const small of [false, true]) {
      const tag = small ? '@small' : '';
      draw(`boss/${id}${tag}`, `boss/${id}+${tag}`);
      rig.scale = small ? 0.6 : 1;
      for (const turn of [1, -1]) {
        const one = rows({ turn }, true)[0]!, two = rows({ turn }, true, 'move')[0]!;
        expect(two[0].sheet).toBe('px-second'); expect(one[0].sheet).not.toBe('px-second');
        // Five more pixels before the point where it stands, two after it.
        expect(left(one) - left(two)).toBeCloseTo(turn > 0 ? 5 : 2);
      }
    }
    rig.scale = 1;
    expect(rows({ beat: 0.4 }, true).map((r) => r.slice(1, 3))).toEqual(rows({ beat: 1.7 }, true).map((r) => r.slice(1, 3)));
  });
});

describe('the picture of a small machine', () => {
  it('changes about six times a second, each from a moment of its own', () => {
    for (const id of [1, 2, 3]) expect(changes((t) => machinePicture(t, id, false))).toBeCloseTo(60, -1);
    expect(changes((t) => machinePicture(t, 1, true))).toBe(0);
    for (const t of [0, 0.37, 2]) {
      const up = Array.from({ length: 200 }, (_, id) => machinePicture(t, id + 1, false) as number).reduce((a, b) => a + b, 0);
      expect(up).toBeGreaterThan(70); expect(up).toBeLessThan(130);
    }
    // Not all of them change in the same frame.
    const at = new Set(Array.from({ length: 40 }, (_, id) => { let i = 1; while (machinePicture(i / 60, id, false) === machinePicture(0, id, false)) i++; return i; }));
    expect(at.size).toBeGreaterThan(5);
    expect(ticked(3 / BEAT)).toBeCloseTo(3 / BEAT); expect(ticked(3.9 / BEAT)).toBeCloseTo(3 / BEAT);
  });

  it('shows both in a battle, on the same point, and only the first when frozen or with reduced motion', () => {
    draw('machine/bomber', 'machine/bomber+');
    const bodies = { sprite: vi.fn<Painter['sprite']>(), line() {}, quad() {} }, other = { sprite() {}, line() {}, quad() {} };
    const enemies = new Enemies(atlas, new Proxy({}, { get: (_, name) => name === 'bodies' ? bodies : other }) as Layers), pool = enemyPool();
    pool.count = 1; pool.id[0] = 7; pool.kind[0] = ENEMIES.findIndex((e) => e.id === 'bomber'); pool.x[0] = pool.prevX[0] = 200; pool.y[0] = pool.prevY[0] = 400; pool.hp[0] = pool.maxHp[0] = 9; pool.slow[0] = 1;
    let time = 0;
    const seen = (calm: boolean) => { const all = new Map<string, Pic>(), at: number[] = []; for (let i = 0; i < 60; i++) { bodies.sprite.mockClear(); enemies.draw(pool, 1, time += 1 / 60, 1 / 60, 0.3, 0, calm); const [pic, x] = bodies.sprite.mock.calls[0]!; all.set(pic.sheet!, pic); at.push(pic.sheet === 'px-second' ? x - (pic.w / 2 - 5) * grid.unit : x - (pic.w / 2) * grid.unit); } return { all, at }; };
    const both = seen(false);
    expect([...both.all.keys()].sort()).toEqual(['px-battle', 'px-second']);
    expect(Math.max(...both.at) - Math.min(...both.at)).toBeLessThan(1e-6);
    // The same objects again and again.
    const again = seen(false);
    for (const [sheet, pic] of both.all) expect(again.all.get(sheet)).toBe(pic);
    expect([...seen(true).all.keys()]).toEqual(['px-battle']);
    pool.slow[0] = 0;
    expect([...seen(false).all.keys()]).toEqual(['px-battle']);
    expect(machineOf('bomber', '', false)!.moved).not.toBeNull(); expect(machineOf('warhead', '', false)?.moved ?? null).toBeNull();
  });

  /** As if these had been drawn, each on a sheet of its own. */
  const drawn = (...names: string[]) => { for (const n of names) delete (SPRITES as Record<string, PixelSprite>)[`${n}+`]; for (const n of names) { (SPRITES as Record<string, PixelSprite>)[n] = { sheet: n, box: [0, 0, 30, 30], pivot: [15, 15] }; setSheet(n, 64, 64); } };
  const alone = (id: string) => {
    const on = () => ({ sprite: vi.fn<Painter['sprite']>(), line() {}, quad() {} }), bodies = on(), foes = on(), other = on();
    const enemies = new Enemies(atlas, new Proxy({}, { get: (_, name) => name === 'bodies' ? bodies : name === 'foes' ? foes : other }) as Layers), pool = enemyPool();
    pool.count = 1; pool.id[0] = 7; pool.kind[0] = ENEMIES.findIndex((e) => e.id === id); pool.x[0] = pool.prevX[0] = 200; pool.y[0] = pool.prevY[0] = 400; pool.hp[0] = pool.maxHp[0] = 9;
    let time = 0;
    const sheets = (layer = bodies, calm = false) => { const all = new Set<string>(); for (let i = 0; i < 40; i++) { layer.sprite.mockClear(); enemies.draw(pool, 1, time += 1 / 60, 1 / 60, 0.3, 0, calm); for (const [pic] of layer.sprite.mock.calls) if (pic.sheet) all.add(pic.sheet); } return [...all]; };
    return { enemies, pool, sheets, foes };
  };
  it('shows the state of a Shutter and never flickers, not even with reduced motion', () => {
    drawn('machine/shutter', 'machine/shutter+');
    const { pool, sheets } = alone('shutter');
    for (const calm of [false, true]) {
      pool.timer[0] = 0;
      expect(sheets(undefined, calm)).toEqual(['px-machine/shutter']);
      pool.timer[0] = FOES.shutter.open;
      expect(sheets(undefined, calm)).toEqual(['px-machine/shutter+']);
    }
  });
  it('gives a Crawler a head, an egg its shells and a fed rag picker its size, and falls back on the first picture', () => {
    drawn('machine/crawler', 'machine/crawler-head', 'machine/nest-egg', 'machine/nest-egg-mid', 'machine/ragpicker');
    for (const missing of ['machine/nest-egg-small', 'machine/ragpicker-full']) delete (SPRITES as Record<string, PixelSprite>)[missing];
    const link = alone('crawler');
    link.pool.link[0] = 3;
    expect(link.sheets()).toEqual(['px-machine/crawler']);
    link.pool.link[0] = 0;
    expect(link.sheets()).toEqual(['px-machine/crawler-head']);
    const egg = alone('nest-egg');
    expect([0, 1, 2].map((shell) => { egg.pool.timer[0] = shell; return egg.sheets()[0]; })).toEqual(['px-machine/nest-egg', 'px-machine/nest-egg-mid', 'px-machine/nest-egg']);
    const picker = alone('ragpicker');
    picker.pool.timer[0] = FOES.ragpicker.most;
    expect(picker.sheets()).toEqual(['px-machine/ragpicker']);
  });
  it('lays the drawn bubble over the machine', () => {
    drawn('machine/bubble');
    const { pool, sheets, foes } = alone('scout');
    expect(sheets(foes)).toEqual([]);
    pool.wrap[0] = 3;
    expect(sheets(foes)).toEqual(['px-machine/bubble']);
  });
  const own = ['rivet-bomb', 'torpedo', 'milk-bottle', 'corkscrew', 'finned-dart', 'twin-tube', 'sky-whistle', 'moon-shell'], id = (name: string) => ENEMIES.findIndex((e) => e.id === name);
  it('never lets more than three missiles look different in one stage, always beside the warhead, and each keeps its look', () => {
    const met = new Set<string>();
    for (let stage = 1; stage <= 50; stage++) {
      const looks = looksOf(stage), all = new Set<string>();
      for (let n = 0; n < 60; n++) for (const [foe, timer] of [['warhead', 0], ['dart', 0], ['dart', 12]] as const) {
        const look = fallerOf(foe, timer, looks, n);
        expect(fallerOf(foe, foe === 'dart' ? 3 : 0, looks, n)).toBe(look);
        all.add(look.replace('-small', '')); met.add(look.replace('-small', ''));
      }
      expect(all.size, `${stage}`).toBe(3); expect(all).toContain('warhead');
      const stones = new Set(Array.from({ length: 20 }, (_, n) => fallerOf('meteor', 0, looks, n)));
      expect(stones.size).toBeLessThanOrEqual(2);
      expect(fallerOf('dart', -1, looks, stage)).toMatch(/^meteor-small-[12]$/);
    }
    expect([...met].sort()).toEqual(['warhead', ...own].sort());
    expect([30, 35, 36, 45, 46].map((stage) => fallerOf('meteor', 0, looksOf(stage), 0))).toEqual(['meteor-big', 'meteor-big', 'ice-comet', 'ice-comet', 'star-stone']);
  });
  it('shows these pictures, a stone in both of its own, and what there was before while one is missing', () => {
    const none = [...own.flatMap((n) => [n, `${n}-small`]), 'meteor-big', 'iron-meteor', 'ice-comet', 'star-stone', 'meteor-small-1', 'meteor-small-2'].flatMap((n) => [n, `${n}!`, `${n}+`, `${n}!+`, ...[15, 30, 45].map((t) => `${n}#${t}`)].map((t) => `machine/${t}`));
    for (const n of none) delete (SPRITES as Record<string, PixelSprite>)[n];
    const shows = (foe: string, stage: number, n: number, timer = 0) => { const a = alone(foe); a.enemies.dressFor(stage); a.pool.id[0] = n; a.pool.timer[0] = timer; return a.sheets(); };
    // Two parts of the journey, because a missing picture is remembered for its coat.
    for (const [foe, timer] of [['warhead', 0], ['dart', 0], ['dart', -1], ['meteor', 0]] as const) for (const n of [6, 7, 8]) expect(shows(foe, 20, n, timer), `${foe} ${n}`).toEqual(['px-battle']);
    drawn('machine/moon-shell', 'machine/finned-dart', 'machine/finned-dart-small', 'machine/ice-comet', 'machine/ice-comet+');
    expect([6, 7, 8].map((n) => shows('warhead', 40, n))).toEqual([['px-battle'], ['px-machine/moon-shell'], ['px-machine/finned-dart']]);
    expect(shows('dart', 40, 7)).toEqual(['px-machine/finned-dart-small']);
    expect(shows('meteor', 40, 7).sort()).toEqual(['px-machine/ice-comet', 'px-machine/ice-comet+']);
  });
  it('wraps a meteor in fire at its front and lets it lose sparks, blue ones for ice, within the same puffs', () => {
    const paint = (foe: string, stage: number, timer = 0) => {
      const under = { sprite: vi.fn<Painter['sprite']>(), line() {}, quad() {} }, foes = { sprite: vi.fn<Painter['sprite']>(), line() {}, quad() {} }, other = { sprite() {}, line() {}, quad() {} };
      const named = new Proxy({}, { get: (_, name) => ({ name, uv: { u0: 0, v0: 0, u1: 1, v1: 1 }, w: 10, h: 10 }) }) as Atlas;
      const enemies = new Enemies(named, new Proxy({}, { get: (_, name) => name === 'under' ? under : name === 'foes' ? foes : other }) as Layers), pool = enemyPool();
      enemies.dressFor(stage);
      pool.count = 1; pool.id[0] = 7; pool.kind[0] = id(foe); pool.x[0] = pool.prevX[0] = 200; pool.hp[0] = pool.maxHp[0] = 9; pool.slow[0] = 1; pool.timer[0] = timer;
      let y = 300;
      for (let i = 0; i < 120; i++) { under.sprite.mockClear(); foes.sprite.mockClear(); pool.prevY[0] = y; pool.y[0] = y += 3; enemies.draw(pool, 1, 1 + i / 60, 1 / 60, 0.3); }
      const of = (name: string, on = under) => on.sprite.mock.calls.filter(([p]) => (p as unknown as { name: string }).name === name);
      return { y, flames: of('flame'), sparks: of('spark'), marks: of('ring', foes) };
    };
    const rock = paint('meteor', 28), ice = paint('meteor', 40), missile = paint('warhead', 28), chip = paint('dart', 28, -1);
    for (const { y, flames, sparks, marks } of [rock, ice, chip]) {
      expect(flames).toHaveLength(2); expect(marks.length).toBeGreaterThan(0);
      for (const [, , fy] of flames) expect(fy).toBeGreaterThan(y);
      expect(sparks.length).toBeGreaterThan(5); expect(sparks.length).toBeLessThan(60);
      for (const [, , sy] of sparks) expect(sy).toBeLessThan(y);
    }
    for (const [, , fy] of missile.flames) expect(fy).toBeLessThan(missile.y);
    expect(missile.sparks).toHaveLength(0);
    const blue = (tint: number) => (tint & 255) > (tint >> 16);
    for (const [, , , , , , tint] of [...ice.flames, ...ice.sparks]) expect(blue(tint!)).toBe(true);
    for (const [, , , , , , tint] of [...rock.flames, ...rock.sparks, ...chip.sparks]) expect(blue(tint!)).toBe(false);
  });
  it('turns a dart that is thrown up on its head', () => {
    const dart = machineOf('dart', '', false)!, down = slanted(dart, 0.1), up = slanted(dart, Math.PI - 0.1);
    expect([up.uv.v0, up.uv.v1]).toEqual([down.uv.v1, down.uv.v0]);
  });
});

vi.mock('./quads', () => ({ QuadLayer: class {
  clear() {}
  sprite() {}
  quad() {}
} }));

async function actor(name: string, calm = false) {
  setSheet('rusty', 1024, 2048);
  setSheet('scarf', 1216, 648);
  const scene = { textures: { exists: () => true } } as unknown as Phaser.Scene;
  const rusty = (await PixelRusty.load(scene, 'rusty/' + name, atlas, 'atlas', () => calm))!;
  const drawn = rusty as unknown as { sample: Move; heldLook: PixelSprite; parts: Piece[] };
  return { rusty, drawn };
}

describe('Rusty on the screen clock', () => {
  it.each(['popgun', 'siege-rocket', 'lance-laser', 'cryo-beam', 'scorch-jet'] as const)(
    'holds a flowing brace at ×4 with %s', async weapon => {
      const { rusty, drawn } = await actor('rook');
      const beam = weapon !== 'popgun' && weapon !== 'siege-rocket';
      const w = { weapon, rank: 1, cooldown: 0, end: null, targets: [], ramp: 0 };
      const reversals: number[] = [];
      let previous = 0, direction = 0;
      const leans = new Set<number>();
      for (let i = 0; i < 360; i++) {
        w.cooldown = beam ? 0 : 24 - i * 4 % 24;
        rusty.prepare(w, 4, false);
        if (!beam && w.cooldown === 24) { rusty.main(); rusty.shoot(1.6); }
        rusty.draw(i / 60, 1 / 60, -.7, Number(beam), 'combat', true);
        expect(drawn.heldLook).toBe(SPRITES['rusty/rook!']);
        const p = posture(drawn.heldLook, drawn.sample);
        if (i >= 12) {
          expect(p.lean).toBeLessThan(0);
          leans.add(p.lean);
        }
        expect(p.hop).toBe(0);
        const delta = Math.sign(p.lean - previous);
        if (delta && direction && delta !== direction) reversals.push(i);
        if (delta) direction = delta;
        previous = p.lean;
      }
      expect(leans.size).toBeGreaterThanOrEqual(3);
      expect(reversals.length).toBeGreaterThan(4);
      for (const frame of reversals) expect(reversals.filter(i => i >= frame && i < frame + 60).length).toBeLessThanOrEqual(6);
      rusty.prepare(undefined, 4, false);
      let rebound = false;
      for (let i = 360; i < 420; i++) {
        rusty.draw(i / 60, 1 / 60, -.7, 0, 'combat', true);
        if (posture(drawn.heldLook, drawn.sample).down < 0) rebound = true;
      }
      expect(rebound).toBe(true);
      expect(drawn.heldLook).toBe(SPRITES['rusty/rook']);
      expect(drawn.sample.rapid || drawn.sample.beam).toBe(false);
    });

  it('lifts the hammer overhead, slams on the firing frame and holds the head against the ground', async () => {
    const { rusty, drawn } = await actor('bram-hammer');
    const w = { weapon: 'buzz-blade' as const, rank: 1, cooldown: 0, end: null, targets: [], ramp: 0 };
    for (let frame = -20; frame <= 15; frame++) {
      w.cooldown = frame < 0 ? -4 * frame : 240 - 4 * frame;
      rusty.prepare(w, 4, false);
      if (!frame) { rusty.main(); rusty.shoot(1.6); }
      rusty.draw((20 + frame) / 60, 1 / 60, -.7, 0, 'combat');
      if (frame === -1) expect(drawn.heldLook).toBe(SPRITES['rusty/bram-hammer^!']);
      if (frame < 0) continue;
      const strike = SPRITES['rusty/bram-hammer!']!;
      expect(drawn.heldLook).toBe(strike);
      const head = drawn.parts.find(p => p.x === strike.box[0] && p.w === strike.grip)!;
      expect(head.dy + head.h).toBe(0);
    }
  });

  it('interrupts a held pose on the release frame and uses the actual barrel on both sides', async () => {
    for (const name of ['rook', 'nix', 'bram-hammer', 'd', 'isla']) {
      const { rusty, drawn } = await actor(name);
      for (const side of [-1, 1]) {
        rusty.clear();
        rusty.prepare(undefined, 4, true);
        rusty.draw(0, 1 / 60, -.7, 0, 'combat');
        rusty.prepare(undefined, 4, false);
        rusty.main(); rusty.shoot(1.6);
        rusty.draw(1 / 60, 1 / 60, side * .7, 0, 'combat');
        const s = drawn.heldLook;
        expect(s).toBe(SPRITES['rusty/' + name + (name === 'nix' ? '^!' : '!')]);
        expect(drawn.sample.since).toBe(0);
        expect(rusty.facing * s.faces!).toBe(side);
        const x = s.box[0]! + s.muzzle![0]!, y = s.box[1]! + s.muzzle![1]!;
        const barrel = drawn.parts.find(p => p.sheet === s.sheet && x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h)!;
        // The kick and the turn towards the target move it, by no more than a hand.
        expect(Math.abs(rusty.muzzle.x - snap(STAND.x) - rusty.facing * (barrel.dx + x - barrel.x + .5) * grid.unit)).toBeLessThan(14 * grid.unit);
        expect(Math.abs(rusty.muzzle.y - snap(STAND.y) - (barrel.dy + y - barrel.y + .5) * grid.unit)).toBeLessThan(14 * grid.unit);
        const foot = SPRITES['rusty/' + name]!, trim = gripOf(foot);
        const boot = drawn.parts.find(p => p.x === foot.box[0]! + trim && p.y + p.h === foot.box[1]! + foot.box[3]!)!;
        expect(boot.dx).toBe(trim - foot.pivot[0]!);
        expect(boot.dy + boot.h).toBe(-posture(s, drawn.sample).hop || 0);
      }
    }
  });

  it('plants both feet between sides, then turns, and starts the victory clock at the win', async () => {
    const { rusty, drawn } = await actor('rook');
    rusty.draw(9, .1, -.7, 0, 'combat');
    let gathered = false;
    for (let i = 1; i < 30 && rusty.facing > 0; i++) {
      rusty.draw(9 + i / 60, 1 / 60, .7, 0, 'combat');
      if (rusty.facing > 0 && drawn.sample.turning) { gathered = true; expect(posture(drawn.heldLook, drawn.sample)).toMatchObject({ lean: 0, hip: 0, down: 3 }); }
    }
    expect(gathered).toBe(true);
    expect(rusty.facing).toBe(-1);
    rusty.draw(9.2, 0, .7, 0, 'draft');
    expect(posture(drawn.heldLook, drawn.sample).down).toBeLessThan(0);
    rusty.draw(99, .01, .7, 0, 'won');
    expect(posture(drawn.heldLook, drawn.sample).hop).toBeGreaterThan(0);
    for (let i = 1; i <= 60; i++) {
      rusty.draw(99 + i / POSES, 1 / POSES, .7, 0, 'won');
      if (i > 18) expect(posture(drawn.heldLook, drawn.sample).hop).toBe(0);
    }
  });

  it('keeps every cut and the muzzle still in calm combat', async () => {
    const { rusty, drawn } = await actor('rook', true);
    rusty.clear();
    rusty.draw(0, 0, -.7, 0, 'combat');
    const still = JSON.stringify([drawn.parts, rusty.muzzle]);
    for (let i = 1; i < 100; i++) {
      if (i % 6 === 0) { rusty.main(); rusty.shoot(); }
      if (i === 27) rusty.skill();
      if (i === 45) rusty.flinch(1);
      rusty.draw(i / 60, 1 / 60, -.7, Number(i > 50), 'combat', true);
      expect(JSON.stringify([drawn.parts, rusty.muzzle])).toBe(still);
    }
  });
});
