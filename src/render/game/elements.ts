import type { SimState } from '../../contracts/sim';
import type { CardEffect } from '../../contracts/content';
import type { Atlas } from './atlas';
import { pale } from './dress';
import { AMBER, clamp, extent, ICE, type Layers, noise, type Painter, WHITE, WORLD } from './paint';

/** Lightning, ice, meteors and ringed planets. The rules decide what they hit, this only draws it. */

/** Lightning takes one more colour with every level, from the common light blue to hot white. */
export const STORM = [0x7ccfff, 0x4f8dff, 0xa566ff, 0xe4f3ff] as const;
const COSMIC = [0x5dffb0, 0x86a0ff, 0xffb84d, 0xff7fcf] as const;
const PLANETS = [0x3fe08f, 0x7f94ff, 0xffb35c, 0xff86cf] as const;

/** Is the power of this full set on? */
export function wears({ config }: Readonly<SimState>, key: string): boolean {
  const has = (e: CardEffect): boolean => e.kind === 'all' ? e.effects.some(has) : e.kind === 'behaviour' && e.hook === 'quirk' && key in e.params;
  return config.effects.some(has);
}

export interface Flash { x0: number; y0: number; x1: number; y1: number; tint: number; width: number; seed: number; readonly primary?: boolean }

/** One jagged channel that thins out to its tip. Returns where it bent, so branches can grow there. */
const bentX = new Float32Array(28), bentY = new Float32Array(28);
function channel(on: Painter, a: Atlas, x0: number, y0: number, x1: number, y1: number, parts: number, sway: number, seed: number, w: number, tip: number, tint: number, alpha: number, halo: boolean): void {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, nx = -dy / d, ny = dx / d;
  const lean = (noise(seed + 91) - 0.5) * sway * 1.5;
  let px = bentX[0] = x0, py = bentY[0] = y0;
  for (let i = 1; i <= parts; i++) {
    const g = i / parts, k = w * (1 + (tip - 1) * g), before = w * (1 + (tip - 1) * (i - 1) / parts);
    // A long lazy bow with sharp teeth on it, pinned at both ends.
    const off = i === parts ? 0 : lean * Math.sin(g * Math.PI) + (noise(seed + i * 7) - 0.5) * 2 * sway * Math.min(1, g * 5, (1 - g) * 5);
    const slip = i === parts ? 0 : (noise(seed + i * 13) - 0.5) * d / parts * 0.7;
    const qx = bentX[i] = x0 + dx * g + nx * off + dx / d * slip, qy = bentY[i] = y0 + dy * g + ny * off + dy / d * slip;
    // Every piece reaches a little into its neighbours, or the bends show dark nicks.
    const ex = qx - px, ey = qy - py, e = Math.hypot(ex, ey) || 1, over = i === parts ? 0 : Math.min(3.2 * k, e * 0.4) / e, hx = ex * over, hy = ey * over;
    if (halo) on.line(a.soft, px - hx, py - hy, qx + hx, qy + hy, 30 * before, 30 * k, tint, 0.42 * alpha, 0.42 * alpha);
    on.line(a.soft, px - hx, py - hy, qx + hx, qy + hy, 8.5 * before, 8.5 * k, tint, alpha, alpha);
    on.line(a.soft, px - hx, py - hy, qx + hx, qy + hy, 3.4 * before, 3.4 * k, WHITE, alpha, alpha);
    px = qx; py = qy;
  }
}

/** What is left of a bolt: sparks crawl where it struck, and its channel tears into threads that rise. */
function thread(on: Painter, a: Atlas, s: Flash, f: number, main: boolean, bright: number): void {
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0, d = Math.hypot(dx, dy) || 1, parts = Math.round(clamp(d / 17, 3, 40)), sway = clamp(d * 0.05, 4, 13), alpha = (1 - f) * 0.7 * bright;
  let px = s.x0, py = s.y0;
  for (let i = 1; i <= parts; i++) {
    const g = i / parts, off = i === parts ? 0 : (noise(s.seed + 74 + i) - 0.5) * 2 * sway * Math.min(1, g * 4, (1 - g) * 4);
    const x = s.x0 + dx * g - (dy / d) * off, y = s.y0 + dy * g + (dx / d) * off - 12 * f * f, keep = noise(s.seed + i * 13) > f * 0.8;
    if (keep) { on.line(a.soft, px, py, x, y, 6 * s.width, 6 * s.width, 0x7d5cff, alpha * 0.6, alpha * 0.6); on.line(a.soft, px, py, x, y, 1.8 * s.width, 1.8 * s.width, 0xcdb8ff, alpha, alpha); }
    px = x; py = y;
  }
  for (let i = 0; i < (main ? 3 : 2); i++) {
    const turn = s.seed + i * 2.2 + Math.floor(f * 5) * 1.7, r = (10 + 8 * noise(s.seed + i)) * (0.6 + s.width * 0.4);
    channel(on, a, s.x1 + Math.cos(turn) * r, s.y1 + Math.sin(turn) * r, s.x1 + Math.cos(turn + 1.6) * r, s.y1 + Math.sin(turn + 1.6) * r, 3, 5, s.seed + i * 29 + Math.floor(f * 5), 0.4, 0.1, s.tint, (1 - f) * bright, false);
  }
}

