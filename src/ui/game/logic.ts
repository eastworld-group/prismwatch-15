import { HAIL_TEXT } from '../../data/runSkills';
import { FIELD_H, FIELD_W, TICKS_PER_SECOND, type BossState, type UiActions, type CardDef, type Colour, type FamilyId, type FusionColour, type Rarity, type RoadDef, type Visitor, type RunResult, type SimState, type TurretId, type WeaponDef, type WeaponId, type WeaponState } from '../../contracts';
import { CARDS, DRAFT, FAMILIES, PAIRS, PLAN_FAMILY, PLANS, roadCoins, roadHeal, STAGES, STRETCHES, stageRules, TUNING, TURRETS, WEAPON_FAMILY, WEAPONS } from '../../data';

/** Everything here is free of the page, so it can be tested on its own. */

/** Extra sky is above the field, including on a tall phone. */
export function fieldPoint(box: { left: number; bottom: number; width: number }, x: number, y: number) {
  const scale = FIELD_W / box.width;
  return {
    x: Math.max(0, Math.min(FIELD_W, Math.round((x - box.left) * scale))),
    y: Math.max(0, Math.min(FIELD_H, Math.round(FIELD_H + (y - box.bottom) * scale))),
  };
}

type Mark = NonNullable<BossState['attack']>['marks'][number];
type Spot = BossState['spots'][number];

function distance(mark: Mark | Spot, x: number, y: number) {
  if (!('gesture' in mark) || mark.gesture !== 'slide' || !mark.path?.length) return Math.hypot(x - mark.x, y - mark.y);
  let a = mark.path[0]!, best = Math.hypot(x - a.x, y - a.y);
  for (let i = 1; i < mark.path.length; i++) {
    const b = mark.path[i]!, dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - a.x - t * dx, y - a.y - t * dy));
    a = b;
  }
  return best;
}

export function targetAt(boss: BossState | null, x: number, y: number): Mark | Spot | null {
  if (!boss) return null;
  let best = Infinity, target: Mark | Spot | null = null;
  for (const parts of [boss.attack?.tap ? [boss.attack.tap] : boss.attack?.marks ?? [], boss.spots]) for (const part of parts) {
    if ('open' in part ? !part.open || part.lit >= part.need : part.left <= 0) continue;
    const d = distance(part, x, y);
    const reach = part === boss.attack?.tap ? part.radius + 8 : Math.max(part.radius * 1.5, 34);
    if (d <= reach && d < best) { best = d; target = part; }
  }
  return target;
}

/** A finger keeps its job until lifted. A broken bolt never turns into a drag. */
export class BattleTouches {
  private readonly fingers = new Map<number, { x: number; y: number; tick: number; attack: BossState['attack']; core: Mark | null; moved: boolean; gesture: Mark['gesture'] | null }>();
  constructor(private readonly send: UiActions['send']) {}

  down(id: number, x: number, y: number, { boss, tick }: Pick<SimState, 'boss' | 'tick'>) {
    const target = targetAt(boss, x, y);
    this.fingers.delete(id);
    if (!target || 'gesture' in target) {
      const core = target?.gesture === 'hold' ? target : null;
      // Marks that are tapped take nothing from a finger that stays.
      this.fingers.set(id, { x, y, tick, attack: target ? boss!.attack : null, core, moved: false, gesture: target?.gesture ?? null });
    }
    if (target && target === boss?.attack?.tap) return;
    this.send(target ? { kind: 'tap', x, y } : { kind: 'aim', x, y });
  }

  move(id: number, x: number, y: number) {
    const finger = this.fingers.get(id);
    if (!finger || (x === finger.x && y === finger.y)) return;
    if (finger.attack?.tap) {
      if (Math.hypot(x - finger.x, y - finger.y) > 20) this.fingers.delete(id);
      return;
    }
    finger.x = x; finger.y = y;
    finger.moved = true;
    if (!finger.attack) this.send({ kind: 'aim', x, y });
  }

  update({ boss, tick }: Pick<SimState, 'boss' | 'tick'>) {
    if (!this.fingers.size) return;
    for (const [id, finger] of this.fingers) {
      if (!finger.attack) continue;
      if (finger.attack !== boss?.attack) { this.up(id); continue; }
      // A line wants a finger that moves, a charging core one that stays.
      if (finger.gesture !== 'hold' && !((finger.gesture === 'slide' || finger.gesture === 'order') && finger.moved)) continue;
      if (tick - finger.tick < 3) continue;
      finger.tick = tick;
      finger.moved = false;
      this.send({ kind: 'tap', x: finger.x, y: finger.y, drag: true });
    }
  }

