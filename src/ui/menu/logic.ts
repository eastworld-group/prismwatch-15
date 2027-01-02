import { duelOf } from '../../data/duel';
import type { CrateId, Feature, HurtBy, ItemKey, ItemKind, Meta, Rewards, RunResult, Save, StageDef, StageId, TurretId, WeaponId } from '../../contracts';
import * as data from '../../data';

export type Tab = 'items' | 'robots' | 'wall' | 'home' | 'crates' | 'goals';
export type Known = Pick<Meta, 'save' | 'info'>;
export type Group = 'rusty' | 'home' | 'rewards';
export const GROUPS: Readonly<Record<Group, readonly Tab[]>> = { rusty: ['items', 'robots', 'wall'], home: ['home'], rewards: ['crates', 'goals'] };
export const groupOf = (tab: Tab): Group => (Object.keys(GROUPS) as Group[]).find((g) => GROUPS[g].includes(tab))!;
const TABS = Object.values(GROUPS).flat();
const TAB_FEATURES: Readonly<Record<Tab, readonly Feature[]>> = {
  items: ['gun'], robots: ['heroes'], wall: ['turrets'], home: ['endless', 'colour', 'ascension'], crates: ['crates'], goals: ['orders', 'patrol'],
};
export const openTabs = ({ info }: Known): Tab[] => TABS.filter((t) => t === 'home' || t === 'items' || TAB_FEATURES[t].some((f) => info.features[f]));

export const seenId = (feature: Feature) => `feature-${feature}`;
/** The first open feature of a tab that was never explained. */
export function unexplained({ save, info }: Known, tab: Tab): { feature: Feature; title: string; text: string } | null {
  const feature = TAB_FEATURES[tab].find((f) => info.features[f] && !save.seen.includes(seenId(f)));
  return feature ? { feature, ...data.FEATURE_UNLOCK[feature] } : null;
}

export const mustChoose = ({ save, info }: Known): boolean => info.features.gun && !save.worn.gun;
export const wantsColour = ({ save, info }: Known): boolean => info.features.colour && !save.colour;
/** A kind of item he has never opened or worn. Up to version 9 the mark also named the tier. */
export const unseen = (save: Save, key: ItemKey) => {
  const id = data.seenItem(key.split(':')[0] as ItemKind);
  return !save.seen.some(x => x === id || x.startsWith(`${id}:`));
};
/** The latest find first. */
export const unseenGuns = ({ save, info }: Known) => info.guns.filter(g => g.best && !g.held && unseen(save, g.best))
  .sort((a, b) => save.guns.indexOf(b.gun) - save.guns.indexOf(a.gun));

/** Dots signal news or something to collect, never a price within reach. */
export function calls(known: Known, tab: Tab, now: number): boolean {
  const { save, info } = known;
  if (unexplained(known, tab)) return true;
  switch (tab) {
    case 'items': return info.specials.some(s => s.wanted) || mustChoose(known) || info.bag.some(b => b.spare && unseen(save, b.item));
    case 'robots': return info.heroes.some(h => h.ready);
    case 'crates': return Object.values(save.crates).some(Boolean);
    case 'goals': return info.features.patrol && info.patrol(now).full;
    default: return false;
  }
}
export const waits = (known: Known, group: Group, now: number): boolean =>
  openTabs(known).some((t) => GROUPS[group].includes(t) && calls(known, t, now));

export function landing(known: Known, group: Group, last: Tab | undefined, now: number): Tab {
  const tabs = openTabs(known).filter((t) => GROUPS[group].includes(t));
  return tabs.find((t) => calls(known, t, now)) ?? tabs.find((t) => t === last) ?? tabs[0]!;
}

export const turretDef = (id: TurretId) => data.TURRETS.find((t) => t.id === id)!;
export const mark = (n: number) => `Mk ${n}`;
export const weaponDef = (id: WeaponId) => data.WEAPONS.find((w) => w.id === id)!;
/** Every crate that is owned, the plain ones first, so the best comes last. */
export const crateQueue = (save: Save): CrateId[] => (Object.keys(data.CRATES) as CrateId[]).flatMap((id) => Array<CrateId>(save.crates[id] ?? 0).fill(id));

// ---------- Stages ----------

export const WAVES = data.TUNING.waves;
const stageDef = (id: StageId): StageDef | undefined => data.STAGES.find((s) => s.id === id);
export const stageName = (id: StageId): string => stageDef(id)?.name ?? `Stage ${id}`;
export const stageLook = (id: StageId): StageDef['look'] => stageDef(id)?.look ?? 'night';
export function finalBoss(id: StageId, duel = true) {
  const boss = [...(stageDef(id)?.waves ?? [])].reverse().find((w) => w.boss)?.boss;
  return boss && { ...data.bossFor(id, boss), text: duel && id === 1 && boss === 'rivetmaw' ? 'Auto aims at the valve. Break it to stop the slam. Tap on teal to help.' : duel && id === 5 && boss === 'hail-cabinet' ? 'Break both fans. Below half health, Auto also targets the ice core.' : duel && id <= 5 && duelOf(boss)
    ? `Auto aims at the ${duelOf(boss)!.part}. Tap on teal to help.`
    : 'Tap a weak point to aim. Fill the rings to stun.' };
}

