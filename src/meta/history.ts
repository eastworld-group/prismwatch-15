import { SETS, SPEEDS, TICKS_PER_SECOND, type CardId, type CommandBody, type SimState, type Form, type HurtBy, type RobotId, type GunBuild, type Speed, type WeaponId } from '../contracts';
import { bossFocus, CARDS, ENEMIES, FORMS, STAGES, TUNING, WEAPONS } from '../data';
import type { StoredRun } from './run';
import type { Box } from './save';
import { record } from './validate';

const KEY = import.meta.env?.MODE === 'trial' ? 'prismwatch.history.v15' : 'prismwatch.history';
const VERSION = 1;
const LIMIT = 60;
const MAX_TEXT = 512_000;
const MAX_PICKS = 256;
const MAX_PASSED = 1024;
const cards = new Map(CARDS.map(c => [c.id, c.name]));
const weapons = new Set<string>(WEAPONS.map(w => w.id));
const sources = new Map<string, string>(ENEMIES.map(e => [e.id, e.name]));
sources.set('bolt', 'Bomber shots').set('boss', 'Boss attacks').set('bomb', 'Bombs');

/** The existing resume snapshot carries launch power even if the player upgrades at Home. */
export type HistorySnapshot = StoredRun & { readonly startingPower?: number };

export interface HistoryRun {
  stage: number;
  endless: boolean;
  won: boolean;
  left: boolean;
  cashedOut?: true;
  wave: number;
  bossLeft: number | null;
  seconds: number;
  speed: Speed;
  robot: RobotId;
  build: GunBuild | null;
  form: Form;
  power: number;
  main: WeaponId;
  taken: CardId[];
  passed: CardId[];
  // An unfinished battle has no result with damage totals.
  hurtBy?: Partial<Record<HurtBy, number>>;
  damageByWeapon?: Partial<Record<WeaponId, number>>;
}

export type History = readonly HistoryRun[];
const keys = new Set<keyof HistoryRun>(['stage', 'endless', 'won', 'left', 'cashedOut', 'wave', 'bossLeft', 'seconds', 'speed',
  'robot', 'build', 'form', 'power', 'main', 'taken', 'passed', 'hurtBy', 'damageByWeapon']);
const whole = (n: number, low = 0) => Number.isSafeInteger(n) && n >= low;
const amount = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= Number.MAX_SAFE_INTEGER;
const damages = (v: unknown, known: { has(id: string): boolean }) =>
  record(v) && Object.entries(v).every(([id, n]) => known.has(id) && amount(n));
const list = (ids: unknown, limit: number) => Array.isArray(ids) && ids.length <= limit && ids.every(id => cards.has(id));

function valid(r: HistoryRun): boolean {
  return record(r) && Object.keys(r).every(k => keys.has(k as keyof HistoryRun)) &&
    STAGES.some(s => s.id === r.stage) && typeof r.endless === 'boolean' && typeof r.won === 'boolean' &&
    (r.cashedOut === undefined || (r.cashedOut === true && r.endless && !r.left)) &&
    typeof r.left === 'boolean' && !(r.won && (r.left || r.endless)) && whole(r.wave, 1) && (r.endless || r.wave <= TUNING.waves) &&
    (r.bossLeft === null || (!r.endless && amount(r.bossLeft) && r.bossLeft <= 1 && (!r.won || r.bossLeft === 0))) && whole(r.seconds) && SPEEDS.includes(r.speed) &&
    (r.robot === 'rusty' || SETS.includes(r.robot)) && (r.build === null || [0, 1, 2].includes(r.build)) &&
    whole(r.form, 1) && r.form <= FORMS.length && whole(r.power) &&
    weapons.has(r.main) && list(r.taken, MAX_PICKS) && list(r.passed, MAX_PASSED) &&
    (r.hurtBy === undefined || damages(r.hurtBy, sources)) &&
    ((r.left && r.damageByWeapon === undefined) || damages(r.damageByWeapon, weapons));
}

interface Book { runs: HistoryRun[]; waiting?: number }
function read(box: Pick<Box, 'getItem'>): Book {
  const text = box.getItem(KEY);
  if (!text || text.length > MAX_TEXT) return { runs: [] };
  try {
    const data = JSON.parse(text);
    if (data?.version === VERSION && Array.isArray(data.runs)) {
      // Up to version 9 a run also had a side path.
      for (const run of data.runs) if (record(run)) delete run.side;
      const runs = data.runs.slice(-LIMIT).filter(valid);
      const last = runs.at(-1);
      return { runs, waiting: last?.left && last === data.runs.at(-1) && whole(data.waiting) ? data.waiting : undefined };
    }
  } catch { /* Malformed JSON is disposable. */ }
  return { runs: [] };
}

export function loadHistory(box: Pick<Box, 'getItem'>): History {
  try { return read(box).runs; } catch { return []; }
}

function write(box: Box, runs: HistoryRun[], waiting?: number) {
  // Keep a hard size ceiling even for unusually long Endless games.
  let text = JSON.stringify({ version: VERSION, runs, waiting });
  while (text.length > MAX_TEXT && runs.length > 1) {
    runs.shift();
    text = JSON.stringify({ version: VERSION, runs, waiting });
  }
  box.setItem(KEY, text);
}

