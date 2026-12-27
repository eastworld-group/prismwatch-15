import type { Marvel } from '../../contracts/sim';
import { FIELD_W } from '../../contracts/ids';
import { SHAPES } from '../../data/legends';
import type { Atlas } from './atlas';
import { AMBER, arc, BLUE, clamp, ICE, type Layers, lerp, noise, WHITE } from './paint';

const SIDES = [-1, 1];
const PRISM = [ICE, 0xffc6f0, 0xfff0b0, 0xb8ffd8], NOTES = [0xffe14d, 0xff9ae6, 0x9fdcff];

/** What the powers of Legendary weapons put on the field. Each has one shape that nothing else has. */
export class Marvels {
  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  draw(list: readonly Marvel[] | undefined, alpha: number, time: number, calm: boolean, quiet = false): void {
    if (!list) return;
    if (calm) time = alpha = 0;
    const strength = quiet ? .56 : calm ? .7 : 1;
    for (const m of list) {
      const age = (m.age + alpha) / 60;
      const envelope = clamp(Math.min(m.left / 14, age * 6), 0, 1);
      const fade = strength * envelope * envelope * (3 - 2 * envelope);
      if ('storm' in m) {
        const { glow, disc, soft } = this.atlas, { shots, fx } = this.layers;
        fx.sprite(glow, m.x, m.y, 1.35, 0.68, 0, BLUE, fade);
        for (let side = -1; side <= 1; side++) {
          shots.sprite(disc, m.x + side * 19, m.y - (side ? 6 : 11), 0.25, side ? 0.15 : 0.23, 0, 0x444983, fade);
        }
        fx.line(soft, m.x - 30, m.y, m.x + 30, m.y, 6, 6, ICE, fade, fade);
        continue;
      }
      switch (m.kind) {
        case 'geyser': this.geyser(m, time, fade); break;
        case 'star': this.star(m, calm ? 60 : m.age + alpha, fade); break;
        case 'bird': this.bird(m, time, alpha, calm, fade); break;
        case 'carousel': this.carousel(m, time, fade, calm); break;
        case 'portal': this.portal(m, time, fade, calm); break;
        case 'finale': this.finale(m, calm ? .5 : age, fade); break;
        case 'orb': this.orb(m, time, fade, calm); break;
        case 'mirror': this.mirror(m, time, fade, calm); break;
        case 'palace': this.palace(m, calm ? 1 : age, fade); break;
        case 'train': this.train(m, alpha, fade); break;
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
    fx.sprite(this.atlas.ring, m.x, m.y, k * .66, k * .21, 0, 0xffad46, fade);
    fx.sprite(glow, m.x, m.y - 22 * k, k, k, 0, 0xff6d26, .72 * fade);
    for (let i = 0; i < 9; i++) {
      const f = (age * .63 + i / 9) % 1, side = noise(i + m.id) - 0.5, x = m.x + side * 130 * k * f, y = m.y - Math.sin(f * Math.PI) * 120 * k;
      fx.sprite(flame, x, y, 0.62 * (1 - f * 0.5), 0.75 * (1 - f * 0.5), side * f * 2, i % 2 ? 0xffd27a : 0xff7a2c, fade * Math.sin(f * Math.PI));
    }
  }

  /** Beams of the footlights, one after the other, until the star is closed. */
  private star(m: Marvel, age: number, fade: number): void {
    const { fx, trails } = this.layers, { soft, flare } = this.atlas, points = m.n === 8 ? SHAPES.star8 : SHAPES.star5, drawn = age / 5 - 0.4;
    for (let i = 0; i < m.n && i < drawn; i++) {
      const [ax, ay] = points[i]!, [bx, by] = points[(i + 1) % m.n]!, f = clamp(drawn - i, 0, 1);
      const x0 = m.x + ax * m.size, y0 = m.y + ay * m.size, x1 = lerp(x0, m.x + bx * m.size, f), y1 = lerp(y0, m.y + by * m.size, f);
      trails.line(soft, x0, y0, x1, y1, 22, 22, 0xff5a47, 0.56 * fade, 0.56 * fade);
      fx.line(soft, x0, y0, x1, y1, 5, 5, 0xfff0c8, fade, fade);
      fx.sprite(flare, x0, y0, 0.7, 0.7, age * 0.05, 0xffd98a, fade);
    }
  }

  /** A swept arc of flame around a bead of white heat. */
  private bird(m: Marvel, time: number, alpha: number, calm: boolean, fade: number): void {
    const { fx, trails } = this.layers, { glow, soft, flare } = this.atlas;
    const x = m.x + m.dx * 6.5 * alpha, y = m.y + m.dy * 6.5 * alpha, k = m.size / 50;
    const lift = calm ? .5 : .5 + .2 * Math.sin(time * 3);
    trails.sprite(glow, x, y, 1.6 * k, 1.6 * k, 0, 0xff772e, fade);
    for (const side of SIDES) {
      let px = x, py = y;
      for (let i = 1; i <= 5; i++) {
        const far = i * 20 * k * side, back = (i * i * 5 - i * 10) * lift * k;
        const u = x - m.dy * far - m.dx * back, v = y + m.dx * far - m.dy * back;
        trails.line(soft, px, py, u, v, 42 - 7 * i, 35 - 7 * i, 0xff752e, fade, fade);
        fx.line(soft, px, py, u, v, 12 - 2 * i, 10 - 2 * i, 0xffeb99, fade, fade);
        px = u; py = v;
      }
    }
    fx.sprite(flare, x, y, .87, .87, time, WHITE, fade);
  }

  /** Painted blades on a ring, like horses. */
  private carousel(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { shots, trails, fx } = this.layers, { blade, solid, glow } = this.atlas, start = calm ? 0 : Math.atan2(m.dy, m.dx), open = m.size * (calm ? 1 : .7 + .3 * Math.min(1, m.age / 12));
    arc(trails, solid, m.x, m.y, open - 2, open + 2, 0, Math.PI * 2, 30, 0xbfa0ff, 0.6 * fade);
    for (let i = 0; i < m.n; i++) {
      const a = start + i * Math.PI * 2 / m.n, x = m.x + Math.cos(a) * open, y = m.y + Math.sin(a) * open;
      arc(fx, solid, m.x, m.y, open - 7, open + 7, a - 0.5, a, 5, 0x5ab8ff, 0, 0.7 * fade);
      trails.sprite(glow, x, y, 0.8, 0.8, 0, i % 2 ? 0x5ab8ff : 0xbfa0ff, 0.8 * fade);
      shots.sprite(blade, x, y, 0.85, 0.85, time * 2 + i, WHITE, fade);
    }
  }

  /** A trap door in the sky: where machines went in, and where they fall out. */
  private portal(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, ground } = this.layers, { disc, ring, swirl } = this.atlas, k = m.size / 80, open = calm ? 1 : .48 + .52 * Math.min(1, m.age / 10, m.left / 12);
    fx.sprite(this.atlas.glow, m.x, m.y, k * 2.1, k, 0, 0x945cff, fade * .54);
    fx.sprite(ring, m.x, m.y, k * 1.46 * open, k * .62 * open, -.12, 0x967fff, fade * .64);
    ground.sprite(disc, m.x, m.y, k * 1.3 * open, k * 0.5 * open, 0, 0x12051f, fade);
    fx.sprite(swirl, m.x, m.y, k * open, k * 0.42 * open, Math.sin(time) * .18, 0xc79bff, fade);
    fx.sprite(ring, m.x, m.y, k * 1.3 * open, k * 0.5 * open, 0, 0xf0dcff, fade);
  }

  /** A rosette opens one petal at a time. No alternating bright spokes. */
  private finale(m: Marvel, age: number, fade: number): void {
    const { fx, trails } = this.layers, { soft, star, glow } = this.atlas;
    const far = 74 * Math.min(m.n, 1 + age * 2.5);
    trails.sprite(glow, m.x, m.y, 1.2, 1.2, 0, AMBER, .62 * fade);
    for (let i = 0; i < 8; i++) {
      const [x, y] = SHAPES.star8[i]!, f = clamp(age * 4 - i * .13, 0, 1);
      const u = m.x + x * far * f, v = m.y + y * far * f;
      trails.line(soft, m.x, m.y, u, v, 3, 12, PRISM[i % 4]!, 0, .52 * fade * f);
      fx.sprite(star, u, v, .64, .64, i, PRISM[i % 4]!, fade * f);
    }
    fx.sprite(star, m.x, m.y, 1.3, 1.3, age * .7, 0xffe9a8, fade);
  }

  /** A ball of light that crackles. */
  private orb(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { glow, flare, soft, ring } = this.atlas, beat = calm ? 1 : 1 + 0.12 * Math.sin(time * 2 + m.id);
    trails.sprite(glow, m.x, m.y, 1.7 * beat, 1.7 * beat, 0, 0x4bff8e, 0.9 * fade);
    fx.sprite(glow, m.x, m.y, 0.62 * beat, 0.62 * beat, 0, 0xeafff0, fade);
    fx.sprite(ring, m.x, m.y, 0.3 * beat, 0.3 * beat, 0, 0xb4ffd0, fade);
    fx.sprite(flare, m.x, m.y, 0.9, 0.9, time * .88, 0xd6ffe0, 0.8 * fade);
    for (let i = 0; i < 4; i++) {
      const a = time * 1.3 + i * 1.571 + m.id, b = a + 0.7;
      fx.line(soft, m.x + Math.cos(a) * 16, m.y + Math.sin(a) * 16, m.x + Math.cos(b) * 34, m.y + Math.sin(b) * 34, 4, 2, 0xc9ffd8, fade, 0);
    }
  }

  /** A ball of small mirrors on a string, with its beams. */
  private mirror(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails, shots } = this.layers, { soft, disc, cell, glow } = this.atlas, start = calm ? 0 : Math.atan2(m.dy, m.dx);
    for (let i = 0; i < m.n; i++) {
      const a = start + i * Math.PI * 2 / m.n, x = m.x + Math.cos(a) * m.size, y = m.y + Math.sin(a) * m.size, tint = PRISM[i % 4]!;
      trails.line(soft, m.x, m.y, x, y, 12, 46, tint, 0.75 * fade, 0.16 * fade);
      fx.line(soft, m.x, m.y, x, y, 5, 9, WHITE, 0.9 * fade, 0.25 * fade);
    }
    shots.line(soft, m.x, -60, m.x, m.y - 22, 2, 2, 0xb9c9d6, fade, fade);
    trails.sprite(glow, m.x, m.y, 1.3, 1.3, 0, ICE, 0.9 * fade);
    shots.sprite(disc, m.x, m.y, 0.31, 0.31, 0, 0x8fb0c8, fade);
    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3) - 1, turn = (i % 3 + time * 1.2) % 3 / 3 * 2 - 1, wide = Math.sqrt(1 - row * row * 0.45);
      shots.sprite(cell, m.x + turn * 20 * wide, m.y + row * 13, 0.2 * (1.1 - Math.abs(turn)), 0.2, 0, noise(i) > 0.6 ? WHITE : 0xc9e8ff, fade);
    }
  }

  /** Towers of ice from side to side. */
  private palace(m: Marvel, age: number, fade: number): void {
    const { shots, trails, fx } = this.layers, { crystal, soft } = this.atlas, up = clamp(age * 5, 0, 1);
    trails.line(soft, -20, m.y + 12, FIELD_W + 20, m.y + 12, 64, 64, 0x5ab8ff, 0.36 * fade, 0.36 * fade);
    for (let i = 0; i < 13; i++) {
      const tall = (i % 3 === 0 ? 0.62 : i % 3 === 1 ? 0.42 : 0.5) * up;
      shots.sprite(crystal, 6 + i * 44, m.y + 58 - 95 * tall, 0.62, tall, (noise(i) - 0.5) * 0.12, 0xd6f3ff, 0.95 * fade);
    }
    fx.line(soft, -20, m.y + 50, FIELD_W + 20, m.y + 50, 44, 44, 0xbfeaff, 0.75 * fade, 0.75 * fade);
    fx.line(soft, -20, m.y + 4, FIELD_W + 20, m.y + 4, 7, 7, WHITE, 0.8 * fade, 0.8 * fade);
  }

  /** Brass-rimmed carriages with lit windows, the engine in front under a warm headlamp. */
  private train(m: Marvel, alpha: number, fade: number): void {
    const { shots, fx, trails } = this.layers, { engineCar, lampCar, soft, glow } = this.atlas, x0 = m.x + m.dx * 2.6 * alpha, y = m.y;
    trails.line(soft, -20, y + 18, FIELD_W + 20, y + 18, 5, 5, AMBER, .65 * fade, .65 * fade);
    for (let k = m.n - 1; k >= 0; k--) {
      const x = x0 - k * m.size, engine = !k;
      if (x < -60 || x > FIELD_W + 60) continue;
      shots.sprite(engine ? engineCar : lampCar, x, y, 1, 1, 0, WHITE, fade);
      fx.sprite(glow, x - (engine ? 12 : 0), y - 8, engine ? .45 : .74, .32, 0, AMBER, .54 * fade);
      if (!engine) continue;
      fx.line(soft, x + 26, y - 2, x + 150, y - 6, 6, 43, 0xffe2a0, 0.62 * fade, 0);
      fx.sprite(this.atlas.flare, x + 26, y - 2, .84, .62, 0, 0xffdc93, fade);
    }
  }

  /** A planet of light with a tilted ring round it. */
  private crown(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { solid, glow, ring } = this.atlas, beat = calm ? 1 : 1 + 0.03 * Math.sin(time * 1.8), r = m.size * beat;
    trails.sprite(glow, m.x, m.y, r / 34, r / 34, 0, 0x5dff9e, 0.3 * fade);
    arc(fx, solid, m.x, m.y, r - 4, r, 0, Math.PI * 2, 40, 0x5dff9e, 0.85 * fade);
    arc(fx, solid, m.x, m.y, r - 2.6, r - 1, 0, Math.PI * 2, 40, 0xe9fff2, fade);
    fx.sprite(ring, m.x, m.y, r / 60, r / 230, -0.35, 0xffe9a8, fade);
    fx.sprite(ring, m.x, m.y, r / 68, r / 290, -0.35, 0x9dffd2, fade);
    for (let i = 0; i < 3; i++) { const a = time * .63 + i * 2.094, x = Math.cos(a) * r * 1.32, y = Math.sin(a) * r * 0.34; fx.sprite(glow, m.x + x * 0.94 + y * 0.34, m.y - x * 0.34 + y * 0.94, 0.26, 0.26, 0, WHITE, fade); }
  }

  /** Notes that rise from the city while everything dances. */
  private dance(m: Marvel, time: number, fade: number, calm: boolean): void {
    const { fx, trails } = this.layers, { musicNote, soft } = this.atlas, swing = calm ? 0 : Math.sin(time * 1.6);
    for (let i = 0; i < 3; i++) {
      const x = 90 + 180 * i;
      trails.line(soft, x, 880, x + swing * 60 * (i - 1 || .5), 60, 10, 115, NOTES[i]!, .34 * fade, .08 * fade);
    }
    for (let i = 0; i < 12; i++) {
      const f = (time * 0.17 + noise(i + m.id)) % 1, x = 24 + noise(i * 7) * (FIELD_W - 48) + Math.sin(f * 9 + i) * 12, y = 830 - f * 700, a = Math.sin(f * Math.PI) * fade, tint = NOTES[i % 3]!;
      trails.sprite(this.atlas.glow, x, y, .48, .48, 0, tint, a * .58);
      fx.sprite(musicNote, x + 4, y - 10, 1, 1, swing * .12, tint, a);
    }
  }
}
