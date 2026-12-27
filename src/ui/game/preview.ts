import { tradeCity, type TradeChange } from '../../data/overtime';
import { FORM_NAMES } from '../../data/words';
import { STATS, TICKS_PER_SECOND, type CardDef, type CardEffect, type HookId, type SimState, type StatId, type WeaponId } from '../../contracts';
import { FAMILIES, CARDS, PLAN_FAMILY, ROADS, TUNING } from '../../data';
import { applyEffect, createBuild, weaponStats } from '../../sim/build';
import type { Build } from '../../sim/run';
import { copiesOf, matchesPlan, planOf, shortWeapon, weaponDef } from './logic';

/** What a card is for, in the words of somebody playing. Every card has exactly one. */
export const GOALS = {
  harder: { label: 'Hits harder', stat: 'damage' }, more: { label: 'Hits more', stat: 'splash-radius' }, faster: { label: 'Fires faster', stat: 'fire-rate' },
  boss: { label: 'Kills bosses', stat: 'boss-damage' }, slow: { label: 'Slows them', stat: 'slow-time' }, city: { label: 'Saves the city', stat: null },
  energy: { label: 'More cards', stat: 'energy' }, skill: { label: 'Skill', stat: 'skill-rate' }, aim: { label: 'More targets', stat: 'lock-width' }, weapon: { label: 'New weapon', stat: null },
} as const satisfies Record<string, { label: string; stat: StatId | null }>;
export type GoalId = keyof typeof GOALS;

const HOOK_GOALS: Readonly<Record<HookId, GoalId>> = {
  'extra-missiles': 'more', 'cluster-warheads': 'more', 'laser-split': 'more', 'tenth-shot': 'harder', repulse: 'city', shatter: 'harder', 'lock-blast': 'more', execute: 'harder',
  'last-stand': 'harder', 'free-missile': 'more', 'armour-break': 'harder', repair: 'city', 'lock-echo': 'harder', 'reserve-rack': 'more', conductive: 'more', 'emergency-weld': 'city',
  'spare-heart': 'city', counterweight: 'city', 'pressure-valve': 'more', salvage: 'energy', blackout: 'slow', undertow: 'slow', 'ice-shards': 'more', 'thermal-debt': 'harder',
  'deep-crater': 'more', 'hot-swap': 'harder', hunter: 'more', 'opening-salvo': 'more',
  'power-fan': 'more', 'power-freeze': 'slow', 'power-burn': 'harder', 'power-pull': 'more', 'power-echo': 'harder', 'power-rush': 'faster', 'power-chain': 'faster', 'bomb-wide': 'more', 'bomb-heal': 'city',
  'burn-rounds': 'harder', 'ice-rounds': 'slow', 'shock-rounds': 'more', 'blast-rounds': 'more', kindling: 'harder', 'fire-line': 'city', escort: 'more',
  ricochet: 'more', pinball: 'more', wildfire: 'more', frost: 'slow', thunder: 'harder', airstrike: 'more', wingmen: 'more', ambush: 'harder', guard: 'city', 'low-gravity': 'slow',
  'legend-geyser': 'harder', 'legend-split': 'more', 'legend-star': 'harder', 'legend-bird': 'harder', 'legend-carousel': 'harder', 'legend-vanish': 'slow', 'legend-finale': 'harder', 'legend-orb': 'harder', 'legend-mirror': 'harder', 'legend-palace': 'slow', 'legend-dipper': 'harder', 'legend-train': 'harder', 'legend-crown': 'harder', 'legend-dance': 'slow', quirk: 'more',
};
const STAT_GOALS: Readonly<Record<StatId, GoalId>> = {
  damage: 'harder', 'damage-red': 'harder', 'damage-green': 'harder', 'damage-blue': 'harder', 'fire-rate': 'faster', 'lock-bonus': 'harder', 'lock-width': 'aim', energy: 'energy',
  'splash-radius': 'more', 'slow-time': 'slow', 'skill-rate': 'skill', 'boss-damage': 'boss', 'turret-power': 'harder', 'power-damage': 'harder', 'power-rate': 'faster', 'power-size': 'more',
};
const goalOfNumbers = (keys: readonly string[]): GoalId =>
  keys.some((k) => /^(slow|freeze|pull)/.test(k)) ? 'slow' : keys.some((k) => /^(every|burn)/.test(k)) && !keys.includes('splash') ? 'harder' : keys.includes('damage') || keys.includes('dps') ? 'harder' : 'more';

export function goalOf(effect: CardEffect): GoalId | null {
  switch (effect.kind) {
    case 'build': return 'weapon';
    case 'rank': return null;
    case 'fusion': return 'more';
    case 'stat': return STAT_GOALS[effect.stat];
    case 'behaviour': return HOOK_GOALS[effect.hook];
    case 'weapon': return goalOfNumbers(Object.keys({ ...effect.add, ...effect.mul }));
    case 'flat': return effect.flat === 'base-hp' || effect.flat === 'repair' ? 'city' : 'energy';
    case 'all': return 'more';
    case 'deal': case 'road': case 'plan': case 'gamble': return null;
  }
}