  get charge(): number | null {
    if (!this.fingers.size) return null;
    for (const { x, y, core } of this.fingers.values()) {
      if (core?.open && core.lit < core.need && distance(core, x, y) <= Math.max(34, core.radius * 1.5)) return core.lit / core.need;
    }
    return null;
  }

  release(id: number, x: number, y: number, live: Pick<SimState, 'boss' | 'tick'>) {
    const finger = this.fingers.get(id);
    if (finger?.attack?.tap?.open && finger.attack === live.boss?.attack &&
        live.tick - finger.tick <= 30 && Math.hypot(x - finger.x, y - finger.y) <= 20) {
      this.send({ kind: 'tap', x: finger.x, y: finger.y });
    }
    this.up(id);
  }
  up(id: number) { this.fingers.delete(id); }
  clear() { this.fingers.clear(); }
}

// ---------- Presses ----------

export interface PressRules {
  /** Nothing counts until this many milliseconds after `open`. */
  readonly delay: number;
  /** True: a press only counts when no other finger is on the screen. */
  readonly alone: boolean;
}

/**
 * Decides which presses are meant. A press counts when it starts after the delay and ends on the control it
 * started on. A finger that was already down when the panel opened can never press anything.
 */
export class PressGuard<T> {
  private openedAt = -Infinity;
  private readonly held = new Set<number>();
  private readonly presses = new Map<number, T>();

  constructor(private readonly rules: PressRules) {}

  open(now: number): void {
    this.openedAt = now;
    this.presses.clear();
  }

  /** `first`: the browser says no other finger is down, which clears any lift it never told us about. */
  down(pointer: number, target: T | null, now: number, first: boolean): boolean {
    if (first) this.releaseAll();
    this.held.delete(pointer);
    const crowded = this.rules.alone && this.held.size > 0;
    if (crowded) this.presses.clear();
    this.held.add(pointer);
    if (target === null || crowded || !this.ready(now)) return false;
    this.presses.set(pointer, target);
    return true;
  }

  /** Returns the pressed control, or null when the press does not count. */
  up(pointer: number, target: T | null): T | null {
    const started = this.presses.get(pointer);
    this.cancel(pointer);
    return started !== undefined && started === target ? started : null;
  }

  cancel(pointer: number): void {
    this.held.delete(pointer);
    this.presses.delete(pointer);
  }

  releaseAll(): void {
    this.held.clear();
    this.presses.clear();
  }

  ready(now: number): boolean {
    return now - this.openedAt >= this.rules.delay;
  }

  get anyHeld(): boolean {
    return this.held.size > 0;
  }
}

// ---------- Fusions ----------

/** The rank both colours need. */
export const FUSION_RANK = TUNING.fusion.rank;

type Build = Pick<SimState, 'weapons' | 'cards' | 'fusions'> & { readonly config: Pick<SimState['config'], 'loadout'> & Partial<Pick<SimState['config'], 'stage' | 'endless' | 'ascension' | 'revision23'>> };

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cardById = new Map(CARDS.map((c) => [c.id, c]));
const weaponById = new Map(WEAPONS.map((w) => [w.id, w]));

export const weaponDef = (id: WeaponId): WeaponDef | undefined => weaponById.get(id);

export interface FusionRecipe {
  readonly colour: FusionColour;
  readonly name: string;
  readonly parts: readonly [Colour, Colour];
  readonly text: string;
}

export const FUSIONS: readonly FusionRecipe[] = CARDS.flatMap((c): FusionRecipe[] => {
  const [a, b] = c.needs?.colours ?? [];
  return c.effect.kind === 'fusion' && a && b ? [{ colour: c.effect.colour, name: capital(c.effect.colour), parts: [a, b], text: c.text }] : [];
});

const rankOf = (build: Pick<Build, 'weapons'>, id: WeaponId) => build.weapons.find((w) => w.weapon === id)?.rank ?? 0;

/** Highest rank among built weapons of one colour. */
export function bestRank(build: Build, colour: Colour): number {
  let best = 0;
  for (const w of build.weapons) if (weaponDef(w.weapon)?.colour === colour) best = Math.max(best, w.rank);
  return best;
}

