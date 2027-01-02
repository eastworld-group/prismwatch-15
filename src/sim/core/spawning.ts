import { FIELD_W, type EnemyId, type StageDef, type WaveShape } from '../../contracts';
import { district, formationWave, endlessCrowd, endlessEntryFactor } from '../../data/tour';
import { ELITE, ENDLESS_RHYTHM, ENEMIES, FALLS, FOES, RHYTHM, STAGES, summit, SUMMIT, TUNING, WAVE, waveBudget } from '../../data';
import { fallVelocity } from '../foes/fall';
import { line, shelter, trio } from '../foes/tricks';
import type { Rng } from '../rng';
import type { Battle } from './battle';

export interface Spawn {
  tick: number;
  kind: number;
  points: number;
  elite: boolean;
  x: number;
  y?: number;
  hp: number;
}

type Wave = StageDef['waves'][number];
export const kinds = new Map(ENEMIES.map((def, i) => [def.id, i]));
const regular = ENEMIES.filter(def => def.points > 0), early = regular.filter(def => def.id !== 'meteor'), meteor = kinds.get('meteor')!;

/** How much tougher enemies get from this wave to the next. */
export const waveGrowth = (stage: number, wave: number) => wave < TUNING.hpGrowth.lateFrom ? TUNING.hpGrowth.early : TUNING.hpGrowth.late[Math.floor((stage - 1) / TUNING.hpGrowth.stages)]!;

interface Group { kind: number; size: number; points: number; elite: boolean; extra?: true }
type Entry = Group & { tick: number; x: number };
/** Gives every group its moment, counted from the start of the wave, and its place. */
function arrange(shape: WaveShape, groups: readonly Group[], rng: Rng): Entry[] {
  const { margin } = FOES, { spawnTicks: time } = TUNING, count = groups.length;
  const room = (g: Group) => FIELD_W - 2 * margin - (g.size - 1) * 2 * ENEMIES[g.kind]!.radius;
  const anywhere = (g: Group) => margin + rng.int(room(g) + 1);
  const inside = (g: Group, x: number) => Math.max(margin, Math.min(margin + room(g), x));
  const pace = (j: number, of = count) => Math.floor(j * time / of);
  switch (shape) {
    case 'steady': return groups.map((g, j) => ({ ...g, tick: pace(j), x: anywhere(g) }));
    case 'rain': {
      const { light, showers, lasts } = RHYTHM.rain, rains = (g: Group) => g.points <= light || g.kind === meteor && !g.elite;
      const small = groups.filter(rains), rest = groups.filter(g => !rains(g));
      return [...rest.map((g, j) => ({ ...g, tick: pace(j, rest.length), x: anywhere(g) })), ...small.map((g, j) => {
        const at = j * showers / small.length, shower = Math.floor(at);
        return { ...g, tick: pace(shower, showers) + Math.floor((at - shower) * lasts), x: anywhere(g) };
      })];
    }
    case 'wall': {
      const { row } = RHYTHM.wall, rows = Math.ceil(count / row);
      return groups.map((g, j) => {
        const r = Math.floor(j / row), wide = (FIELD_W - 2 * margin) / Math.min(row, count - r * row);
        return { ...g, tick: pace(r, rows), x: inside(g, Math.round(margin + (j % row + 0.25 + rng.float() / 2) * wide)) };
      });
    }
    case 'convoy': {
      const { size, spread, delay } = RHYTHM.convoy, convoys = Math.ceil(count / size), centre: number[] = [];
      return [...groups].sort((a, b) => b.points - a.points).map((g, j) => {
        const k = j % convoys, place = Math.floor(j / convoys);
        const x = place ? inside(g, centre[k]! + rng.int(2 * spread + 1) - spread) : centre[k] = anywhere(g);
        return { ...g, tick: Math.floor(k * (time - size * delay) / convoys) + place * delay, x };
      });
    }
    case 'pincer': {
      const { edge, turn } = RHYTHM.pincer;
      return groups.map((g, j) => {
        const from = rng.int(edge + 1);
        return { ...g, tick: pace(j), x: Math.floor(j / turn) % 2 ? margin + room(g) - from : margin + from };
      });
    }
    case 'silence': {
      const { wait, lasts } = RHYTHM.silence;
      return groups.map((g, j) => ({ ...g, tick: wait + Math.floor(j * lasts / count), x: anywhere(g) }));
    }
  }
}

