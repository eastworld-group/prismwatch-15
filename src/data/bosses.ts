import { JAW } from './duel';
import type { BossAttackDef, BossDef, BossId, BossState, SimState, StageId } from '../contracts';
import { TUNING } from './tuning';
import { both, hold, LATE_BOSSES, order, slide, wheel } from './lateBosses';
import { REMATCHES, SKY_BOSSES } from './skyBosses';

export const BOSS = {
  arrival: 90, swayTicks: 480, stun: 120, exposed: 1.5,
  /** How much slower Auto-aim fills a mark. */
  autoFill: 0.5, secondAt: 0.5, slowShare: 0.5,
  /** A small boss, and the bosses of Endless, have their own share of the numbers below. The campaign has one for each stage in `TUNING.bossHp`. */
  miniSize: 0.5, miniHp: 0.286, endlessHp: 5, miniTicks: 2400,
  pourStun: 240, tangledTurn: 0.5,
  overtime: 1800, escortInterval: 360, escort: 'scout', escortCount: 2,
  escortPoints: 70,
  /** This long into overtime the boss stops mending, and every escort interval costs the base more. No fight lasts forever. */
  rage: 600, rageDamage: 10,
  /** Below this share of its health a boss is in its last phase: rests shrink to `lastRest`, and its marks drift by up to `x` and `y` units. */
  lastAt: 0.2, lastRest: 0.65,
  /** Below this share the last moves of a boss begin, see `BossDef.finale`. */
  finaleAt: 0.25,
  wander: { x: 12, y: 8, xTicks: 96, yTicks: 132 },
  /** In the last phase these attacks become a leap: the boss leaves at the top and comes down on the mark. All of that takes `air` ticks at the end of the warning, and the mark opens with it. */
  leap: { attacks: ['dive', 'stamp'], air: 84, rise: 22, fall: 9, marks: [{ x: 0, y: 0, radius: 60, need: 24 }] },
  /** How bosses get about, see `BossDef.move`. `depth` is how far they come down from `y`. A dash stands still for all but one part in `gain` of the way. */
  moves: {
    bob: { ticks: 220, depth: 56 },
    dash: { ticks: 480, gain: 8 },
    circle: { ticks: 420, depth: 72 },
    stomp: { ticks: 300, depth: 52, drop: 14, steps: 4, climb: 0.3 },
  },
} as const;

/** The duel slows only its last charge. Earlier rules also slow the entrance and every warning. */
export function bossFocus(s: Pick<SimState, 'boss' | 'wave' | 'waveTick'>) {
  if (s.boss?.duel) return !!s.boss.attack && s.boss.duel.round === JAW.valves.length;
  return !!s.boss && (!!s.boss.attack || (!s.boss.mini && s.wave % TUNING.waves === 0 && s.waveTick < BOSS.arrival));
}

/** What a finger does to a boss. Damage is in seconds of everything the player's weapons do, so it stays worth the same on every stage. */
export const TAPS = {
  burst: { count: 3, radius: 54, grace: 60 },
  /** Ticks between two touches that count, however many fingers there are. */
  every: 3,
  /** A finger that stays down adds to the row at most this often. */
  dragEvery: 9,
  /** A touch counts this many radii from the middle of a mark or spot, and never closer than `least`. */
  reach: 1.5, least: 34,
  /** Shares of a mark that one touch fills, and the fewest ticks of light it is worth. `start` is a tap on a slide or a hold. */
  light: { tap: 1, order: 1, hold: 1 / 12, start: 0.1 }, fewest: { tap: 5, order: 5, hold: 3, start: 3 },
  /** A finger on a line may run this far ahead of the point it has reached. This close to the end it is done. */
  stride: 72, end: 18,
  /** Extra weapon seconds for a stopped attack with a deliberate hold, trace or sequence. */
  counter: 0.45, counterShare: 0.35,
  /** Ticks until a row is over. They only pass while there is something to touch. */
  row: 100,
  /** Damage of a touch on a mark and of a broken weak spot. Every touch of the row adds a share, up to `most` touches. */
  seconds: { mark: 0.014, spot: 0.16 }, grow: 0.04, most: 25,
  /** Prizes at these lengths, then again every `again` touches: extra ticks of stun, a full Power Shot, and a hit worth this many seconds. */
  prizes: [6, 14, 25], again: 50, stun: 30, bigHit: 0.4,
  /** Weak spots of a stunned boss. One comes every `every` ticks, or `next` ticks after one breaks, up to `atOnce` together and `perStun` in all. `spread` is the share of the body they show on. */
  spots: { radius: 31, life: 120, every: 26, next: 16, atOnce: 1, perStun: 1, spread: 0.55 },
} as const;

