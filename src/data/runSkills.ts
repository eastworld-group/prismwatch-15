import type { FamilyId, TurretId } from '../contracts';

/** Each wall gun favours one family. Milestones improve only the matching pad. */
export const WALL_FAMILY: Readonly<Record<TurretId, FamilyId>> = {
  'missile-rack': 'swarm', 'chatter-gun': 'force', 'cold-lamp': 'ice',
  'spark-pole': 'shock', 'repair-crane': 'city', 'scrap-mortar': 'blast',
};
export const WALL_LINK = { strength: [1.15, 1.3], weight: 1.6, opening: 2 } as const;
export const BLACK_MARKET = { price: 0.2, offers: 2, lastWave: 12 } as const;

export function marketPrice(maxHp: number) {
  return Math.max(1, Math.round(maxHp * BLACK_MARKET.price));
}

/** Reward building both weapons before the late crowd arrives. */
export const HAIL_POWER = 1.3;
export const HAIL_TEXT = `Cryo fires missiles. Missiles slow and hit ${Math.round((HAIL_POWER - 1) * 100)}% harder`;
