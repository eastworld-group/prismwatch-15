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
