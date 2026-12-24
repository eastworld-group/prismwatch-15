import type { CardDef, WeaponId } from '../contracts';

type Mod = [WeaponId, Record<string, number>];

function pair(id: string, name: string, text: string, [a, left]: Mod, [b, right]: Mod): Omit<CardDef, 'word' | 'family'> {
  return {
    id: 'pair-' + id, name, text, rarity: 'legendary', weight: 0, maxCopies: 1,
    needs: { weapons: [a, b] },
    effect: { kind: 'all', effects: [
      { kind: 'weapon', weapon: a, add: left },
      { kind: 'weapon', weapon: b, add: right },
    ] },
  };
}

// At least two partners per weapon. Each passes a property to the other.
export const PAIRS: readonly ReturnType<typeof pair>[] = [
  pair('live-wire', 'Live wire', 'Laser gains 2 jumps. Coil strikes ignite the area',
    ['lance-laser', { jumps: 2 }], ['arc-coil', { splash: 36, burnDps: 12, burnTicks: 120 }]),
  pair('trip-switch', 'Trip switch', 'Shield bursts jump 6 times. Coil strikes plant a mine',
    ['shield-pylon', { jumps: 6 }], ['arc-coil', { mines: 1, mineDamage: 10 }]),
  pair('sentries', 'Sentries', 'Shield bursts fire 12 missiles. Missiles slow enemies',
    ['shield-pylon', { minis: 12, miniDamage: 8 }], ['seeker-missiles', { slow: 0.3, slowTicks: 90 }]),
  pair('hail', 'Hailstorm', 'Cryo hits fire a missile. Missiles spread cold',
    ['cryo-beam', { minis: 1, miniDamage: 1 }], ['seeker-missiles', { splash: 36, slow: 0.35, slowTicks: 60 }]),
  pair('steam', 'Steam front', 'Cryo burns targets. Scorch freezes in 1 s bursts',
    ['cryo-beam', { burnDps: 10, burnTicks: 120 }], ['scorch-jet', { freezeEvery: 120, freezeTicks: 60 }]),
  pair('cutting', 'Cutting torch', 'Scorch pierces 3 more targets. Rail hits leave fire',
    ['scorch-jet', { pierce: 3 }], ['rail-driver', { splash: 42, burnDps: 10, burnTicks: 120 }]),
  pair('sawtooth', 'Sawtooth', 'Blade hits jump twice. Coil strikes slow enemies',
    ['buzz-blade', { jumps: 2 }], ['arc-coil', { slow: 0.3, slowTicks: 60 }]),
  pair('grindstone', 'Grindstone', 'Blades leave mines. Rail shots jump twice more',
    ['buzz-blade', { mines: 1, mineDamage: 10 }], ['rail-driver', { jumps: 2 }]),
  pair('orbit', 'Orbital track', 'Rail hits pull enemies in. Gravity slams jump 4 times',
    ['rail-driver', { pull: 95 }], ['gravity-charge', { jumps: 4 }]),
  pair('collapse', 'Collapse', 'Rockets pull enemies in. Gravity slams start fires',
    ['siege-rocket', { pull: 100 }], ['gravity-charge', { burnDps: 12, burnTicks: 150 }]),
  pair('sunburst', 'Sunburst', 'Laser hits explode. Rockets split into 3 more missiles',
    ['lance-laser', { splash: 55 }], ['siege-rocket', { minis: 3, miniDamage: 7 }]),
  pair('radio-hour', 'Radio hour', 'Rings jump twice. Sound waves set machines on fire',
    ['ray-gun', { jumps: 2 }], ['sonic-horn', { burnDps: 10, burnTicks: 120 }]),
  pair('moonlight', 'Moonlight', 'Ring hits explode. Coil strikes slow enemies',
    ['ray-gun', { splash: 45 }], ['arc-coil', { slow: 0.3, slowTicks: 60 }]),
  pair('big-band', 'Big band', 'Waves pull crowds together. Gravity slams jump 4 times',
    ['sonic-horn', { pull: 40 }], ['gravity-charge', { jumps: 4 }]),
];