/** The one weapon a card improves, if there is one. */
export function weaponOf({ effect, needs }: CardDef): WeaponId | null {
  if ('weapon' in effect) return effect.weapon;
  return effect.kind !== 'all' && needs?.weapons?.length === 1 ? needs.weapons[0]! : null;
}

/** What a card works on: a weapon, a pair, a colour, the city or everything. */
export function targetOf(card: CardDef, compact = false): string {
  const { effect: e, needs } = card, weapon = weaponOf(card);
  if (weapon) return compact ? shortWeapon[weapon] : weaponDef(weapon)?.name ?? '';
  if (card.id.startsWith('power-')) return 'Power Shot';
  if (card.id.startsWith('bomb-')) return 'Bombs';
  if (e.kind === 'all') return needs?.weapons ? needs.weapons.map((w) => compact ? shortWeapon[w] : weaponDef(w)?.name).join(' + ') : 'All weapons';
  if (e.kind === 'fusion') return 'All direct hits';
  if (e.kind === 'deal' || e.kind === 'plan' || e.kind === 'gamble') return '';
  if (e.kind === 'stat' && e.stat.startsWith('damage-')) return `All ${e.stat.slice(7)} weapons`;
  switch (goalOf(e)) {
    case 'city': return 'City';
    case 'skill': return 'Weapon skill';
    case 'energy': return 'Energy';
    default: return 'All weapons';
  }
}

export interface Change { readonly label: string; readonly from: string; readonly to: string }

const whole = (v: number) => String(v < 10 ? Math.round(v * 10) / 10 : Math.round(v));
const seconds = (v: number) => `${whole(v / TICKS_PER_SECOND)} s`;
const percent = (v: number) => `${Math.round(v * 100)}%`;
/** In the order a player cares. Damage counts the weapon's own power and everything taken so far. */
const NUMBERS: readonly [key: string, label: string, show: (v: number) => string][] = [
  ['damage', 'Damage', whole], ['dps', 'Damage/s', whole], ['count', 'Shots', whole], ['beams', 'Beams', whole], ['cooldown', 'Reload', seconds], ['pierce', 'Goes through', whole],
  ['jumps', 'Jumps', whole], ['minis', 'Small missiles', whole], ['mines', 'Mines', whole], ['splash', 'Blast size', whole], ['width', 'Blade width', whole], ['pull', 'Pull', whole],
  ['slow', 'Slow', percent], ['slowTicks', 'Slow time', seconds], ['freezeTicks', 'Freeze time', seconds], ['burnDps', 'Burn/s', whole], ['turn', '', whole],
];

/** What a weapon fires, where it has a better word than shots. */
const SHOTS: Partial<Record<WeaponId, string>> = { 'seeker-missiles': 'Missiles', 'buzz-blade': 'Blades', 'arc-coil': 'Bolts', 'siege-rocket': 'Rockets', 'scorch-jet': 'Flames', 'ray-gun': 'Rings', 'sonic-horn': 'Waves', 'gravity-charge': 'Fields' };

export function tradeText(change: TradeChange, state: Pick<SimState, 'hp' | 'maxHp'>): string {
  const { stat, percent } = change;
  if (stat === 'city') {
    const { hp, maxHp } = tradeCity(state, percent);
    return `City HP ${Math.ceil(state.hp)}/${state.maxHp} → ${Math.ceil(hp)}/${maxHp}`;
  }
  const label = { damage: 'damage', 'fire-rate': 'fire rate', 'boss-damage': 'boss damage', 'power-rate': 'Power Shot rate' };
  return `${percent > 0 ? '+' : '−'}${Math.abs(percent)}% ${label[stat]}`;
}

type PreviewState = Pick<SimState, 'config' | 'cards' | 'weapons'> & Partial<Pick<SimState, 'draft' | 'plan' | 'roadsPaid' | 'endlessBonuses' | 'steps'>>;

function addCard(build: Build, card: CardDef, plan: PreviewState['plan']) {
  applyEffect(build, card.effect);
  if (matchesPlan(plan, card)) applyEffect(build, { kind: 'stat', stat: 'damage', amount: PLAN_FAMILY.damage });
}

function buildOf(state: PreviewState): Build {
  const build = createBuild(state.config);
  for (const effect of planOf(state.plan)?.effects ?? []) applyEffect(build, effect);
  for (const id of state.roadsPaid ?? []) { const { effect } = ROADS.find((r) => r.id === id)!.pay; if (effect) applyEffect(build, effect); }
  for (const id of state.cards) { const card = CARDS.find((c) => c.id === id); if (card) addCard(build, card, state.plan); }
  // A finished City build raises every number on the cards too. The other powers show in battle.
  if (state.steps) for (const f of FAMILIES) for (const { at, effect } of f.steps) if (state.steps[f.id] >= at) {
    for (const e of effect.kind === 'all' ? effect.effects : [effect]) if (e.kind === 'stat') applyEffect(build, e);
  }
  if (state.endlessBonuses) for (const stat of STATS) {
    const amount = state.endlessBonuses[stat];
    if (amount) applyEffect(build, { kind: 'stat', stat, amount });
  }
  return build;
}

