import { FIELD_W } from '../../contracts/ids';
import type { Atlas } from './atlas';
import { clamp, type Layers, noise, WHITE } from './paint';

export const SCARS = 12;
/** Seconds the roofs burn. */
const BURN = 7;

interface Scar { x: number; y: number; size: number; seed: number; age: number }

/** What the city has suffered: dark craters that stay for the whole run, burning at first. */
export class Scars {
  private readonly list: Scar[] = [];
  private count = 0;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  clear(): void { this.list.length = 0; }
  get places(): readonly { readonly x: number }[] { return this.list; }

  /** `force` is 0 to 1. A hit on an old scar makes it bigger. */
  hit(x: number, force: number): void {
    const seed = ++this.count, near = this.list.find((s) => Math.abs(s.x - x) < 26);
    if (near) { near.size = Math.min(1.5, near.size + 0.14 + force * 0.16); near.age = 0; return; }
    if (this.list.length >= SCARS) this.list.shift();
    this.list.push({ x: clamp(x, 12, FIELD_W - 12), y: 866 + noise(seed) * 14, size: 0.55 + force * 0.5, seed, age: 0 });
  }

  draw(time: number, dt: number): void {
    const { ground, under } = this.layers, { scar, glow, flame } = this.atlas;
    for (const s of this.list) {
      const heat = clamp(1 - s.age / BURN, 0, 1), { x, y, size } = s, flip = s.seed % 2 ? 1 : -1;
      s.age += dt;
      ground.sprite(scar, x, y, size * flip, size, 0, WHITE, 1);
      // Embers never go out completely.
      under.sprite(glow, x, y - 2 * size, size * 0.62, size * 0.26, 0, 0xff5a1e, 0.16 + 0.6 * heat + 0.05 * Math.sin(time * 5 + s.seed));
      if (heat <= 0) continue;
      const fade = Math.min(1, heat * 2.5);
      for (let i = 0; i < 7; i++) {
        const f = (time * (0.4 + noise(i * 3 + s.seed) * 0.4) + i * 0.37) % 1, tall = noise(i * 7 + s.seed), high = size * (0.16 + 0.42 * tall * tall) * fade * (0.55 + 0.6 * Math.sin(f * Math.PI));
        under.sprite(flame, x + (noise(i * 5 + s.seed) - 0.5) * 42 * size, y - 3 * size - high * 19, high * 0.6, high * (1.1 + 0.4 * f), Math.sin(time * 7 + i * 2) * 0.2, i % 3 ? 0xff7022 : 0xffb84a, 0.85 * fade);
      }
    }
  }
}