/** A real bolt: it strikes again twice on a new way before it dies, throws branches, and crawls over what it hit. */
export function zeus(on: Painter, a: Atlas, s: Flash, f: number, rank: number, main: boolean, busy: boolean, calm: boolean, bright = 1): void {
  // The strike, two weaker ones in its channel, then a violet thread that drifts up and tears.
  if (!calm && !busy && f > 0.6) { thread(on, a, s, (f - 0.6) / 0.4, main, bright); return; }
  if (!calm) f = Math.min(0.999, f / (busy ? 1 : 0.6));
  const beat = calm ? 0 : f < 0.34 ? 0 : f < 0.66 ? 1 : 2, seed = s.seed + beat * 37;
  const dx = s.x1 - s.x0, dy = s.y1 - s.y0, d = Math.hypot(dx, dy) || 1, w = s.width * (1 - 0.35 * f) * (main ? 1 + 0.14 * (rank - 1) : 1);
  const alpha = (f < 0.7 ? 1 : (1 - f) / 0.3) * (calm ? 0.7 : 1) * bright;
  if ((main || s.primary) && !calm && f < 0.16) {
    // All strands of it leave the gun and arrive together.
    const g = 0.35 + 0.65 * f / 0.16;
    s = { ...s, x1: s.x0 + dx * g, y1: s.y0 + dy * g };
  }
  const parts = Math.round(clamp(d / (busy ? 40 : 21), 3, busy ? 7 : 26)), sway = clamp(d * 0.13, 6, main ? 30 : 22);
  channel(on, a, s.x0, s.y0, s.x1, s.y1, parts, sway, seed, w, 0.72, s.tint, alpha, !busy);
  if (main) {
    const forks = busy ? 1 : 2 + rank;
    // Branch points first: drawing a branch uses the same scratch list.
    const from = Array.from({ length: forks }, (_, i) => { const at = 1 + Math.floor((i + noise(seed + i * 5)) / forks * (parts - 1)); return [bentX[at]!, bentY[at]!] as const; });
    from.forEach(([x, y], i) => {
      const side = (i + beat) % 2 ? 1 : -1, turn = side * (0.42 + 0.5 * noise(seed + i * 3)), long = Math.min(190, d * (0.13 + 0.2 * noise(seed + i * 11)));
      const c = Math.cos(turn) / d, n = Math.sin(turn) / d;
      channel(on, a, x, y, x + (dx * c - dy * n) * long, y + (dx * n + dy * c) * long, busy ? 2 : 6, long * 0.15, seed + i * 17, w * 0.5, 0.1, s.tint, alpha * 0.9, false);
    });
  }
  on.sprite(a.glow, s.x1, s.y1, 0.85 * w, 0.85 * w, 0, s.tint, alpha);
  if (busy || !main) return;
  for (let i = 0; i < 3; i++) {
    const turn = i * 2.1 + seed, r = 17 * w * (0.7 + 0.5 * noise(seed + i));
    channel(on, a, s.x1, s.y1, s.x1 + Math.cos(turn) * r, s.y1 + Math.sin(turn) * r, 3, 5, seed + i * 29, w * 0.4, 0.1, s.tint, alpha, false);
  }
  if (!calm) on.sprite(a.flare, s.x1, s.y1, 1.3 * w, 1.3 * w, seed, WHITE, alpha);
}

/** How far below the top of the picture the clouds hang: just under the bar. */
export const CLOUDS = 118;