export interface FusionHint {
  readonly recipe: FusionRecipe;
  /** This card is the last thing missing. */
  readonly completes: boolean;
  readonly text: string;
}

export function familyProgress(count: number, worth: number) {
  const after = Math.min(6, count + worth);
  return { after, added: after - Math.min(count, 6) };
}

export function waveMarks(stops: SimState['stops'], wave: number): (Visitor | 'boss' | undefined)[] {
  return Array.from({ length: TUNING.waves }, (_, i) => {
    if (i + 1 === TUNING.waves) return 'boss';
    const guest = stops[i + 1];
    return guest === 'planner' && wave > TUNING.waves ? undefined : guest;
  });
}

export const planOf = (id: SimState['plan'] | undefined) => PLANS.find((p) => p.id === id);
export function matchesPlan(plan: SimState['plan'] | undefined, card: CardDef | null) {
  return !!card?.family && card.family === planOf(plan)?.family;
}
export const planMark = (plan: SimState['plan'], card: CardDef | null) => matchesPlan(plan, card) ? 'Your build' : '';

type Place = Partial<Pick<SimState['config'], 'stage' | 'endless' | 'ascension'>>;
const mending = ({ stage, endless, ascension = 0 }: Place) => stageRules(ascension, (endless ? null : STAGES.find((d) => d.id === stage)?.twists) ?? []).mend;

/** What a road pays here, as the battle will pay it: repairs shrink on dry stages, coins grow with the stage. */
export function roadPrize(road: RoadDef, { config }: Pick<SimState, 'config'>): string {
  if (road.pay.coins) return `${roadCoins(road, config.stage)} coins`;
  if (road.pay.heal) return `Repairs ${Math.round(100 * roadHeal(road, mending(config)))}% of the city`;
  return road.prize;
}

/** Which of his weapons a plan suits, the main gun first. */
export function planFits(family: FamilyId | null, weapons: readonly Pick<WeaponState, 'weapon'>[]): string {
  const at = family ? weapons.findIndex((w) => WEAPON_FAMILY[w.weapon] === family) : -1;
  return at < 0 ? '' : at ? `Fits ${weaponDef(weapons[at]!.weapon)!.name}` : 'Fits your main weapon';
}

export function roadLength(wave: number): number {
  const stretch = STRETCHES.find((s) => s.from === wave % TUNING.waves + 1);
  return stretch ? stretch.until - stretch.from + 1 : 0;
}

export function forkPreview({ config, wave }: Pick<SimState, 'config' | 'wave'>) {
  if (config.endless) return '';
  const upcoming = STAGES.find(s => s.id === config.stage)?.waves.slice(wave, wave + roadLength(wave)) ?? [];
  const shapes = { rain: 'Rain', pincer: 'Pincer', steady: 'Steady', silence: 'Lull', wall: 'Wall', convoy: 'Convoy' };
  return upcoming.map(w => w.mini ? 'Mini' : shapes[w.shape ?? 'steady']).join(' · ');
}

export const nextWorth = (owed: number) => Math.min(TUNING.cardsPerPick, Math.max(1, owed));

export function skipRepair({ config, draft }: Pick<SimState, 'config' | 'draft'>): number {
  const repair = TUNING.skipRepair * (draft?.worth ?? 1) * mending(config);
  return repair < 1 ? Math.round(repair * 10) / 10 : Math.round(repair);
}

/** Extra copies become damage, but still count towards the same family. */
export function copiesOf(card: CardDef, build: Pick<Build, 'cards' | 'weapons'> & Partial<Pick<SimState, 'draft' | 'picked'>>, worth: number) {
  const e = card.effect;
  if (build.draft?.visitor === 'copier' && e.kind !== 'rank') return worth;
  const room = e.kind === 'build' ? 1 : e.kind === 'rank' ? weaponDef(e.weapon)!.ranks.length - rankOf(build, e.weapon)
    : card.maxCopies - build.cards.filter((id) => id === card.id).length;
  // A second pick always works once, even where the first one counted several times.
  return Math.max(build.picked ? 1 : 0, Math.min(room, worth));
}

const spare = CARDS.find((c) => c.spare)!.effect;
export const spareDamage = (extra: number, planned = false) => extra && spare.kind === 'stat' ? `+${Math.round(extra * (spare.amount + (planned ? PLAN_FAMILY.damage : 0)) * 100)}% damage` : '';

