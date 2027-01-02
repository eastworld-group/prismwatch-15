import { FAMILY_IDS, type FamilyId } from '../../contracts/content';
import type { SimState } from '../../contracts/sim';
import { familySteps } from '../../data/families';
import type { Atlas, PicName } from './atlas';
import type { Painter } from './paint';
import { FAMILY } from './power';

// Match the class signs without changing the size or hit area of the shot.
const SIGN = {
  fire: 'flame', ice: 'frost', shock: 'bolt', blast: 'corona',
  swarm: 'cell', force: 'swirl', city: 'shield',
} as const satisfies Record<FamilyId, PicName>;

export function evolution(state: Pick<SimState, 'steps' | 'cards' | 'plan'>) {
  const counts = familySteps(state);
  let best: FamilyId | null = null;
  for (const id of FAMILY_IDS) {
    if (counts[id] < 3) continue;
    if (!best || counts[id] > counts[best] || (counts[id] === counts[best] && state.plan === id)) best = id;
  }
  return best && { family: best, full: counts[best] >= 6 };
}

/** Two glowing inlays along the barrel. At six dots they open into
 * winglets, leaving a gap at the bore for the actual projectile. */
export function drawEvolution(fx: Painter, atlas: Atlas, mark: NonNullable<ReturnType<typeof evolution>>,
  x: number, y: number, angle: number, time: number, calm: boolean, strength: number) {
  if (strength <= 0) return;
  const { family, full } = mark, tint = FAMILY[family], sign = atlas[SIGN[family]];
  const dx = Math.sin(angle), dy = -Math.cos(angle);
  const alpha = Math.min(1, strength) * (calm ? .65 : .92);
  const spread = full ? 19 + (calm ? 0 : 1.5 * Math.sin(time * 3)) : 11;
  for (let side = -1; side <= 1; side += 2) {
    const sx = -dy * side, sy = dx * side;
    const ax = x + sx * 8 - dx * 8, ay = y + sy * 8 - dy * 8;
    const bx = x + sx * spread + dx * 3, by = y + sy * spread + dy * 3;
    fx.line(atlas.solid, ax, ay, bx, by, 4, 2, tint, alpha * .5, alpha);
    fx.sprite(atlas.glow, bx, by, .38, .38, angle, tint, alpha * .64);
    if (!full) continue;
    fx.line(atlas.solid, bx, by, bx + dx * 11 - sx * 4, by + dy * 11 - sy * 4, 3, 1, 0xffda8b, alpha, alpha * .4);
    fx.sprite(sign, bx, by, 13 / sign.w, 13 / sign.h, angle, tint, alpha);
  }
}
