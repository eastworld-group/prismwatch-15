import type { RunConfig } from '../../contracts';
import { PATTERN, SIGNATURES } from '../../data/signatures';
import type { Atlas } from './atlas';
import type { Painter } from './paint';

// One short-lived shape attached to the main barrel, even when four ticks or
// an entire salvo arrive in one frame. No projectile or particle allocation.
export function drawMuzzle(fx: Painter, atlas: Atlas, config: RunConfig, x: number, y: number,
  angle: number, age: number, time: number, calm: boolean) {
  const { robot, gunTier: tier } = config;
  if (robot === 'rusty' || tier < PATTERN.tracer || age >= 0.23) return;
  const a = (calm ? 0.55 : 0.94) * Math.min(1, (0.23 - age) / 0.13);
  const forward = calm ? 8 : 6 + age * 47, dx = Math.sin(angle), side = Math.cos(angle);
  x += dx * forward;
  y -= side * forward;
  const gold = 0xffc951, tint = SIGNATURES[robot].tint;
  const radius = 10 + (tier - PATTERN.tracer) * 1.9;
  const ring = (r: number, colour: number, twist: number) =>
    fx.sprite(atlas.ring, x, y, r * 2 / atlas.ring.w, r / atlas.ring.h, angle + twist, colour, a);
  ring(radius, gold, 0);
  if (tier < PATTERN.from) return;
  // Paired vanes pick up the weapon family colour. The SSS echo folds inward.
  for (const sign of [-1, 1]) {
    const tx = x + side * radius * sign, ty = y + dx * radius * sign;
    fx.line(atlas.solid, tx, ty, tx + dx * 19 + side * sign * 7, ty - side * 19 + dx * sign * 7, 4, 1, tint, a, 0.28 * a);
    if (tier >= PATTERN.finish) fx.line(atlas.solid, tx, ty, x + dx * 16, y - side * 16, 3, 1, gold, a, 0.45 * a);
  }
  if (tier < PATTERN.legendary) return;
  const spin = calm ? 0.7 : time * 3;
  ring(radius + 5, tint, spin);
  if (tier < PATTERN.returnAt) return;
  ring(radius + 5, 0x99eaff, -spin);
  for (let i = 0; i < 3; i++) {
    const turn = spin + i * Math.PI * 2 / 3;
    fx.sprite(atlas.star, x + Math.cos(turn) * 21, y + Math.sin(turn) * 21,
      13 / atlas.star.w, 13 / atlas.star.h, turn, i === 0 ? gold : i === 1 ? tint : 0x99eaff, a);
  }
}