export const shortWeapon: Readonly<Record<WeaponId, string>> = {
  popgun: 'Popgun', 'seeker-missiles': 'Missiles', 'buzz-blade': 'Blade', 'lance-laser': 'Laser',
  'siege-rocket': 'Rocket', 'cryo-beam': 'Cryo', 'scorch-jet': 'Scorch', 'rail-driver': 'Rail',
  'arc-coil': 'Coil', 'gravity-charge': 'Gravity', 'shield-pylon': 'Shield', 'ray-gun': 'Ray', 'sonic-horn': 'Horn',
};

/** Preview only pairs this rank advances. Prefer the main gun, then the partner closest to ready. */
export function pairHint(card: CardDef, build: Build, copies = 1) {
  if (card.effect.kind !== 'rank' || !copies) return null;
  const { weapon } = card.effect, { loadout } = build.config, goal = DRAFT.pairRank;
  const rank = rankOf(build, weapon);
  if (!rank || rank >= goal || !loadout.includes(weapon)) return null;

  let best: { name: string; partner: WeaponId; rank: number } | undefined;
  for (const pair of PAIRS) {
    const parts = pair.needs?.weapons;
    if (!parts?.includes(weapon) || build.cards.includes(pair.id)) continue;
    const partner = parts.find(id => id !== weapon);
    if (!partner || !loadout.includes(partner)) continue;
    const other = Math.min(goal, rankOf(build, partner));
    if (!best || partner === loadout[0] || other > best.rank) best = { name: pair.name, partner, rank: other };
    if (partner === loadout[0]) break;
  }
  if (!best) return null;
  const next = `${shortWeapon[weapon]} ${Math.min(goal, rank + copies)}/${goal}`;
  const other = `${shortWeapon[best.partner]} ${best.rank}/${goal}`;
  return { name: best.name, progress: best.partner === loadout[0] ? `${other} · ${next}` : `${next} · ${other}` };
}

/** The fusion a weapon card brings closer, or null. Of two, the one that is nearer to done. */
export function fusionHint(card: CardDef, build: Build, copies = 1): FusionHint | null {
  if (card.effect.kind !== 'build' && card.effect.kind !== 'rank') return null;
  const weapon = weaponDef(card.effect.weapon);
  if (!weapon) return null;
  const next = Math.min(FUSION_RANK, rankOf(build, weapon.id) + copies);
  if (next <= bestRank(build, weapon.colour)) return null;
  const inPlay = [...build.config.loadout, ...build.weapons.map((w) => w.weapon)];
  let found: FusionRecipe | null = null, foundRank = -1;
  for (const recipe of FUSIONS) {
    if (!recipe.parts.includes(weapon.colour) || build.fusions.includes(recipe.colour)) continue;
    const other = recipe.parts[0] === weapon.colour ? recipe.parts[1] : recipe.parts[0];
    if (!inPlay.some((id) => weaponDef(id)?.colour === other)) continue;
    const rank = bestRank(build, other);
    if (rank > foundRank) { found = recipe; foundRank = rank; }
  }
  if (!found) return null;
  const [a, b] = found.parts, completes = next === FUSION_RANK && foundRank >= FUSION_RANK;
  return {
    recipe: found,
    completes,
    text: completes ? `Unlocks ${found.name}: ${found.text}` : `${capital(a)} rank ${FUSION_RANK} + ${b} rank ${FUSION_RANK} = ${found.name}`,
  };
}

/** Fusions this loadout can reach, with how far each colour is. */
export function fusionProgress(build: Build): { recipe: FusionRecipe; done: boolean; ranks: [number, number] }[] {
  const colours = new Set([...build.config.loadout, ...build.weapons.map((w) => w.weapon)].map((id) => weaponDef(id)?.colour));
  return FUSIONS.filter((f) => build.fusions.includes(f.colour) || f.parts.every((c) => colours.has(c))).map((recipe) => ({
    recipe,
    done: build.fusions.includes(recipe.colour),
    ranks: [Math.min(FUSION_RANK, bestRank(build, recipe.parts[0])), Math.min(FUSION_RANK, bestRank(build, recipe.parts[1]))],
  }));
}

// ---------- Cards ----------

export const RARITIES: Readonly<Record<Rarity, { readonly label: string; readonly marks: number }>> = {
  common: { label: 'Common', marks: 1 }, rare: { label: 'Rare', marks: 2 }, epic: { label: 'Epic', marks: 3 }, legendary: { label: 'Legendary', marks: 4 },
};

