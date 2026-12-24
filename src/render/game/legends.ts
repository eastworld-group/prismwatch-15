import type { Marvel } from '../../contracts/sim';
import { FIELD_W } from '../../contracts/ids';
import { SHAPES } from '../../data/legends';
import type { Atlas } from './atlas';
import { AMBER, arc, BLUE, clamp, GREEN, ICE, type Layers, lerp, noise, WHITE } from './paint';

/** What the powers of Legendary weapons put on the field. Each has one shape that nothing else has. */
export class Marvels {
  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  draw(list: readonly Marvel[] | undefined, alpha: number, time: number, calm: boolean): void {
    if (!list) return;
    for (const m of list) {
      const age = (m.age + alpha) / 60, fade = clamp(m.left / 14, 0, 1) * clamp(age * 6, 0, 1);
      if ('storm' in m) {
        const { glow, disc, soft } = this.atlas, { shots, fx } = this.layers;
        fx.sprite(glow, m.x, m.y, 1.35, 0.68, 0, BLUE, fade);
        for (const side of [-1, 0, 1]) {
          shots.sprite(disc, m.x + side * 19, m.y - (side ? 6 : 11), 0.25, side ? 0.15 : 0.23, 0, 0x444983, fade);
        }
        fx.line(soft, m.x - 30, m.y, m.x + 30, m.y, 6, 6, ICE, fade, fade);
        continue;
      }
      switch (m.kind) {
        case 'geyser': this.geyser(m, age, fade); break;
        case 'star': this.star(m, m.age + alpha, fade); break;
        case 'bird': this.bird(m, time, alpha, calm); break;
        case 'carousel': this.carousel(m, time, fade); break;
        case 'portal': this.portal(m, time, fade); break;
        case 'finale': this.finale(m, age, fade); break;
        case 'orb': this.orb(m, time, fade, calm); break;
        case 'mirror': this.mirror(m, time, fade); break;
        case 'palace': this.palace(m, age, fade); break;
        case 'train': this.train(m, alpha, time); break;
        case 'crown': this.crown(m, time, fade, calm); break;
        case 'dance': this.dance(m, time, fade, calm); break;
      }
    }
  }

  /** A dark crater with a column of sparks. */
  private geyser(m: Marvel, age: number, fade: number): void {
    const { ground, fx, trails } = this.layers, { disc, glow, flame } = this.atlas, k = m.size / 80;
    ground.sprite(disc, m.x, m.y, k * 0.42, k * 0.2, 0, 0x1c0a08, 0.8 * fade);
    trails.sprite(glow, m.x, m.y, k * 0.7, k * 0.36, 0, 0xff7a2c, fade);
    fx.sprite(flame, m.x, m.y - 44 * k, 1.1 * k, 2 * k, 0, 0xffb347, 0.85 * fade);
    for (let i = 0; i < 9; i++) {
      const f = (age * 1.9 + i / 9) % 1, side = noise(i + m.id) - 0.5, x = m.x + side * 130 * k * f, y = m.y - Math.sin(f * Math.PI) * 120 * k;
      fx.sprite(flame, x, y, 0.62 * (1 - f * 0.5), 0.75 * (1 - f * 0.5), side * f * 2, i % 2 ? 0xffd27a : 0xff7a2c, fade * (1 - f * 0.6));
    }
  }

  /** Beams of the footlights, one after the other, until the star is closed. */
  private star(m: Marvel, age: number, fade: number): void {
    const { fx, trails } = this.layers, { soft, flare } = this.atlas, points = m.n === 8 ? SHAPES.star8 : SHAPES.star5, drawn = age / 5 - 0.4;
    for (let i = 0; i < m.n && i < drawn; i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[(i + 1) % m.n]!, f = clamp(drawn - i, 0, 1);
      const x0 = m.x + ax * m.size, y0 = m.y + ay * m.size, x1 = lerp(x0, m.x + bx * m.size, f), y1 = lerp(y0, m.y + by * m.size, f);
      trails.line(soft, x0, y0, x1, y1, 38, 38, 0xff5a47, 0.75 * fade, 0.75 * fade);
      fx.line(soft, x0, y0, x1, y1, 10, 10, 0xfff0c8, fade, fade);
      fx.sprite(flare, x0, y0, 0.7, 0.7, age * 0.05, 0xffd98a, fade);
    }
  }

