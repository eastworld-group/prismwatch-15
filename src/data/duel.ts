import { TICKS_PER_SECOND, type WeaponId } from '../contracts';

/** One valve strength per slam. Valve strength is measured in damage before hull armour. */
export const JAW = {
  // Match the sustained damage a basic weapon delivers in a five-second opening.
  // These change only valve strength. Hull damage and the overall firing rate stay the same.
  strength: { 'lance-laser': 0.44, 'buzz-blade': 1.32 } as Readonly<Partial<Record<WeaponId, number>>>,
  valves: [65000, 185000, 300000, 100000, 210000],
  hold: 136, charge: 300, dive: 72, impact: 24, return: 132, rest: 240, open: 4 * TICKS_PER_SECOND,
  drop: 530, x: 9, y: 44, radius: 32,
  tapFrom: 0.5, tapShare: 0.08,
  hit: 8, backfire: 0.027,
  // Damage needed for half the available hull damage in each phase.
  armour: 10000, charging: 0.078, recovering: 0.119, arriving: 0.02,
};

/** The warning colours and the touch targets share the same field coordinates.
 * A miss costs a share of city health, before shields and damage reduction. */
export const DUELS = {
  rivetmaw: { id: 'jaw', part: 'valve', points: [[9,44]], drop: JAW.drop, loss: 0, strength: 1, blocked: 'BACKFIRE!' },
  'spindle-nest': { id: 'swarm', part: 'eggs', points: [[-70,48],[0,66],[70,48]], drop: 25, loss: .34, strength: 2.85, blocked: 'RACK BROKEN' },
  kilnback: { id: 'flame', part: 'vent', points: [[0,30]], drop: 40, loss: .37, strength: 4.3, blocked: 'BACKFIRE!' },
  splitjaw: { id: 'transfer', part: 'cable', points: [[0,12]], drop: 52, loss: .39, strength: 6.4, blocked: 'SHORT CIRCUIT' },
  'hail-cabinet': { id: 'blizzard', part: 'fans', points: [[-96,-46],[96,-46]], drop: 18, loss: .43, strength: 8.2, blocked: 'FROZEN!' },
} as const;
export const duelOf = (id: string) => Object.hasOwn(DUELS, id) ? DUELS[id as keyof typeof DUELS] : undefined;
export const DUEL_RULES = {
  swarm: 5, freeze: 120, core: [0,8] as const,
  sustained: { 'lance-laser': 1.17, 'buzz-blade': .67 } as Partial<Record<WeaponId, number>>,
  weapon: { popgun: 1, 'lance-laser': .44, 'buzz-blade': 1.32, 'siege-rocket': 1, 'scorch-jet': .65,
    'ray-gun': .83, 'sonic-horn': .8, 'seeker-missiles': .95, 'rail-driver': 1.08, 'arc-coil': .88,
    'cryo-beam': .65, 'gravity-charge': 1.1, 'shield-pylon': .65 } satisfies Record<WeaponId, number>,
  tier: [1, 1, 1.04, 1.1, 1.15, 1.19, 1.23, 1.26, 1.28, 1.3],
};
