import { DEFAULT_SETTINGS, FAMILY_IDS, SAVE_VERSION, SETS, SLOTS, SPEEDS, TRACKS, type Form, type GunId, type HeroRank, type ItemKey, type ItemSlot, type ItemTier, type Save, type SetId, type Settings } from '../contracts';
import { ACHIEVEMENTS, ASCENSION, CRATES, CRATES_KEPT, ECONOMY, FORMS, gunId, GUN_STAGES, HERO, MILESTONES, ORDERS, SCAR, SLOT_MAX, STAGES, STAR_GOALS, WEAPONS, WONDER } from '../data';
import { cleanStars } from './mythic';
import { pacedWave, TOUR } from '../data/tour';
import { arsenal, outfit } from './config';
import { isSpecial, ownSet, RACK } from './guns';
import { fillOrders, orderById } from './counts';
import { kindOf, nextHero, pieces, tierOf } from './items';
import { bySlot, hasFeature, type Draft } from './progression';
import { cleanTurrets } from './turrets';

/** How many finished runs are remembered, so that none is paid twice. */
export const PAID = 40;

export function newSave(): Save {
  return {
    version: SAVE_VERSION, revision: 0, coins: 0, runs: 0, stagesWon: [], stars: {}, bestWave: {}, losses: {}, scars: {}, bossLeft: {}, bestEndless: 0,
    turrets: {}, pads: [null, null, null, null], levels: bySlot(() => 1), worn: bySlot(() => null),
    bag: {}, form: 1, guns: [], heroes: {}, partner: null, goal: SETS[0], crates: { salvage: 0, prime: 0 },
    opened: 0, sinceEpic: 0, sinceLegend: 0, sinceMyth: 0, luck: 0, milestones: [], patrolSince: 0, orders: [], ordersDone: 0, achievements: [],
    counts: {}, colour: null, ascension: 0, ascensionBest: 0, ascensionKept: false, paid: [], seen: [], settings: { ...DEFAULT_SETTINGS },
  };
}

type Fields = Record<string, unknown>;
export const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const fields = (v: unknown): Fields => record(v) ? v : {};
const array = (v: unknown): unknown[] => Array.isArray(v) ? v : [];
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const whole = (v: unknown, max = 1e9, min = 0) => finite(v) ? Math.min(max, Math.max(min, Math.floor(v))) : min;
const range = (v: unknown, or: number, min = 0, max = 1) => finite(v) ? Math.min(max, Math.max(min, v)) : or;
const bool = (v: unknown, or: boolean) => typeof v === 'boolean' ? v : or;

export function cleanSettings(v: unknown): Settings {
  const s = fields(v), d = DEFAULT_SETTINGS;
  return {
    speed: SPEEDS.find(x => x === s.speed) ?? d.speed,
    sound: range(s.sound, d.sound), music: range(s.music, d.music), track: TRACKS.find(x => x === s.track) ?? d.track,
    vibration: bool(s.vibration, d.vibration), steady: bool(s.steady, d.steady), shake: false, flashes: bool(s.flashes, d.flashes),
    effects: range(s.effects, d.effects, 0.3), textSize: s.textSize === 'large' ? 'large' : 'normal',
    leftHanded: bool(s.leftHanded, d.leftHanded), autoAim: bool(s.autoAim, d.autoAim),
  };
}

