import type { CardEffect, SlotDef } from '../contracts';

export const MYTHIC = 9;
export const MAX_STARS = 5;
export const STAR_SHARE = 0.2;

// Linear on the piece alone. At five stars the original tier bonus doubles.
// Keep flat health and repairs in whole points.
export function tierBuff(def: SlotDef, tier: number, stars = 0) {
  const base = def.perTier[tier - 1]!;
  if (tier !== MYTHIC || !stars) return base;
  const scale = (effect: CardEffect): CardEffect => {
    const factor = 1 + stars * STAR_SHARE;
    switch (effect.kind) {
      case 'all': return { ...effect, effects: effect.effects.map(scale) };
      case 'flat': return { ...effect, amount: Math.round(effect.amount * factor) };
      case 'stat': return { ...effect, amount: effect.amount * factor };
      default: return effect;
    }
  };
  return scale(base);
}

// Only the working armour tier controls these shields. Existing sources
// share the same barrier and its highest cap.
export const AEGIS = { legendary: 0.2, mythic: 0.35, recharge: 0.03, cap: 0.15 } as const;
