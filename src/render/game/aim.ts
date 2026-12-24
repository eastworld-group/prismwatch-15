import type { AimState } from '../../contracts/sim';
import { TUNING } from '../../data/tuning';
import type { Atlas } from './atlas';
import { BLUE, clamp, ICE, type Layers, WHITE } from './paint';

const SIDES = [-1.15, 1.15] as const;
/**
 * The drawn muzzle lies a little beside the true line of fire. The guide and the slugs reach that line after this distance, in the same
 * way. It is long, so that nobody sees them turn. The guide itself never turns: it goes straight on and fades away.
 */
export const JOIN = 520;
const LENGTH = 800, STRIPS = 10;
/** The gun turns this far to each side: 80 degrees. */
export const AIM_LIMIT = (80 * Math.PI) / 180;

/** Where the gun points, in radians from straight up. Right is positive. */
export const angleTo = (x: number, y: number): number => clamp(Math.atan2(x - TUNING.gun.x, TUNING.gun.y - y), -AIM_LIMIT, AIM_LIMIT);

/** The line the main gun fires along, and round it the narrow cone in which enemies are Locked. Always there. */
export class Aim {
  /** 0 to 1: something is Locked. */
  private hold = 0;

  constructor(private readonly atlas: Atlas, private readonly layers: Layers) {}

  /** `beam`: the main gun is a steady beam, which already shows where it points. */
  draw(aim: AimState, muzzle: { readonly x: number; readonly y: number }, locked: boolean, byHand: boolean, beam: boolean, time: number, dt: number): void {
    const { gun, lock } = TUNING, { under } = this.layers, { solid, soft, glow } = this.atlas, turn = angleTo(aim.x, aim.y), dx = Math.sin(turn), dy = -Math.cos(turn);
    this.hold = clamp(this.hold + (locked ? dt * 8 : -dt * 5), 0, 1);
    // The robot turns the gun itself, so its line is only a hint.
    const bright = (byHand ? 1 : 0.36) * (0.8 + 0.2 * this.hold);
    // One straight line from the muzzle through the point where the slugs reach the line of fire. Up to there they are drawn on it.
    const px = (d: number) => muzzle.x + (gun.x + dx * JOIN - muzzle.x) * (d / JOIN), py = (d: number) => muzzle.y + (gun.y + dy * JOIN - muzzle.y) * (d / JOIN);
    const strip = (i: number) => (LENGTH * i) / STRIPS;
    // Two fans from the middle line, where the light is, to the edges, where there is none.
    for (let i = 0; i < STRIPS; i++) {
      const a = strip(i), b = strip(i + 1), alpha = bright * (0.17 + 0.09 * this.hold) * (1 - i / STRIPS), ax = px(a), ay = py(a), bx = px(b), by = py(b);
      for (const side of SIDES) { const wa = a * lock.halfWidth * side, wb = b * lock.halfWidth * side; under.quad(solid, ax, ay, bx, by, bx - dy * wb, by + dx * wb, ax - dy * wa, ay + dx * wa, BLUE, alpha, 0); }
    }
    under.sprite(glow, muzzle.x, muzzle.y, 0.3, 0.3, 0, BLUE, 0.7 * bright);
    if (beam) return;
    // One thin beam of light, straight from his muzzle.
    const core = this.hold > 0.5 ? WHITE : ICE;
    for (const [a, b, start, stop] of [[4, JOIN, bright, 0.5 * bright], [JOIN, LENGTH, 0.5 * bright, 0]] as const) {
      under.line(soft, px(a), py(a), px(b), py(b), 5, 5, BLUE, 0.75 * start, 0.75 * stop);
      under.line(soft, px(a), py(a), px(b), py(b), 1.9, 1.9, core, start, stop);
    }
    // Light runs out along it: this is the way it fires.
    for (let i = 0; i < 3; i++) {
      const f = (time * 0.55 + i / 3) % 1, at = 60 + f * (LENGTH - 100);
      under.line(soft, px(at), py(at), px(at + 34), py(at + 34), 1, 4.5, WHITE, 0, 0.8 * (1 - f) * bright);
    }
  }
}
