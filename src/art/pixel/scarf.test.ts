import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it } from 'vitest';
import { SPRITES } from './manifest';
import { pieces, POSES, REST } from './pose';
import { frameOf, FRAMES, knotOf, SCARF } from './scarf';

// Decode the checked-in pixels with the same PNG reader as the sprite tool.
const local = createRequire(import.meta.url);
const { PNG } = createRequire(local.resolve('playwright-core/package.json'))('./lib/utilsBundle.js');
function read(file: string) {
  const { width, data } = PNG.sync.read(readFileSync(`${import.meta.dirname}/${file}.png`));
  return (x: number, y: number): boolean => !!data[4 * (y * width + x) + 3];
}
const ink = read('scarf'), small = read('sheets/rusty'), fine = read('sheets/menu');

it('closes every loop and every pixel connects to the knot, including ragged tips', () => {
  for (const size of [1, 2]) for (const side of [-1, 1]) for (const wind of [0, 1, 2]) {
    expect(frameOf(size, side, wind, FRAMES)).toEqual(frameOf(size, side, wind, 0));
    for (let tick = 0; tick < FRAMES; tick++) {
      const f = frameOf(size, side, wind, tick), left = new Set<number>();
      for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (ink(f.x + x, f.y + y)) left.add(y * f.w + x);
      const todo = [f.row * f.w + f.knot];
      expect(left.size).toBeGreaterThan(100);
      while (todo.length) {
        const p = todo.pop()!;
        if (left.delete(p)) todo.push(p - 1, p + 1, p - f.w, p + f.w);
      }
      expect(left.size, JSON.stringify({ size, side, wind, tick })).toBe(0);
    }
  }
});

it('joins every moving wrap from behind without showing through the lenses', () => {
  for (const [name, s] of Object.entries(SPRITES)) {
    if (!name.startsWith('rusty/')) continue;
    const size = name.endsWith('@menu') ? 2 : 1, body = size === 1 ? small : fine;
    const still = pieces(s, REST, size);
    expect(pieces(s, { ...REST, time: 5, leap: 0.2 }, size)).toEqual(still);
    expect(still[0]!.sheet === SCARF).toBe(!!s.scarf);
    if (!s.scarf) continue;
    const knot = knotOf(s, size), [lx, ly] = s.lens!;
    expect(body(s.box[0]! + knot.x, s.box[1]! + knot.y), name).toBe(true);
    for (let tick = 0; tick < FRAMES; tick++) for (const wind of [0, 1, 2]) {
      const f = frameOf(size, s.scarf.side, wind, tick);
      const parts = pieces(s, { ...REST, calm: false, time: tick / POSES, leap: .2 }, size, [], {
        down: size, lean: -size, hip: 0, head: size, hop: 4 * size, landed: 9, gust: 2 * wind * size,
      });
      const tail = parts[0]!, chest = parts.at(-1)!;
      if (tail.sheet !== SCARF || tail.x !== f.x || tail.y !== f.y ||
          tail.dx + f.knot !== chest.dx + knot.x || tail.dy + f.row !== chest.dy + knot.y) throw Error(name);
      for (let y = ly! - 3 * size; y <= ly! + 3 * size; y++) for (let x = lx! - 6 * size; x <= lx! + 6 * size; x++) {
        const col = x - knot.x + f.knot;
        if (col >= 0 && col < f.w && ink(f.x + col, f.y + y - knot.y + f.row) && !body(s.box[0]! + x, s.box[1]! + y)) throw Error(`${name} at ${x},${y}`);
      }
    }
  }
});