/** Dark clouds along the top of the sky, lit from inside by every strike. `strength`: how far they have rolled in. */
export function thunderhead(l: Layers, a: Atlas, clock: number, strength: number, light: number, tint: number, at: number): void {
  const top = CLOUDS - extent.sky;
  for (let i = 0; i < 5; i++) {
    const x = i * 135 + Math.sin(clock * 0.16 + i * 2) * 16, y = top + (i % 2) * 15 - (1 - strength) * 90;
    const near = light * Math.max(0.25, 1 - Math.abs(x - at) / 260);
    l.ground.sprite(a.cloudbank, x, y, i % 2 ? -1.35 : 1.5, i % 2 ? 1 : 1.2, 0, WHITE, 0.92 * strength);
    if (near > 0.02) {
      l.trails.sprite(a.glow, x, y + 12, 2.2, 0.95, 0, tint, 0.75 * near);
      l.trails.sprite(a.glow, x, y + 22, 1.1, 0.42, 0, WHITE, 0.45 * near);
    }
  }
}

/** Cold breath pressed into a jet: white mist that rolls and opens, ribbons of frost winding through it, and solid crystals racing along. No hard bright core: that is what a laser looks like. Where it lands, ice grows out of the machine. */
export function iceStream(l: Layers, a: Atlas, x0: number, y0: number, x1: number, y1: number, clock: number, rank: number, size: number, order: number, hail: boolean, light: number, hue = 0, dark = false): void {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, turn = Math.atan2(dy, dx) + Math.PI / 2;
  const lanes = order ? 1 : Math.min(3, rank), gap = (order ? 118 : 96) / (light < 0.8 ? 0.7 : 1), k = size * (order ? 0.72 : 1);
  const cold = hue || 0x3fa0ff, share = light / (1 + order), mx = x0 + dx * 0.6, my = y0 + dy * 0.6;
  l.trails.line(a.soft, x0, y0, x1, y1, 16 * k, 46 * k, cold, 0.55 * share, 0.3 * share);
  l.fx.line(a.soft, x0, y0, mx, my, 9 * k, 24 * k, hue || 0x8fdcff, 0.7 * share, 0.34 * share);
  l.fx.line(a.soft, mx, my, x1, y1, 24 * k, 30 * k, hue || 0x8fdcff, 0.34 * share, 0.3 * share);
  if (!order) {
    // Cold fog rolls along the jet and opens towards the end.
    const puffs = clamp(Math.round(d / 48), 4, 13);
    for (let i = 0; i < puffs; i++) {
      const g = (clock * 1.5 + i / puffs) % 1, side = (noise(i * 7 + 3) - 0.5) * 26 * k * g, big = (0.11 + 0.23 * g) * k;
      l.fx.sprite(a.blaze, x0 + dx * g - uy * side, y0 + dy * g + ux * side, big, big * 1.35, turn + i * 2.1 + clock * (i % 2 ? 1.4 : -1.4), hue ? (i % 2 ? hue : pale(hue)) : i % 3 ? 0x9fdcff : 0x4fa8ff, 0.62 * light * Math.min(1, g * 5, (1 - g) * 3));
    }
    // From the second level on, two ribbons of frost wind around it, with a glint where they cross in front.
    const ribbons = rank > 1 ? 2 : 1, steps = clamp(Math.round(d / 34), 6, 22);
    for (let j = 0; j < ribbons; j++) {
      let px = x0, py = y0;
      for (let i = 1; i <= steps; i++) {
        const g = i / steps, phase = g * d * 0.034 - clock * 15 + j * Math.PI, wide = Math.sin(phase) * (7 + 8 * g) * k * Math.min(1, g * 6), front = 0.5 + 0.5 * Math.cos(phase);
        const x = x0 + dx * g - uy * wide, y = y0 + dy * g + ux * wide;
        l.fx.line(a.soft, px, py, x, y, 3.4 * k, 3.4 * k, j ? ICE : hue || 0xbfeeff, (0.12 + 0.5 * front) * light, (0.12 + 0.5 * front) * light);
        px = x; py = y;
      }
    }
  }
  for (let lane = 0; lane < lanes; lane++) {
    const off = (lane - (lanes - 1) / 2) * 17 * k, start = ((clock * 1050 + (lane % 2) * gap / 2 + order * 31) % gap + gap) % gap;
    for (let s = start, n = 0; s < d; s += gap, n++) {
      // The rows open as they leave the gun and never fan out wider than the beam they stand for.
      const row = Math.floor((clock * 1050 + (lane % 2) * gap / 2 + order * 31) / gap) - n, loose = off + (noise(row * 3 + lane * 17 + order * 7) - 0.5) * 15 * k;
      const open = Math.min(1, s / 130), x = x0 + ux * s - uy * loose * open, y = y0 + uy * s + ux * loose * open, born = Math.min(1, s / 40);
      const chance = noise(row * 5 + lane * 11 + order), stone = hail && chance < 0.45, big = k * (stone ? 0.5 + 0.3 * chance : 0.6 + 0.08 * rank + 0.2 * chance) * born;
      l.trails.line(a.soft, x - ux * 46 * k, y - uy * 46 * k, x, y, 0, (stone ? 13 : 11) * k, hue || ICE, 0, 0.62 * light / (1 + 0.4 * order));
      l.shots.sprite(stone ? a.hailstone : a.icicle, x, y, big, big * (stone ? 1 : 1.18), stone ? clock * 9 + n : turn, dark ? 0x6b5a4a : WHITE, 1);
      if (!order && !stone && chance > 0.6) l.fx.sprite(a.star, x + ux * 15 * k, y + uy * 15 * k, 0.42 * k, 0.42 * k, clock * 5 + n, WHITE, 0.9 * light * born);
    }
  }
  if (!order) {
    l.fx.sprite(a.glow, x0, y0, 0.42 * k, 0.42 * k, 0, hue || 0x7fd0ff, 0.8 * light);
    l.fx.sprite(a.frost, x0, y0, 0.24 * k, 0.24 * k, clock * 1.8, hue ? pale(hue) : ICE, 0.75 * light);
  }
  if (order > 2) return;
  // It bursts into splinters where it lands.
  const beat = (clock * 7 + order * 0.3) % 1;
  l.fx.sprite(a.glow, x1, y1, 0.62 * k, 0.62 * k, 0, hue || 0x6fc4ff, 0.8 * light);
  l.fx.sprite(a.frost, x1, y1, (0.12 + 0.2 * beat) * k, (0.12 + 0.2 * beat) * k, order + 0.4, ICE, 0.9 * (1 - beat) * light);
  if (order) return;
  // Ice grows out of it to all sides, one spike after the other. It holds for a moment, then melts and starts again.
  for (let i = 0; i < 5 + Math.min(2, rank); i++) {
    const g = (clock * 1.3 + i * 0.37) % 1, at = turn + Math.PI + i * 2.399, grown = Math.min(1, g * 5), tall = (0.13 + 0.06 * noise(i * 13 + 5)) * k * grown;
    l.fx.sprite(a.crystal, x1 + Math.sin(at) * 92 * tall, y1 - Math.cos(at) * 92 * tall, tall * 1.15, tall, at, hue || 0x9fe0ff, 0.95 * light * Math.min(1, (1 - g) * 3));
  }
  for (let i = 0; i < 4; i++) {
    const at = turn + 0.6 + i * 0.65 + noise(i + Math.floor(clock * 7)) * 0.5, r = (8 + 30 * beat) * k;
    l.fx.sprite(a.shard, x1 + Math.cos(at) * r, y1 + Math.sin(at) * r, 0.5 * k, 0.6 * k, at + beat * 4, ICE, (1 - beat) * light);
  }
  if (rank < 4) return;
  for (let i = 0; i < 6; i++) {
    const g = (clock * 0.9 + i / 6) % 1, side = Math.sin(clock * 5 + i * 2.4) * 25 * k, x = x0 + dx * g - uy * side, y = y0 + dy * g + ux * side;
    l.fx.sprite(a.frost, x, y, 0.085 * k, 0.085 * k, clock * 3 + i, WHITE, 0.8 * light);
  }
}

