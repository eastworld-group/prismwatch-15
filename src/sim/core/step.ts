import { BLACK_MARKET } from '../../data/runSkills';
import { repaired, tickQuirks } from '../combat/quirks';
import type { Command, Visitor, HurtBy } from '../../contracts';
import { TUNING } from '../../data';
import { endlessGrowth } from '../../data/tour';
import { baseHits, resolveDeaths, hurt } from '../combat/deaths';
import { aimCommand, periodicEffects, updateAim } from '../combat/aim';
import { burn } from '../combat/ground';
import { burnCraters, fireTurrets } from '../combat/turrets';
import { legends } from '../combat/legends';
import { flyProjectiles } from '../combat/projectiles';
import { advanceEnemies } from '../foes/fall';
import { expireSlows } from '../combat/statuses';
import { absorb, fireWeapons, hitGrowth, onBaseHit, onWaveStart, openingSalvo, tickSkill, useSkill } from '../combat/weapons';
import { drivePower, tickPower } from '../combat/power';
import { driveSkill, familyClocks } from '../combat/families';
import { flyThreats, planThreats, spawnThreats } from '../foes/threats';
import { applyEffect } from '../build';
import type { Battle } from './battle';
import { leaveBoss, startBoss, tickBoss } from '../foes/boss';
import { tapBoss } from '../foes/taps';
import { flyBolts, parkBolts, restoreBolts } from '../foes/bolts';
import { moveFoes, support } from '../foes/enemies';
import { leaveRoad, skips } from './roads';
import { scheduleEndless, scheduleWave, spawnDue } from './spawning';

export function send(run: Battle, command: Command) {
  if (command.tick < run.state.tick) throw new Error('Command stamped for a past tick');
  // Earliest command at the end so consumption is just pop().
  const queue = run.commands;
  let i = queue.length;
  while (i > 0) {
    const other = queue[i - 1]!;
    if (other.tick > command.tick || (other.tick === command.tick && other.seq > command.seq)) break;
    queue[i] = other;
    i--;
  }
  queue[i] = command;
}

const forDraft = (c: Command) => c.kind === 'pick' || c.kind === 'skip' || c.kind === 'ban' || c.kind === 'reroll';

function applyCommands(run: Battle) {
  const { state, commands } = run;
  const taps: Extract<Command, { kind: 'tap' }>[] = [];
  let skill: { x?: number; y?: number } | null = null;
  while (commands.length && commands[commands.length - 1]!.tick === state.tick) {
    const command = commands.pop()!;
    if (command.kind === 'skill') skill = command;
    else if (command.kind === 'tap') taps.push(command);
    else aimCommand(run, command);
  }
  return { skill, taps };
}

// The tick stands still in a draft and combat goes on from the same one, so stop as soon as the draft closes.
// A touch during a draft must not reach the battle, but speed and Auto-aim settings count.
function applyDraft(run: Battle) {
  const { state, commands } = run;
  while (state.phase === 'draft' && commands.length && commands[commands.length - 1]!.tick === state.tick) {
    const c = commands.pop()!;
    if (forDraft(c)) run.draft.command(run, c);
    else if (c.kind === 'auto-aim' || c.kind === 'speed') aimCommand(run, c);
  }
}

function hitBase(run: Battle, amount: number, x: number, by: HurtBy) {
  const s = run.state;
  if (!s.hp) return;
  amount = absorb(run, by === 'bomb' ? amount : amount * hitGrowth(run), x);
  if (amount <= 0) return;
  hurt(run, amount, by);
  onBaseHit(run);
  run.emit({ tick: s.tick, kind: 'base-hit', enemy: null, x, amount, hp: s.hp });
}

function nextWave(run: Battle) {
  const s = run.state;
  if (s.phase !== 'combat') return;
  do {
    s.wave++;
    if (s.config.endless) run.growth *= endlessGrowth(s.wave, s.config.smoothEndless, s.config.endlessPressure, s.config.revision21, s.config.revision25);
  } while (skips(run, s.wave));
  s.waveTick = 0;
  useSpareCards(run);
}