/** What the picture of a boss reads. Nothing is going on. */
export const restingTrait = () => ({ shut: 0, sunk: 0, count: 0, stopped: 0, out: 0, learned: null, blinked: -1 }) as BossState['trait'];

/** A boss that nobody has touched yet. */
export const restingBoss = () => ({ last: false, combo: { count: 0, left: 0, best: 0 }, spots: [] }) as Pick<BossState, 'last' | 'combo' | 'spots'>;

function mark(x: number, y: number, need = 30, radius = 36) {
  return { x, y, need, radius };
}

function attack(id: string, name: string, warnTicks: number, restTicks: number,
  marks: BossAttackDef['marks'], hit: BossAttackDef['hit'], rule?: BossAttackDef['rule']): BossAttackDef {
  return { id, name, warnTicks, restTicks, marks, hit, rule };
}

const guns = [mark(-104, 36, 15), mark(0, 88, 15), mark(104, 36, 15)];
const bobbins = [mark(-52, 38, 15), mark(0, 30, 15), mark(52, 38, 15)].map((m, i) => ({ ...m, open: [i / 3, (i + 1) / 3] as const }));
// They spill over the rim of the ladle, spread out, and each falls at its own speed.
const bubbles = [mark(-60, 0, 14), mark(0, 24, 14), mark(60, 0, 14)].map((m, i) => ({ ...m, to: { x: 128 * (i - 1), y: m.y + 156 + 90 * i } }));
// They march round the back of the crown. Each path crosses the same gap, a little later than the one before it.
const lamps = [1, 2, 3, 4, 5].map(n => ({
  ...mark(-40 * n, -48, 12, 19), to: { x: 40 * (6 - n), y: -48 },
}));

