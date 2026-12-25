import { FIELD_H, FIELD_W, type SkillId } from '../../contracts/ids';
import type { SkillState } from '../../contracts/sim';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import { AMBER, clamp, extent, GREEN, ICE, type Layers, lerp, noise, RED, settings, WHITE } from './paint';

/** Seconds the opening picture of a skill lasts. */
const SHOW = 1;
const HEART = { x: 270, y: 856 };
const SUN = { x: 270, y: 250 };
export const SKILL_TINT: Readonly<Record<SkillId, number>> = { barrage: AMBER, overdrive: 0xff6a3a, swarm: GREEN, 'deep-freeze': 0xa6e4ff, bulwark: 0xffc65a, eclipse: 0xb18cff, moonrise: 0x9dffd2 };

/** A robot's skill: one big picture when it starts, and a quiet one while it lasts. */
export class Skills {
  private skill: SkillId | null = null;
  private age = 9;
  private compact = false;
  /** 0 to 1 while the lasting effect is on. */
  private on = 0;
  private lasting: SkillId | null = null;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects, private readonly wash: (tint: number, force: number) => void) {}

  clear(): void { this.skill = this.lasting = null; this.compact = false; this.age = 9; this.on = 0; }

  /** How strongly this skill is at work now. */
  active(skill: SkillId): number { return this.lasting === skill ? this.on : 0; }

  start(skill: SkillId, compact = false): void {
    this.skill = skill; this.age = 0;
    const { effects, atlas } = this, tint = SKILL_TINT[skill];
    this.compact = compact || effects.quiet;
    if (effects.calm) {
      this.age = SHOW;
      effects.pop(atlas.ring, HEART.x, HEART.y, 0.65, 0.65, 0.5, tint, 0.85, 0.3);
      return;
    }
    if (this.compact) {
      effects.pop(atlas.glow, HEART.x, HEART.y, 0.65, 2, 0.36, tint, 1, 0.2);
      return;
    }
    this.wash(tint, skill === 'eclipse' ? 0.35 : 0.7);
    effects.pop(atlas.shock, HEART.x, HEART.y, 0.5, 9, 0.7, tint, 1, 0.2);
    effects.pop(atlas.glow, HEART.x, HEART.y, 1.5, 5, 0.6, tint, 1, 0.15);
    effects.burst(HEART.x, HEART.y, 36, 820, 0.7, 6, tint);
    if (skill === 'overdrive') effects.pop(atlas.flare, HEART.x, HEART.y, 2, 9, 0.35, 0xffe2b0, 1, 0.2);
  }

  draw(state: SkillState | null, time: number, dt: number): void {
    const left = state?.active ?? 0;
    if (state && left > 0) this.lasting = state.id;
    this.on = clamp(this.on + (left > 0 ? dt * 3 : -dt * 2), 0, 1);
    if (this.on <= 0) this.lasting = null;
    // A volley can take the projectile count back below the busy threshold
    // in one frame. Never switch back to the full-field picture mid-cast.
    if (this.skill && this.effects.quiet) this.compact = true;
    const local = this.compact || this.effects.quiet;
    if (this.effects.calm) this.age = SHOW;
    if (this.age < SHOW && this.skill) {
      if (local) this.launch(this.skill, this.age / SHOW);
      else this.show(this.skill, this.age, time);
    }
    this.age += dt * (local ? 1.5 : 1);
    if (!this.lasting || this.on <= 0) return;
    if (local || this.effects.calm) {
      this.layers.trails.sprite(this.atlas.glow, HEART.x, HEART.y, 2, 2, 0, SKILL_TINT[this.lasting], this.on * 0.52);
    } else this.last(this.lasting, this.on, left, time);
  }

  // Leave the upper sky to threats. The launch runs in real seconds, even at 4×.
  private launch(skill: SkillId, t: number): void {
    const { trails, ground } = this.layers, a = this.atlas, tint = SKILL_TINT[skill];
    const { x, y } = HEART, rise = t * (2 - t), fade = Math.min(1, (1 - t) * 2);
    switch (skill) {
      case 'barrage':
        // Five staggered launch rails, with a short tail on each shell.
        for (let i = -2; i <= 2; i++) {
          const f = (t - (i + 2) * 0.115) / 0.54;
          if (f < 0 || f > 1) continue;
          const tx = x + i * (32 + 53 * f), ty = y - 26 - 310 * f, tail = Math.min(0.36, f);
          trails.line(a.soft, tx - i * 53 * tail, ty + 310 * tail, tx, ty, 2, 15, 0xff802f, 0, 1 - f * f);
          trails.sprite(a.flare, tx, ty, 0.65, 1.35, i * 0.17, 0xffefca, 1 - f * f);
        }
        break;
      case 'overdrive':
        // Twin banks of exhaust, firing from the inside out.
        for (let i = 0; i < 8; i++) {
          const side = i % 2 ? 1 : -1, bank = i >> 1, f = (t * 2 + 1 - bank * 0.18) % 1;
          const dx = side * (52 + bank * 32), h = (65 + 135 * f) * (1 - bank * 0.12);
          trails.sprite(a.flame, x + dx, y - h / 2, 1.1, h / 52, side * 0.12, bank % 2 ? tint : 0xffc05a, fade * (1 - f * f));
        }
        break;
      case 'swarm':
        // Honeycomb breaks into two climbing wings.
        for (let i = -4; i <= 4; i++) {
          const dx = i * (24 + rise * 28), dy = 48 + rise * (280 - Math.abs(i) * 44);
          trails.sprite(a.cell, x + dx, y - dy, 0.72, 0.72, 0, tint, fade);
          trails.sprite(a.star, x + dx, y - dy, 0.54, 0.54, 0, 0xe6ffe0, fade);
        }
        break;
      case 'deep-freeze':
        for (let i = -3; i <= 3; i++) {
          const h = (1.2 - Math.abs(i) * 0.2) * rise;
          trails.sprite(a.crystal, x + i * 62, y - h * 92, 0.88, h, i * 0.09, tint, fade * 0.84);
        }
        trails.sprite(a.frost, x, y - 218 * rise, 0.65, 0.65, 0, WHITE, fade);
        break;
      case 'bulwark':
        for (let i = -3; i <= 3; i++) {
          const f = clamp((t - Math.abs(i) * 0.065) * 3, 0, 1);
          trails.sprite(a.shield, x + i * 64, y - f * (152 - i * i * 10), 0.84, 0.84, Math.PI + i * 0.25, tint, fade * f);
        }
        break;
      case 'moonrise': {
        const cy = y - 185 * rise;
        ground.sprite(a.disc, x, cy, 0.68, 0.68, 0, 0xeaffec, 0.78 * fade * settings.effects);
        ground.sprite(a.disc, x + 16, cy - 9, 0.56, 0.56, 0, 0x233658, 0.96 * fade * settings.effects);
        for (let i = 0; i < 3; i++) {
          const f = (t - i * 0.18) / 0.64;
          if (f >= 0 && f < 1) trails.sprite(a.ring, x, cy + 46 - f * 96, 0.5 + f * 2, 0.14 + f * 0.18, 0, tint, 1 - f);
        }
        break;
      }
      case 'eclipse': {
        const cy = y - 136, size = 0.52 + 0.45 * rise;
        ground.sprite(a.disc, x, cy, size * 0.78, size * 0.78, 0, 0x0c071c, fade * settings.effects);
        trails.sprite(a.corona, x, cy, size, size, t, tint, fade);
        for (let i = 0; i < 3; i++) {
          const turn = i * 2.094 + t * 3, r = 154 - rise * 98;
          trails.sprite(a.flare, x + Math.cos(turn) * r, cy + Math.sin(turn) * r, 1.3, 1.3, turn, i === 0 ? RED : i === 1 ? GREEN : ICE, fade);
        }
        break;
      }
    }
  }

  private show(skill: SkillId, t: number, time: number): void {
    const { fx, trails, ground } = this.layers, { soft, glow, cell, crystal, solid, flare } = this.atlas, top = -extent.sky, tint = SKILL_TINT[skill];
    if (skill === 'barrage') {
      // Launch lights rip across the whole city, left to right.
      for (let i = 0; i < 13; i++) {
        const f = (t - i * 0.032) / 0.5, x = 18 + i * 42;
        if (f <= 0 || f >= 1) continue;
        const up = lerp(900, top - 80, 1 - (1 - f) * (1 - f)), fade = 1 - f;
        fx.line(soft, x, 915, x, up, 34, 12, 0xff9a3a, 0.9 * fade, 0.2 * fade); fx.line(soft, x, 915, x, up, 10, 5, 0xffefc4, fade, 0.7 * fade);
        fx.sprite(glow, x, 905, 1.6 * fade + 0.3, 1.1 * fade + 0.3, 0, AMBER, fade); fx.sprite(flare, x, up, 1.4, 1.4, 0, WHITE, fade);
      }
    } else if (skill === 'overdrive') {
      for (let i = 0; i < 54; i++) {
        const f = (t * (1.5 + noise(i)) + noise(i + 60)) % 1, x = noise(i * 3) * FIELD_W, y = lerp(FIELD_H + 60, top - 160, f), long = 90 + noise(i + 5) * 190, a = (1 - t / SHOW) * 0.95;
        fx.line(soft, x, y + long, x, y, 3, 9, i % 3 ? 0xff5a2a : 0xffd08a, 0, a);
      }
    } else if (skill === 'swarm') {
      // The hive opens: cells light up from the robot outwards.
      for (let row = 0; row < 24; row++) for (let col = 0; col < 11; col++) {
        const x = col * 54 + (row % 2) * 27, y = FIELD_H - row * 50;
        if (y < top - 30) break;
        const dx = x - HEART.x, dy = y - HEART.y, d = Math.sqrt(dx * dx + dy * dy), f = (t - d / 2300) / 0.42;
        if (f <= 0 || f >= 1) continue;
        const pop = Math.sin(f * Math.PI);
        fx.sprite(cell, x, y, 0.55 + 0.45 * pop, 0.55 + 0.45 * pop, 0, noise(row * 11 + col) < 0.2 ? 0xe6ffe0 : GREEN, pop * 0.85);
      }
    } else if (skill === 'deep-freeze') {
      const front = lerp(FIELD_H, top - 120, Math.min(1, t / 0.55));
      fx.line(soft, -20, front, FIELD_W + 20, front, 150, 150, 0x7fd4ff, 0.9 * (1 - t), 0.9 * (1 - t)); fx.line(soft, -20, front, FIELD_W + 20, front, 26, 26, WHITE, 1 - t, 1 - t);
      ground.quad(solid, -30, FIELD_H + 30, -30, front, FIELD_W + 30, front, FIELD_W + 30, FIELD_H + 30, 0x2f8fd0, 0.42 * (1 - t), 0.42 * (1 - t));
      for (let i = 0; i < 9; i++) { const f = clamp((t - 0.1 - i * 0.03) / 0.3, 0, 1); fx.sprite(crystal, 30 + i * 60, FIELD_H + 20 - f * 95, 1.1, f * 1.5, (noise(i) - 0.5) * 0.5, ICE, (1 - t) * 0.9); }
    } else if (skill === 'bulwark') {
      // Walls of light rise from the ground, one behind the other.
      for (let k = 0; k < 4; k++) {
        const f = (t - k * 0.11) / 0.62;
        if (f <= 0 || f >= 1) continue;
        const lift = (1 - (1 - f) * (1 - f)) * (FIELD_H * 0.62 - k * 60), a = (1 - f) * 0.95;
        let px = -20, py = 0;
        for (let i = 0; i <= 18; i++) {
          const x = -20 + i * 32.3, g = (x - 270) / 300, y = 880 - lift - 130 * (1 - g * g);
          if (i) { fx.quad(solid, px, py, x, y, x, y + 120, px, py + 120, tint, 0.3 * a, 0); fx.line(soft, px, py, x, y, 24, 24, tint, a, a); fx.line(soft, px, py, x, y, 6, 6, WHITE, a, a); }
          px = x; py = y;
        }
        for (let i = 0; i < 10; i++) { const x = 27 + i * 54, g = (x - 270) / 300; fx.sprite(cell, x, 880 - lift - 130 * (1 - g * g) + 44, 0.9, 0.9, 0, 0xfff0c0, a * 0.8); }
      }
    } else if (skill === 'moonrise') {
      // The Moon comes up over the city, and rings of tide run up from it.
      const up = 1 - (1 - t) * (1 - t), y = lerp(FIELD_H + 120, 620, up), a = Math.min(1, (1 - t) * 2.2);
      trails.sprite(glow, 270, y, 5.4, 5.4, 0, tint, 0.7 * a);
      ground.sprite(this.atlas.disc, 270, y, 1.7, 1.7, 0, 0xe9f4ea, a);
      for (const [dx, dy, r] of [[-46, -30, 0.3], [38, 12, 0.42], [-14, 54, 0.22], [52, -58, 0.18]] as const) ground.sprite(this.atlas.disc, 270 + dx, y + dy, r, r, 0, 0xb9c9bf, a);
      for (let i = 0; i < 4; i++) { const f = (t - i * 0.12) / 0.6; if (f > 0 && f < 1) fx.sprite(this.atlas.ring, 270, y - f * 420, 1.4 + f * 3, 0.5 + f, 0, tint, 1 - f); }
    } else {
      // Three colours tear away from the black sun.
      const k = Math.min(1, t / 0.7), open = 1 - (1 - k) * (1 - k);
      for (const [i, colour] of [[0, RED], [1, GREEN], [2, 0x5ab8ff]] as const) {
        const a = time * 2 + i * 2.094, off = open * 40, r = 0.4 + open * (4.6 + i * 0.7);
        trails.sprite(this.atlas.shock, SUN.x + Math.cos(a) * off, SUN.y + Math.sin(a) * off, r, r, 0, colour, (1 - k) * 0.95);
        trails.sprite(this.atlas.ring, SUN.x + Math.cos(a) * off, SUN.y + Math.sin(a) * off, r * 0.7, r * 0.7, 0, colour, 1 - k);
      }
    }
  }

  private last(skill: SkillId, on: number, left: number, time: number): void {
    const { under, screen, ground, trails, foeLight } = this.layers, { soft, glow, crystal, solid, disc, corona, edge } = this.atlas, top = -extent.sky;
    // It blinks when it is about to end.
    const a = on * (left > 0 && left < 60 ? 0.6 + 0.4 * Math.sin(time * 22) : 1), tint = SKILL_TINT[skill], mid = (FIELD_H + top) / 2, tall = FIELD_H - top;
    if (skill === 'overdrive') {
      under.sprite(glow, HEART.x, HEART.y - 10, 3.2, 3.4, 0, 0xff5a2a, (0.75 + 0.25 * Math.sin(time * 19)) * a);
      for (let i = 0; i < 16; i++) { const f = (time * (1.4 + noise(i)) + noise(i + 7)) % 1, side = i % 2 ? 1 : -1, x = 270 + side * (190 + noise(i * 5) * 80), y = lerp(960, top, f); trails.line(soft, x, y + 120, x, y, 2, 7, 0xff7a3a, 0, a * 0.7 * (1 - f)); }
      screen.sprite(edge, 270, mid, 570 / edge.w, (tall + 30) / edge.h, 0, 0xff4a1a, 0.4 * a);
    } else if (skill === 'deep-freeze') {
      for (let i = 0; i < 9; i++) {
        const y = top + 60 + (i / 8) * (tall - 260), size = 0.5 + noise(i) * 0.55;
        foeLight.sprite(crystal, 70 * size, y, size, size * a, Math.PI / 2 + (noise(i + 20) - 0.5) * 0.5, 0x8fd8ff, 0.5 * a); foeLight.sprite(crystal, FIELD_W - 70 * size, y + 34, size, size * a, -Math.PI / 2 + (noise(i + 30) - 0.5) * 0.5, 0x8fd8ff, 0.5 * a);
      }
      screen.sprite(edge, 270, mid, 570 / edge.w, (tall + 30) / edge.h, 0, 0x4fb0ff, 0.5 * a);
    } else if (skill === 'eclipse') {
      // The dark lies behind the enemies, so they stand out more, not less.
      ground.sprite(solid, 270, mid, 80, (tall + 60) / 8, 0, 0x05020f, 0.72 * a);
      under.sprite(corona, SUN.x, SUN.y, 1.25, 1.25, time * 0.12, 0xb18cff, 0.95 * a);
      under.sprite(corona, SUN.x, SUN.y, 1.1, 1.1, -time * 0.2, 0xffe6ff, 0.6 * a);
      ground.sprite(disc, SUN.x, SUN.y, 0.98, 0.98, 0, 0x000000, a);
      for (const [i, colour] of [[0, RED], [1, GREEN], [2, 0x5ab8ff]] as const) { const t = time * 1.1 + i * 2.094; under.sprite(glow, SUN.x + Math.cos(t) * 92, SUN.y + Math.sin(t) * 92, 0.7, 0.7, 0, colour, a); }
      screen.sprite(edge, 270, mid, 570 / edge.w, (tall + 30) / edge.h, 0, tint, 0.3 * a);
    } else if (skill === 'swarm' || skill === 'barrage' || skill === 'bulwark') under.sprite(glow, HEART.x, HEART.y - 10, 2.6, 2.6, 0, tint, 0.5 * a);
  }
}