/** A burning rock. The stone is smaller than what it covers: the fire round it is the rest. */
export function meteor(l: Layers, a: Atlas, x: number, y: number, turn: number, across: number, age: number, rank: number, id: number, crowd: number, calm: boolean, hue = 0): void {
  // Many at once: each gets smaller and burns lower, so the sky stays readable.
  const many = clamp((crowd - 4) / 10, 0, 1), light = 1 - 0.5 * many, stone = 0.72 - 0.06 * many;
  across *= 1 - 0.24 * many;
  const s = Math.sin(turn), c = -Math.cos(turn), k = across / 104, t = calm ? 0.3 : age, flick = calm ? 1 : 0.9 + 0.1 * Math.sin(age * 31 + id * 2);
  const tail = across * (0.62 + 0.12 * rank) * Math.min(1, 0.3 + age * 5), bx = x - s * tail, by = y - c * tail;
  l.trails.line(a.soft, x - s * tail * 1.7, y - c * tail * 1.7, x, y, 0, across * 0.62, hue || 0xff3b12, 0, 0.6 * light);
  l.trails.line(a.soft, bx, by, x, y, 0, across * 0.36, 0xffb12e, 0, 0.8 * light);
  // Three tongues of fire that lick back from its edges.
  for (let i = -1; i <= 1; i++) {
    const side = i * across * 0.21, wave = Math.sin(t * 17 + i * 2 + id) * 0.13, long = (i ? 0.8 : 1.2) * flick;
    l.fx.sprite(a.flame, x - c * side - s * across * 0.42, y + s * side - c * across * 0.42, k * (i ? 0.9 : 1.25), k * 1.75 * long, turn + Math.PI + wave - i * 0.16, hue || (i ? 0xff5a1c : 0xffa02e), 0.8 * light);
  }
  l.shots.sprite(rank === 4 && id % 3 === 0 ? a.starRock : a.boulder, x, y, k * stone, k * stone, (calm ? 0 : age * 4.2) + id, hue ? pale(hue) : WHITE, 1);
  l.fx.sprite(a.glow, x + s * across * 0.26, y + c * across * 0.26, k * 0.62, k * 0.62, 0, 0xff8a30, 0.62 * light);
  // Embers that fall behind.
  for (let i = 0; i < (many > 0.5 ? 1 : 2 + rank); i++) {
    const g = (t * 2.1 + noise(id + i * 9)) % 1, wide = (noise(id * 3 + i) - 0.5) * across * 0.75;
    l.fx.sprite(a.star, x - s * tail * 1.9 * g - c * wide, y - c * tail * 1.9 * g + s * wide, 0.42 * (1 - g), 0.42 * (1 - g), g * 5, i % 2 ? AMBER : 0xff6a2a, light);
  }
}

