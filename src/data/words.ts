import type { FamilyId, WeaponId } from '../contracts';
import { PLANS } from './plans';
import { ROADS } from './roads';

/** The one word a card leads with, and its family. */
export const WEAPON_FAMILY: Readonly<Record<WeaponId, FamilyId>> = {
  popgun: 'force', 'seeker-missiles': 'swarm', 'buzz-blade': 'force', 'lance-laser': 'fire', 'siege-rocket': 'blast', 'cryo-beam': 'ice',
  'scorch-jet': 'fire', 'rail-driver': 'force', 'arc-coil': 'shock', 'gravity-charge': 'blast', 'shield-pylon': 'city', 'ray-gun': 'shock', 'sonic-horn': 'force',
};

const table: Record<FamilyId, Record<string, string>> = {
  fire: {
    'burn-rounds': 'Burn', 'fire-line': 'Fire wall', kindling: 'Weaken', 'power-burn': 'Napalm', afterimage: 'Burn', firebreak: 'More flames', firestorm: 'Spread',
    updraft: 'Pull', ember: 'Embers', firewall: 'Fire ring', 'hot-swap': 'Stay hot', 'laser-split': 'Split', 'wide-aperture': 'Sweep',
  },
  ice: {
    'ice-rounds': 'Slow', 'power-freeze': 'Freeze', shatter: 'Shatter', blackout: 'Freeze all', 'thermal-debt': 'Thaw hit', 'ice-shards': 'Splinter',
    'cold-wake': 'Cold cloud', 'ice-coffin': 'Freeze', 'winter-circuit': 'Jump', 'ice-fan': 'More beams', brake: 'Slow', 'event-horizon': 'Freeze trap',
  },
  shock: {
    'shock-rounds': 'Jump', 'fast-loader': 'Fast', 'pressure-valve': 'Pulse', 'power-quick': 'Recharge', 'power-rush': 'Rush', 'power-chain': 'Refill', conductive: 'Jump',
    'rubber-slugs': 'Rebound', static: 'Jump', 'razor-wire': 'Jump', 'twin-poles': 'Twin bolt', 'arc-fork': 'Long jump', 'spark-gap': 'Pierce', surge: 'Surge', 'moon-rings': 'More rings', 'glow-paint': 'Afterglow', 'ring-static': 'Jump', 'radio-star': 'Critical',
  },
  blast: {
    'blast-rounds': 'Burst', 'wide-blast': 'Wider', 'power-big': 'Huge', 'power-echo': 'Twice', 'power-pull': 'Black hole', 'bomb-wide': 'Big boom', cluster: 'Burst', 'lock-blast': 'Explode',
    'deep-crater': 'Twice', 'hollow-points': 'Burst', 'vacuum-shell': 'Pull', 'delayed-fuse': 'Mines', 'rail-mines': 'Mines', fault: 'Mines', undertow: 'Pull', sidewind: 'More rockets', binary: 'Double',
  },
  swarm: {
    escort: 'Drone', 'power-fan': 'Triple', 'extra-missiles': 'More', 'free-missile': 'Chain', 'reserve-rack': 'Volley', counterweight: 'Revenge', hunter: 'Hunt', 'opening-salvo': 'Opener',
    'third-barrel': 'Extra shot', buckshot: 'Split', 'spare-disc': 'Extra blade', 'furnace-rain': 'Scatter', shrapnel: 'Scatter', satellites: 'Scatter', rebound: 'Scatter', crossfire: 'Extra line',
  },
  force: {
    ricochet: 'Bounce', pinball: 'Pinball', power: 'Heavy', 'sharp-lock': 'Focus', 'wide-lock': 'Wide eye', 'lock-echo': 'Remember', 'tenth-shot': 'Critical', 'armour-break': 'Crack', execute: 'Finish', 'giant-hunter': 'Boss killer',
    'big-nails': 'Pierce', 'lucky-shot': 'Critical', backfill: 'Critical', needle: 'Pierce', 'saw-teeth': 'Wider', 'heavy-disc': 'Critical', 'prism-scar': 'Pierce', 'flare-tip': 'Critical', 'brass-section': 'More waves', 'big-bell': 'Wider', megaphone: 'Push', 'loose-screws': 'Shake off',
  },
  city: {
    repair: 'Repair', repulse: 'Push back', 'last-stand': 'Last stand', 'emergency-weld': 'Patch', 'spare-heart': 'Second life', 'bomb-heal': 'Salvage', scavenger: 'More cards', salvage: 'Energy',
    'quick-charge': 'Skill up', shockwave: 'Twice', 'scrap-trap': 'Mines',
  },
};
const plain: Record<string, string> = {
  'patch-up': 'Repair', 'open-hood': 'Card ×2', 'good-parts': 'Rare card', 'shady-core': 'Rare card ×2', 'loose-change': '60 coins', 'hot-goods': 'Card ×3',
  'wreck-grab': 'Quick grab', 'wreck-carry': 'Heavy haul', 'wreck-button': 'Gamble',
};

const known = new Map<string, { word: string; family?: FamilyId }>(Object.entries(plain).map(([id, word]) => [id, { word }]));
for (const [family, cards] of Object.entries(table)) for (const [id, word] of Object.entries(cards)) known.set(id, { word, family: family as FamilyId });

export function wordOf(id: string): { word: string; family?: FamilyId } {
  const own = known.get(id);
  if (own) return own;
  if (id.startsWith('build-')) return { word: 'New weapon', family: WEAPON_FAMILY[id.slice(6) as WeaponId] };
  if (id.startsWith('rank-')) return { word: 'Level up', family: WEAPON_FAMILY[id.slice(5) as WeaponId] };
  if (id.startsWith('pair-')) return { word: 'Combo' };
  if (id.startsWith('fusion-')) return { word: 'Fusion' };
  if (id === 'rare-damage') return { word: 'Rare card' };
  if (id === 'spare-plain') return { word: 'Power' };
  const plan = PLANS.find(p => `plan-${p.id}` === id);
  if (plan) return { word: plan.name };
  if (id.startsWith('spare-')) return { word: 'Power', family: id.slice(6) as FamilyId };
  const road = ROADS.find(r => `road-${r.id}` === id);
  if (road) return { word: road.name };
  throw Error(`No word for card ${id}`);
}
