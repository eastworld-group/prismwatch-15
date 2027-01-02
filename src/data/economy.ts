import type { StageId, WeaponId } from '../contracts/ids';
import type { RoadDef } from '../contracts/content';
import type { Feature } from '../contracts/meta';
import type { RunResult } from '../contracts/sim';
import { familySteps } from './families';
import { TIER_NAMES, WONDER_TIER } from './items';

/** Cards of one colour that the second star asks for: all of them. A complete colour is not offered any more. */
export const STAR_FAMILY = 6;

/** Their positions are the goal numbers stored in a save. */
export const STAR_GOALS = [
  { text: 'Win', met: (r: RunResult) => r.won },
  { text: `Win with ${STAR_FAMILY} cards from one family`, met: (r: RunResult) => r.won && Object.values(familySteps(r)).some((n) => n >= STAR_FAMILY) },
  { text: 'Win with the city at full health', met: (r: RunResult) => r.won && r.hp >= r.maxHp },
] as const;

/** Prices, pay and unlocks. Nothing costs money, nothing is lost by losing. */
export const ECONOMY = {
  /** Every finished run pays this, win or lose. Enough for one upgrade even after the worst run. */
  base: 20,
  perWave: 10,
  win: 40,
  firstWin: 80,
  /** Once per goal, scaled by stage. */
  star: 60,
  /** Extra Power for unlocking an ability of a place. */
  markPower: 5,
  /** A finished set adds this share of Power for each tier of its weakest piece from the third on. Before that a better piece may still break it. */
  setPower: 0.04,
  perBlocked: 3,
  /** Found on the field. */
  perElite: 10, perBoss: 25,
  /** Each stage after the first pays this much more. */
  perStage: 0.2,
  perAscension: 0.15,
  /** Endless limits loose gear drops only. Coin pay continues for every clear. */
  endlessLootWaves: 60,
  weaponPower: 0.06,
  /** Each wall gun supports a fraction of the main arsenal. */
  turretShare: 0.06,
  /** Coins gathered while away. It fills up and then waits, so nothing is ever missed by not coming back sooner. */
  // Moving the phone's clock would give endless coins. So each collection needs a finished battle, and a clock that was turned back needs more of them.
  patrol: { hours: 8, perHour: 8, perStage: 4, battles: 1, turnedBack: 10 },
} as const;

export const OPENING = {
  fastAfter: 3,
  firstCard: 'rank-popgun', through: 10, retryStep: 0.5, retryMax: 1, chapterEnd: 5, extraAfter: 3, extraMax: 2,
  grades: { 1: 2, 3: 3, 6: 4 } as Readonly<Partial<Record<number, 2 | 3 | 4>>>,
} as const;

/** Additional damage from attempt three. The first chapter finale has two extra steps for long losing streaks. */
export function retryAssist(stage: number, losses = 0) {
  const cap = stage === OPENING.chapterEnd && losses > OPENING.extraAfter ? OPENING.extraMax : OPENING.retryMax;
  return stage <= OPENING.through ? Math.min(cap, Math.max(0, losses - 1) * OPENING.retryStep) : 0;
}

/** Every lost try makes the robot stronger on that stage, until it is won, and each one more than the last: a hard stage stays hard, but it is never a wall. A try counts from this wave on. */
export const LESSON = { damage: 0.04, more: 0.01, most: 20, fromWave: 3 } as const;
// After the opening, repeated credible attempts count twice from the third loss.
export function lessonOf(losses = 0, stage = 1): number {
  const extra = stage > OPENING.through ? Math.max(0, losses - 2) : 0;
  // Cloud Canal gets a gentler first fight instead of two extra lessons on loss three.
  const n = Math.min(LESSON.most, losses + extra);
  return n * (LESSON.damage + LESSON.more * n);
}

/** What a try breaks off the last boss stays off: this share of the damage of every try, up to a limit, until the stage is won. */
export const SCAR = { keeps: 0.35, most: 0.6 } as const;

/** Runs played before he picks a build. The first run has none, for he has no weapon yet. */
export const PLANS_FROM = 1;

export const starPay = (stage: StageId): number => Math.round(ECONOMY.star * (1 + ECONOMY.perStage * (stage - 1)));

/** Missions and what the home screen suggests. */
export const PROGRESSION = {
  activeMissions: 3,
  missionsPerCrate: 3,
  healthyAbove: 80,
  milestoneRange: 4,
} as const;

/** Cost to reach a level, by the level reached. The first few come fast, the last ones are a goal. */
export const slotCost = (to: number): number => Math.round(8 + 4 * (to - 1) + 0.5 * (to - 1) * (to - 1));
export const TURRET_MAX = 20;

/**
 * Coins for one spare copy, by tier, D first. Up to SSS a merge keeps the price. Legendary and Mythic bring less than their parts, or whoever buys chests to sell them would earn coins:
 * at every chest level the pieces of a chest bring back at most `RESALE` of its price, with all guarantees. A test works it out.
 */
export const SELL = [5, 15, 45, 135, 405, 1215, 3645, 4000, 10000] as const;
export const RESALE = 0.7;