/** A small ringed planet with a comet that races round its ring. The ring reaches as far to each side as the shot does. One flat ring each: hoops on top of hoops are only noise. */
export function planet(l: Layers, a: Atlas, x: number, y: number, turn: number, size: number, age: number, rank: number, id: number, crowd: number, calm: boolean, full: boolean, hue = 0): void {
  const pick = full ? Math.floor(id / 3) % COSMIC.length : 0, many = clamp((crowd - 9) / 16, 0, 1), light = 1 - 0.4 * many, ball = clamp(size / 66, 0.5, 1) * (1 - 0.2 * many);
  if (many > 0.2 && id % 3) {
    // In a long train only every third shot is a planet. Between them fly its moons.
    l.trails.line(a.soft, x - Math.sin(turn) * 44, y + Math.cos(turn) * 44, x, y, 0, 9, hue || COSMIC[pick]!, 0, 0.7 * light);
    l.fx.sprite(a.star, x, y, 0.55, 0.55, age * 5 + id, WHITE, 0.85);
    return;
  }
  const tint = hue || COSMIC[pick]!, t = calm ? 0 : age, k = size / 72;
  const lean = (id % 2 ? 0.34 : -0.34) + 0.1 * Math.sin(t * 2.2 + id), c = Math.cos(lean), s = Math.sin(lean), flat = 0.26;
  l.trails.line(a.soft, x - Math.sin(turn) * 70, y + Math.cos(turn) * 70, x, y, 0, 34 * ball, tint, 0, 0.6 * light);
  l.trails.sprite(a.glow, x, y, ball * 1.2, ball * 1.2, 0, tint, 0.6 * light);
  l.fx.sprite(a.orbit, x, y, k, k * flat, lean, tint, 0.8 * light);
  l.shots.sprite(a.planet, x, y, ball, ball, lean, hue || PLANETS[pick]!, 1);
  // Better guns send more comets round it.
  for (let n = 0; n < (many > 0.5 ? 1 : rank); n++) {
    const at = t * 7 + id + n * 2.1, ex = Math.cos(at) * size, ey = Math.sin(at) * size * flat;
    for (let back = 0; back < 3; back++) {
      const was = at - back * 0.2, wx = back ? Math.cos(was) * size : ex, wy = back ? Math.sin(was) * size * flat : ey;
      l.fx.sprite(a.glow, x + wx * c - wy * s, y + wx * s + wy * c, 0.27 - back * 0.07, 0.27 - back * 0.07, 0, tint, light * (1 - back * 0.3));
    }
    l.fx.sprite(a.star, x + ex * c - ey * s, y + ex * s + ey * c, 0.6 * WORLD, 0.6 * WORLD, at, WHITE, light);
  }
}

export const VIOLET = 0x9a5cff, HOT = 0xffb45c;