/** Nothing earned is lost: there is no stop after the last boss, so what still waits helps against him. */
function useSpareCards(run: Battle) {
  const s = run.state;
  if (s.config.endless || s.wave !== TUNING.waves || !s.picksOwed) return;
  s.spared = s.picksOwed;
  s.picksOwed = 0;
  applyEffect(run.build, { kind: 'stat', stat: 'damage', amount: TUNING.spareCard * s.spared });
}

function waiting({ state: s }: Battle): Visitor | undefined {
  const visitor = s.stops[(s.wave - 1) % TUNING.waves + 1];
  return visitor === 'planner' && s.plan ? undefined : visitor;
}

function finishTick(run: Battle, bossWave: boolean, cleared: boolean) {
  const s = run.state;
  s.tick++;
  s.waveTick++;
  if (!s.hp || (cleared && !s.config.endless)) {
    s.phase = s.hp ? 'won' : 'lost';
    run.emit({ tick: s.tick, kind: 'run-end', won: s.phase === 'won' });
    return;
  }
  if (bossWave ? !cleared : s.waveTick < TUNING.waveTicks) return;
  const repair = run.build.hooks.get('repair');
  const amount = run.build.flats.repair + (repair ? repair.params.perWave! * repair.copies : 0);
  const before = s.hp;
  s.hp = Math.min(s.maxHp, s.hp + amount * run.rules.repair);
  repaired(run, before);
  leaveRoad(run);
  // Every wave ends in one choice. A wave survived is always worth one, or whoever falls behind stops growing and loses without a choice.
  const visitor = waiting(run);
  if (!visitor) s.picksOwed = Math.max(1, s.picksOwed);
  run.draft.open(run, visitor);
  nextWave(run);
}

export function step(run: Battle) {
  const s = run.state;
  if (s.phase === 'won' || s.phase === 'lost') return;
  if (s.phase === 'draft') {
    applyDraft(run);
    nextWave(run);
    return;
  }

  parkBolts(run);
  const { skill, taps } = applyCommands(run);
  const bossWave = s.wave % TUNING.waves === 0;
  if (!s.waveTick) {
    run.emit({ tick: s.tick, kind: 'wave-start', wave: s.wave });
    if (!s.config.endless) scheduleWave(run);
    else if (!bossWave) scheduleEndless(run);
  }
  // A small one that is still here makes way. Its end must never count as the end of the last one.
  if (bossWave && s.boss?.mini) leaveBoss(run);
  if (!s.boss && (bossWave || !s.waveTick)) startBoss(run);
  if (!s.waveTick && s.config.revision23 && !s.config.endless && s.wave <= BLACK_MARKET.lastWave && s.boss?.mini && !s.market) s.market = 'watching';
  spawnDue(run);
  run.grid.rebuild();
  updateAim(run);
  for (const tap of taps) tapBoss(run, tap);
  if (skill) useSkill(run, skill);
  // Whoever turns the gun, these go by themselves.
  if (s.aim.auto || !run.quiet) { drivePower(run); driveSkill(run); }
  if (!s.waveTick) { onWaveStart(run); planThreats(run); }
  openingSalvo(run);
  spawnThreats(run);
  periodicEffects(run);
  familyClocks(run);
  expireSlows(run);
  tickQuirks(run);
  support(run);
  fireWeapons(run);
  if (s.turrets.length) fireTurrets(run);
  flyProjectiles(run);
  tickPower(run);
  if (s.turrets.length && run.fires.count) burnCraters(run);
  burn(run);
  legends(run);
  const hadBoss = bossWave && !!s.boss;
  resolveDeaths(run);
  if (!hadBoss || s.boss) {
    advanceEnemies(run);
    flyBolts(run, hitBase);
    // A bolt can break the barrier, and its burst can kill. Settle that before anything moves in the pool.
    resolveDeaths(run);
    moveFoes(run);
    baseHits(run);
    if (s.hp) flyThreats(run, hitBase);
    // So can a bomb. A small boss that dies of it must not leave without its prize.
    resolveDeaths(run);
    if (s.hp) tickBoss(run, hitBase);
  }
  // Before the bolts return, because a skill can still launch missiles and bolts must stay last in the pool.
  tickSkill(run);
  resolveDeaths(run);
  restoreBolts(run);
  // Read last: a burst or a skill can kill the boss after the main round of deaths.
  finishTick(run, bossWave, hadBoss && !s.boss);
}
