import type { RunConfig, StatId } from '../contracts';
import { bountyWave } from './tour';

// A spare still gives its normal damage for every copy. One tactical bonus
// resolves per choice, irrespective of the size of the bundle.
const boost = (name: string, stat: StatId, amount: number, label: string) =>
  ({ name, stat, amount, label });
const perks = {
  'spare-fire': boost('Overdrive', 'fire-rate', 0.02, 'fire rate'),
  'spare-ice': boost('Wide bore', 'power-size', 0.04, 'Power Shot size'),
  'spare-shock': boost('Capacitor', 'power-rate', 0.06, 'Power Shot rate'),
  'spare-blast': boost('Siege drill', 'boss-damage', 0.04, 'boss damage'),
  'spare-swarm': boost('Wall crew', 'turret-power', 0.12, 'wall gun power'),
  'spare-force': boost('Quick charge', 'skill-rate', 0.05, 'skill rate'),
  'spare-city': { name: 'Rebuild', stat: 'city', amount: 8, label: 'city HP and max HP' },
  'spare-plain': boost('Heavy load', 'damage', 0.2, 'extra damage'),
} as const;

export function overtime(config: RunConfig, id: string, wave = 0) {
  if (!config.endless || !config.revision17 || !Object.hasOwn(perks, id)) return null;
  const perk = perks[id as keyof typeof perks];
  const amount = perk.amount * (config.revision18 && bountyWave(wave) ? 2 : 1);
  const value = perk.stat === 'city' ? String(amount) : Math.round(amount * 100) + '%';
  return { name: perk.name, stat: perk.stat, amount, text: '+' + value + ' ' + perk.label };
}