function inventory(v: Fields, s: Draft) {
  const bag: Partial<Record<ItemKey, number>> = {};
  for (const key of pieces.keys()) {
    const count = whole(fields(v.bag)[key], 1_000_000);
    if (count) bag[key] = count;
  }
  s.bag = bag;
  cleanStars(s, fields(v.mythicStars));
  const owned = (Object.keys(bag) as ItemKey[]).filter(key => pieces.get(key)!.slot === 'gun').sort((a, b) => tierOf(b) - tierOf(a));
  s.guns = [...new Set([...array(v.guns).filter((gun): gun is GunId => RACK.includes(gun as GunId)), ...owned.map(key => kindOf(key) as GunId)])];
  s.levels = bySlot(slot => whole(fields(v.levels)[slot], SLOT_MAX, 1));
  s.worn = bySlot(slot => {
    const key = fields(v.worn)[slot] as ItemKey;
    return pieces.get(key)?.slot === slot && bag[key] ? key : slot === 'gun' && typeof key === 'string' ? owned[0] ?? null : null;
  });
  const skins: Partial<Record<ItemSlot, ItemKey>> = {};
  for (const slot of SLOTS) {
    const key = fields(v.skins)[slot] as ItemKey;
    if (slot !== 'gun' && s.worn[slot] && key !== s.worn[slot] && bag[key] && pieces.get(key)?.slot === slot) skins[slot] = key;
  }
  if (Object.keys(skins).length) s.skins = skins;
  // Whoever has found weapons holds one, even if a broken save lost them all. Without a word about it he has not chosen his first one yet.
  if (s.guns.length && !owned.length) {
    const key: ItemKey = `${s.guns.find(gun => !isSpecial(gun)) ?? gunId(SETS[0], 0)}:1`;
    s.bag = { ...bag, [key]: 1 };
    s.worn = { ...s.worn, gun: key };
  }
  s.form = Math.max(whole(v.form, FORMS.length, 1), tierOf(s.worn.gun)) as Form;
  // A robot stays built even if its pieces have since been merged.
  for (const set of SETS) {
    const rank = whole(fields(v.heroes)[set], HERO.tiers.length);
    if (rank) s.heroes = { ...s.heroes, [set]: rank as HeroRank };
  }
  s.partner = SETS.find(set => set === v.partner && s.heroes[set]) ?? null;
  s.goal = SETS.find(set => set === v.goal) ?? nextHero(s);
}

/** Up to version 4 a weapon was only a set and a tier. */
const oldKey = (set: SetId, slot: ItemSlot, tier: ItemTier) => `${set}-${slot}:${tier}`;

// Historical unlocks and prices are fixed to the old save formats.
const paths = [
  ['missile', 'rook', 'hive'], ['laser', 'juno', 'isla'], ['blade', 'nix', 'bram'],
] as const;

function fromV2(v: Fields): Fields {
  const levels: Fields = {}, forks: Fields = {};
  let path: string | null = null;
  for (const [id, first, second] of paths) {
    const level = whole(fields(v.paths)[id === 'blade' ? 'storm' : id], 10);
    if (!level) continue;
    // Storm always carried the Rail Driver, the other paths got a third weapon at 6.
    levels[id] = Math.max(level + 5, id === 'blade' || level >= 6 ? 12 : 0);
    if (v.robot === first || v.robot === second) path = id;
    if (v.robot === second || (id === 'blade' && v.robot !== first)) forks[id] = [1];
  }
  return { ...v, version: 3, paths: levels, forks, path };
}