export function recordRun(box: Box, run: HistoryRun, waiting?: number): void {
  try {
    if (!valid(run)) return;
    const { runs } = read(box);
    write(box, [...runs.slice(1 - LIMIT), run], waiting);
  } catch { /* The save always takes priority over history. */ }
}

/** A verified resume reopens the last Leave. Even after a reload, only that snapshot matches. */
export function reopenRun(box: Box, hash: number): void {
  try {
    const { runs, waiting } = read(box);
    if (waiting === hash) write(box, runs.slice(0, -1));
  } catch { /* Private storage can refuse reads as well as writes. */ }
}

export function releaseHistory(box: Box): boolean {
  try {
    if (!box.getItem(KEY)) return false;
    box.setItem(KEY, '');
    return true;
  } catch { return false; }
}

export function summary(history: History) {
  let wins = 0, left = 0, seconds = 0, streak = 0, bestStreak = 0;
  const picks = new Map<string, number>(), hurt = new Map<string, number>();
  const tries: Record<number, number> = {};
  for (const r of history) {
    wins += Number(r.won);
    left += Number(r.left);
    seconds += r.seconds;
    streak = r.won ? streak + 1 : 0;
    bestStreak = Math.max(bestStreak, streak);
    if (!r.endless) tries[r.stage] = (tries[r.stage] ?? 0) + 1;
    for (const id of r.taken) picks.set(id, (picks.get(id) ?? 0) + 1);
    for (const [id, n] of Object.entries(r.hurtBy ?? {})) if (n) hurt.set(id, (hurt.get(id) ?? 0) + n);
  }
  const favourites = [...picks].sort((a, b) => b[1] - a[1]).slice(0, 3)
    .map(([id, count]) => ({ id, name: cards.get(id)!, count }));
  const top = [...hurt].sort((a, b) => b[1] - a[1])[0];
  const breakthrough = top ? { id: top[0], name: sources.get(top[0])!, damage: Math.round(top[1]) } : null;
  return { runs: history.length, wins, left, averageSeconds: history.length ? Math.round(seconds / history.length) : 0,
    bestStreak, favourites, breakthrough, tries };
}

export function report(history: History): string {
  const s = summary(history);
  if (!s.runs) return 'Prismwatch V3 · No runs yet.';
  const latest = history.at(-1)!;
  const lines = [
    `Prismwatch V3 · ${s.runs} ${s.runs === 1 ? 'run' : 'runs'} · ${s.wins} won · ${s.left} left early`,
    `Average ${s.averageSeconds}s · Best win streak ${s.bestStreak}`,
  ];
  if (s.favourites.length) lines.push('Top picks / offers · ' + s.favourites.map(f => {
    const passed = history.reduce((n, r) => n + r.passed.filter(id => id === f.id).length, 0);
    return f.name + ' ' + f.count + '/' + (f.count + passed);
  }).join(', '));
  if (s.breakthrough) lines.push(`Most city damage · ${s.breakthrough.name} (${s.breakthrough.damage})`);
  if (Object.keys(s.tries).length) lines.push('Stage × tries · ' + Object.entries(s.tries).map(([id, n]) => id + '×' + n).join(', '));
  const endless = history.filter(r => r.endless).length;
  if (endless) lines.push('Endless runs · ' + endless);
  lines.push(`Last run · ${latest.endless ? 'Endless' : 'Stage ' + latest.stage}, wave ${latest.wave}, ${latest.cashedOut ? 'cashed out' : latest.left ? 'left early' : latest.won ? 'won' : 'lost'}`,
    `${latest.robot} · form ${latest.form} · ${latest.main} · power ${latest.power} · ×${latest.speed}`);
  return lines.join('\n');
}

/** Observe the same inputs during live play and verified replay. No changes to the sim. */
export class BattleLog {
  private quarters = 0;
  readonly taken: CardId[] = [];
  readonly passed: CardId[] = [];

  get seconds() { return Math.round(this.quarters / (4 * TICKS_PER_SECOND)); }

  step(s: Readonly<SimState>, speed: Speed, command?: CommandBody) {
    if (s.phase === 'combat') this.quarters += bossFocus(s) ? 4 : 4 / speed;
    if (!s.draft || !command) return;
    const { offers, visitor } = s.draft;
    if (command.kind === 'ban') {
      if (!visitor && s.bansLeft && offers.includes(command.card)) this.pass(command.card);
      return;
    }
    if (command.kind === 'reroll') {
      if (visitor || !s.rerollsLeft) return;
    } else if (command.kind === 'pick') {
      if (!offers.includes(command.card)) return;
    } else if (command.kind !== 'skip') return;
    const chosen = command.kind === 'pick' ? command.card :
      command.kind === 'skip' && visitor === 'crossroads' ? offers[0] : undefined;
    if (chosen && this.taken.length < MAX_PICKS) this.taken.push(chosen);
    for (const id of offers) if (id !== chosen) this.pass(id);
  }

  // A Leave during a draft has no decision. Keep its offers out of the replay log.
  passedAtExit(s: Readonly<SimState>) {
    return s.draft ? [...this.passed, ...s.draft.offers].slice(0, MAX_PASSED) : this.passed;
  }

  private pass(id: CardId) {
    if (this.passed.length < MAX_PASSED) this.passed.push(id);
  }
}