const CITY_BOSSES: readonly BossDef[] = [
  {
    id: 'rivetmaw', name: 'Ironjaw', text: 'Hold the piston. Trace the jaws to counter the clamp.',
    hp: 3010, armour: 0, radius: 92, y: 210, sway: 28,
    attacks: [
      attack('pile-driver', 'Pile-driver', 120, 120, [hold(mark(-129, 50, 24))], { damage: 12 }),
      attack('cannon', 'Rivet cannon', 150, 90, [mark(139, 50, 36)], { damage: 18 }),
      attack('clamp', 'Crushing clamp', 180, 60, [slide(mark(-129, 50, 36), [66, -20], [134, -8], [202, -20], [268, 0])], { damage: 24 }),
    ],
    second: { rest: 0.8, attacks: [
      attack('jaw', 'Jaw slam', 120, 120, [hold(mark(0, 42))], { damage: 16 }),
    ] },
  },
  {
    id: 'spindle-nest', name: 'Spindle Nest', text: 'Tap each egg once. Trace the welding arm to block repairs.',
    hp: 2940, armour: 0, radius: 88, y: 195, sway: 52, move: 'bob',
    attacks: [
      attack('brood', 'Brood hatch', 120, 120, [mark(-54, 2)], { spawn: { enemy: 'splitter', count: 2 } }),
      attack('swarm', 'Egg rack', 150, 120, [mark(-95, 0, 15), mark(0, 45, 15), mark(95, 0, 15)], { spawn: { enemy: 'swarmer', count: 8 } }),
      attack('weld', 'Welding arm', 180, 90, [slide(mark(56, 6), [37, 46], [33, 106])], { heal: 0.08 }),
    ],
    second: { rest: 0.75, attacks: [
      attack('spindle', 'Spindle strike', 120, 90, [slide(mark(-34, -88), [68, 16], [0, 34], [68, 50])], { damage: 18 }),
    ] },
  },
  {
    id: 'kilnback', name: 'Kilnback', text: 'Vent the furnace before it welds a fresh shell.',
    hp: 3010, armour: 1, radius: 98, y: 220, sway: 36, move: 'stomp',
    attacks: [
      attack('flame', 'Furnace jet', 120, 120, [mark(-108, 52)], { damage: 15 }),
      attack('mortar', 'Slag mortar', 180, 90, [mark(0, -75)], { damage: 20 }),
      attack('seal', 'Armour seal', 120, 120, [slide(mark(61, -52), [-31, -12], [-91, -12], [-141, 14])], { shield: 0.12 }),
    ],
    second: { rest: 0.7, attacks: [
      attack('vents', 'Twin valves', 150, 90, [mark(-80, -38, 15), mark(61, -52, 15)].map(hold), { damage: 25 }),
    ] },
  },
  {
    id: 'splitjaw', name: 'Splitjaw', text: 'Cut the cable to stop the two heads sharing power.',
    hp: 3170, armour: 0, radius: 95, y: 210, sway: 68, move: 'dash',
    attacks: [
      attack('crossfire', 'Crossfire', 120, 90, [mark(-111, 20)], { damage: 15 }),
      attack('transfer', 'Power transfer', 180, 120, [slide(mark(-80, -58), [40, -14], [80, 32], [120, -14], [160, 0])], { heal: 0.06, shield: 0.06 }),
      attack('dive', 'Diving bite', 150, 90, [slide(mark(92, 64), [-34, 28], [-92, 38], [-150, 28], [-184, 0])], { damage: 25 }),
    ],
    second: { rest: 0.7, attacks: [
      attack('pincer', 'Pincer rush', 150, 120, [mark(-96, 54, 15), mark(96, 54, 15)], { damage: 15, spawn: { enemy: 'weaver', count: 2 } }),
    ] },
  },
  {
    id: 'hail-cabinet', name: 'Hail Cabinet', text: 'Hold the fans during Blizzard. Trace Cold Snap to avoid freezing.',
    hp: 3060, armour: 0.5, radius: 86, y: 190, sway: 48, move: 'circle',
    attacks: [
      attack('spear', 'Ice spear', 120, 90, [slide(mark(0, 38), [0, 40], [0, 76])], { damage: 15 }),
      attack('blizzard', 'Blizzard', 180, 120, [mark(-90, -52, 15), mark(90, -52, 15)].map(hold), { damage: 20, jamTicks: 180 }),
      attack('pump', 'Coolant theft', 120, 90, [mark(72, 12)], { heal: 0.08 }),
    ],
    second: { rest: 0.65, attacks: [
      attack('radiator', 'Cold snap', 120, 120, [slide(mark(-68, 10, 40), [18, 20], [68, 0], [118, 20], [140, 2])], { damage: 20, jamTicks: 120 }),
    ] },
  },
  {
    id: 'siege-parliament', name: 'Siege Parliament', text: 'Silence all three guns. Hold the middle one for the final verdict.',
    hp: 3360, armour: 1, radius: 108, y: 216, sway: 55, move: 'stomp',
    attacks: [
      attack('bombardment', 'Bombardment', 180, 150, order(guns), { damage: 15 }),
      attack('decree', 'Shield decree', 120, 120, [slide(mark(-66, -44), [22, -28], [66, -46], [110, -28], [132, 0])], { shield: 0.12 }),
      attack('verdict', 'Final verdict', 180, 150, [hold(mark(0, 84, 60))], { damage: 25 }),
    ],
    second: { rest: 0.7, attacks: [
      attack('quorum', 'War council', 150, 120, order(guns), { damage: 20, spawn: { enemy: 'warden', count: 2 } }),
    ] },
  },
  {
    id: 'shuttlewight', name: 'Shuttlewight', text: 'Follow the glowing spools. Tear the net before it slows your gun.',
    hp: 3280, armour: 0, radius: 94, y: 190, sway: 132, move: 'dash',
    attacks: [
      attack('warp-line', 'Warp Line', 180, 105, bobbins, { damage: 21 }),
      attack('tangle', 'Tangle', 150, 90, [
        hold({ ...mark(-52, 38, 42), to: { x: -52, y: 428 } }),
      ], { tangleTicks: 240 }),
      attack('rail-strike', 'Rail Strike', 150, 105, [slide(mark(86, 6, 42), [-58, 0], [-116, 0], [-172, 0])], { damage: 22 }),
    ],
    second: { rest: 0.75, attacks: [
      attack('cross-stitch', 'Cross Stitch', 180, 90, order([
        { ...mark(-90, 6, 26), to: { x: 90, y: 6 } },
        { ...mark(52, 40, 26), to: { x: -52, y: 40 } },
      ]), { damage: 26 }),
    ] },
  },
  {
    id: 'ladlejack', name: 'Ladlejack', text: 'Turn the crank to cut the spill. Stop it to stun the crane.',
    hp: 3440, armour: 1, radius: 100, y: 206, sway: 54, move: 'bob',
    attacks: [
      attack('pour', 'Pour', 180, 105, [slide(mark(-118, -44, 72, 54), ...wheel(40))], { damage: 24 }, 'part'),
      attack('slag-bubbles', 'Slag Bubbles', 135, 105, bubbles, { damage: 21 }),
      attack('iron-hook', 'Iron Hook', 150, 90, [slide(mark(114, -30, 40), [-2, -36], [-4, -68], [-64, -44])], { damage: 20 }),
    ],
    second: { rest: 0.7, attacks: [
      attack('overflow', 'Overflow', 210, 120, [hold(mark(0, 16, 78, 48))], { damage: 30 }, 'part'),
    ] },
  },
  {
    id: 'twinpane', name: 'Twinpane', text: 'On Shutter, find the two gold marks. Mirror your aim on Echo Shot.',
    hp: 3500, armour: 0, radius: 92, y: 210, sway: 56, move: 'circle',
    attacks: [
      attack('echo-shot', 'Echo Shot', 210, 90, [hold(mark(116, 10, 55))], { damage: 20 }, 'mirror'),
      attack('shutter', 'Shutter', 180, 105, [mark(-70, -52, 44), mark(0, 70, 44), mark(70, -52, 44)],
        { spawn: { enemy: 'weaver', count: 4 } }, 'true-one'),
      attack('splinters', 'Splinters', 150, 90, both([mark(-64, -66, 15), mark(64, -66, 15)], [26, 34], [-8, 62], [22, 98]), { damage: 22 }),
    ],
    second: { rest: 0.7, attacks: [
      attack('double-echo', 'Double Echo', 195, 105, order([mark(-116, 10, 34), mark(70, -60, 34)]), { damage: 28 }, 'mirror'),
    ] },
  },
  {
    id: 'hollow-crown', name: 'The Hollow Crown', text: 'Hold the gap for the lamps. You can leave the gate and come back.',
    hp: 3800, armour: 1, radius: 112, y: 204, sway: 14, move: 'stomp',
    attacks: [
      attack('procession', 'Procession', 240, 90, order(lamps), { damage: 25 }),
      attack('descent', 'Descent', 360, 90, [
        hold({ ...mark(0, 52, 90, 48), to: { x: 0, y: 492 } }),
      ], { damage: 28 }),
      attack('tower-bells', 'Tower Bells', 150, 90, both([mark(-148, 32, 24), mark(148, 32, 24)], [-6, -34], [-28, -64], [-60, -100]), { damage: 24 }),
    ],
    second: { rest: 0.65, attacks: [
      attack('crownfall', 'Crownfall', 210, 120, [mark(-118, -28, 26), mark(0, -82, 26), mark(118, -28, 26)], { damage: 35 }),
    ] },
  },
];

/** In the order in which the campaign shows them as the last boss of a stage. Two of them only come small. */
export const BOSSES: readonly BossDef[] = [...CITY_BOSSES, ...LATE_BOSSES, ...SKY_BOSSES];

const byId = new Map(BOSSES.map(b => [b.id, b]));
export const bossName = (id: BossId) => byId.get(id)!.name;
const again = new Map(Object.entries(REMATCHES).map(([stage, change]) => [Number(stage), { ...byId.get(change.id)!, ...change }]));
/** A boss as it fights on this stage. A few come back once and have changed. */
export const bossFor = (stage: StageId, id: BossId): BossDef => again.get(stage)?.id === id ? again.get(stage)! : byId.get(id)!;
type Moves = Pick<BossDef, 'attacks' | 'second' | 'finale'>;
const moves = new WeakMap<Moves, readonly BossAttackDef[]>();
/** Everything it can do: from the start, from half health, from a quarter. The same list each time, because the battle asks on every tick. */
export function movesOf(def: Moves): readonly BossAttackDef[] {
  let list = moves.get(def);
  if (!list) moves.set(def, list = [...def.attacks, ...def.second.attacks, ...def.finale ?? []]);
  return list;
}