function fromV3(v: Fields): Fields {
  const bag: Record<string, number> = {}, worn = bySlot<string | null>(() => null);
  const levels = bySlot(() => 1);
  function give(key: string, count = 1) { bag[key] = (bag[key] ?? 0) + count; }
  const owned = paths.flatMap(([id, first, second]) => {
    const level = whole(fields(v.paths)[id], 20);
    if (!level) return [];
    const set = level >= 11 && array(fields(v.forks)[id])[0] === 1 ? second : first;
    const tier = level >= 20 ? 6 : level >= 16 ? 5 : level >= 12 ? 4 : level >= 9 ? 3 : 2;
    return [{ id, set, second, gun: oldKey(set, 'gun', tier), pack: level >= 8 ? oldKey(set, 'pack', (tier - 1) as ItemTier) : null }];
  });
  const active = owned.find(p => p.id === v.path) ?? owned[0], goal = active?.set ?? 'rook';
  const parts: [string, ItemSlot, Record<string, SetId>][] = [
    ['barrel', 'gun', { 'long-barrel': goal, thumper: goal, 'boss-cracker': goal }],
    ['loader', 'pack', { 'belt-feed': 'juno', 'spring-loader': 'bram', 'pet-drone': 'hive' }],
    ['plating', 'armour', { 'bank-door': 'rook', 'spiked-plate': 'hive', bumper: 'juno' }],
    ['generator', 'core', { boiler: 'rook', recycler: 'nix', 'kill-switch': 'isla' }],
    ['optics', 'helmet', { 'opera-glasses': 'rook', 'welding-mask': 'bram', 'sticky-lens': 'juno' }],
    ['toolkit', 'glove', { 'weld-kit': 'hive', 'lucky-wrench': 'juno', 'last-bolt': 'nix' }],
  ];
  for (const [id, slot, families] of parts) {
    const part = fields(fields(v.parts)[id]);
    levels[slot] = whole(part.level, SLOT_MAX, 1);
    for (const [family, set] of Object.entries(families)) {
      for (const tier of [1, 2, 3, 4, 5] as const) {
        const old = `${family}:${tier}`, count = whole(fields(v.gear)[old], 100_000);
        if (!count) continue;
        const key = oldKey(set, slot, tier);
        give(key, count);
        if (part.gear === old) worn[slot] = key;
      }
    }
  }
  for (const { gun, pack } of owned) {
    give(gun);
    if (pack) give(pack);
  }
  if (active) {
    worn.gun = active.gun;
    if (active.pack) worn.pack = active.pack;
  }
  let coins = whole(v.coins);
  for (const { id } of WEAPONS) {
    const level = whole(fields(fields(v.weapons)[id]).level, 40);
    for (let n = 2; n <= level; n++) coins += 20 + 10 * (n - 2);
  }
  const achievements = array(v.achievements).map(id => typeof id === 'string' ? id.replace(/^partMax-/, 'slotMax-') : id);
  return { ...v, version: 4, achievements, bag, worn, levels, coins, goal: null, way: active?.id ?? null, robot: active ? Number(active.set === active.second) : null, heroes: {}, partner: null };
}

/**
 * Version 4 had three paths, and one weapon that took the shape of any he had found. Now each weapon is an item of its own.
 * He keeps the one in his hands. Every other one he had found comes two tiers lower: in the same tier, three of them would merge into the next one for nothing.
 */
function fromV4(v: Fields): Fields | null {
  const path = paths.find(([id]) => id === v.way), bit = (n: unknown) => n === 1 ? 1 : 0;
  const own = path ? path[1 + bit(v.robot)] as SetId : null, held = own && gunId(own, bit(v.build));
  const bag: Record<string, number> = {}, was = fields(v.worn).gun;
  let best = 0, equipped = 0;
  for (const [key, value] of Object.entries(fields(v.bag))) {
    const count = whole(value, 1_000_000);
    if (!count) continue;
    const gun = /^([a-z]+)-gun:([1-7])$/.exec(key);
    if (!gun) {
      if (pieces.has(key as ItemKey)) bag[key] = count;
      continue;
    }
    const set = SETS.find(id => id === gun[1]);
    if (!set) continue;
    const tier = Number(gun[2]);
    best = Math.max(best, tier);
    if (key === was) equipped = tier;
    const to = `${held ?? gunId(set, 0)}:${tier}`;
    bag[to] = (bag[to] ?? 0) + count;
  }
  if (!SLOTS.some(slot => finite(fields(v.levels)[slot])) && !Object.keys(bag).length) return null;
  const worn = held && best ? `${held}:${equipped || best}` : null;
  // Before the rack was saved, the stages he had won say which weapons he had found.
  const guns = [...new Set([...(held ? [held] : []), ...(Array.isArray(v.guns) ? array(v.guns).filter((gun): gun is GunId => RACK.includes(gun as GunId))
    : STAGES.filter(d => array(v.stagesWon).includes(d.id)).flatMap(d => GUN_STAGES[d.id] ?? []))])];
  for (const gun of guns) if (gun !== held) {
    const key = `${gun}:${Math.max(1, Number(worn?.at(-1) ?? 1) - 2)}`;
    bag[key] = (bag[key] ?? 0) + 1;
  }
  return { ...v, version: 5, bag, guns, worn: { ...fields(v.worn), gun: worn } };
}