export function stageBoss(id: StageId): string | null {
  return finalBoss(id)?.name ?? null;
}

// A living boss with a sliver of health should never read as defeated.
const remaining = (share: number) => Math.max(share > 0 ? 1 : 0, Math.round(100 * share));
export function bossProgress({ left, before, scar }: NonNullable<Rewards['boss']>) {
  const next = remaining(1 - scar), felt = next < 100;
  return {
    felt,
    line: felt ? `${remaining(left)}% left. Next time it starts at ${next}%.` : 'Hardly a scratch yet. Get stronger and come back.',
    start: `Starts at ${next}%`,
    best: before === null ? null : `Previous best: ${remaining(before)}% left`,
    badge: felt && (before === null || left < before) ? 'Closest yet' : '',
  };
}

export function stageBossTraits(id: StageId) {
  return (finalBoss(id)?.traits ?? []).map(({ kind }) => data.BOSS_TRAITS[kind]);
}
export const stageTwists = (id: StageId) => (stageDef(id)?.twists ?? []).map((t) => data.TWISTS.find((d) => d.id === t)!);
export const stageTrophy = (id: StageId): string => stageDef(id)!.trophy.text;
export const chapterOf = (id: StageId): number => data.CHAPTERS.findIndex((c) => id <= c.last);
/** The stage to play next: the newest one not won yet, or the last. */
export const frontier = ({ info }: Known): StageId => (info.stages.find((s) => s.open && !s.won) ?? info.stages.filter((s) => s.open).at(-1))?.id ?? 1;

/** The boss trophy is awarded only on the first win. */
export function tierOpened({ save, info: { limits } }: Known, unlocks: Rewards['unlocks']) {
  const won = save.stagesWon.length;
  if (limits.opens[limits.tier - 1] !== won || !unlocks.some(u => u.kind === 'trophy' && u.id === String(won))) return null;
  return `Tier ${data.TIER_NAMES[limits.tier - 1]} is open: merge again!`;
}

/** The last boss also counts on repeat wins and Ascension, where there is no scar. */
export function runHeading({ won, wavesCleared, bossLeft, config }: Pick<RunResult, 'won' | 'wavesCleared' | 'bossLeft'> & { readonly config: Pick<RunResult['config'], 'endless' | 'stage'> }) {
  if (config.endless) return { title: `Wave ${wavesCleared + 1}`, line: `${wavesCleared} waves held` };
  const boss = stageBoss(config.stage) ?? 'Boss';
  if (won) return { title: 'City saved', line: `${boss} destroyed` };
  if (bossLeft != null && bossLeft > 0) return { title: 'The city fell', line: `${boss} is still standing at ${remaining(bossLeft)}%` };
  return { title: `Wave ${Math.min(WAVES, wavesCleared + 1)}`, line: `The city held ${wavesCleared} of ${WAVES} waves` };
}

/** What took the most health from the city, and the families that answer it. Nothing when it was hardly hurt. */
export function beatenBy({ hurtBy = {} }: Pick<RunResult, 'hurtBy'>) {
  const all = Object.entries(hurtBy) as [HurtBy, number][], total = all.reduce((sum, [, n]) => sum + n, 0);
  if (!total) return null;
  // A boss that lands is a boss like any other attack of it.
  const sums = new Map<string, number>();
  for (const [by, n] of all) { const key = by in data.ANSWERS ? by : 'boss'; sums.set(key, (sums.get(key) ?? 0) + n); }
  const [key, most] = [...sums].reduce((a, b) => b[1] > a[1] ? b : a);
  const foe = data.ENEMIES.find((e) => e.id === key);
  const name = foe ? foe.name + (/s$/.test(foe.name) ? '' : /x$/.test(foe.name) ? 'es' : 's') : { bolt: 'Bomber shots', bomb: 'Bombs', boss: 'Boss attacks' }[key]!;
  return { name, percent: Math.round(100 * most / total), helps: data.ANSWERS[key as keyof typeof data.ANSWERS] };
}

/** Surface a real return, never a countdown. Let other Home offers through
 * until Patrol has an hour's earnings or can cover the missing coins. */
export function patrolOffer({ save, info }: Known, now: number) {
  if (!info.features.patrol || !save.patrolSince || !save.worn.gun) return null;
  const { coins, perHour, battles } = info.patrol(now);
  if (!coins || battles) return null;
  const { cost, level } = info.slots.gun;
  const unlocks = cost !== null && save.coins < cost && save.coins + coins >= cost;
  if (!unlocks && coins < perHour) return null;
  return { coins, upgrade: unlocks ? { level: level + 1, cost } : null };
}