/** A black heart in a burning ring, with a flat band of light across it. `core` is the radius of the dark. */
function heart(l: Layers, a: Atlas, x: number, y: number, core: number, lean: number, light: number): void {
  const k = core / 74;
  l.shots.sprite(a.disc, x, y, k * 1.16, k * 1.16, 0, 0x04010a, Math.min(1, light * 1.4));
  l.fx.sprite(a.ring, x, y, k * 1.2, k * 1.2, 0, HOT, light);
  l.fx.sprite(a.ring, x, y, k * 1.07, k * 1.07, 0, WHITE, 0.55 * light);
  l.fx.sprite(a.orbit, x, y, k * 2.1, k * 0.42, lean, HOT, light);
}

/** A small black hole on its way. Better staffs give it more lights that circle it and never escape. */
export function hole(l: Layers, a: Atlas, x: number, y: number, turn: number, size: number, age: number, rank: number, id: number, nth: number, calm: boolean, hue = VIOLET): void {
  hue ||= VIOLET;
  // Several leave the staff at once. The first shines in full, or together they are one white blot.
  const t = calm ? 0 : age, light = 1 / (1 + 0.9 * Math.min(3, nth)), core = 10.5 * size, lean = (id % 2 ? 0.4 : -0.4) + 0.12 * Math.sin(t * 2 + id);
  l.trails.line(a.soft, x - Math.sin(turn) * 84, y + Math.cos(turn) * 84, x, y, 0, 30 * size, hue, 0, 0.75 * light);
  l.trails.sprite(a.glow, x, y, 1.15 * size, 1.15 * size, 0, hue, 0.7 * light);
  l.trails.sprite(a.whirl, x, y, 0.4 * size, 0.4 * size, -t * 9 - id, hue === VIOLET ? 0xc79bff : hue, 0.95 * light);
  heart(l, a, x, y, core, lean, light);
  const c = Math.cos(lean), s = Math.sin(lean);
  for (let n = 0; n < (nth > 1 ? 1 : rank); n++) {
    const at = t * 8 + id + n * 6.283 / rank, ex = Math.cos(at) * core * 2.1, ey = Math.sin(at) * core * 0.62;
    l.fx.sprite(a.glow, x + ex * c - ey * s, y + ex * s + ey * c, 0.2 * size, 0.2 * size, 0, n % 2 ? 0xc79bff : HOT, light);
    l.fx.sprite(a.star, x + ex * c - ey * s, y + ex * s + ey * c, 0.42 * size, 0.42 * size, at, WHITE, light);
  }
}

/** An open black hole. It opens at once, swallows light from its rim, and closes before the slam. `echo`: only its shadow is left. */
export function openHole(l: Layers, a: Atlas, x: number, y: number, r: number, past: number, left: number, clock: number, strength: number, echo: boolean): void {
  const k = r / 80, light = (echo ? 0.36 : 0.85) * strength;
  if (echo) { l.under.sprite(a.whirl, x, y, k * 0.45, k * 0.45, -clock * 2, VIOLET, light); return; }
  // This thin rim is exactly how far it reaches.
  l.fx.sprite(a.ring, x, y, k, k, 0, VIOLET, light * 0.32);
  const wide = Math.min(1, 0.45 + past / 9) * Math.min(1, 0.3 + left / 8), core = clamp(r * 0.2, 13, 26) * wide, whirl = Math.min(r, 70 + r * 0.25) / 96 * wide;
  l.under.sprite(a.glow, x, y, whirl * 2.2, whirl * 2.2, 0, VIOLET, light * 0.5);
  l.under.sprite(a.whirl, x, y, whirl, whirl, -clock * 5, VIOLET, light);
  l.under.sprite(a.whirl, x, y, whirl * 0.62, whirl * 0.62, -clock * 8 + 1, HOT, light * 0.9);
  const count = strength < 0.6 ? 5 : 10;
  for (let i = 0; i < count; i++) {
    const t = (clock * 2 + noise(i + 1)) % 1, at = i * 6.283 / count - t * 2.4, far = core + (r - core) * (1 - t) * (1 - t * 0.4), tail = Math.min(r, far + 10 + 26 * (1 - t));
    l.under.line(a.soft, x + Math.cos(at + 0.22) * tail, y + Math.sin(at + 0.22) * tail, x + Math.cos(at) * far, y + Math.sin(at) * far, 1, 4, i % 3 ? 0xd9bcff : HOT, 0, light * Math.min(1, t * 4));
  }
  heart(l, a, x, y, core, 0.32, Math.min(1, light * 1.15));
}
