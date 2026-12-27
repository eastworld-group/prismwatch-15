import type { RoadDef } from '../contracts';

/** After waves 3, 7 and 11 the player picks one of two roads: a calm one and a hard one that pays. */
export const ROADS: readonly RoadDef[] = [
  { id: 'quiet', name: 'Quiet road', text: '33% fewer machines', prize: 'Repairs 20% of the city', hard: false, rules: { crowd: 0.67 }, pay: { heal: 0.2 } },
  { id: 'short-cut', name: 'Short cut', text: 'Skip 1 wave', prize: '+50% damage for this run', hard: false, rules: { skip: true }, pay: { effect: { kind: 'stat', stat: 'damage', amount: 0.5 } } },
  { id: 'supply', name: 'Supply road', text: '2 extra couriers each wave', prize: '30 coins', hard: false, rules: { couriers: 2 }, pay: { coins: 30 } },
  { id: 'storm', name: 'Storm front', text: '50% more machines', prize: '2 rare cards', hard: true, rules: { crowd: 1.5 }, pay: { rare: 2 } },
  { id: 'nest', name: 'Nest', text: 'Fight 1 extra small boss', prize: '+40% damage for this run', hard: true, rules: { mini: true }, pay: { effect: { kind: 'stat', stat: 'damage', amount: 0.4 } } },
  { id: 'patrol', name: 'Patrol', text: '1 elite leads each wave', prize: 'A rare card for each elite', hard: true, rules: { elites: true }, pay: {} },
  { id: 'minefield', name: 'Minefield', text: '3× as many bombs', prize: '+60% Power Shot damage for this run', hard: true, rules: { bombs: 3 }, pay: { effect: { kind: 'stat', stat: 'power-damage', amount: 0.6 } } },
  { id: 'racetrack', name: 'Racetrack', text: 'Machines fall 25% faster', prize: '+30% fire rate for this run', hard: true, rules: { speed: 1.25 }, pay: { effect: { kind: 'stat', stat: 'fire-rate', amount: 0.3 } } },
];

/** The first and last wave of the stretch behind each crossroads, and the wave a short cut leaves out. */
export const STRETCHES = [{ from: 4, until: 7, skip: 6 }, { from: 8, until: 11, skip: 9 }, { from: 12, until: 14, skip: 13 }] as const;
