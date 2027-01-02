import type { Phase } from '../../contracts/sim';

export const ROCKET_START = 'rusty/plain-rook-rocket';
export const ROCKET_SHEET = 'rocket-start';

type Point = readonly [x: number, y: number];
interface Body {
  hand: Point;
  lens: Point;
  glove: Point;
  belt: number;
}
const body = (hand: Point, lens: Point, glove: Point, belt: number): Body => ({ hand, lens, glove, belt });
/** In each 80px cell, from the upper left. Weapon hand, lenses, free glove and belt. */
export const bodies = [
  body([25,28],[33,15],[53,49],47), body([23,28],[37,14],[53,49],47),
  body([23,27],[40,11],[53,49],47), body([24,28],[43,14],[53,49],47),
  body([25,29],[47,15],[53,49],47),
  body([24,28],[36,21],[53,51],49), body([23,29],[38,26],[53,52],53),
  body([23,32],[38,34],[54,54],56), body([21,29],[36,19],[55,50],47),
  body([27,17],[38,32],[53,53],55),
  body([26,45],[31,35],[51,56],57), body([24,38],[38,38],[52,55],58),
  body([28,37],[54,34],[55,51],57), body([22,46],[37,51],[50,60],64),
  body([22,48],[34,46],[46,70],63),
  body([25,25],[43,13],[51,47],46), body([27,5],[42,14],[51,51],47),
  body([31,28],[46,19],[55,51],50), body([16,33],[31,16],[53,50],50),
  body([24,38],[37,40],[47,61],60),
];
/** The hot and cold barrels share a grip at (25,36) in each 50 × 45 cell. */
const tips: Point[] = [[11,17],[18,11],[28,5],[32,12],[39,17]];
interface Layer { x: number; y: number; w: number; h: number; dx: number; dy: number }
export interface Drawing {
  layers: Layer[];
  hand: Point;
  muzzle: Point;
  steam: number;
}

interface Pose {
  cell?: number;
  down?: number;
  kick?: number;
  hot?: boolean;
  tail?: number;
  steam?: number;
  slide?: boolean;
}
/** Cell omitted means keep the current head direction, even while firing. */
export const poses = {
  idle: [{ tail: 0, down: 2 }, { tail: 1, down: 1, steam: 1 }, { tail: 2, steam: 2 }, { tail: 3, down: 1, steam: 3 }],
  shoot: [{ tail: 2, kick: -1 }, { tail: 4, hot: true }, { tail: 3, kick: 4, down: 3 }, { tail: 1, kick: 1, down: 1 }],
  big: [{ cell: 6 }, { cell: 7 }, { cell: 8, hot: true }, { slide: true, kick: 3 }, { cell: 5 }],
  turn: [{ cell: 1, tail: 1 }, { cell: 2, tail: 3 }, { cell: 3, tail: 4 }],
  duck: [{ cell: 11 }, { cell: 13 }],
  win: [{ cell: 6 }, { cell: 5 }, { cell: 15 }, { cell: 9 }, { cell: 16, kick: -2 }, { cell: 16 }],
  lose: [{ cell: 5 }, { cell: 19 }, { cell: 10 }, { cell: 14 }],
} satisfies Record<string, Pose[]>;

/** All offsets measured from the soles. The scarf goes behind the shoulder.
 * When aiming across his face he raises the same arm above his visor. */