function numbersOf(build: Build, weapon: WeaponId, rank: number): Map<string, number> {
  const stats: Record<string, number> = { ...weaponStats(build, weapon, rank) }, colour = weaponDef(weapon)!.colour;
  const power = stats['power']! * build.stats.damage * build.stats[`damage-${colour}`], rate = build.stats['fire-rate'];
  // Two behaviours add to a number of their own weapon.
  const missiles = weapon === 'seeker-missiles' && build.hooks.get('extra-missiles'), split = weapon === 'lance-laser' && build.hooks.get('laser-split');
  if (missiles) stats['count'] = stats['count']! + missiles.params['count']! * missiles.copies * (build.weapons.get(weapon)?.mul['count'] ?? 1);
  if (split) stats['beams'] = (stats['beams'] ?? 1) + split.params['beams']! * split.copies;
  return new Map(NUMBERS.flatMap(([key]) => {
    const v = stats[key];
    if (v === undefined) return [];
    return [[key, key === 'damage' || key === 'burnDps' ? v * power : key === 'dps' ? v * power * rate : key === 'cooldown' ? v / rate : key === 'splash' ? v * build.stats['splash-radius'] : v] as const];
  }));
}

/** The numbers that move when this card is taken, before and after, at most two. */
export function changesOf(card: CardDef, state: PreviewState, worth = state.draft?.worth ?? 1): Change[] {
  const e = card.effect, copies = copiesOf(card, state, worth);
  if (!copies) return [];
  if (e.kind === 'stat') {
    const build = buildOf(state), total = build.stats[e.stat] - 1, unit = e.stat === 'lock-bonus' ? TUNING.lock.bonus : 1;
    const show = (v: number) => `${v < 0 ? '' : '+'}${Math.round(v * unit * 100)}%`;
    for (let i = 0; i < copies; i++) addCard(build, card, state.plan);
    const after = build.stats[e.stat] - 1;
    return (total > 0.001 || copies > 1) && show(total) !== show(after) ? [{ label: 'Total', from: show(total), to: show(after) }] : [];
  }
  const weapon = e.kind === 'weapon' || e.kind === 'rank' || e.kind === 'behaviour' ? weaponOf(card) : null, rank = weapon && state.weapons.find((w) => w.weapon === weapon)?.rank;
  if (!rank || (e.kind === 'rank' && !weaponDef(weapon)?.ranks[rank])) return [];
  const build = buildOf(state), before = numbersOf(build, weapon, rank);
  for (let i = 0; i < copies; i++) addCard(build, card, state.plan);
  const after = numbersOf(build, weapon, e.kind === 'rank' ? rank + copies : rank);
  // More shots, each a little weaker: a falling number looks like a loss, so show what they do together.
  const many = (['count', 'beams'] as const).find((k) => (after.get(k) ?? 1) > (before.get(k) ?? 1)), hurt = after.has('damage') ? 'damage' : 'dps';
  const together = many && (after.get(hurt) ?? 0) < (before.get(hurt) ?? 0);
  const volley = (n: ReadonlyMap<string, number>) => (n.get(hurt) ?? 0) * (n.get(many!) ?? 1);
  // A level of a weapon is about its attack, so what can be seen comes first.
  const first = many && e.kind === 'rank' ? [{ label: SHOTS[weapon] ?? (many === 'beams' ? 'Beams' : 'Shots'), from: whole(before.get(many) ?? 1), to: whole(after.get(many)!) }] : [];
  return [...first, ...NUMBERS.flatMap(([key, label, show]): Change[] => {
    if (first.length && key === many) return [];
    if (together && key === hurt) return [{ label: hurt === 'dps' ? 'All beams' : 'All shots', from: show(volley(before)), to: show(volley(after)) }];
    const to = after.get(key), from = before.get(key) ?? 0;
    return !label || to === undefined || show(to) === show(from) ? [] : [{ label, from: show(from), to: show(to) }];
  })].slice(0, 2);
}

/** Use the actual destination, including the smith and the cap at four. */
export function rankPicture(card: CardDef, state: PreviewState, worth = state.draft?.worth ?? 1) {
  if (card.effect.kind !== 'rank') return null;
  const id = card.effect.weapon, from = state.weapons.find(w => w.weapon === id)?.rank;
  if (!from) return null;
  const to = from + copiesOf(card, state, worth), build = buildOf(state);
  const sample = (rank: number) => {
    const stats = weaponStats(build, id, rank), rock = !!stats['roll'];
    return { rank, rock, width: stats['roll'] || stats['width'] || 0, name: FORM_NAMES[rock ? 'boulder' : id][rank - 1]! };
  };
  return { id, before: sample(from), after: sample(to) };
}