export interface CardView {
  readonly id: string;
  readonly name: string;
  readonly text: string;
  /** Short line under the name: "Have 1 of 4". */
  readonly note: string;
  readonly price?: string;
  readonly rarity: Rarity;
  readonly colours: readonly Colour[];
  readonly def: CardDef | null;
  readonly hint: FusionHint | null;
}

function cardColours(card: CardDef): readonly Colour[] {
  const e = card.effect;
  if (e.kind === 'build' || e.kind === 'rank') return [weaponDef(e.weapon)?.colour ?? []].flat();
  if (e.kind === 'fusion') return FUSIONS.find((f) => f.colour === e.colour)?.parts ?? [];
  if (e.kind === 'stat' && e.stat.startsWith('damage-')) return card.needs?.colours ?? [];
  if (e.kind === 'weapon') return [weaponDef(e.weapon)?.colour ?? []].flat();
  // A card that improves one weapon belongs to its colour.
  return [...new Set((card.needs?.weapons ?? []).flatMap((id) => weaponDef(id)?.colour ?? []))];
}

const names = new Map([
  ['Marked for scrap', 'Marked to burst'], ['Scrap trap', 'Mine trap'],
  ['Scrap rush', 'Energy rush'], ['Sharp lock', 'Sharp aim'], ['Lock echo', 'Stay Locked'],
]);
export const displayName = (name: string) => names.get(name) ?? name;
function cardName(def: CardDef) {
  if (def.spare) {
    const family = FAMILIES.find((f) => f.id === def.family);
    return family ? `${family.name} · ${def.text}` : def.text;
  }
  return displayName(def.name);
}

export function cardView(id: string, build: Build, worth = 1): CardView {
  const def = cardById.get(id);
  if (!def) return { id, name: capital(id.replaceAll('-', ' ')), text: '', note: '', rarity: 'common', colours: [], def: null, hint: null };
  const copies = copiesOf(def, build, worth);
  const text = build.config.revision23 && id === 'pair-hail' ? HAIL_TEXT : def.text;
  const base = { id, name: cardName(def), text, rarity: def.rarity, colours: cardColours(def), def, hint: fusionHint(def, build, copies) };
  const e = def.effect;
  if (e.kind === 'plan') {
    const plan = planOf(e.plan)!;
    return { ...base, text: plan.text, price: plan.price ?? undefined, note: '' };
  }
  if (e.kind === 'deal' && e.hurt) {
    const [price, text] = def.text.split('. ');
    return { ...base, note: '', price, text: text ?? def.text };
  }
  if (e.kind === 'deal' && e.max && e.max < 0) {
    return { ...base, note: '', price: `Lose ${Math.round(-100 * e.max)}% of full health`, text: base.text.replace(/^Lose .*?\.\s+/, '') };
  }
  // Repairs shrink where it is dry. The card says what it really pays.
  if (e.kind === 'deal' && e.heal && build.config.stage) return { ...base, note: '', text: `Repairs ${Math.round(100 * e.heal * mending(build.config))}% of the city` };
  if (id === 'scavenger') return { ...base, text: def.text.split(',')[0]!, note: '' };
  if (e.kind === 'build') return { ...base, note: '' };
  if (e.kind === 'rank') {
    const weapon = weaponDef(e.weapon), from = rankOf(build, e.weapon);
    return { ...base, name: `Rank ${from} to ${from + copies}`, text: weapon?.ranks[from + copies - 1]?.text ?? def.text, note: '' };
  }
  if (e.kind === 'fusion') return { ...base, note: `${base.colours.map((c, i) => (i ? c : capital(c))).join(' + ')}` };
  const have = build.cards.filter((c) => c === id).length;
  return { ...base, note: have ? `Have ${have} of ${def.maxCopies}` : '' };
}

