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
