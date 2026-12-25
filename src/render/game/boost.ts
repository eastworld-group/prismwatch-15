import type { Point } from '../../contracts/art';
import type { BoostId, BoostState } from '../../contracts/sim';
import type { Atlas } from './atlas';
import type { Effects } from './effects';
import { clamp, type Layers, lerp, settings, WHITE } from './paint';
import { drawBit } from './pixels';
import type { Lettering } from './text';

export const BOOST: Record<BoostId, { name: string; tint: number }> = {
  overdrive: { name: 'OVERDRIVE', tint: 0xff943e },
  ricochet: { name: 'RICOCHET', tint: 0xffe454 },
  freeze: { name: 'FREEZE', tint: 0x86eaff },
  rain: { name: 'MISSILE RAIN', tint: 0x78f796 },
};

export class Boost {
  private age = 2;
  private caught: BoostId = 'overdrive';

  constructor(private readonly atlas: Atlas, private readonly layers: Layers, private readonly words: Lettering, private readonly heart: Point) {}

  clear(): void { this.age = 2; }

  catch(id: BoostId, effects: Effects, calm: boolean): void {
    this.caught = id;
    this.age = 0;
    const { x, y } = this.heart, { tint } = BOOST[id];
    effects.pop(this.atlas.ring, x, y, 0.38, calm ? 0.9 : 1.6, 0.54, tint, 1, 0.24);
    if (!calm) {
      effects.pop(this.atlas.flare, x, y, 1.7, 3.2, 0.22, WHITE, 1, 0.24);
      effects.pop(this.atlas.glow, x, y, 1.4, 3.2, 0.32, tint, 1, 0.2);
    }
  }

  draw(state: BoostState | null, time: number, dt: number, calm: boolean, quiet = false): void {
    const { heart, layers: { fx, marks }, atlas: { glow, capsule } } = this;
    if (state) {
      const { tint } = BOOST[state.boost];
      if (state.wait > 0) {
        const f = clamp(1 - state.wait / Math.max(1, state.flight), 0, 1), bow = 4 * f * (1 - f);
        const x = lerp(state.x, heart.x, f) + (state.x > heart.x ? -76 : 76) * bow;
        const y = lerp(state.y, heart.y, f) - bow * Math.min(170, 60 + (heart.y - state.y) * 0.19);
        const vx = heart.x - state.x + (state.x > heart.x ? -76 : 76) * 4 * (1 - 2 * f);
        if (!drawBit(marks, `boost-${state.boost}`, x, y, time, calm, vx < 0)) {
          fx.sprite(glow, x, y, 1.25, 1.25, 0, tint, 0.85);
          marks.sprite(capsule, x, y, 1, 1, calm ? 0 : 0.45 * Math.sin(f * Math.PI * 2), tint, 1);
        }
      } else if (state.left > 0) {
        const pulse = calm ? 1 : 1 + 0.08 * Math.sin(time * 6);
        fx.sprite(glow, heart.x, heart.y, 3.4 * pulse, 3.2 * pulse, 0, tint, 0.85);
        // A little coloured light on the brass as well as behind him.
        marks.sprite(glow, heart.x, heart.y, 1.6, 1.6, 0, tint, 0.26 * settings.effects);
      }
    }
    if (quiet) this.age = 2;
    if (this.age >= 0.8) return;
    const { name, tint } = BOOST[this.caught], rise = calm ? 0 : 20 * Math.min(1, this.age * 3);
    this.words.write(marks, name, heart.x, heart.y - 156 - rise, settings.largeText ? 0.53 : 0.44, tint, Math.min(1, (0.8 - this.age) * 3), false, 1);
    this.age += dt;
  }
}
