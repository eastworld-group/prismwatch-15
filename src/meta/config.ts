import { PATTERN } from '../data/signatures';
import { awakeEffect, oddSocks, trait } from '../data/quirks';
import { SLOTS, type CardEffect, type ItemTier, type Outfit, type RunConfig, type Save, type SlotDef, type StageId, type WeaponId } from '../contracts';
import { carried, wishOf, ECONOMY, EVEN, fitted, FORMS, GUN_AT, gunParts, gunWeapon, HERO, lessonOf, OPENING, retryAssist, PACK_POWER, PLANS_FROM, SET_DEFS, SLOT_DEFS, SPECIAL_WORTH, WHOLE, STAGES, STARTERS, STARTER_STAGES, THIRD_POWER, TUNING, TURRET, WONDER_TIER, powersOf } from '../data';
import { tierBuff } from '../data/mythic';
import { starsOf } from './mythic';
import { awake, openTier } from './awake';
import { heldGun } from './guns';
import { pieces, ranks, setOf, tierOf } from './items';
import { bySlot, type Generation } from './progression';
import { armed } from './turrets';

const sets = new Map(SET_DEFS.map(d => [d.id, d]));
export function wornSets(s: Save) {
  // A weapon or pack can complete six, but never substitute for armour at two or four.
  const armour = SLOTS.filter(slot => slot !== 'gun' && slot !== 'pack').map(slot => setOf(s.worn[slot]));
  const full = SLOTS.every(slot => setOf(s.worn[slot]) === setOf(s.worn.gun)) ? setOf(s.worn.gun) : null;
  return SET_DEFS.map(({ id: set }) => ({ set, pieces: full === set ? 6 : armour.filter(id => id === set).length }))
    .filter(d => d.pieces).sort((a, b) => b.pieces - a.pieces);
}

export function outfit(save: Save): Outfit {
  const s = awake(save), most = openTier(save);
  const items = bySlot(slot => {
    const key = s.worn[slot];
    if (!key) return null;
    const { set, tier } = pieces.get(key)!;
    return { set, tier: Math.min(tier, most) as ItemTier };
  });
  const gun = heldGun(s), [robot, build] = gun ? gunParts(gun) : [null, null];
  const weapons = carried(items.gun && { ...items.gun, build: build! }, items.pack?.set ?? null);
  const held = tierOf(save.worn.gun), costume = held >= WONDER_TIER && held > most ? { costume: held as ItemTier } : {};
  const skins = save.skins && bySlot(slot => {
    const key = save.skins?.[slot], part = key && save.bag[key] && pieces.get(key);
    if (!part || !items[slot] || part.slot !== slot || slot === 'gun') return items[slot];
    return { set: part.set, tier: Math.min(part.tier, most) as ItemTier };
  });
  return { form: s.form, robot, build, items, ...(skins && { skins }), ...costume, weapons, partner: s.partner && { set: s.partner, rank: s.heroes[s.partner]! } };
}

export function arsenal({ items, weapons, partner, robot: own, build }: Outfit) {
  const robot: RunConfig['robot'] = own ?? 'rusty', gunTier = items.gun?.tier ?? 0;
  const loadout: WeaponId[] = [own ? gunWeapon(own, build!) : 'popgun'];
  const ready: { weapon: WeaponId; rank: number }[] = [];
  weapons.forEach((weapon, i) => {
    if (!weapon) return;
    loadout.push(weapon);
    ready.push({ weapon, rank: i === 1 && gunTier >= GUN_AT.headStart ? 2 : 1 });
  });
  if (partner) {
    const weapon = sets.get(partner.set)!.weapons.find(id => !loadout.includes(id));
    if (weapon) {
      loadout.push(weapon);
      ready.push({ weapon, rank: 1 });
    }
  }
  return { robot, gunTier, ...(own && build !== null ? { gunBuild: build } : {}), loadout, ready } as const;
}

function scaled(effect: CardEffect, times: number): CardEffect {
  switch (effect.kind) {
    case 'all': return { kind: 'all', effects: effect.effects.map(e => scaled(e, times)) };
    case 'stat': case 'flat': return { ...effect, amount: effect.amount * times };
    default: throw new Error('Slot levels must add stats or flat bonuses');
  }
}

function primary(effect: CardEffect): number {
  if (effect.kind === 'all') return primary(effect.effects[0]!);
  if (effect.kind === 'stat') return effect.amount * (effect.stat === 'lock-bonus' ? TUNING.lock.bonus : 1);
  if (effect.kind === 'flat') return effect.amount;
  return 0;
}

