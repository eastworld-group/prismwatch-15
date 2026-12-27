import type { GunBuild, RunConfig, SetId } from '../../contracts';
import { PATTERN, SIGNATURES } from '../../data/signatures';
import type { TracerHead } from './arcs';
import type { Atlas } from './atlas';
import { arc, type Painter, type Pic } from './paint';

// One accent for the whole volley. The tier hardware stays on the barrel
// even while the accent is travelling on an actual outbound tracer.
export function drawMuzzle(fx: Painter, atlas: Atlas, config: Pick<RunConfig, 'robot' | 'gunTier' | 'gunBuild' | 'barrelTier'>, x: number, y: number,
  angle: number, age: number, time: number, calm: boolean, head?: TracerHead, strength = 1) {
  // The barrel shows what was earned. Only real combat events send an accent downfield.
  const { robot, gunBuild } = config;
  const tier = config.barrelTier ?? config.gunTier;
  if (robot === 'rusty' || tier < PATTERN.tracer) return;
  const travelling = !calm && head && gunBuild !== undefined;
  if (travelling) shot(fx, atlas, robot, gunBuild, head.x, head.y, head.angle, time, 0.87 * strength);
  if (age >= 0.23) return;
  const a = strength * (calm ? 0.55 : 0.94) * Math.min(1, (0.23 - age) / 0.13);
  const forward = calm ? 8 : 6 + age * 47, dx = Math.sin(angle), side = Math.cos(angle);
  x += dx * forward;
  y -= side * forward;
  // Older saves without a build keep their original tier effects.
  if (!travelling && gunBuild !== undefined) {
    shot(fx, atlas, robot, gunBuild, x + dx * 13, y - side * 13, angle, calm ? 0 : time, a);
  }
  const gold = 0xffc951, tint = SIGNATURES[robot].tint;
  const radius = 10 + (tier - PATTERN.tracer) * 1.9;
  muzzleRing(fx, atlas.ring, x, y, radius, angle, gold, a);
  if (tier < PATTERN.from) return;
  // Paired vanes pick up the weapon family colour. The SSS echo folds inward.
  for (let sign = -1; sign <= 1; sign += 2) {
    const tx = x + side * radius * sign, ty = y + dx * radius * sign;
    fx.line(atlas.solid, tx, ty, tx + dx * 19 + side * sign * 7, ty - side * 19 + dx * sign * 7, 4, 1, tint, a, 0.28 * a);
    if (tier >= PATTERN.finish) fx.line(atlas.solid, tx, ty, x + dx * 16, y - side * 16, 3, 1, gold, a, 0.45 * a);
  }
  if (tier < PATTERN.legendary) return;
  const spin = calm ? 0.7 : time * .64;
  muzzleRing(fx, atlas.ring, x, y, radius + 5, angle + spin, tint, a);
  if (tier < PATTERN.returnAt) return;
  muzzleRing(fx, atlas.ring, x, y, radius + 5, angle - spin, 0x99eaff, a);
  for (let i = 0; i < 3; i++) {
    const turn = spin + i * Math.PI * 2 / 3;
    fx.sprite(atlas.star, x + Math.cos(turn) * 21, y + Math.sin(turn) * 21,
      13 / atlas.star.w, 13 / atlas.star.h, turn, i === 0 ? gold : i === 1 ? tint : 0x99eaff, a);
  }
}

function muzzleRing(fx: Painter, pic: Pic, x: number, y: number, r: number, turn: number, tint: number, alpha: number) {
  fx.sprite(pic, x, y, r * 2 / pic.w, r / pic.h, turn, tint, alpha);
}

function stamp(fx: Painter, x: number, y: number, angle: number, dx: number, side: number, alpha: number,
  pic: Pic, width: number, height: number, colour: number, turn = 0, along = 0, across = 0) {
  fx.sprite(pic, x + dx * along + side * across, y - side * along + dx * across,
    width / pic.w, height / pic.h, angle + turn, colour, alpha);
}

function stroke(fx: Painter, pic: Pic, x: number, y: number, dx: number, side: number, alpha: number,
  u: number, v: number, toU: number, toV: number, w: number, tip: number, colour: number) {
  fx.line(pic, x + side * u + dx * v, y + dx * u - side * v,
    x + side * toU + dx * toV, y + dx * toU - side * toV, w, tip, colour, alpha, alpha);
}