  /** Two wings of flame that beat, a bright body and a long tail. */
  private bird(m: Marvel, time: number, alpha: number, calm: boolean): void {
    const { fx, trails } = this.layers, { flame, glow, soft, flare } = this.atlas, x = m.x + m.dx * 6.5 * alpha, y = m.y + m.dy * 6.5 * alpha, k = m.size / 50;
    const beat = calm ? 0.5 : 0.5 + 0.35 * Math.sin(time * 13), nx = -m.dy, ny = m.dx;
    trails.line(soft, x - m.dx * 170 * k, y - m.dy * 170 * k, x, y, 6, 70 * k, 0xff5a1e, 0, 0.9);
    trails.sprite(glow, x, y, 1.5 * k, 1.5 * k, 0, 0xff7a2c, 1);
    for (const side of [-1, 1]) for (let i = 1; i < 6; i++) {
      const far = i * 21 * k * side, back = (i * i * 4.6 - i * 9) * beat * k, px = x + nx * far - m.dx * back, py = y + ny * far - m.dy * back;
      fx.sprite(flame, px, py, 1.15 * k, (1.75 - i * 0.2) * k, Math.atan2(m.dy, m.dx) + Math.PI / 2 + side * (0.25 + beat * 0.5), i % 2 ? 0xffb347 : 0xff7a2c, 1);
    }
    fx.sprite(flame, x, y, 1.1 * k, 2.3 * k, Math.atan2(m.dy, m.dx) + Math.PI / 2, 0xfff0b0, 1);
    fx.sprite(flare, x + m.dx * 26 * k, y + m.dy * 26 * k, 0.6, 0.6, time * 3, WHITE, 1);
  }

  /** Painted blades on a ring, like horses. */
  private carousel(m: Marvel, time: number, fade: number): void {
    const { shots, trails, fx } = this.layers, { blade, solid, glow } = this.atlas, start = Math.atan2(m.dy, m.dx), open = m.size * (0.4 + 0.6 * fade);
    arc(trails, solid, m.x, m.y, open - 2, open + 2, 0, Math.PI * 2, 30, 0xbfa0ff, 0.6 * fade);
    for (let i = 0; i < m.n; i++) {
      const a = start + i * Math.PI * 2 / m.n, x = m.x + Math.cos(a) * open, y = m.y + Math.sin(a) * open;
      arc(fx, solid, m.x, m.y, open - 7, open + 7, a - 0.5, a, 5, 0x5ab8ff, 0, 0.7 * fade);
      trails.sprite(glow, x, y, 0.8, 0.8, 0, i % 2 ? 0x5ab8ff : 0xbfa0ff, 0.8 * fade);
      shots.sprite(blade, x, y, 0.85, 0.85, time * 22 + i, WHITE, fade);
    }
  }

  /** A trap door in the sky: where machines went in, and where they fall out. */
  private portal(m: Marvel, time: number, fade: number): void {
    const { fx, ground } = this.layers, { disc, ring, swirl } = this.atlas, k = m.size / 80, open = Math.sin(clamp(m.left / 30, 0, 1) * Math.PI);
    ground.sprite(disc, m.x, m.y, k * 1.3 * open, k * 0.5 * open, 0, 0x12051f, fade);
    fx.sprite(swirl, m.x, m.y, k * open, k * 0.42 * open, time * 9, 0xc79bff, fade);
    fx.sprite(ring, m.x, m.y, k * 1.3 * open, k * 0.5 * open, 0, 0xf0dcff, fade);
  }

  /** The blasts are ordinary ones. Only a trail runs from the middle to where the next one goes up. */
  private finale(m: Marvel, age: number, fade: number): void {
    const { fx } = this.layers, { soft, star } = this.atlas, k = Math.floor(age * 20), ring = 1 + Math.floor(k / 8), [x, y] = SHAPES.star8[k * 3 % 8]!, far = 74 * Math.min(ring, m.n);
    fx.line(soft, m.x, m.y, m.x + x * far, m.y + y * far, 3, 10, [GREEN, AMBER, 0xff62dc, BLUE][k % 4]!, 0, fade);
    fx.sprite(star, m.x, m.y, 1.3, 1.3, age * 4, 0xffe9a8, fade);
  }