/** Old saves always hold a level or a count. Text without one must not replace a real save. */
const played = (v: Fields) => [...Object.values(fields(v.parts)).map(p => fields(p).level), ...Object.values(fields(v.paths)), ...Object.values(fields(v.gear))].some(finite);

/**
 * Rejects anything that is not a save, then repairs single values and rebuilds what follows from them.
 * A missing field starts at its default, so a later version can add one without losing anybody's progress.
 */
export function clean(v: unknown): Save | null {
  if (record(v) && (v.version === 2 || v.version === 3) && !played(v)) return null;
  if (record(v) && v.version === 2) v = fromV2(v);
  if (record(v) && v.version === 3) v = fromV3(v);
  if (record(v) && v.version === 4) v = fromV4(v);
  // Version 5 has the same shape. Its number only keeps an older game from reading, and then shortening, what this one saves.
  if (record(v) && v.version === 5) v = { ...v, version: SAVE_VERSION };
  if (!record(v) || v.version !== SAVE_VERSION) return null;
  const s: Draft = newSave();
  if (!SLOTS.some(slot => finite(fields(v.levels)[slot])) && !Object.entries(fields(v.bag)).some(([key, count]) => pieces.has(key as ItemKey) && whole(count))) return null;
  s.revision = whole(v.revision, 1e12);
  if (v.generation) s.generation = whole(v.generation, Number.MAX_SAFE_INTEGER);
  s.coins = whole(v.coins);
  s.runs = whole(v.runs);
  s.stagesWon = STAGES.filter(d => array(v.stagesWon).includes(d.id)).map(d => d.id);
  // Every previous win owns goal zero, even if the save predates stars.
  s.stars = Object.fromEntries(s.stagesWon.map(id => {
    const owned = array(fields(v.stars)[id]);
    return [id, STAR_GOALS.flatMap((_, i) => i === 0 || owned.includes(i) ? [i] : [])];
  }));
  s.bestWave = Object.fromEntries(STAGES.filter(d => finite(fields(v.bestWave)[d.id]))
    .map(d => [d.id, whole(fields(v.bestWave)[d.id], d.waves.length)]));
  s.losses = Object.fromEntries(STAGES.filter(d => !s.stagesWon.includes(d.id) && whole(fields(v.losses)[d.id])).map(d => [d.id, whole(fields(v.losses)[d.id])]));
  const open = (from: unknown, max: number) => Object.fromEntries(STAGES.filter(d => !s.stagesWon.includes(d.id) && finite(fields(from)[d.id])).map(d => [d.id, range(fields(from)[d.id], 0, 0, max)]));
  s.scars = open(v.scars, SCAR.most);
  s.bossLeft = open(v.bossLeft, 1);
  s.bestEndless = whole(v.bestEndless);
  if (s.bestEndless) {
    if (v.endlessPace !== 25) s.bestEndless = pacedWave(s.bestEndless);
    s.endlessPace = 25;
  }
  cleanTurrets(s, fields(v.turrets), array(v.pads));
  inventory(v, s);
  // More unopened chests than anybody can earn means the text was changed by hand.
  const chests = (crate: string) => whole(fields(v.crates)[crate], CRATES_KEPT);
  s.crates = { salvage: chests('salvage'), prime: chests('prime') };
  if (chests('star')) s.crates = { ...s.crates, star: chests('star') };
  s.opened = whole(v.opened);
  if (record(v.rolls)) s.rolls = { salvage: whole(v.rolls.salvage, 0xffffffff), prime: whole(v.rolls.prime, 0xffffffff), ...(finite(v.rolls.star) && { star: whole(v.rolls.star, 0xffffffff) }) };
  for (const crate of ['salvage', 'prime', 'star'] as const) {
    const bought = fields(fields(v.bought)[crate]);
    let left = s.crates[crate] ?? 0;
    for (let wins = 0; left && wins <= s.stagesWon.length; wins++) {
      const n = whole(bought[wins], left);
      if (!n) continue;
      ((s.bought ??= {})[crate] ??= {})[wins] = n;
      left -= n;
    }
  }
  s.sinceEpic = whole(v.sinceEpic, CRATES.prime.pity! - 1);
  s.sinceLegend = whole(v.sinceLegend, WONDER.within[0] - 1);
  s.sinceMyth = whole(v.sinceMyth, WONDER.within[1] - 1);
  const star = array(v.starLuck).map((n, i) => whole(n, (WONDER.starWithin[i] ?? 1) - 1));
  if (star.length === 2 && (star[0] || star[1])) s.starLuck = [star[0]!, star[1]!];
  s.luck = whole(v.luck, 0xffffffff);
  const valid = new Set(STAGES.flatMap(d => MILESTONES.map(m => `${d.id}:${m.wave}`)));
  s.milestones = [...new Set(array(v.milestones))].filter((id): id is string => typeof id === 'string' && valid.has(id));
  s.patrolSince = hasFeature(s, 'patrol') ? whole(v.patrolSince, Number.MAX_SAFE_INTEGER) : 0;
  if (s.patrolSince && finite(v.patrolRuns)) s.patrolRuns = whole(v.patrolRuns, s.runs + ECONOMY.patrol.turnedBack);
  s.ordersDone = whole(v.ordersDone);
  const own = ownSet(s), guns = arsenal(outfit(s)).loadout;
  s.orders = array(v.orders).flatMap(o => {
    if (!record(o) || typeof o.id !== 'string') return [];
    // Nix once carried the Rail Driver from the start. Its mission goes on with what he carries now.
    const old = orderById.get(o.id), swap = old?.weapon === 'rail-driver' && own === 'nix' && !guns.includes('rail-driver');
    const def = swap ? ORDERS.find(d => d.weapon === 'gravity-charge') : old;
    if (swap && def) return [{ id: def.id, progress: whole(Math.floor(whole(o.progress) / old!.need * def.need), def.need - 1) }];
    return def ? [{ id: def.id, progress: whole(o.progress, def.need - 1) }] : [];
  });
  fillOrders(s);
  s.achievements = [...new Set(array(v.achievements))].filter((id): id is string => ACHIEVEMENTS.some(a => a.id === id));
  s.counts = Object.fromEntries(Object.entries(fields(v.counts)).filter(([, n]) => finite(n)).map(([k, n]) => [k, whole(n, k.startsWith('damage:') ? Number.MAX_SAFE_INTEGER : undefined)]));
  s.colour = hasFeature(s, 'colour') ? FAMILY_IDS.find(f => f === v.colour) ?? null : null;
  // Set first: whoever cleared a level when the campaign was shorter keeps Ascension.
  s.ascensionBest = s.stagesWon.includes(10) ? whole(v.ascensionBest, ASCENSION.length) : 0;
  // It opened after stage 30 while that was the last one. A save without the mark is from that time.
  s.ascensionKept = typeof v.ascensionKept === 'boolean' ? v.ascensionKept : s.stagesWon.includes(30);
  if (hasFeature(s, 'ascension')) {
    if (s.ascensionBest < ASCENSION.length) {
      const wins = TOUR.filter(id => s.stagesWon.includes(id) && array(v.tourWins).includes(id));
      // A complete tour is settled in the same write as its last win.
      if (wins.length) s.tourWins = wins.slice(0, TOUR.length - 1);
    }
    s.ascension = whole(v.ascension, Math.min(ASCENSION.length, s.ascensionBest + 1));
  }
  s.paid = array(v.paid).filter((n): n is number => Number.isSafeInteger(n)).slice(0, PAID);
  s.seen = [...new Set(array(v.seen))].filter((x): x is string => typeof x === 'string').slice(0, 800);
  s.settings = cleanSettings(v.settings);
  return s;
}
