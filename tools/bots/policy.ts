import type { CardId, CommandBody, SimState } from '../../src/contracts';
import { CARDS, FAMILIES, familySteps, TUNING, WEAPON_FAMILY, WEAPONS } from '../../src/data';
import type { Rng } from '../../src/sim/rng';

const cards = new Map(CARDS.map(c => [c.id, c]));
const weapons = new Map(WEAPONS.map(w => [w.id, w]));
const rarity = { common: 10, rare: 18, epic: 30, legendary: 46 };
const role = { damage: 12, control: 6, defence: 3 };
const { gun } = TUNING;

const held0 = (s: Readonly<SimState>) => WEAPON_FAMILY[s.weapons[0]!.weapon];

/** What a player who reads the cards would take. */
export function sensible(s: Readonly<SimState>, offers: readonly CardId[]): CardId {
  const weak = s.hp < s.maxHp * 0.6, worth = s.draft?.worth ?? 1, held = familySteps(s);
  // A family close to its power is worth more than any single card.
  function value(id: CardId) {
    const { family } = cards.get(id)!, n = family ? held[family] : 0, steps = family ? FAMILIES.find(f => f.id === family)!.steps.map(x => x.at) : [0];
    return alone(id) + (steps.some(at => n === at - 1) ? 45 : n < steps.at(-1)! ? n * 7 : 0);
  }
  function alone(id: CardId) {
    const card = cards.get(id)!, { effect } = card, base = rarity[card.rarity];
    switch (effect.kind) {
      // The hard road pays, as long as the city can take it.
      case 'road': return card.rarity === 'common' ? 50 : s.hp < s.maxHp * 0.7 ? 20 : 80;
      // A plan that fits the weapon in hand, or the trade that hits hardest.
      case 'plan': return effect.plan === held0(s) ? 70 : effect.plan === 'glass' ? 66 : effect.plan === 'treasure' ? 64 : 50;
      case 'gamble': return weak ? 5 : 45;
      case 'deal': return id === 'wreck-carry' ? (weak ? 5 : 65) : id === 'patch-up' ? (weak ? 90 : 10) : id === 'open-hood' ? 60 : id === 'hot-goods' ? (weak ? 5 : 65) : 40;
      case 'build': return 80 + role[weapons.get(effect.weapon)!.role];
      case 'fusion': return 100;
      case 'rank': {
        const def = weapons.get(effect.weapon)!, main = s.weapons[0]!.weapon === effect.weapon;
        // A card that counts more than once is worth most where every copy fits.
        const steps = Math.min(worth, def.ranks.length - s.weapons.find(w => w.weapon === effect.weapon)!.rank);
        return 50 + role[def.role] + (main ? 12 : 0) + 15 * (steps - 1);
      }
      case 'all': return base + 28;
      case 'stat': return base + (effect.stat === 'damage' || effect.stat === 'fire-rate' ? 16 : 0);
      case 'behaviour': return weak && ['repair', 'spare-heart', 'last-stand'].includes(effect.hook) ? 72 : base;
      default: return base + 12;
    }
  }
  return offers.reduce((best, id) => value(id) > value(best) ? id : best);
}

function pointTo(x: number, y: number, rng: Rng, slip: number): CommandBody {
  const angle = Math.atan2(x - gun.x, gun.y - y) + (rng.float() * 2 - 1) * slip;
  const turn = Math.max(-1.35, Math.min(1.35, angle));
  return { kind: 'aim', x: Math.round(gun.x + Math.sin(turn) * 700), y: Math.round(gun.y - Math.cos(turn) * 700) };
}

/** Points at what lands soonest, a little ahead of it, with a thumb that is `slip` radians off. */
export function aim({ enemies: e, boss, weapons: [main] }: Readonly<SimState>, rng: Rng, slip: number): CommandBody | undefined {
  const attack = boss?.attack, mark = attack?.marks.find((m, i) => m.open && m.lit < m.need && (attack.rule !== 'true-one' || i === attack.real));
  let x: number, y: number;
  if (mark) {
    ({ x, y } = mark);
    // The mirror shows where not to look.
    if (attack!.rule === 'mirror') x = 2 * e.x[e.id.indexOf(boss!.id)]! - x;
  }
  else {
    let best = -1, soonest = Infinity;
    for (let i = 0; i < e.count; i++) {
      if (e.y[i]! < 0) continue;
      const fall = Math.max(0.2, e.y[i]! - e.prevY[i]!), wait = (TUNING.baseLine - e.y[i]!) / fall;
      if (wait < soonest) { soonest = wait; best = i; }
    }
    if (best < 0) return;
    x = e.x[best]!; y = e.y[best]!;
    if (main!.weapon === 'popgun') {
      const flight = Math.hypot(x - gun.x, y - gun.y) / 14;
      x += (x - e.prevX[best]!) * flight; y += (y - e.prevY[best]!) * flight;
    }
  }
  return pointTo(x, y, rng, slip);
}
