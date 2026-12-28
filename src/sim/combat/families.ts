import { WALL_FAMILY, WALL_LINK } from '../../data/runSkills';
import { FAMILIES, familySteps, POWER, TUNING } from '../../data';
import { PATTERN } from '../../data/signatures';
import type { CardDef, FamilyId } from '../../contracts';
import type { Battle } from '../core/battle';
import type { Run } from '../run';
import { applyEffect } from '../build';
import { crowd } from './crowd';
import { damage, splash } from './damage';
import { ignite } from './ground';
import { salvo } from './launch';
import { worth } from './power';
import { isBoss } from './state';
import { useSkill } from './skills';
import { freeze } from './statuses';
import { seekers, target } from './targeting';

/** Counts the card just picked. The third and the sixth of a family change the whole run. `extra`: the same pick again, which is power but no step. */
export function joinFamily(run: Run, card: Pick<CardDef, 'family'>, extra = false) {
  if (!card.family) return;
  const { steps } = run.state;
  if (steps) { if (extra) return; steps[card.family]++; }
  const count = familySteps(run.state)[card.family], step = FAMILIES.find(f => f.id === card.family)!.steps.findIndex(s => s.at === count);
  if (step < 0) return;
  const { config } = run.state;
  if (config.revision23) for (const t of run.state.turrets) {
    if (WALL_FAMILY[t.turret] === card.family) t.link = WALL_LINK.strength[step]!;
  }
  if (step === 1 && config.mobileRevision && config.gunTier >= PATTERN.tracer) run.build.quickCycle = true;
  const { effect, was } = FAMILIES.find(f => f.id === card.family)!.steps[step]!;
  applyEffect(run.build, was && !config.revision27 ? was : effect);
  run.emit({ tick: run.state.tick, kind: 'family', family: card.family, step: step as 0 | 1 });
}

/** The machines closest to the city, lowest first. */
function lowest(run: Battle, count: number, bosses: boolean) {
  const { enemies: e } = run.state, found: number[] = [];
  for (let i = 0; i < e.count; i++) {
    if (e.y[i]! < 0 || e.hp[i]! <= 0 || (!bosses && isBoss(run, i))) continue;
    let at = found.length;
    while (at && (e.y[found[at - 1]!]! < e.y[i]! || (e.y[found[at - 1]!] === e.y[i] && e.id[found[at - 1]!]! > e.id[i]!))) at--;
    if (at >= count) continue;
    found.splice(at, 0, i);
    if (found.length > count) found.pop();
  }
  return found;
}

export function familyClocks(run: Battle) {
  const { hooks, stats } = run.build, { state: s, combat: { progress: { clocks } } } = run, e = s.enemies;
  const strike = (family: FamilyId, x: number, y: number, radius: number) => run.emit({ tick: s.tick, kind: 'strike', family, x, y, radius });
  const due = (id: 'fire-line' | 'escort' | 'wingmen' | 'frost' | 'thunder' | 'airstrike') => {
    const p = hooks.get(id)?.params;
    if (!p) return null;
    const passed = (clocks[id] ?? 0) + 1;
    clocks[id] = passed;
    return passed >= p.every! ? p : null;
  };
  const line = due('fire-line');
  if (line) {
    clocks['fire-line'] = 0;
    for (const x of [90, 270, 450]) ignite(run, 0, x, line.y!, line.radius!, worth(run, line.share!), line.ticks!);
  }
  if (!e.count) return;
  for (const id of ['escort', 'wingmen'] as const) {
    const p = due(id);
    // Helpers hold their fire until there is something to hit.
    if (p && target(run, seekers) >= 0) { clocks[id] = 0; salvo(run, p.count!, worth(run, p.seconds!)); }
  }
  const frost = due('frost');
  if (frost) for (const i of lowest(run, frost.count!, false)) {
    clocks.frost = 0;
    freeze(run, 0, i, frost.ticks!);
    strike('ice', e.x[i]!, e.y[i]!, 34);
  }
  const thunder = due('thunder');
  if (thunder) for (const i of lowest(run, thunder.count!, true)) {
    clocks.thunder = 0;
    strike('shock', e.x[i]!, e.y[i]!, 30);
    damage(run, 0, i, worth(run, thunder.seconds!), true);
  }
  const air = due('airstrike');
  if (air) for (let n = 0; n < air.count!; n++) {
    const { i } = crowd(run, air.radius!);
    if (i < 0) break;
    clocks.airstrike = 0;
    const x = e.x[i]!, y = e.y[i]!, radius = air.radius! * stats['splash-radius'];
    strike('blast', x, y, radius);
    splash(run, 0, x, y, radius, worth(run, air.seconds!), 'red', -1, true);
  }
}

/** Ticks between two skills, so two charges are never spent on the same moment. */
const SKILL_GAP = 240;

/** The robot uses its skill on a boss it can see, or when machines are getting close, on the thickest crowd. */
export function driveSkill(run: Battle) {
  const { state: { skill, boss, enemies: e, tick }, combat: { progress: { clocks } } } = run;
  if (tick % 10 || !skill?.uses || skill.active > 0 || tick - (clocks['skill'] ?? -SKILL_GAP) < SKILL_GAP) return;
  let near = 0, foe = -1;
  for (let i = 0; i < e.count; i++) {
    if (e.y[i]! >= TUNING.baseLine / 2) near++;
    if (e.id[i] === boss?.id && e.y[i]! > 0) foe = i;
  }
  const pressure = near >= POWER.pressure[skill.id];
  if (!pressure) {
    // Keep control skills for real crowds. Damage skills punish an opening.
    if (foe < 0 || !boss || boss.trait.shut) return;
    if (skill.id === 'deep-freeze' || skill.id === 'moonrise') {
      if (!near && !boss.stunned) return;
    } else if (skill.id === 'bulwark') {
      if (!boss.attack || boss.attack.tick < boss.attack.warnTicks / 2) return;
    } else if (!boss.stunned && (!boss.attack || boss.attack.tick < boss.attack.warnTicks / 2)) return;
  }
  const { i } = crowd(run, POWER.drop.radius), at = i < 0 ? foe : i;
  if (at >= 0) useSkill(run, { x: e.x[at]!, y: e.y[at]! });
}