/** Cards taken, with counts, in the order first taken. Weapon and fusion cards show elsewhere. */
export function takenCards(cards: readonly string[]): { id: string; name: string; count: number; def: CardDef | null }[] {
  const counts = new Map<string, number>();
  for (const id of cards) {
    const kind = cardById.get(id)?.effect.kind;
    if (kind !== 'build' && kind !== 'rank' && kind !== 'fusion') counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return [...counts].map(([id, count]) => {
    const def = cardById.get(id) ?? null;
    return { id, name: def ? cardName(def) : id, count, def };
  });
}

// ---------- Readouts ----------

const share = (value: number, of: number) => (of > 0 ? Math.min(1, Math.max(0, value / of)) : 0);
/** Whole steps, so a bar only touches the page when it moves by something you can see. */
export const barSteps = (value: number, of: number, steps = 200): number => Math.round(share(value, of) * steps) / steps;

export const cityIsLow = (hp: number, maxHp: number): boolean => share(hp, maxHp) < 0.3;
/** Never shows 0 while the city still stands. */
/** From this long before the boss hits the wall itself, the player sees the seconds and the damage. */
const FURY_TICKS = 15 * 60;
export const furyText = (boss: SimState['boss']): string => boss?.fury && boss.fury.in <= FURY_TICKS
  ? `Hits city in ${Math.ceil(boss.fury.in / 60)}: −${shownHp(boss.fury.hit)}` : '';

export const shownHp = (hp: number): number => Math.max(0, Math.ceil(hp));

/** 950, 1.2k, 34k, 1.2m */
export function shortNumber(n: number): string {
  const cut = (v: number, unit: string) => `${v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v)}${unit}`;
  const whole = Math.round(n);
  return whole < 1000 ? String(whole) : whole < 1e6 ? cut(whole / 1000, 'k') : cut(whole / 1e6, 'm');
}

export interface DamageRow { readonly id: WeaponId | TurretId | 'power-shot'; readonly wall: boolean; readonly name: string; readonly amount: string; readonly percent: number; /** Against the longest bar. */ readonly bar: number }
/** Weapons and wall guns together, strongest first. */
export function damageRows({ damageByWeapon, damageByTurret, powerDamage }: Pick<RunResult, 'damageByWeapon' | 'damageByTurret' | 'powerDamage'>): DamageRow[] {
  const rows = [{ id: 'power-shot' as const, n: powerDamage, wall: false }, ...Object.entries(damageByWeapon).map(([id, n]) => ({ id: id as WeaponId, n, wall: false })), ...Object.entries(damageByTurret).map(([id, n]) => ({ id: id as TurretId, n, wall: true }))].filter((r) => r.n > 0).sort((a, b) => b.n - a.n);
  const total = rows.reduce((sum, r) => sum + r.n, 0), top = rows[0]?.n ?? 0;
  return rows.map(({ id, n, wall }) => ({ id, wall, name: id === 'power-shot' ? 'Power Shot and skill' : [...WEAPONS, ...TURRETS].find((d) => d.id === id)?.name ?? id, amount: shortNumber(n), percent: Math.round((n / total) * 100), bar: n / top }));
}

/** Won or lost in one word. `line` never blames. */
export function resultText(result: Pick<RunResult, 'won' | 'wavesCleared'> & { readonly config: Pick<RunResult['config'], 'endless'> }): { title: string; line: string; wave: number } {
  if (result.config.endless) return { title: 'Lost', line: `Endless held for ${result.wavesCleared} ${result.wavesCleared === 1 ? 'wave' : 'waves'}`, wave: result.wavesCleared + 1 };
  const wave = Math.min(TUNING.waves, result.wavesCleared + (result.won ? 0 : 1));
  return result.won ? { title: 'Won', line: `All ${TUNING.waves} waves beaten`, wave } : { title: 'Lost', line: `You reached wave ${wave} of ${TUNING.waves}`, wave };
}

// ---------- Robot skill ----------

/** `share` fills the ring: how ready it is. `seconds` is 0 when ready. */
export function skillView(skill: NonNullable<SimState['skill']>): { mode: 'ready' | 'active' | 'charging'; share: number; seconds: number } {
  if (skill.active > 0) return { mode: 'active', share: 1, seconds: Math.ceil(skill.active / TICKS_PER_SECOND) };
  if (skill.uses > 0) return { mode: 'ready', share: skill.uses < skill.usesMax ? barSteps(skill.cooldownMax - skill.cooldown, skill.cooldownMax, 100) : 1, seconds: 0 };
  return { mode: 'charging', share: barSteps(skill.cooldownMax - skill.cooldown, skill.cooldownMax, 100), seconds: Math.ceil(skill.cooldown / TICKS_PER_SECOND) };
}

/** The current wave hasn't been defended yet. An already completed stage
 * has no campaign record left to chase. */
export function waveRecord(best: number, wave: number) {
  if (best < 1 || best >= TUNING.waves) return null;
  const held = wave - 1;
  return { best, held, improved: held > best, target: best + 1 };
}