export function bonus(def: SlotDef, level: number, tier: number, stars = 0) {
  const value = primary(def.perLevel) * (level - 1) + (tier ? primary(tierBuff(def, tier, stars)) : 0);
  return def.step.endsWith('%') ? `+${Math.round(value * 100)}%` : `+${value}`;
}

const damageIn = (e: CardEffect): number => e.kind === 'all' ? e.effects.reduce((sum, x) => sum + damageIn(x), 0) : e.kind === 'stat' && e.stat === 'damage' ? e.amount : 0;

function build(save: Save, lesson = 0, rating = false) {
  const s = awake(save), most = openTier(save);
  // The rating looks at tiers and levels, not at which weapon he took: all are equally strong. Only special ones count more.
  const look = outfit(s), guns = arsenal(look), effects: CardEffect[] = [];
  const { robot, build: type, weapons: [pack, third] } = look;
  if (robot && !rating) {
    const main = guns.loadout[0]!, even = EVEN[robot][type!][look.items.gun!.tier - 1]!;
    effects.push(sets.get(robot)!.builds[type!].steps[look.items.gun!.tier - 1]!.effect);
    if (even !== 1) effects.push({ kind: 'weapon', weapon: main, mul: { power: even } });
    // Both halves of a special weapon are equally strong.
    const power = type === 2 ? even : THIRD_POWER[robot];
    if (third && power) effects.push({ kind: 'weapon', weapon: third, mul: { power } });
  }
  // The strength of a tier that is not open yet sleeps. The power of a Legendary weapon never does.
  if (robot && !rating) for (const { effect } of powersOf({ set: robot, slot: 'gun', build: type }, tierOf(s.worn.gun) as ItemTier)) effects.push(effect);
  if (rating && type === 2) effects.push({ kind: 'weapon', weapon: third!, mul: { power: SPECIAL_WORTH } });
  if (pack && !rating) effects.push({ kind: 'weapon', weapon: pack, mul: { power: PACK_POWER[look.items.pack!.set] } });
  let share = lesson + ranks(s) * HERO.share;
  // What an item is good at and set bonuses differ by kind. In the
  // rating, give each one credit as an ability, independent of its effect.
  // Otherwise swapping to a higher tier can cost more than the upgrade adds.
  let abilities = 0;
  if (look.partner && guns.loadout.length > 1 + look.weapons.filter(Boolean).length) effects.push({ kind: 'weapon', weapon: guns.loadout.at(-1)!, mul: { power: HERO.power[look.partner.rank - 1]! } });
  for (const def of SLOT_DEFS) {
    const level = s.levels[def.slot], key = s.worn[def.slot];
    if (level > 1) effects.push(scaled(def.perLevel, level - 1));
    for (const mark of def.marks) if (level >= mark.level) effects.push(mark.effect);
    if (!key) continue;
    const { tier: made, ...item } = pieces.get(key)!, tier = Math.min(made, most), { focus, perks } = fitted(item, pack ?? null);
    const active = item.quirk && awakeEffect(item.quirk, tier);
    if (active && !rating) effects.push(active);
    effects.push(tierBuff(def, tier, starsOf(s, key)));
    if (rating) abilities += tier; else effects.push(focus.effect[tier - 1]!);
    for (const perk of perks) {
      if (perk.tier > tier) break;
      if (rating) { abilities++; continue; }
      if (perk.effect) effects.push(perk.effect);
      share += perk.share ?? 0;
    }
  }
  if (!rating && oddSocks(look)) effects.push(trait('odd'));
  for (const { set, pieces } of wornSets(s)) {
    for (const bonus of sets.get(set)!.bonuses) if (pieces >= bonus.pieces) {
      if (rating) { abilities++; continue; }
      effects.push(bonus.effect);
      share += bonus.share ?? 0;
      if (bonus.pieces === SLOT_DEFS.length) share += WHOLE[set][type!];
    }
  }
  for (const form of FORMS.slice(0, s.form)) {
    if (form.effect) effects.push(form.effect);
    share += form.share;
  }
  for (const { id, trophy } of STAGES) if (s.stagesWon.includes(id)) effects.push(trophy.effect);
  if (share) effects.push({ kind: 'stat', stat: 'damage', amount: share * (1 + effects.reduce((sum, e) => sum + damageIn(e), 0)) });
  return { config: { ...guns, effects, turrets: armed(s) }, abilities };
}

