import type { RobotDef } from '../contracts/content';

/** Rusty with his popgun, then with a weapon of each set. */
export const ROBOTS: readonly RobotDef[] = [
  {
    id: 'rusty', name: 'Rusty', skill: null,
    passive: { name: 'No trait yet', text: 'It is doing its best', effect: { kind: 'all', effects: [] } },
  },
  {
    id: 'rook', name: 'Rook',
    passive: { name: 'Bigger Bang', text: '1 more missile a volley, and blasts are 15% wider', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'splash-radius', amount: 0.15 }, { kind: 'weapon', weapon: 'seeker-missiles', add: { count: 1 } }] } },
    skill: {
      id: 'barrage', name: 'Barrage', text: 'Missiles across the full width', cooldownTicks: 2100, params: { missiles: 18, damage: 9, salvos: 1 },
      upgrades: [
        { tier: 2, text: '16 more missiles', params: { missiles: 34 } },
        { tier: 3, text: 'A second salvo follows', params: { salvos: 2 } },
        { tier: 4, text: 'Ready every 25 seconds', params: {}, cooldownTicks: 1500 },
      ],
    },
  },
  {
    id: 'juno', name: 'Juno',
    passive: { name: 'Redline', text: '+12% fire rate and +25% red damage', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'fire-rate', amount: 0.12 }, { kind: 'stat', stat: 'damage-red', amount: 0.25 }] } },
    skill: {
      id: 'overdrive', name: 'Overdrive', text: 'Weapons fire at double speed', cooldownTicks: 2100, params: { ticks: 210, rate: 2, damage: 1, extend: 0 },
      upgrades: [
        { tier: 2, text: 'Lasts 7 seconds', params: { ticks: 420 } },
        { tier: 3, text: '+25% damage during it', params: { damage: 1.25 } },
        { tier: 4, text: 'Kills keep it going', params: { extend: 6 } },
      ],
    },
  },
  {
    id: 'bram', name: 'Bram',
    passive: { name: 'Strong Back', text: 'Wall guns are 40% stronger, and +50 city health', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'turret-power', amount: 0.4 }, { kind: 'flat', flat: 'base-hp', amount: 50 }] } },
    skill: {
      id: 'bulwark', name: 'Bulwark', text: 'A shield takes the hits for the city', cooldownTicks: 2100, params: { hp: 70, ticks: 720, burst: 0, wave: 0 },
      upgrades: [
        { tier: 2, text: 'A tougher shield', params: { hp: 110 } },
        { tier: 3, text: 'It blasts nearby enemies when it ends', params: { burst: 70 } },
        { tier: 4, text: 'Every wave starts with a small shield', params: { wave: 25 } },
      ],
    },
  },
  {
    id: 'hive', name: 'Hive',
    passive: { name: 'Full House', text: '3 more missiles, +100% green damage and a drone every 6 kills', effect: { kind: 'all', effects: [{ kind: 'weapon', weapon: 'seeker-missiles', add: { count: 3 } }, { kind: 'stat', stat: 'damage-green', amount: 1 }, { kind: 'behaviour', hook: 'hunter', params: { every: 6, damage: 48 } }] } },
    skill: {
      id: 'swarm', name: 'Swarm', text: 'Drones pour out and hunt everything', cooldownTicks: 2100, params: { drones: 24, damage: 20, lives: 1 },
      upgrades: [
        { tier: 2, text: '21 more drones', params: { drones: 45 } },
        { tier: 3, text: 'Each drone strikes twice', params: { lives: 2 } },
        { tier: 4, text: 'Ready every 25 seconds', params: {}, cooldownTicks: 1500 },
      ],
    },
  },
  {
    id: 'isla', name: 'Isla',
    passive: { name: 'Undertow', text: 'Slows last 50% longer, and slowed enemies take 15% more damage', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'slow-time', amount: 0.5 }, { kind: 'behaviour', hook: 'shatter', params: { bonus: 0.15 } }] } },
    skill: {
      id: 'deep-freeze', name: 'Deep Freeze', text: 'Freezes the whole field', cooldownTicks: 2100, params: { ticks: 150, damage: 0, bonus: 0 },
      upgrades: [
        { tier: 2, text: 'Freezes for 3.5 seconds', params: { ticks: 210 } },
        { tier: 3, text: 'Hurts everything it freezes', params: { damage: 40 } },
        { tier: 4, text: 'Frozen enemies take 40% more damage', params: { bonus: 0.4 } },
      ],
    },
  },
  {
    id: 'nix', name: 'Nix',
    passive: { name: 'Spare Parts', text: '1 more card to choose from, and +10% damage', effect: { kind: 'all', effects: [{ kind: 'flat', flat: 'offers', amount: 1 }, { kind: 'stat', stat: 'damage', amount: 0.1 }] } },
    skill: {
      id: 'eclipse', name: 'Eclipse', text: 'All 3 colour fusions work at once', cooldownTicks: 2100, params: { ticks: 240, damage: 1 },
      upgrades: [
        { tier: 2, text: 'Lasts 8 seconds', params: { ticks: 480 } },
        { tier: 3, text: '+30% damage during it', params: { damage: 1.3 } },
        { tier: 4, text: 'Ready every 25 seconds', params: {}, cooldownTicks: 1500 },
      ],
    },
  },
  {
    id: 'cosmo', name: 'Cosmo',
    passive: { name: 'Light Boots', text: 'The weapon skill loads 25% faster, and +15% damage', effect: { kind: 'all', effects: [{ kind: 'stat', stat: 'skill-rate', amount: 0.25 }, { kind: 'stat', stat: 'damage', amount: 0.15 }] } },
    skill: {
      id: 'moonrise', name: 'Moonrise', text: 'The Moon lifts every machine back up', cooldownTicks: 2100, params: { push: 110, damage: 40, tides: 1 },
      upgrades: [
        { tier: 2, text: 'Lifts them higher', params: { push: 170 } },
        { tier: 3, text: 'A second tide follows', params: { tides: 2 } },
        { tier: 4, text: 'Ready every 25 seconds', params: {}, cooldownTicks: 1500 },
      ],
    },
  },
];