/** One new system at a time. `rusty` is Rusty's level, `path` any path owned. */
export const FEATURE_UNLOCK: Readonly<Record<Feature, { readonly runs?: number; readonly stage?: StageId; readonly title: string; readonly text: string }>> = {
  crates: { runs: 1, title: 'Chests', text: 'Open them for items. Three alike make one better' },
  gun: { runs: 1, title: 'A real weapon', text: 'No more popgun. Choose how Rusty fights' },
  orders: { runs: 4, title: 'Missions', text: 'Three small goals that pay coins. A new one arrives when you finish one' },
  heroes: { runs: 15, title: 'Build a helper', text: 'Four matching pieces of gear, any weapon and any backpack build a small robot that fights beside Rusty' },
  turrets: { stage: 2, title: 'Wall guns', text: 'Buy guns for the city wall. They fire on their own' },
  patrol: { stage: 1, title: 'Patrol', text: 'Rusty gathers coins while you are away' },
  endless: { stage: 3, title: 'Endless', text: 'No final wave. How far can you get?' },
  colour: { stage: 10, title: 'Free starter card', text: 'Choose a card family to start every run with a free card. Change it on the stage map.' },
  ascension: { stage: 50, title: 'Ascension', text: 'Beat the last stage of each world in any order. Each win earns a Prime chest once.' },
};

export interface OrderDef {
  readonly id: string;
  readonly text: string;
  /** Which count of a finished run it adds up. See `countRun` in src/meta/counts.ts. */
  readonly count: string;
  readonly need: number;
  readonly coins: number;
  /** Must be done within one run. */
  readonly oneRun?: boolean;
  readonly weapon?: WeaponId;
  /** Only offered after this stage is won. */
  readonly stage?: StageId;
}
export const ORDERS: readonly OrderDef[] = [
  { id: 'kills-150', text: 'Destroy 250 machines', count: 'kills', need: 250, coins: 25 },
  { id: 'waves-20', text: 'Survive 20 waves', count: 'waves', need: 20, coins: 25 },
  { id: 'elites-3', text: 'Destroy 3 elites', count: 'elites', need: 3, coins: 30 },
  { id: 'missile-damage', text: 'Deal 6,000 damage with Swarm Missiles', count: 'damage:seeker-missiles', need: 6000, coins: 30, weapon: 'seeker-missiles' },
  { id: 'fusion-2', text: 'Make 2 fusions', count: 'fusions', need: 2, coins: 25 },
  { id: 'block-4', text: 'Stop 4 boss attacks', count: 'blocked', need: 4, coins: 35 },
  { id: 'picks-15', text: 'Take 15 cards in one run', count: 'cards', need: 15, coins: 30, oneRun: true },
  { id: 'laser-damage', text: 'Deal 6,000 damage with Lance Laser', count: 'damage:lance-laser', need: 6000, coins: 30, weapon: 'lance-laser' },
  { id: 'win-1', text: 'Win a run', count: 'wins', need: 1, coins: 30 },
  { id: 'rocket-damage', text: 'Deal 5,000 damage with the Boom Rocket', count: 'damage:siege-rocket', need: 5000, coins: 30, weapon: 'siege-rocket' },
  { id: 'kills-run', text: 'Destroy 500 machines in one run', count: 'kills', need: 500, coins: 35, oneRun: true },
  { id: 'cryo-damage', text: 'Deal 3,000 damage with Cryo Beam', count: 'damage:cryo-beam', need: 3000, coins: 30, weapon: 'cryo-beam' },
  { id: 'healthy', text: 'Win with the city above 80 health', count: 'healthy', need: 1, coins: 40 },
  { id: 'blade-damage', text: 'Deal 6,000 damage with Buzz Blade', count: 'damage:buzz-blade', need: 6000, coins: 30, weapon: 'buzz-blade' },
  { id: 'rail-damage', text: 'Deal 6,000 damage with Rail Driver', count: 'damage:rail-driver', need: 6000, coins: 35, weapon: 'rail-driver' },
  { id: 'boss-2', text: 'Destroy 2 bosses', count: 'bosses', need: 2, coins: 40, stage: 1 },
  { id: 'fusion-run', text: 'Make 2 fusions in one run', count: 'fusions', need: 2, coins: 40, oneRun: true, stage: 1 },
  { id: 'arc-damage', text: 'Deal 6,000 damage with Arc Coil', count: 'damage:arc-coil', need: 6000, coins: 35, weapon: 'arc-coil' },
  { id: 'block-run', text: 'Stop 4 boss attacks in one run', count: 'blocked', need: 4, coins: 45, oneRun: true, stage: 2 },
  { id: 'kills-600', text: 'Destroy 1,000 machines', count: 'kills', need: 1000, coins: 50, stage: 2 },
  { id: 'gravity-damage', text: 'Deal 3,000 damage with Gravity Staff', count: 'damage:gravity-charge', need: 3000, coins: 35, weapon: 'gravity-charge' },
  { id: 'win-3', text: 'Win 3 runs', count: 'wins', need: 3, coins: 60, stage: 2 },
  { id: 'scorch-damage', text: 'Deal 6,000 damage with the Flamethrower', count: 'damage:scorch-jet', need: 6000, coins: 35, weapon: 'scorch-jet' },
  { id: 'fusion-3-run', text: 'Make all 3 fusions in one run', count: 'fusions', need: 3, coins: 60, oneRun: true, stage: 3 },
  { id: 'ray-damage', text: 'Deal 6,000 damage with Ray Gun', count: 'damage:ray-gun', need: 6000, coins: 35, weapon: 'ray-gun' },
  { id: 'horn-damage', text: 'Deal 4,000 damage with Sonic Horn', count: 'damage:sonic-horn', need: 4000, coins: 35, weapon: 'sonic-horn' },
  { id: 'endless-20', text: 'Reach wave 20 in Endless', count: 'endlessWave', need: 20, coins: 60, oneRun: true, stage: 3 },
];

