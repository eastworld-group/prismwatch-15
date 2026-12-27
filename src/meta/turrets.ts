import type { MetaInfo, RunConfig, Save, StageId, TurretId } from '../contracts';
import { TURRET, TURRET_MAX, TURRETS, turretCost } from '../data';
import { openWall } from './awake';
import { hasFeature, reach, spent, type Draft } from './progression';

const byId = new Map(TURRETS.map(t => [t.id, t]));
type Pay = (cost: number | null) => boolean;

export const padOpensAt = (s: Save, pad: number): StageId | null => {
  const stage = TURRET.opensAt[pad]!;
  return stage === null || s.stagesWon.includes(stage) ? null : stage;
};
const isPad = (s: Save, pad: number) => Number.isInteger(pad) && pad >= 0 && pad < TURRET.pads.length && padOpensAt(s, pad) === null;

export function turretPrice(s: Save, id: TurretId): number | null {
  const level = s.turrets[id];
  return level === undefined ? byId.get(id)?.cost ?? null : level < openWall(s) ? turretCost(level + 1) : null;
}

export function buyTurret(s: Draft, id: TurretId, pay: Pay): boolean {
  if (!hasFeature(s, 'turrets') || !byId.has(id) || s.turrets[id] || !pay(turretPrice(s, id))) return false;
  s.turrets = { ...s.turrets, [id]: 1 };
  const free = s.pads.findIndex((t, pad) => t === null && isPad(s, pad));
  if (free >= 0) place(s, free, id);
  return true;
}

export function levelTurret(s: Draft, id: TurretId, pay: Pay, most = false): boolean {
  const level = s.turrets[id];
  if (!hasFeature(s, 'turrets') || !byId.has(id) || !level) return false;
  const { levels, cost } = most ? reach(turretCost, level, openWall(s), s.coins) : { levels: 1, cost: turretPrice(s, id) };
  if (!levels || !pay(cost)) return false;
  s.turrets = { ...s.turrets, [id]: level + levels };
  return true;
}

export function place(s: Draft, pad: number, id: TurretId | null): boolean {
  if (!hasFeature(s, 'turrets') || !isPad(s, pad) || (id !== null && (!byId.has(id) || !s.turrets[id]))) return false;
  const pads = [...s.pads], from = id === null ? -1 : pads.indexOf(id);
  if (from >= 0) pads[from] = pads[pad]!;
  pads[pad] = id;
  s.pads = pads;
  return true;
}

export function cleanTurrets(s: Draft, levels: Readonly<Record<string, unknown>>, pads: readonly unknown[]): void {
  s.turrets = Object.fromEntries(TURRETS.flatMap(({ id }) => {
    const level = levels[id];
    return typeof level === 'number' && Number.isFinite(level) && level >= 1 ? [[id, Math.min(TURRET_MAX, Math.floor(level))]] : [];
  }));
  s.pads = s.pads.map((_, i) => {
    const id = TURRETS.find(t => t.id === pads[i])?.id;
    return id && s.turrets[id] && pads.indexOf(id) === i ? id : null;
  });
}

/** Guns on closed pads stay in the save, but do not fight. */
export const armed = (s: Save): RunConfig['turrets'] =>
  s.pads.flatMap((turret, pad) => turret && padOpensAt(s, pad) === null ? [{ turret, pad, level: s.turrets[turret]! }] : []);

export function turretInfo(s: Save): Pick<MetaInfo, 'turrets' | 'pads'> {
  const strength = (level: number) => `+${Math.round(TURRET.power * (level - 1) * 100)}%`;
  return {
    turrets: TURRETS.map(({ id }) => {
      const level = s.turrets[id] ?? null, pad = s.pads.indexOf(id);
      return { id, level, cost: turretPrice(s, id), most: level ? reach(turretCost, level, openWall(s), s.coins) : { levels: 0, cost: 0 }, pad: pad < 0 ? null : pad, refund: spent(turretCost, level ?? 1), now: strength(Math.min(openWall(s), level ?? 1)), after: strength(Math.min(TURRET_MAX, (level ?? 0) + 1)), top: strength(TURRET_MAX) };
    }),
    pads: s.pads.map((turret, pad) => ({ turret, opensAt: padOpensAt(s, pad) })),
  };
}
