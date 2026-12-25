import type { RunConfig, SimState, StatId } from '../contracts';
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

// The planner returns after the normal pick. Existing card IDs keep artwork,
// history and automatic pickers in sync without expanding the ordinary deck.
type TradeStat = 'city' | 'damage' | 'fire-rate' | 'boss-damage' | 'power-rate';
export interface TradeChange { readonly stat: TradeStat; readonly percent: number }
interface Trade { readonly id: string; readonly gain: TradeChange; readonly cost: TradeChange }
const trade = (id: string, gain: TradeStat, up: number, cost: TradeStat, down: number): Trade =>
  ({ id, gain: { stat: gain, percent: up }, cost: { stat: cost, percent: -down } });

const trades: Partial<Record<number, readonly Trade[]>> = {
  30: [
    trade('plan-fortress', 'city', 35, 'fire-rate', 10),
    trade('plan-glass', 'damage', 18, 'city', 25),
  ],
  60: [
    trade('plan-boss-hunter', 'boss-damage', 45, 'power-rate', 25),
    trade('plan-big-gun', 'power-rate', 55, 'boss-damage', 15),
  ],
  90: [
    trade('patch-up', 'city', 60, 'damage', 15),
    trade('hot-goods', 'fire-rate', 25, 'power-rate', 40),
  ],
};

export function endlessTrades(config: RunConfig, wave: number) {
  return config.endless && config.mobileRevision ? trades[wave] : undefined;
}

// Add or sacrifice the same number of hit points and capacity. Show the
// clamped result before picking, especially when the city is already damaged.
export function tradeCity({ hp, maxHp }: Pick<SimState, 'hp' | 'maxHp'>, percent: number) {
  const change = Math.round(maxHp * (percent / 100));
  return { hp: Math.max(1, hp + change), maxHp: Math.max(1, maxHp + change) };
}
