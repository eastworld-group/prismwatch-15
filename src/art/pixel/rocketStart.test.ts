import { expect, it } from 'vitest';
import { bodies, drawing, poses, RocketMotion, type Drawing } from './rocketStart';

const step = 1 / 12;
const torso = (frame: Drawing) => frame.layers.find(l => l.w === 80)!.x / 80;
const weapon = (frame: Drawing) => frame.layers.find(l => l.y >= 360 && l.y < 720 && l.w === 80)!;

it('holds all layers for at least 80 ms through fire, hits, aim jumps and the results', () => {
  for (const hz of [30, 60, 90, 120, 144]) {
    const motion = new RocketMotion();
    let previous = motion.sample(0, 0, 'combat', false, false, false), last = 0, count = 0;
    for (let i = 1; i <= hz * 3; i++) {
      if (i % 8 === 0) motion.fire(i % 24 === 0);
      if (i % 13 === 0) motion.duck();
      const f = motion.sample(1 / hz, Math.sin(i), i > hz * 2 ? 'lost' : 'combat', false, false, false);
      if (f === previous) continue;
      expect((i - last) / hz).toBeGreaterThanOrEqual(.08);
      last = i;
      previous = f;
      count++;
    }
    expect(count).toBeGreaterThanOrEqual(30);
    expect(count).toBeLessThanOrEqual(36);
  }
});

it('turns through both three-quarters and front, and keeps small changes in the arm', () => {
  const motion = new RocketMotion();
  const point = (angle: number) => motion.sample(step, angle, 'combat', false, false, false);
  for (let i = 0; i < 12; i++) point(-1);
  expect([1, 1, 1, 1].map(a => torso(point(a)))).toEqual([1, 2, 3, 4]);
  for (let i = 0; i < 8; i++) expect(torso(point(i % 2 ? 1 : -1))).toBe(4);
  const half = point(.4);
  expect(torso(half)).toBe(4);
  expect(weapon(half).x).toBe(240);
  expect([-1, -1, -1, -1].map(a => torso(point(a)))).toEqual([3, 2, 1, 0]);
});

it('plays the full shot, brace, duck and ending sequences and holds the final pose', () => {
  const motion = new RocketMotion();
  const next = (ready = false, charging = false) => motion.sample(step, 0, 'combat', ready, charging, false);
  const up = (p: Parameters<typeof drawing>[0]) => drawing(p, 2, 2);
  const ready = next(true);
  motion.fire(false);
  expect([ready, next(), next(), next()]).toEqual(poses.shoot.map(up));
  const brace = [next(false, true), next(false, true)];
  motion.fire(true);
  expect([...brace, next(), next(), next()]).toEqual(poses.big.map(up));
  motion.duck();
  expect([next(), next()]).toEqual(poses.duck.map(up));
  for (const [phase, seq, aim] of [['won', poses.win, 2], ['lost', poses.lose, 0]] as const) {
    for (const p of [...seq, seq.at(-1)!]) {
      expect(motion.sample(step, 1, phase, false, false, false)).toEqual(drawing(p, 2, aim));
    }
  }
});

it('registers the glove and open end of each launcher on whole pixels across all actions', () => {
  const bore = [[11,21],[19,11],[30,10],[60,11],[71,21]];
  for (const pose of Object.values(poses).flat()) for (const [a, tip] of bore.entries()) {
    const frame = drawing(pose, a, a), gun = weapon(frame);
    const i = (gun.y - 360) / 90 * 5 + gun.x / 80;
    const { hand, muzzle } = bodies[i]!;
    if (i < 5) expect(muzzle).toEqual(tip);
    expect(frame.hand).toEqual([gun.dx + hand[0], gun.dy + hand[1]]);
    expect(frame.muzzle).toEqual([gun.dx + muzzle[0], gun.dy + muzzle[1]]);
    for (const l of frame.layers) {
      expect(Object.values(l).every(Number.isInteger)).toBe(true);
      expect(l.x + l.w).toBeLessThanOrEqual(400);
      expect(l.y + l.h).toBeLessThanOrEqual(800);
    }
  }
});
