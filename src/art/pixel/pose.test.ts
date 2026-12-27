import { describe, expect, it } from 'vitest';
import { trimOf } from './scarf';
import { SPRITES } from './manifest';
import { gripWidth, mouth, pieces, posture, POSES, REST, trail, type Action, type Move } from './pose';

const rook = SPRITES['rusty/rook']!, looks = Object.entries(SPRITES).filter(([name]) => name.startsWith('rusty/'));
const now = (change: Partial<Move>): Move => ({ ...REST, calm: false, ...change });
const at = (move: Move) => ({ ...posture(rook, move) });
/** Include both barrel directions, landing and recovery. */
const all = Array.from({ length: 40 }, (_, i) => i / POSES).flatMap((time) => [{ time }, { time, since: time, force: 1.6 }, { time, since: 0, rapid: true }, { time, beam: true },
  { time, ready: true }, { time, alert: true }, { time, up: true, since: time, force: 2 }, { time, up: true, beam: true }, { time, up: true, rapid: true, since: 0 }, { time, leap: time, since: time, force: 2.8 }, { time, hurt: Math.exp(-7 * time) }, { time, cheer: 1 }, { time, slump: Math.min(1, time) }].map(now));

describe('how Rusty moves', () => {
  it('stands in at least four clear poses, each held for a moment', () => {
    const poses = Array.from({ length: 36 }, (_, i) => { const p = at(now({ time: i / POSES })); return `${p.lean} ${p.down} ${p.head}`; });
    expect(new Set(poses).size).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < 36; i += 3) expect(new Set(poses.slice(i, i + 3)).size).toBe(1);
  });

  it('changes at most twelve times a second, apart from the start of a shot', () => {
    const step = 1 / POSES;
    for (const kind of [{}, { cheer: 1 }, { beam: true }, { ready: true }]) for (let i = 0; i < 40; i++) expect(at(now({ ...kind, time: i * step + 0.001 }))).toEqual(at(now({ ...kind, time: (i + 1) * step - 0.001 })));
  });

  it('moves the entire upper body together, with closed legs and planted boots in every drawing', () => {
    for (const [name, s] of looks) {
      const size = name.endsWith('@menu') ? 2 : 1;
      const [x, y, w, h] = s.box as [number, number, number, number], held = gripWidth(s);
      const trim = trimOf(s), left = Math.max(0, trim);
      for (const move of all) {
        const parts = pieces(s, move, size), pose = posture(s, move, size);
        // Check every frame, but only build a detailed assertion when something fails.
        const body = parts.filter(p => p.sheet === s.sheet && p.x >= x && p.x < x + w && p.y >= y && p.y < y + h);
        const top = body.filter(p => p.y < y + s.belt!);
        const boots = body.find(p => p.x === x + held && p.y + p.h === y + h);
        const whole = parts.every(p => [p.x, p.y, p.w, p.h, p.dx, p.dy].every(Number.isInteger));
        const solid = top.length === 1 && top[0]!.y === y && top[0]!.x === x + left && top[0]!.w === w - Math.abs(trim) && top[0]!.h >= s.belt! &&
          top[0]!.dx === pose.lean - s.pivot[0]! + left && top[0]!.dy === pose.down - pose.hop - s.pivot[1]!;
        const planted = boots && boots.h >= 9 * size && boots.dx === held - s.pivot[0]! &&
          boots.dy + boots.h === h - s.pivot[1]! - pose.hop;
        const leg = body.filter(p => p === top[0] || p.x + p.w === x + w).sort((a, b) => a.dy - b.dy);
        const weapon = !held || body.some(p => p.x === x && p.w === held && p.dx === top[0]!.dx && p.dy === top[0]!.dy + top[0]!.h);
        const closed = weapon && leg.every((p, i) => !i || leg[i - 1]!.dy + leg[i - 1]!.h === p.dy);
        if (!whole || !solid || !planted || !closed) throw new Error(JSON.stringify({ name, move, whole, solid, planted, closed, body }));
      }
    }
  });

  it('locates every muzzle on the actual moving piece, including low weapons and firing poses', () => {
    for (const [name, s] of looks) {
      if (name.endsWith('@menu')) continue;
      const [bx, by, w, h] = s.box as [number, number, number, number];
      const x = bx + Math.max(0, Math.min(w - 1, s.muzzle![0]!)), y = by + Math.max(0, Math.min(h - 1, s.muzzle![1]!));
      for (const move of all) {
        const m = mouth(s, move);
        const p = pieces(s, move).find(q => q.sheet === s.sheet && q.x <= x && q.x + q.w > x && q.y <= y && q.y + q.h > y);
        if (!p || m.x !== p.dx + x - p.x + 0.5 || m.y !== p.dy + y - p.y + 0.5) throw new Error(JSON.stringify({ name, move, m, p }));
      }
    }
  });

  it('drives the kick along the barrel, bends the knees, rebounds and settles', () => {
    for (const up of [true, false]) for (const force of [0.5, 1.6, 2]) {
      const kick = (step: number) => at(now({ up, force, since: step / POSES }));
      const p = kick(0), power = force === 2 ? 5 : force === 1.6 ? 4 : 2;
      expect(up ? p.down : p.lean).toBe(power);
      expect(p.down).toBeGreaterThan(0);
      expect(p.hip).toBe(Math.ceil(p.lean / 2));
      expect(kick(1).down).toBeLessThanOrEqual(p.down);
      expect(kick(2)).toMatchObject({ down: -1, lean: -1 });
      expect(kick(3)).toMatchObject({ down: 0, lean: 0 });
    }
    expect(posture(SPRITES['rusty/hive']!, now({ force: 1.5, since: 0 })).lean).toBe(-4);
  });

  it('gives every action a distinct silhouette rhythm and keeps the boots planted', () => {
    const actions: Action[] = ['shot', 'laser', 'ice', 'flame', 'throw', 'hammer', 'launcher', 'lightning', 'sound'];
    const sequences = actions.map(action => Array.from({ length: 16 }, (_, step) => {
      const time = step / POSES, move = now({ action, since: time, time, up: true, force: 1.6, beam: ['laser', 'ice', 'flame'].includes(action) });
      const p = at(move), rows = pieces(rook, move).filter(q => q.w === rook.box[2]).sort((a, b) => a.dy - b.dy);
      expect(rows.at(-1)!.dy + rows.at(-1)!.h).toBe(rook.box[3]! - rook.pivot[1]!);
      for (let i = 1; i < rows.length; i++) expect(rows[i]!.dy).toBe(rows[i-1]!.dy + rows[i-1]!.h);
      expect(p.head).toBe(p.down);
      expect(at({ ...move, calm: true })).toEqual(at(now({ calm: true })));
      return p.lean + ',' + p.down;
    }).join(' '));
    expect(new Set(sequences).size).toBe(actions.length);
  });

  it('holds rapid volleys, digs into beams and settles while watching enemies', () => {
    for (const up of [true, false]) for (const kind of [{ rapid: true, since: 0 }, { beam: true }]) {
      const poses = Array.from({ length: 120 }, (_, i) => at(now({ up, ...kind, time: i / POSES })));
      expect(new Set(poses.map(p => JSON.stringify(p))).size).toBeGreaterThanOrEqual(4);
      if (kind.beam) {
        expect(poses[0]!.down).toBe(5);
        expect(poses[1]).toEqual(poses[2]);
        expect(poses[3]).not.toEqual(poses[2]);
        expect(at(now({ released: 0.1 })).down).toBeLessThan(0);
      }
    }
    for (let i = 0; i < 108; i++) {
      const p = at(now({ alert: true, time: i / POSES }));
      expect(Math.max(Math.abs(p.down), Math.abs(p.lean))).toBeLessThanOrEqual(1);
    }
  });

  it('jumps for joy, lands in a crouch and sinks down in defeat', () => {
    const won = Array.from({ length: 8 }, (_, i) => at(now({ cheer: 1, time: i / POSES })));
    expect(Math.max(...won.map((p) => p.hop))).toBeGreaterThan(10);
    expect(won.at(-1)).toMatchObject({ hop: 0, down: 3 });
    expect(at(now({ leap: 0.2 })).hop).toBeGreaterThan(7);
    expect(at(now({ leap: 0.45 }))).toMatchObject({ hop: 0, down: 4 });
    expect(at(now({ slump: 1 })).down).toBeGreaterThan(6);
  });

  it('stays still for players who asked for less movement', () => {
    const quiet = JSON.stringify(pieces(rook, { ...REST }));
    for (const move of all) expect(JSON.stringify(pieces(rook, { ...move, calm: true }))).toBe(quiet);
    let dots = 0;
    for (const move of all) trail(rook, { ...move, calm: true }, 1, () => dots++);
    expect(dots).toBe(0);
  });

  it('takes the weight before a throw, carries it forward, and holds a hammer down', () => {
    const swing = (action: Action, step: number) => at(now({ action, force: 1.6, since: step / POSES }));
    const pull = at(now({ action: 'throw', ready: true, winding: .15 }));
    expect(pull.lean).toBeGreaterThan(0);
    expect(swing('throw', 0).lean).toBeLessThan(0);
    expect(swing('throw', 2).lean).toBeLessThan(swing('throw', 0).lean);
    expect(swing('hammer', 0)).toMatchObject({ lean: -5, down: 5 });
    expect(swing('hammer', 2).down).toBe(5);
    expect(swing('launcher', 3).down).toBeGreaterThan(swing('shot', 3).down);
    expect(swing('launcher', 5).down).toBeLessThan(0);
  });

  it('lands within a second, bends his knees, and can shoot on the way down', () => {
    const descent = Array.from({ length: POSES }, (_, i) => at(now({ arrival: i / POSES })));
    expect(descent[0]!.hop).toBeGreaterThan(10);
    expect(descent[6]).toMatchObject({ hop: 0, down: 4, landed: 0 });
    expect(descent.at(-1)).toMatchObject({ hop: 0, down: 0 });
    expect(at(now({ arrival: .2, since: 0, force: 2 }))).toMatchObject({ lean: 5, hop: 10 });
    expect(at(now({ skill: true, leap: .25 })).hop).toBeGreaterThan(at(now({ leap: .25 })).hop);
    const loss = [0.1, .35, .55, .72].map(slump => at(now({ slump })).down);
    expect(loss).toEqual([1, 3, 6, 9]);
    expect(at(now({ slump: 1, time: 2 })).down).toBe(at(now({ slump: 1 })).down + 1);
  });

  it('writes into the same pieces again', () => {
    const out = pieces(rook, now({})), first = out[0];
    expect(pieces(rook, now({ time: 1 }), 1, out)).toBe(out);
    expect(out[0]).toBe(first);
  });
});
