import type { GunBuild, RunConfig, SetId } from '../../contracts';
import { PATTERN, SIGNATURES } from '../../data/signatures';
import type { TracerHead } from './arcs';
import type { Atlas } from './atlas';
import { arc, type Painter, type Pic } from './paint';

// One accent for the whole volley. The tier hardware stays on the barrel
// even while the accent is travelling on an actual outbound tracer.
export function drawMuzzle(fx: Painter, atlas: Atlas, config: RunConfig, x: number, y: number,
  angle: number, age: number, time: number, calm: boolean, head?: TracerHead) {
  // The barrel shows what was earned. Only real combat events send an accent downfield.
  const { robot, gunBuild } = config;
  const tier = config.barrelTier ?? config.gunTier;
  if (robot === 'rusty' || tier < PATTERN.tracer) return;
  const travelling = !calm && head && gunBuild !== undefined;
  if (travelling) shot(fx, atlas, robot, gunBuild, head.x, head.y, head.angle, time, 0.87);
  if (age >= 0.23) return;
  const a = (calm ? 0.55 : 0.94) * Math.min(1, (0.23 - age) / 0.13);
  const forward = calm ? 8 : 6 + age * 47, dx = Math.sin(angle), side = Math.cos(angle);
  x += dx * forward;
  y -= side * forward;
  // Older saves without a build keep their original tier effects.
  if (!travelling && gunBuild !== undefined) {
    shot(fx, atlas, robot, gunBuild, x + dx * 13, y - side * 13, angle, calm ? 0 : time, a);
  }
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

// The shape fits inside the muzzle flash. Use screen seconds so rapid fire
// and sustained beams animate continuously instead of restarting every tick.
function shot(fx: Painter, atlas: Atlas, set: SetId, build: GunBuild, x: number, y: number,
  angle: number, time: number, alpha: number) {
  const tint = SIGNATURES[set].tint, hot = 0xfff4cd;
  const dx = Math.sin(angle), side = Math.cos(angle), pulse = Math.sin(time * 12);
  const stamp = (pic: Pic, width: number, height: number, colour: number, turn = 0, along = 0, across = 0) =>
    fx.sprite(pic, x + dx * along + side * across, y - side * along + dx * across,
      width / pic.w, height / pic.h, angle + turn, colour, alpha);
  const stroke = (u: number, v: number, toU: number, toV: number, w: number, tip: number, colour: number) =>
    fx.line(atlas.solid, x + side * u + dx * v, y + dx * u - side * v,
      x + side * toU + dx * toV, y + dx * toU - side * toV, w, tip, colour, alpha, alpha);

  switch (set) {
    case 'rook': {
      // Pressure cone, tumbling clinker, or a molten core in the clinker.
      if (build !== 1) {
        stroke(0, -10, 0, 9 + pulse * 4, 16, 4, tint);
        stamp(atlas.shock, 29 + pulse * 5, 14, tint, 0, 7 + pulse * 4);
      }
      if (build !== 0) stamp(atlas.chunk, 21, 19, 0xffddac, time * 6);
      if (build !== 1) stamp(atlas.flame, 10, 19 - 3 * pulse, build === 2 ? tint : hot);
      break;
    }
    case 'juno': {
      // A fine lens flare cuts straight through the broader, breathing flame.
      if (build !== 0) {
        stamp(atlas.flame, 25 + 4 * pulse, 35, tint, pulse * 0.12);
        stamp(atlas.flame, 13, 24 + 5 * pulse, 0xffb547);
      }
      if (build !== 1) {
        stroke(0, -13, 0, 17, 6, 1, build === 0 ? tint : hot);
        stamp(atlas.flare, 30 - pulse * 4, 17, hot, 0, pulse * 7);
      }
      break;
    }
    case 'nix': {
      // Two scythe edges shear around a contracting gravity well.
      if (build !== 0) {
        const size = 17 - pulse * 3;
        stamp(atlas.disc, size, size, 0x251340);
        stamp(atlas.swirl, 32, 32, tint, -time * 5);
      }
      if (build !== 1) {
        const spin = time * 8;
        const u = Math.sin(spin) * 6, v = Math.cos(spin) * 6;
        stamp(atlas.shard, 9, 24, tint, spin + 1, v, u);
        stamp(atlas.shard, 9, 24, build === 2 ? hot : tint, spin + 1 + Math.PI, -v, -u);
      }
      break;
    }
    case 'hive': {
      // A clustered rack of cells, a short coil discharge, or both.
      if (build !== 1) {
        const gap = 6 + pulse;
        stamp(atlas.cell, 14, 14, tint, 0, 6);
        stamp(atlas.cell, 14, 14, tint, 0, -4, -gap);
        stamp(atlas.cell, 14, 14, tint, 0, -4, gap);
      }
      if (build !== 0) {
        const bend = 5 + pulse * 2;
        stroke(-2, -13, bend, 2, 2, 5, tint);
        stroke(bend, 2, -bend, -2, 4, 4, hot);
        stroke(-bend, -2, 3, 14, 5, 1, tint);
      }
      break;
    }
    case 'isla': {
      // A turning prism face, a spreading snowflake, or a dichroic lens.
      if (build !== 0) {
        const size = 25 + 4 * pulse;
        stamp(atlas.frost, size, size, tint, time * 1.5);
        stamp(atlas.frost, size * 0.64, size * 0.64, 0xe6ffff, -time * 1.5);
      }
      if (build !== 1) {
        stamp(atlas.shard, 21 + 5 * pulse, 29, build === 0 ? tint : 0xd4adff);
        stamp(atlas.shard, 8, 22, 0xeaffff, 0, 0, pulse * 3);
      }
      break;
    }
    case 'bram': {
      // Spinning teeth, a piston striking its cap, or an armoured hub.
      if (build !== 1) stamp(atlas.saw, 24, 24, tint, -time * 6);
      if (build !== 0) {
        const lift = 5 + 3 * pulse;
        stamp(atlas.solid, 8, 14, 0xc3773c, 0, lift - 8);
        stamp(atlas.solid, 24, 7, tint, 0, lift);
        stamp(atlas.solid, 20, 2, hot, 0, lift + 2);
      }
      break;
    }
    case 'cosmo': {
      // A widening ray ring and the horn's open pressure front.
      const r = 11 + pulse * 2;
      if (build !== 1) {
        stamp(atlas.ring, r * 2, r * 2, 0x78ffd0);
        stamp(atlas.shock, r, r, tint);
      }
      if (build !== 0) {
        const front = angle - Math.PI / 2;
        arc(fx, atlas.solid, x, y, r + 1, r + 4, front - 1.25, front + 1.25, 4, tint, alpha);
      }
      break;
    }
  }
}