// The shape fits inside the muzzle flash. Use screen seconds so rapid fire
// and sustained beams animate continuously instead of restarting every tick.
export function shot(fx: Painter, atlas: Atlas, set: SetId, build: GunBuild, x: number, y: number,
  angle: number, time: number, alpha: number) {
  const tint = SIGNATURES[set].tint, hot = 0xfff4cd;
  const dx = Math.sin(angle), side = Math.cos(angle), pulse = Math.sin(time * 3);

  switch (set) {
    case 'rook': {
      // Pressure cone, tumbling clinker, or a molten core in the clinker.
      if (build !== 1) {
        stroke(fx, atlas.solid, x, y, dx, side, alpha, 0, -10, 0, 9 + pulse * 4, 16, 4, tint);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shock, 29 + pulse * 5, 14, tint, 0, 7 + pulse * 4);
      }
      if (build !== 0) stamp(fx, x, y, angle, dx, side, alpha, atlas.chunk, 21, 19, 0xffddac, time * 2);
      if (build !== 1) stamp(fx, x, y, angle, dx, side, alpha, atlas.flame, 10, 19 - 3 * pulse, build === 2 ? tint : hot);
      break;
    }
    case 'juno': {
      // A fine lens flare cuts straight through the broader, breathing flame.
      if (build !== 0) {
        stamp(fx, x, y, angle, dx, side, alpha, atlas.flame, 25 + 4 * pulse, 35, tint, pulse * 0.12);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.flame, 13, 24 + 5 * pulse, 0xffb547);
      }
      if (build !== 1) {
        stroke(fx, atlas.solid, x, y, dx, side, alpha, 0, -13, 0, 17, 6, 1, build === 0 ? tint : hot);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.flare, 30 - pulse * 4, 17, hot, 0, pulse * 7);
      }
      break;
    }
    case 'nix': {
      // Two scythe edges shear around a contracting gravity well.
      if (build !== 0) {
        const size = 17 - pulse * 3;
        stamp(fx, x, y, angle, dx, side, alpha, atlas.disc, size, size, 0x251340);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.swirl, 32, 32, tint, -time * 1.5);
      }
      if (build !== 1) {
        const spin = time * 2;
        const u = Math.sin(spin) * 6, v = Math.cos(spin) * 6;
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shard, 9, 24, tint, spin + 1, v, u);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shard, 9, 24, build === 2 ? hot : tint, spin + 1 + Math.PI, -v, -u);
      }
      break;
    }
    case 'hive': {
      // A clustered rack of cells, a short coil discharge, or both.
      if (build !== 1) {
        const gap = 6 + pulse;
        stamp(fx, x, y, angle, dx, side, alpha, atlas.cell, 14, 14, tint, 0, 6);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.cell, 14, 14, tint, 0, -4, -gap);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.cell, 14, 14, tint, 0, -4, gap);
      }
      if (build !== 0) {
        const bend = 5 + pulse * 2;
        stroke(fx, atlas.solid, x, y, dx, side, alpha, -2, -13, bend, 2, 2, 5, tint);
        stroke(fx, atlas.solid, x, y, dx, side, alpha, bend, 2, -bend, -2, 4, 4, hot);
        stroke(fx, atlas.solid, x, y, dx, side, alpha, -bend, -2, 3, 14, 5, 1, tint);
      }
      break;
    }
    case 'isla': {
      // A turning prism face, a spreading snowflake, or a dichroic lens.
      if (build !== 0) {
        const size = 25 + 4 * pulse;
        stamp(fx, x, y, angle, dx, side, alpha, atlas.frost, size, size, tint, time * 1.5);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.frost, size * 0.64, size * 0.64, 0xe6ffff, -time * 1.5);
      }
      if (build !== 1) {
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shard, 21 + 5 * pulse, 29, build === 0 ? tint : 0xd4adff);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shard, 8, 22, 0xeaffff, 0, 0, pulse * 3);
      }
      break;
    }
    case 'bram': {
      // Spinning teeth, a piston striking its cap, or an armoured hub.
      if (build !== 1) stamp(fx, x, y, angle, dx, side, alpha, atlas.saw, 24, 24, tint, -time * 2);
      if (build !== 0) {
        const lift = 5 + 3 * pulse;
        stamp(fx, x, y, angle, dx, side, alpha, atlas.glow, 18, 20, 0xc3773c, 0, lift - 8);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shock, 27, 12, tint, 0, lift);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.flare, 27, 8, hot, 0, lift + 2);
      }
      break;
    }
    case 'cosmo': {
      // A widening ray ring and the horn's open pressure front.
      const r = 11 + pulse * 2;
      if (build !== 1) {
        stamp(fx, x, y, angle, dx, side, alpha, atlas.ring, r * 2, r * 2, 0x78ffd0);
        stamp(fx, x, y, angle, dx, side, alpha, atlas.shock, r, r, tint);
      }
      if (build !== 0) {
        const front = angle - Math.PI / 2;
        arc(fx, atlas.solid, x, y, r + 1, r + 4, front - 1.25, front + 1.25, 4, tint, alpha);
      }
      break;
    }
  }
}
