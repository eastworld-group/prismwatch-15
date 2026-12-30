import type { WeaponId } from '../../contracts/ids';
import type { Atlas } from './atlas';
import { TUNING } from '../../data';
import { clamp, type Layers, settings } from './paint';

/** What each main weapon throws on the city. The laser and the lightning bring a light of their own. */
const LAMP: Partial<Record<WeaponId, readonly [tint: number, force: number]>> = {
  popgun: [0xffa040, 0.55], 'seeker-missiles': [0xff8a34, 0.8], 'siege-rocket': [0xff7a2c, 0.75], 'scorch-jet': [0xff6a20, 1.1], 'cryo-beam': [0x3f9cff, 0.95], 'buzz-blade': [0x3f9cff, 0.8],
  'gravity-charge': [0x8a4cff, 0.95], 'rail-driver': [0xffc85a, 0.8], 'ray-gun': [0x2fd07a, 0.85], 'sonic-horn': [0x2fc8c0, 0.85], 'shield-pylon': [0x3f9cff, 0.7],
};
export const lampOf = (id: WeaponId | undefined, icy: boolean) => id === 'lance-laser' && icy ? LAMP['cryo-beam'] : id && LAMP[id];

/** How long the light holds after a shot, in real seconds, before it goes. Any quick gun keeps it steady, so the houses never flicker. */
const HOLD = 0.62;

/** The smoke, the houses and the deck take the colour of his shots. It comes softly, glides to where they land, and goes slowly. */
export class Daylight {
  private power = 0;
  private goal = 0;
  private left = 0;
  private at = 270;
  private to = 270;
  private tint = 0;
  private readonly rgb = [0, 0, 0];

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  clear(): void { this.power = this.goal = this.left = 0; }

  ask(tint: number, force: number, x?: number): void {
    if (this.power < 0.03) { for (let i = 0; i < 3; i++) this.rgb[i] = (tint >> (16 - 8 * i)) & 255; if (x !== undefined) this.at = x; }
    this.goal = this.left > 0 ? Math.max(this.goal, force) : force;
    this.left = HOLD; this.tint = tint;
    if (x !== undefined) this.to = clamp(x, 60, 480);
  }

  /** `warning`: a boss is about to strike. Nothing may compete with that. */
  draw(dt: number, calm: boolean, warning: boolean): void {
    if (calm) { this.clear(); return; }
    this.left = warning ? 0 : this.left - dt;
    if (this.left <= 0) this.goal = 0;
    this.power += (this.goal - this.power) * (1 - Math.exp(-(this.goal > this.power ? 9 : 2.6) * dt));
    if (this.power < 0.02) return;
    const { under, fx } = this.layers, { glow } = this.atlas, { rgb } = this, ease = 1 - Math.exp(-3 * dt), a = this.power * (settings.flashes ? 1 : 0.4) * (fx.strength ?? 1);
    this.at += (this.to - this.at) * ease;
    for (let i = 0; i < 3; i++) rgb[i]! += (((this.tint >> (16 - 8 * i)) & 255) - rgb[i]!) * ease;
    const tint = (Math.round(rgb[0]!) << 16) | (Math.round(rgb[1]!) << 8) | Math.round(rgb[2]!);
    under.sprite(glow, 270 + (this.at - 270) * 0.35, TUNING.gun.y - 40, 5.4, 4.6, 0, tint, 0.62 * a);
    under.sprite(glow, this.at, TUNING.gun.y - 330, 4.2, 6.2, 0, tint, 0.36 * a);
    under.sprite(glow, 270, TUNING.gun.y + 125, 6.4, 1.1, 0, tint, 0.55 * a);
  }
}