export interface AchievementDef { readonly id: string; readonly name: string; readonly text: string; readonly count: string; readonly need: number; readonly coins: number }
const steps = (id: string, count: string, text: (n: string) => string, list: readonly (readonly [string, number, number])[]): AchievementDef[] =>
  list.map(([name, need, coins]) => ({ id: `${id}-${need}`, name, text: text(need.toLocaleString('en-US')), count, need, coins }));
/** One-time goals. Counts come from the save's lifetime counts or its present state. */
export const ACHIEVEMENTS: readonly AchievementDef[] = [
  ...steps('kills', 'kills', (n) => `Destroy ${n} machines`, [['First shift', 100, 20], ['Clean skies', 1000, 40], ['Wrecking yard', 5000, 80], ['Nothing gets through', 20000, 150], ['A sky without end', 100000, 800]]),
  ...steps('bosses', 'bosses', (n) => (n === '1' ? 'Destroy a boss' : `Destroy ${n} bosses`), [['Bigger they are', 1, 40], ['Giant hunter', 10, 80], ['Boss of bosses', 40, 150], ['Trophy hall', 150, 600]]),
  ...steps('stages', 'stages', (n) => (n === '1' ? 'Win a stage' : `Win ${n} stages`), [['City holds', 1, 30], ['On the map', 3, 50], ['Halfway home', 5, 80], ['Last one standing', 10, 200], ['Beyond the wall', 20, 600], ['The machine stops', 30, 1500], ['Past the dragon', 40, 2500], ['Alarm off', 50, 4000]]),
  ...steps('blocked', 'blocked', (n) => `Stop ${n} boss attacks`, [['Not today', 5, 30], ['Steady hands', 40, 80], ['Untouchable', 150, 150]]),
  ...steps('fusions', 'fusions', (n) => (n === '1' ? 'Make a fusion' : `Make ${n} fusions`), [['Mixed signals', 1, 20], ['Full spectrum', 25, 60], ['Pure light', 100, 120]]),
  ...steps('elites', 'elites', (n) => `Destroy ${n} elites`, [['Core collector', 10, 30], ['Core hoarder', 80, 100]]),
  ...steps('heroes', 'heroes', (n) => (n === '1' ? 'Build a helper' : `Build ${n} helpers`), [['Company', 1, 100], ['Garage band', 3, 300], ['Full hangar', 5, 1000]]),
  ...steps('heroRanks', 'heroRanks', (n) => `Reach ${n} helper ranks in all`, [['Well built', 5, 200], ['Masterwork', 15, 1000], ['Dream team', 25, 5000]]),
  ...steps('slotMax', 'slotMax', (n) => `Raise a place to level ${n}`, [['Oiled up', 5, 20], ['Overbuilt', 15, 80], ['Heavy duty', 30, 300], ['No room left', 60, 1500]]),
  ...steps('tierMax', 'tierMax', (n) => Number(n) >= WONDER_TIER ? `Own a ${TIER_NAMES[Number(n) - 1]} item` : `Own an item of tier ${TIER_NAMES[Number(n) - 1]}`, [['Shiny', 3, 30], ['Purple reign', 4, 80], ['Museum piece', 5, 300], ['Crown jewel', 6, 800], ['One of a kind', 7, 2000], ['Living legend', 8, 3000], ['Older than the stars', 9, 6000]]),
  ...steps('merges', 'merges', (n) => (n === '1' ? 'Merge items once' : `Merge items ${n} times`), [['Three into one', 1, 10], ['Scrapyard chef', 30, 100]]),
  ...steps('endless', 'endless', (n) => `Reach wave ${n} in Endless`, [['Still here', 20, 50], ['Night shift', 35, 100], ['No sunrise', 50, 200]]),
  ...steps('ascension', 'ascension', (n) => `Clear Ascension ${n}`, [['Higher', 1, 100], ['Highest', 10, 500]]),
];

/** What a road really pays on a stage. `mend`: how much repairs are worth there. */
export const roadCoins = ({ pay }: RoadDef, stage: number): number => Math.round((pay.coins ?? 0) * (1 + ECONOMY.perStage * (stage - 1)));
export const roadHeal = ({ pay }: RoadDef, mend: number): number => (pay.heal ?? 0) * mend;