export function drawing(pose: Pose, face: number, aim: number): Drawing {
  const cell = pose.slide ? (aim < 2 ? 17 : 18) : pose.cell ?? face;
  const { hand: [hx, hy] } = bodies[cell]!;
  const x = cell % 5 * 80, y = Math.floor(cell / 5) * 80;
  const down = pose.down ?? 0, dx = -40 + (pose.slide ? (aim < 2 ? 4 : -4) : 0);
  const layers: Layer[] = [];
  if (cell < 5) layers.push({ x: 250 + (pose.tail ?? 0) * 30, y: 320, w: 30, h: 16, dx: 5, dy: down - 66 });
  // Slide the coat over the trousers by up to three rows. Boots never float.
  if (down) layers.push({ x, y: y + 47, w: 80, h: 33, dx, dy: -33 });
  layers.push({ x, y, w: 80, h: down ? 47 : 80, dx, dy: down - 80 });
  const reach = aim > 2 && cell !== 16 && cell !== 9 ? 18 : 0;
  const kick = pose.kick ?? 0;
  const gx = dx + hx + (reach ? -3 : Math.round((2 - aim) * kick / 2));
  const gy = hy - 80 + down - reach + kick;
  if (reach) layers.push({ x: 250, y: 342, w: 16, h: 42, dx: dx + hx - 10, dy: gy - 8 });
  const left = gx - 25, top = gy - 36, [mx, my] = tips[aim]!;
  const gun = { x: aim * 50, y: pose.hot ? 365 : 320, w: 50, h: 45, dx: left, dy: top };
  if (aim < 3 && cell !== 16) layers.unshift(gun);
  else layers.push(gun);
  return { layers, hand: [gx, gy], muzzle: [left + mx, top + my], steam: pose.steam ?? 0 };
}

export function direction(angle: number): number {
  const degrees = angle * 180 / Math.PI;
  return degrees < -39 ? 0 : degrees < -11 ? 1 : degrees <= 11 ? 2 : degrees <= 39 ? 3 : 4;
}

type Action = keyof typeof poses;
/** Wall time only. Events latch until the next exposure. No catch-up frames
 * after a stall, and changing aim, firing or winning cannot cut a hold short. */
export class RocketMotion {
  private held = drawing(poses.idle[0]!, 2, 2);
  private elapsed = 0;
  private face = 2;
  private goal = 2;
  private sinceTurn = 1;
  private action: Action = 'idle';
  private index = 0;
  private pending = 0;
  private hit = false;

  fire(big: boolean): void { this.pending = Math.max(this.pending, big ? 2 : 1); }
  duck(): void { this.hit = true; }

  private start(action: Action, index = 0): void {
    this.action = action;
    this.index = index;
  }

  sample(dt: number, aim: number, phase: Phase, ready: boolean, charge: boolean, calm: boolean): Drawing {
    this.elapsed += dt;
    if (this.elapsed + 1e-8 < 1 / 12) return this.held;
    this.sinceTurn += this.elapsed;
    this.elapsed = 0;
    const end = phase === 'won' ? 'win' : phase === 'lost' ? 'lose' : null;
    const target = phase === 'combat' ? direction(aim) : end === 'lose' ? 0 : 2;
    if (end) {
      if (this.action !== end) this.start(end);
      else this.index = Math.min(this.index + 1, poses[end].length - 1);
      if (calm) this.index = poses[end].length - 1;
    } else if (calm || phase !== 'combat') {
      this.start('idle');
    } else {
      // Commit to the turn. Jumps in auto aim during it only move the hand.
      if (this.face === this.goal && this.sinceTurn >= 1 && Math.abs(target - this.face) >= 2) {
        this.goal = target;
        this.sinceTurn = 0;
      }
      this.face += Math.sign(this.goal - this.face);
      this.advance(ready, charge);
    }
    this.pending = 0;
    this.hit = false;
    const pose = poses[this.action][this.index]!;
    return this.held = drawing(pose, this.face, target);
  }

  private advance(ready: boolean, charge: boolean): void {
    const { action, index } = this;
    if (this.hit) this.start('duck');
    else if (this.pending === 2) this.start('big', 2);
    else if (action === 'duck' && index === 0) this.index++;
    else if (action === 'big' && index >= 2 && index < 4) this.index++;
    else if (this.pending) this.start('shoot', 1);
    else if (action === 'shoot' && index > 0 && index < 3) this.index++;
    else if (charge) this.start('big', action === 'big' && index < 2 ? 1 : 0);
    else if (ready) this.start('shoot');
    else if (this.face !== this.goal) this.start('turn', this.face - 1);
    else this.start('idle', action === 'idle' ? (index + 1) % 4 : 0);
  }
}
