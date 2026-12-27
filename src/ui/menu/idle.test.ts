import { expect, it } from 'vitest';
import { SPRITES } from '../../art/pixel/manifest';
import { pieces, POSES, REST } from '../../art/pixel/pose';
import { idle } from './idle';

const look = SPRITES['rusty/d@menu']!;

it('keeps the feet planted through five gestures and slow shifts of weight', () => {
  const heights = new Set<number>(), shifts = new Set<number>();
  for (let frame = 0; frame < 40 * POSES; frame++) {
    const time = frame / POSES, { pose } = idle(look, 2, time, -1);
    heights.add(pose.down);
    shifts.add(pose.hip);
    const parts = pieces(look, { ...REST, calm: false, time }, 2, [], pose);
    const boots = parts[1]!;
    expect(boots.dy + boots.h).toBe(0);
    expect(boots.dx).toBe(-look.pivot[0]!);
    expect(parts.every(p => Number.isInteger(p.dx) && Number.isInteger(p.dy))).toBe(true);
  }
  expect(heights.size).toBeGreaterThan(4);
  expect(shifts.size).toBeGreaterThan(2);
});

it('a tap interrupts the glint and leaves a quiet interval after landing', () => {
  expect(idle(look, 2, 7.25, -1).shine).toBeGreaterThan(0);
  const reply = idle(look, 2, 7.25, 7);
  expect(reply.shine).toBe(0);
  expect(reply.pose.hop).toBeGreaterThan(0);
  expect(idle(look, 2, 7.9, 7).pose.hop).toBe(0);
  expect(idle(look, 2, 15.4, 14).pose.gust).toBe(0);
});

it('crouches, hops, lands and lifts his chest for a short glint', () => {
  const tap = (i: number) => idle(look, 2, 5 + i / POSES, 5);
  expect(tap(1).pose.down).toBeGreaterThan(0);
  expect(tap(4).pose.hop).toBeGreaterThan(16);
  expect(tap(8).pose).toMatchObject({ hop: 0, landed: 0, down: 8 });
  expect(tap(14).pose.down).toBeLessThan(0);
  expect(tap(14).shine).toBeGreaterThan(0);
  expect(tap(20).shine).toBe(0);
  for (let i = 0; i < 25; i++) {
    const { pose } = tap(i);
    expect(pose.head).toBe(pose.down);
    const boots = pieces(look, REST, 2, [], pose)[1]!;
    expect(boots.dy + boots.h + pose.hop).toBe(0);
  }
});

it('changes gestures between rounds without repeating a tap', () => {
  expect(idle(look, 2, 7.25, -1).shine).toBeGreaterThan(0);
  expect(idle(look, 2, 47.25, -1).shine).toBe(0);
  expect(idle(look, 2, 47.25, 0).pose.hop).toBe(0);
});