type Crowd = Pick<Battle['rules'], 'horde' | 'hordeHp' | 'elites'>;
function appendWave(plan: Spawn[], rng: Rng, wave: Wave, start: number, growth: number, crowd?: Crowd, extra = 0) {
  const groups: Group[] = [];
  for (const [kind, enemy] of ENEMIES.entries()) {
    let remaining = Math.ceil((wave.enemies[enemy.id] ?? 0) * (crowd?.horde ?? 1));
    while (remaining > 0) {
      const size = enemy.id === 'swarmer' ? Math.min(FOES.pack, remaining) : 1;
      groups.push({ kind, size, points: enemy.points, elite: false });
      remaining -= size;
    }
  }
  if (extra) {
    const light = [...new Set(groups.map(g => g.kind))].filter(k => ENEMIES[k]!.points <= TUNING.crowd.light && ENEMIES[k]!.id !== 'warhead' && k !== meteor);
    if (!light.length) light.push(kinds.get('dart')!);
    for (let n = Math.round(groups.length * extra), i = 0; i < n; i++) groups.push({ kind: light[i % light.length]!, size: 1, points: 0, elite: false, extra: true });
  }
  // Where elites lead every wave, it is the toughest machine of that wave.
  const leader = !wave.elite && !wave.boss && crowd?.elites ? groups.reduce((a, b) => b.points > a.points ? b : a).kind : -1;
  if (wave.elite) groups.push({ kind: kinds.get(wave.elite.enemy)!, size: 1, points: wave.elite.points, elite: true });
  else if (leader >= 0) groups.push({ kind: leader, size: 1, points: WAVE.elitePoints, elite: true });
  for (let i = groups.length - 1; i > 0; i--) {
    const other = rng.int(i + 1);
    [groups[i], groups[other]] = [groups[other]!, groups[i]!];
  }
  // The sort keeps the order of those that come together.
  arrange(wave.shape ?? 'steady', groups, rng).sort((a, b) => a.tick - b.tick).forEach(({ kind, size, points, elite, extra, tick, x }) => {
    const spacing = 2 * ENEMIES[kind]!.radius;
    const hp = (extra ? ENEMIES[kind]!.points * TUNING.crowd.hp : points) * TUNING.hpPerPoint * growth * (wave.elite ? TUNING.eliteWaveHp : 1) * (crowd?.hordeHp ?? 1);
    for (let k = 0; k < size; k++) plan.push({ tick: start + tick, kind, points, elite, x: x + k * spacing, hp });
  });
}

/** Health of machines on this wave, before the road and Ascension. */
export function stageGrowth(stage: number, wave: number) {
  let growth: number = TUNING.stageHp[stage - 1]!;
  if (stage === 1) growth *= TUNING.welcome[wave - 1] ?? 1;
  for (let w = 1; w < wave; w++) growth *= waveGrowth(stage, w);
  return growth;
}

/** Plans the wave that starts now. The road can have changed it a moment ago. */
export function scheduleWave(run: Battle) {
  const { state: s, combatRng: rng, plan } = run;
  plan.splice(0, run.cursor);
  run.cursor = 0;
  if (run.empty) return;
  let scale = s.config.mobileRevision && !s.config.ascension ? TUNING.mobileWave[s.config.stage] ?? 1 : 1;
  if (s.config.revision20 && !s.config.ascension) scale *= TUNING.pathWave[s.config.stage] ?? 1;
  if (s.config.revision24 && !s.config.ascension) scale *= TUNING.middleWave[s.config.stage] ?? 1;
  if (s.config.revision25 && !s.config.ascension) scale *= (TUNING.grade[s.config.stage] ?? 1) * (s.config.revision27 ? TUNING.rise[Math.floor((s.config.stage - 1) / 10)] ?? 1 : 1);
  if (s.config.revision30 && !s.config.ascension) scale *= TUNING.earlyWaves[s.config.loadout[0]!]?.[s.config.stage] ?? 1;
  if (s.config.revision29 && !s.config.ascension) scale *= TUNING.chapterOne[s.config.stage] ?? 1;
  const high = s.config.revision25 && s.config.ascension;
  if (high) scale *= summit(s.config.stage, s.config.ascension);
  if (s.config.revision21 && !s.config.ascension && s.config.stage === TUNING.mirrorCirrus.stage) scale *= TUNING.mirrorCirrus.crowd;
  appendWave(plan, rng, STAGES.find(d => d.id === s.config.stage)!.waves[s.wave - 1]!, s.tick, stageGrowth(high ? SUMMIT.stage : s.config.stage, s.wave) * run.rules.hp * scale, run.rules, s.config.revision25 ? TUNING.crowd.from + TUNING.crowd.step * (s.wave - 1) : 0);
}