const DROPS = 4, RISE = 0.35, HANG = 0.75, FLY = 1.35;

/** The core an elite leaves: it jumps out, hangs for a moment so it is noticed, then flies to the robot. */
export class Cores {
  private readonly drops = Array.from({ length: DROPS }, () => ({ x: 0, y: 0, age: 9 }));
  private next = 0;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly effects: Effects, private readonly taken: () => void) {}

  clear(): void { for (const d of this.drops) d.age = 9; }

  drop(x: number, y: number): void {
    const d = this.drops[this.next]!;
    this.next = (this.next + 1) % DROPS;
    d.x = clamp(x, 40, FIELD_W - 40); d.y = Math.max(60, y); d.age = 0;
    this.effects.pop(this.atlas.flare, d.x, d.y, 1.2, 3.4, 0.4, 0xffe2a0, 1, 0.3);
  }

  draw(time: number, dt: number): void {
    const { foeLight, marks, trails } = this.layers, { core, glow, flare, soft, ring } = this.atlas;
    for (const d of this.drops) {
      if (d.age >= FLY) continue;
      const t = d.age, up = Math.min(1, t / RISE), rise = (1 - (1 - up) * (1 - up)) * 44, f = clamp((t - HANG) / (FLY - HANG), 0, 1), g = f * f * f;
      const swing = Math.sin(f * Math.PI) * (d.x < 270 ? -70 : 70), x = lerp(d.x, HEART.x, g) + swing * (1 - g), y = lerp(d.y - rise, HEART.y - 10, g), size = (0.4 + 0.75 * up) * (1 - g * 0.35);
      const spin = Math.cos(time * 5);
      if (f > 0) { const b = Math.max(0, f - 0.12), bg = b * b * b, bs = Math.sin(b * Math.PI) * (d.x < 270 ? -70 : 70); trails.line(soft, lerp(d.x, HEART.x, bg) + bs * (1 - bg), lerp(d.y - rise, HEART.y - 10, bg), x, y, 4, 22, 0xffb83a, 0, 1); }
      foeLight.sprite(glow, x, y, 1.1 * size, 1.1 * size, 0, 0xffb83a, 0.95); foeLight.sprite(flare, x, y, 1.6 * size, 1.6 * size, time * 1.5, 0xfff0c0, 0.8);
      if (up >= 1 && f === 0) { const p = (t - RISE) / (HANG - RISE); foeLight.sprite(ring, x, y, 0.3 + p * 0.5, 0.3 + p * 0.5, 0, 0xffd98a, 1 - p); }
      marks.sprite(core, x, y, size * (0.35 + 0.65 * Math.abs(spin)), size, 0, WHITE, 1);
      d.age += dt;
      if (d.age >= FLY) { this.effects.pop(this.atlas.shock, HEART.x, HEART.y, 0.3, 1.8, 0.4, 0xffc65a, 1, 0.2); this.effects.burst(HEART.x, HEART.y, 18, 420, 0.5, 5, 0xffd98a); this.taken(); }
    }
  }
}