export function runConfig(s: Save & Generation, options: Pick<RunConfig, 'seed' | 'stage' | 'endless'>): RunConfig {
  const lesson = options.endless || s.ascension ? 0 : lessonOf(s.losses[options.stage], options.stage);
  const assist = options.endless || s.ascension || s.stagesWon.includes(options.stage) ? 0 : retryAssist(options.stage, s.losses[options.stage]);
  const config = build(s, lesson).config;
  if (assist) config.effects.push({ kind: 'stat', stat: 'damage', amount: assist });
  const start = s.colour ? STARTERS[s.colour].filter((_, i) => s.stagesWon.includes(STARTER_STAGES[i]!)) : [];
  if (!s.runs && !s.worn.gun && !s.ascension && !options.endless && options.stage === 1) start.push(OPENING.firstCard);
  const stage = options.endless ? Math.max(1, ...s.stagesWon) as StageId : options.stage;
  const plate = Math.min(tierOf(s.worn.armour), openTier(s));
  const shield = plate === PATTERN.legendary || plate === PATTERN.returnAt ? { armourAegis: plate } as const : {};
  const owned = tierOf(s.worn.gun);
  const finish = owned && owned >= PATTERN.tracer && owned > config.gunTier ? { barrelTier: owned } : {};
  return { ...options, ...shield, ...finish, revision30: true, revision29: true, revision28: true, revision27: true, revision26: true, revision25: true, revision24: true, revision23: true, weakPoints: true, revision17: true, revision18: true, mobileRevision: true, revision20: true, revision21: true, ...(s.generation && { generation: s.generation }), ...(options.endless && { smoothEndless: true, endlessPressure: true }), stage, plans: !!s.worn.gun && s.runs >= PLANS_FROM, ...(wishOf(s) && { wish: wishOf(s)! }), bossScar: options.endless || s.ascension ? 0 : s.scars[options.stage] ?? 0, ...config, start, ascension: options.endless ? 0 : s.ascension };
}

export function power(save: Save): number {
  const s = awake(save), most = openTier(save), [whole] = wornSets(s).filter(row => row.pieces === SLOT_DEFS.length), { config: { effects, ready, turrets }, abilities } = build(save, 0, true);
  let damage = 1, rate = 1, support = 1, weapons = 1;
  const mods = new Map(ready.map(({ weapon, rank }) => [weapon, { add: 1 + (rank - 1) * ECONOMY.weaponPower, mul: 1 }]));
  function add(e: CardEffect) {
    switch (e.kind) {
      case 'all': e.effects.forEach(add); break;
      case 'stat':
        if (e.stat === 'damage') damage += e.amount;
        else if (e.stat === 'fire-rate') rate += e.amount;
        else support += primary(e) / 4;
        break;
      case 'flat':
        support += e.amount / (e.flat === 'base-hp' ? TUNING.baseHp * 2 : TUNING.waves);
        break;
      case 'weapon': {
        const mod = mods.get(e.weapon);
        if (mod && (e.mul?.power || e.add?.power)) {
          mod.add += e.add?.power ?? 0;
          mod.mul *= e.mul?.power ?? 1;
        } else weapons += ECONOMY.weaponPower;
        break;
      }
      case 'behaviour': support += ECONOMY.weaponPower; break;
    }
  }
  effects.forEach(add);
  for (const { add, mul } of mods.values()) weapons += add * mul;
  for (const { level } of turrets) support += ECONOMY.turretShare * (1 + TURRET.power * (level - 1));
  let points = abilities + (s.counts.merges ?? 0) + s.opened + s.crates.salvage + s.crates.prime + ranks(s);
  for (const level of Object.values(s.turrets)) points += level;
  for (const { slot, marks } of SLOT_DEFS) {
    points += s.levels[slot] - 1 + Math.min(most, tierOf(s.worn[slot])) * ECONOMY.markPower;
    for (const mark of marks) if (s.levels[slot] >= mark.level) points += ECONOMY.markPower;
  }
  // A finished set is worth more than its parts. It grows with its weakest piece.
  const set = whole ? 1 + ECONOMY.setPower * Math.max(0, Math.min(most, ...SLOTS.map(slot => tierOf(s.worn[slot]))) - 2) : 1;
  return points + Math.round(10 * damage * rate * support * weapons * set);
}