  /** A ball of light that crackles. */
  private orb(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { glow, flare, soft, ring } = this.atlas, beat = calm ? 1 : 1 + 0.12 * Math.sin(time * 21 + m.id);
    trails.sprite(glow, m.x, m.y, 1.7 * beat, 1.7 * beat, 0, 0x4bff8e, 0.9 * fade);
    fx.sprite(glow, m.x, m.y, 0.62 * beat, 0.62 * beat, 0, 0xeafff0, fade);
    fx.sprite(ring, m.x, m.y, 0.3 * beat, 0.3 * beat, 0, 0xb4ffd0, fade);
    fx.sprite(flare, m.x, m.y, 0.9, 0.9, time * 5, 0xd6ffe0, 0.8 * fade);
    for (let i = 0; i < 4; i++) {
      const a = noise(i + Math.floor(time * 14) * 5 + m.id) * 6.283, b = a + 0.7;
      fx.line(soft, m.x + Math.cos(a) * 16, m.y + Math.sin(a) * 16, m.x + Math.cos(b) * 34, m.y + Math.sin(b) * 34, 4, 2, 0xc9ffd8, fade, 0);
    }
  }

  /** A ball of small mirrors on a string, with its beams. */
  private mirror(m: Marvel, time: number, fade: number): void {
    const { fx, trails, shots } = this.layers, { soft, disc, cell, glow } = this.atlas, start = Math.atan2(m.dy, m.dx);
    for (let i = 0; i < m.n; i++) {
      const a = start + i * Math.PI * 2 / m.n, x = m.x + Math.cos(a) * m.size, y = m.y + Math.sin(a) * m.size, tint = [ICE, 0xffc6f0, 0xfff0b0, 0xb8ffd8][i % 4]!;
      trails.line(soft, m.x, m.y, x, y, 12, 46, tint, 0.75 * fade, 0.16 * fade);
      fx.line(soft, m.x, m.y, x, y, 5, 9, WHITE, 0.9 * fade, 0.25 * fade);
    }
    shots.line(soft, m.x, -60, m.x, m.y - 22, 2, 2, 0xb9c9d6, fade, fade);
    trails.sprite(glow, m.x, m.y, 1.3, 1.3, 0, ICE, 0.9 * fade);
    shots.sprite(disc, m.x, m.y, 0.31, 0.31, 0, 0x8fb0c8, fade);
    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3) - 1, turn = (i % 3 + time * 1.2) % 3 / 3 * 2 - 1, wide = Math.sqrt(1 - row * row * 0.45);
      shots.sprite(cell, m.x + turn * 20 * wide, m.y + row * 13, 0.2 * (1.1 - Math.abs(turn)), 0.2, 0, noise(i + Math.floor(time * 8)) > 0.6 ? WHITE : 0xc9e8ff, fade);
    }
  }

  /** Towers of ice from side to side. */
  private palace(m: Marvel, age: number, fade: number): void {
    const { foes, trails, fx } = this.layers, { crystal, soft } = this.atlas, up = clamp(age * 5, 0, 1);
    trails.line(soft, -20, m.y + 12, FIELD_W + 20, m.y + 12, 90, 90, 0x5ab8ff, 0.7 * fade, 0.7 * fade);
    for (let i = 0; i < 13; i++) {
      const tall = (i % 3 === 0 ? 0.62 : i % 3 === 1 ? 0.42 : 0.5) * up;
      foes.sprite(crystal, 6 + i * 44, m.y + 58 - 95 * tall, 0.62, tall, (noise(i) - 0.5) * 0.12, 0xd6f3ff, 0.95 * fade);
    }
    fx.line(soft, -20, m.y + 50, FIELD_W + 20, m.y + 50, 44, 44, 0xbfeaff, 0.75 * fade, 0.75 * fade);
    fx.line(soft, -20, m.y + 4, FIELD_W + 20, m.y + 4, 7, 7, WHITE, 0.8 * fade, 0.8 * fade);
  }

  /** Iron wagons with a lit window and a gun each, the engine in front with steam. */
  private train(m: Marvel, alpha: number, time: number): void {
    const { shots, fx, trails, ground } = this.layers, { solid, disc, soft, glow, smoke, slug } = this.atlas, x0 = m.x + m.dx * 2.6 * alpha, y = m.y;
    shots.line(solid, -20, y + 17, FIELD_W + 20, y + 17, 3, 3, 0x6b5a48, 0.9, 0.9);
    for (let k = m.n - 1; k >= 0; k--) {
      const x = x0 - k * m.size, engine = !k;
      if (x < -60 || x > FIELD_W + 60) continue;
      shots.sprite(solid, x, y - 3, 6.9, engine ? 3.4 : 4.1, 0, 0x130d12, 1);
      shots.sprite(solid, x, y - 3, 6.2, engine ? 2.7 : 3.4, 0, engine ? 0x7a2f2a : 0x2f4a4c, 1);
      shots.sprite(solid, x, y - 14, 6.6, 0.5, 0, 0xd8a24a, 1);
      for (const side of [-15, 0, 15]) { shots.sprite(disc, x + side, y + 13, 0.085, 0.085, 0, 0x130d12, 1); shots.sprite(disc, x + side, y + 13, 0.045, 0.045, 0, 0xd8a24a, 1); }
      shots.sprite(solid, x - 8, y - 4, 1.5, 1.1, 0, 0xffd98a, 1);
      shots.sprite(solid, x + 9, y - 4, 1.5, 1.1, 0, 0xffd98a, 1);
      shots.sprite(slug, x, y - 24, 0.9, 1, 0, WHITE, 1);
      trails.sprite(glow, x, y - 4, 0.7, 0.4, 0, AMBER, 0.7);
      if (!engine) continue;
      shots.sprite(solid, x + 17, y - 22, 1.1, 1.7, 0, 0x130d12, 1);
      fx.line(soft, x + 26, y - 2, x + 150, y - 6, 8, 60, 0xffe2a0, 0.8, 0);
      for (let i = 0; i < 5; i++) { const f = (time * 1.3 + i / 5) % 1; ground.sprite(smoke, x + 17 - f * 70, y - 34 - f * 46, 0.3 + f * 0.7, 0.3 + f * 0.7, i, 0xd9e2dc, 0.7 * (1 - f)); }
    }
  }

  /** A planet of light with a tilted ring round it. */
  private crown(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { solid, glow, ring } = this.atlas, beat = calm ? 1 : 1 + 0.03 * Math.sin(time * 9), r = m.size * beat;
    trails.sprite(glow, m.x, m.y, r / 34, r / 34, 0, 0x5dff9e, 0.3 * fade);
    arc(fx, solid, m.x, m.y, r - 4, r, 0, Math.PI * 2, 40, 0x5dff9e, 0.85 * fade);
    arc(fx, solid, m.x, m.y, r - 2.6, r - 1, 0, Math.PI * 2, 40, 0xe9fff2, fade);
    fx.sprite(ring, m.x, m.y, r / 60, r / 230, -0.35, 0xffe9a8, fade);
    fx.sprite(ring, m.x, m.y, r / 68, r / 290, -0.35, 0x9dffd2, fade);
    for (let i = 0; i < 3; i++) { const a = time * 3 + i * 2.094, x = Math.cos(a) * r * 1.32, y = Math.sin(a) * r * 0.34; fx.sprite(glow, m.x + x * 0.94 + y * 0.34, m.y - x * 0.34 + y * 0.94, 0.26, 0.26, 0, WHITE, fade); }
  }

  /** Notes that rise from the city while everything dances. */
  private dance(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { solid, disc, soft } = this.atlas, swing = calm ? 0 : Math.sin(time * 12.5);
    for (const [i, x] of [90, 270, 450].entries()) trails.line(soft, x, 880, x + swing * 60 * (i - 1 || 0.5), 60, 10, 150, [0xff62dc, 0xffe14d, 0x5ab8ff][i]!, 0.5 * fade, 0.1 * fade);
    for (let i = 0; i < 12; i++) {
      const f = (time * 0.7 + noise(i + m.id)) % 1, x = 24 + noise(i * 7) * (FIELD_W - 48) + Math.sin(f * 9 + i) * 12, y = 830 - f * 700, a = Math.sin(f * Math.PI) * fade, tint = [0xffe14d, 0xff9ae6, 0x9fdcff][i % 3]!;
      fx.sprite(disc, x, y, 0.075, 0.055, -0.3, tint, a);
      fx.sprite(solid, x + 5.4, y - 11, 0.24, 2.7, 0, tint, a);
      fx.sprite(solid, x + 9, y - 21, 1, 0.5, 0.45, tint, a);
    }
  }
}
