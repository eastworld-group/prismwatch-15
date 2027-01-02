import type { Phase } from '../../contracts/sim';

export const ROCKET_START = 'rusty/plain-rook-rocket';
export const ROCKET_SHEET = 'rocket-start';

type Point = readonly [x: number, y: number];
const cell = (muzzle: Point, hand: Point, glove: Point, lens: Point, belt: number) =>
  ({ muzzle, hand, glove, lens, belt });
/** Each 80 × 90 body has a matching launcher and two bent arms 360 rows below.
 * Both gloves are registered separately. Coordinates are local to the cell. */
export const bodies = [
  cell([11,21],[23,40],[33,38],[42,24],56),
  cell([19,11],[25,34],[35,37],[45,24],56),
  cell([30,10],[27,37],[35,37],[43,24],56),
  cell([60,11],[45,37],[54,34],[35,24],56),
  cell([71,21],[46,39],[56,39],[38,24],56),
  cell([14,29],[27,48],[36,46],[48,35],63),
  cell([21,20],[27,43],[36,45],[49,34],63),
  cell([31,19],[27,46],[37,46],[46,34],63),
  cell([58,20],[42,47],[51,42],[32,35],63),
  cell([68,29],[44,48],[53,48],[35,35],63),
  cell([17,37],[25,56],[34,57],[41,48],68),
  cell([17,24],[25,41],[34,40],[44,26],54),
  cell([23,13],[24,30],[34,31],[49,24],52),
  cell([19,11],[16,27],[35,28],[52,27],56),
  cell([18,20],[23,38],[47,49],[42,26],54),
  cell([15,26],[23,43],[35,45],[40,38],57),
  cell([16,42],[26,58],[36,58],[38,46],63),
  cell([13,50],[21,66],[34,66],[35,49],70),
  cell([16,72],[33,72],[39,85],[38,53],73),
  cell([15,76],[33,75],[43,86],[36,57],74),
];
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

export const poses = {
  idle: [{ tail: 0, down: 2 }, { tail: 1, down: 1, steam: 1 }, { tail: 2, steam: 2 }, { tail: 3, down: 1, steam: 3 }],
  shoot: [{ tail: 2, down: 1 }, { tail: 4, hot: true }, { tail: 3, kick: 2, down: 3 }, { tail: 1, kick: 1, down: 1 }],
  big: [{ down: 2 }, { down: 5 }, { hot: true }, { slide: true }, { down: 4, kick: 1 }],
  turn: [{ tail: 1 }, { tail: 3 }, { tail: 4 }],
  duck: [{ cell: 15 }, { cell: 16 }],
  win: [{ cell: 10 }, { cell: 11 }, { cell: 12 }, { cell: 13 }, { cell: 12 }, { cell: 14 }],
  lose: [{ cell: 16 }, { cell: 17 }, { cell: 18 }, { cell: 19 }],
} satisfies Record<string, Pose[]>;

export function drawing(pose: Pose, face: number, aim: number): Drawing {
  const angle = aim;
  const index = pose.cell ?? (pose.slide ? 5 : 0) + angle;
  const { muzzle: [mx, my], hand: [hx, hy] } = bodies[index]!;
  const x = index % 5 * 80, y = Math.floor(index / 5) * 90;
  const back = Math.sign(2 - angle), down = pose.down ?? 0;
  const dx = -40 + back * (pose.slide ? 4 : pose.kick ?? 0), dy = -90 + down;
  const layers: Layer[] = [];
  if (index < 5) {
    // Feet and hips stay planted between turns. The shoulder follows the
    // arms under the load. The sleeve overlaps the top of the vest.
    layers.push({ x: 30 * (pose.tail ?? 0), y: 720, w: 30, h: 16, dx: dx + 45, dy: dy + 24 });
    layers.push({ x: face * 80, y: 48, w: 80, h: 42, dx: -40, dy: -42 });
    layers.push({ x, y, w: 80, h: 48, dx, dy });
  } else layers.push({ x, y, w: 80, h: 90, dx, dy });
  layers.push({ x, y: y + 360, w: 80, h: 90, dx, dy });
  if (pose.hot) {
    const [bx, by] = bodies[angle + 5]!.muzzle;
    layers.push({ x: x + bx - 8, y: 450 + by - 8, w: 16, h: 16, dx: dx + mx - 8, dy: dy + my - 8 });
  }
  return { layers, hand: [dx + hx, dy + hy], muzzle: [dx + mx, dy + my], steam: pose.steam ?? 0 };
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
  private arm = 2;
  private idleBeat = 0;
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
    // Walk the launcher across the chest even when a shot interrupts a turn.
    this.arm = calm ? target : this.arm + Math.sign(target - this.arm);
    return this.held = drawing(pose, this.face, this.arm);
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
    else {
      this.idleBeat = action === 'idle' ? (this.idleBeat + 1) % 12 : 0;
      this.start('idle', Math.floor(this.idleBeat / 3));
    }
  }
}
