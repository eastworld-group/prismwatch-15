import type { BossId, CardId, FamilyDef, FamilyId, HookId, HurtBy } from '../contracts';
import { FAMILY_IDS } from '../contracts';
import { CARDS } from './cards';

const hook = (id: HookId, params: Record<string, number>) => ({ kind: 'behaviour', hook: id, params }) as const;

const boss = (amount: number) => ({ kind: 'stat', stat: 'boss-damage', amount }) as const;

/** Seven ways to win a run. `seconds` and `share` are seconds of all weapons together, so they grow with the robot. */
export const FAMILIES: readonly FamilyDef[] = [
  { id: 'fire', name: 'Fire', text: 'Burns machines over time', colour: '#ff7a3c', steps: [
    { at: 3, name: 'Wildfire', text: 'Your shots burn, and burning machines leave a fire behind', effect: { kind: 'all', effects: [hook('burn-rounds', { share: 0.4, ticks: 120 }), hook('wildfire', { radius: 66, share: 0.6, ticks: 110, most: 40 })] } },
    { at: 6, name: 'Inferno', text: 'Every shot explodes in flames. Burning machines take 30% more damage', effect: { kind: 'all', effects: [hook('blast-rounds', { share: 0.5, radius: 66 }), hook('burn-rounds', { share: 0.5, ticks: 150 }), hook('wildfire', { radius: 100, share: 1, ticks: 150, most: 60 }), hook('kindling', { bonus: 0.3 })] },
      was: { kind: 'all', effects: [hook('blast-rounds', { share: 0.5, radius: 66 }), hook('burn-rounds', { share: 0.5, ticks: 150 }), hook('wildfire', { radius: 100, share: 1.2, ticks: 150, most: 60 }), hook('kindling', { bonus: 0.5 })] } },
  ] },
  { id: 'ice', name: 'Ice', text: 'Slows and freezes them', colour: '#8fe4ff', steps: [
    { at: 3, name: 'Frostbite', text: '3 machines freeze every 5 s. Cold machines take 40% more damage', effect: { kind: 'all', effects: [hook('frost', { every: 300, count: 3, ticks: 75 }), hook('ice-rounds', { slow: 0.15, slowTicks: 60 }), hook('shatter', { bonus: 0.4 })] } },
    { at: 6, name: 'Deep winter', text: 'Every shot chills deeply. Cold machines take twice the damage', effect: { kind: 'all', effects: [hook('frost', { every: 240, count: 6, ticks: 90 }), hook('ice-rounds', { slow: 0.3, slowTicks: 90 }), hook('shatter', { bonus: 0.6 })] },
      was: { kind: 'all', effects: [hook('frost', { every: 240, count: 6, ticks: 90 }), hook('ice-rounds', { slow: 0.3, slowTicks: 90 }), hook('shatter', { bonus: 1.1 })] } },
  ] },
  { id: 'shock', name: 'Shock', text: 'Fast shots that jump', colour: '#ffe14d', steps: [
    { at: 3, name: 'Thunder', text: 'Every 3 s lightning hits the 4 closest machines', effect: hook('thunder', { every: 180, count: 4, seconds: 3.4 }) },
    { at: 6, name: 'Storm', text: 'Every shot jumps to 3 machines. Lightning hits 8 every 2 s', effect: { kind: 'all', effects: [hook('thunder', { every: 120, count: 8, seconds: 4.2 }), hook('shock-rounds', { share: 0.6, jumps: 3, range: 170 })] } },
  ] },
  { id: 'blast', name: 'Blast', text: 'Explosions that clear crowds', colour: '#ff4f64', steps: [
    { at: 3, name: 'Airstrike', text: 'Every 6 s a bomb falls on the biggest crowd', effect: hook('airstrike', { every: 360, count: 1, radius: 100, seconds: 5 }),
      was: hook('airstrike', { every: 360, count: 1, radius: 100, seconds: 3.5 }) },
    { at: 6, name: 'Carpet bombing', text: 'Every shot explodes wide. 3 bombs fall every 5 s', effect: { kind: 'all', effects: [hook('airstrike', { every: 300, count: 3, radius: 115, seconds: 8 }), hook('blast-rounds', { share: 0.7, radius: 90 })] },
      was: { kind: 'all', effects: [hook('airstrike', { every: 300, count: 3, radius: 115, seconds: 4.8 }), hook('blast-rounds', { share: 0.55, radius: 80 })] } },
  ] },
  { id: 'swarm', name: 'Swarm', text: 'More shots, more missiles', colour: '#7bea6a', steps: [
    { at: 3, name: 'Wingmen', text: '3 extra missiles fly out every 2 s', effect: hook('wingmen', { every: 120, count: 3, seconds: 3.6 }),
      was: hook('wingmen', { every: 120, count: 3, seconds: 3 }) },
    { at: 6, name: 'Hive', text: '8 missiles every 1.2 s, and 3 drones that never stop firing', effect: { kind: 'all', effects: [hook('wingmen', { every: 72, count: 8, seconds: 5.6 }), hook('escort', { every: 45, count: 3, seconds: 0.5 })] },
      was: { kind: 'all', effects: [hook('wingmen', { every: 72, count: 8, seconds: 4.4 }), hook('escort', { every: 45, count: 3, seconds: 0.5 })] } },
  ] },
  { id: 'force', name: 'Force', text: 'Fewer, much harder hits', colour: '#c79bff', steps: [
    { at: 3, name: 'Ambush', text: 'First hit takes 30% off machines. +8% boss damage', effect: { kind: 'all', effects: [hook('ambush', { share: 0.3 }), boss(0.08)] } },
    { at: 6, name: 'Executioner', text: 'Every 4th shot hits 6 times as hard. Finishes machines below 20%', effect: { kind: 'all', effects: [hook('tenth-shot', { every: 4, multiplier: 6 }), hook('ambush', { share: 0.4 }), hook('execute', { share: 0.2 }), boss(0.08)] } },
  ] },
  { id: 'city', name: 'City', text: 'Keeps the city standing', colour: '#5fd6b4', steps: [
    { at: 3, name: 'Guard', text: '+60% damage. Each wave shields 25% of city health', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'damage', amount: 0.6 }, hook('guard', { share: 0.25 })] },
      was: { kind: 'all', effects: [{ kind: 'stat', stat: 'damage', amount: 0.5 }, hook('guard', { share: 0.25 })] } },
    { at: 6, name: 'Fortress', text: '+150% damage, and more against bosses. A 55% shield every wave', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'damage', amount: 0.9 }, hook('guard', { share: 0.55 }), boss(0.4), hook('repulse', { distance: 170, cooldown: 240 }), hook('counterweight', { missiles: 6, damage: 14, cooldown: 240 })] },
      was: { kind: 'all', effects: [{ kind: 'stat', stat: 'damage', amount: 0.7 }, hook('guard', { share: 0.55 }), boss(0.4), hook('repulse', { distance: 170, cooldown: 240 }), hook('counterweight', { missiles: 6, damage: 14, cooldown: 240 })] } },
  ] },
];