// Plan just one endless wave at its actual start tick. Overtime has no fixed length.
export function scheduleEndless(run: Battle) {
  const { state: s, combatRng: rng, plan } = run;
  plan.splice(0, run.cursor);
  run.cursor = 0;
  const from = s.wave < FOES.meteor.endlessFrom ? early : regular;
  const elite = s.wave % WAVE.eliteEvery === 0
    ? { enemy: from[rng.int(from.length)]!.id, points: WAVE.elitePoints } : undefined;
  const enemies: Partial<Record<EnemyId, number>> = {};
  const cost = waveBudget(s.config.revision21 ? formationWave(s.wave) : s.wave);
  let budget = cost - (elite?.points ?? 0);
  while (budget > 0) {
    let def = from[rng.int(from.length)]!;
    if (def.points * (def.points % 2 ? FOES.pack : 1) > budget) def = ENEMIES[kinds.get('scout')!]!;
    const count = def.points % 2 ? FOES.pack : 1;
    enemies[def.id] = (enemies[def.id] ?? 0) + count;
    budget -= count * def.points;
  }
  let hp = run.growth * run.rules.hp * (s.config.endlessPressure ? endlessCrowd(s.wave) : 1);
  if (s.config.revision21) hp *= waveBudget(s.wave) / cost;
  if (s.config.revision18) hp *= endlessEntryFactor(s.config.stage);
  const sector = s.config.revision17 && s.wave % 3 === 1 ? district(s.wave) : undefined;
  appendWave(plan, rng, { enemies, elite, shape: sector?.shape ?? ENDLESS_RHYTHM[(s.wave - 1) % ENDLESS_RHYTHM.length] }, s.tick, hp, run.rules);
}

export function spawnEnemy(run: Battle, kind: number, hp: number, x: number, points = 0, elite = false,
  y = -ENEMIES[kind]!.radius * (elite ? ELITE.radius : 1)) {
  const { enemies: e, tick } = run.state;
  if (e.count >= e.capacity) return -1;
  const i = e.count++;
  const def = ENEMIES[kind]!;
  // Bosses bypass the wave planner. Children inherit their parent's scaled HP.
  if (!def.points && run.state.config.endless && run.state.config.revision18) hp *= endlessEntryFactor(run.state.config.stage);
  if (def.id === 'lodestone') hp *= FOES.lodestoneHp;
  // The rest is in the shells inside.
  else if (def.id === 'nest-egg') hp *= FOES.nestEgg.share[0];
  e.id[i] = run.nextId++;
  e.kind[i] = kind;
  e.elite[i] = Number(elite);
  e.points[i] = points;
  e.shield[i] = hp * def.shieldShare;
  e.hp[i] = e.maxHp[i] = hp - e.shield[i]!;
  if (def.points > 0) e.shield[i]! += hp * run.rules.shield;
  if (elite && run.state.config.endless && run.state.config.revision17) {
    e.shield[i]! += hp * (district(run.state.wave)?.shield ?? 0);
  }
  e.x[i] = e.prevX[i] = x;
  e.y[i] = e.prevY[i] = y;
  e.slow[i] = e.cryoSlow[i] = 1;
  e.vx[i] = e.lockUntil[i] = 0;
  e.lit[i] = e.cryoUntil[i] = e.frozenUntil[i] = e.cyanUntil[i] = e.timer[i] = e.held[i] = e.sheltered[i] = e.link[i] = e.shaken[i] = e.wrap[i] = e.soaked[i] = e.drummed[i] = 0;
  run.combat.burns.slamAt[i] = 0;
  e.landingX[i] = x;
  if (FALLS[kind]) {
    const left = Math.max(FOES.margin, x - FOES.slant);
    const right = Math.min(FIELD_W - FOES.margin, x + FOES.slant);
    e.landingX[i] = left + run.combatRng.float() * (right - left);
    fallVelocity(run, i);
  } else if (def.id === 'skipper') {
    // The side it goes to first.
    e.landingX[i] = run.combatRng.int(2) * FIELD_W;
  }
  run.emit({ kind: 'spawn', tick, id: e.id[i]!, enemy: def.id });
  return i;
}

export function spawnDue(run: Battle) {
  const { enemies: e, tick } = run.state;
  while (e.count < e.capacity && run.cursor < run.plan.length) {
    const entry = run.plan[run.cursor]!;
    if (entry.tick > tick) break;
    const { id } = ENEMIES[entry.kind]!;
    // A Crawler comes whole or waits.
    if (id === 'crawler' && e.count + FOES.crawler.links > e.capacity) break;
    run.cursor++;
    if (id === 'triplets') trio(run, entry);
    else if (id === 'crawler') line(run, entry);
    else spawnEnemy(run, entry.kind, entry.hp, entry.x, entry.points, entry.elite, entry.y);
  }
  shelter(run);
}