/** What a run starts with in the chosen colour: the first card once stage 10 is won, the second once stage 20 is. Any robot can use them. */
export const STARTER_STAGES = [10, 20] as const;
export const STARTERS: Readonly<Record<FamilyId, readonly [CardId, CardId]>> = {
  fire: ['burn-rounds', 'power-burn'], ice: ['ice-rounds', 'power-freeze'], shock: ['shock-rounds', 'power-quick'], blast: ['blast-rounds', 'power-big'],
  swarm: ['escort', 'power-fan'], force: ['power', 'giant-hunter'], city: ['repair', 'emergency-weld'],
};

const families = new Map(CARDS.map(c => [c.id, c.family]));
/** How many cards of each family a run holds. */
export function familyCounts(cards: readonly CardId[]): Record<FamilyId, number> {
  const counts = Object.fromEntries(FAMILY_IDS.map(f => [f, 0])) as Record<FamilyId, number>;
  for (const id of cards) { const f = families.get(id); if (f) counts[f]++; }
  return counts;
}

/** How far a run is in each family. One pick is one step, so a card that counts three times is stronger but not a whole power. */
export const familySteps = (run: { readonly cards: readonly CardId[]; readonly steps?: Readonly<Record<FamilyId, number>> }): Readonly<Record<FamilyId, number>> => run.steps ?? familyCounts(run.cards);

/** What to try after a loss: the families whose cards answer this threat. */
export const ANSWERS: Readonly<Record<Exclude<HurtBy, BossId>, readonly [FamilyId, FamilyId]>> = {
  warhead: ['swarm', 'ice'], dart: ['shock', 'blast'], scout: ['shock', 'swarm'], swarmer: ['blast', 'shock'], hulk: ['force', 'fire'], warden: ['fire', 'force'],
  splitter: ['blast', 'fire'], mender: ['force', 'blast'], weaver: ['ice', 'swarm'], bomber: ['swarm', 'force'], keg: ['blast', 'shock'], skipper: ['ice', 'swarm'], blinker: ['shock', 'fire'], parasol: ['force', 'blast'], lodestone: ['fire', 'force'], carrier: ['force', 'swarm'],
  sandbag: ['force', 'ice'], 'jumper-plug': ['shock', 'blast'], 'brake-star': ['shock', 'swarm'], flashbulb: ['blast', 'fire'],
  pip: ['swarm', 'ice'], 'hatch-pod': ['force', 'shock'], triplets: ['blast', 'shock'], echo: ['fire', 'force'],
  drummer: ['force', 'ice'], 'nest-egg': ['blast', 'swarm'], shutter: ['fire', 'swarm'], 'spring-box': ['force', 'ice'], ragpicker: ['force', 'fire'], pinwheel: ['blast', 'shock'], crawler: ['shock', 'blast'], 'soap-blower': ['swarm', 'shock'], meteor: ['force', 'swarm'], bolt: ['swarm', 'force'], bomb: ['blast', 'city'], boss: ['city', 'force'],
};
