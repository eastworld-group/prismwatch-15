import { expect, it } from 'vitest';
import { FIELD_W, type ItemTier, type RobotId } from '../../contracts';
import { COMBAT, TUNING } from '../../data';
import { createBattle } from '../core/battle';
import { addEnemy, config } from '../core/fixtures';
import { draft } from '../draft';
import { send, step } from '../core/step';
import { driveSkill } from './families';
import { startBoss } from '../foes/boss';
import { damage } from './damage';
import { resolveDeaths } from './deaths';
import { directHit } from './fusions';
import { flyProjectiles } from './projectiles';
import { absorb, tickSkill, useSkill } from './skills';

function pilot(robot: RobotId, tier: ItemTier | 0 = 4) {
  const run = createBattle({ ...config, robot, gunTier: tier }, draft);
  run.empty = true;
  return run;
}

it('Barrage obeys combat, cooldown and skill rate, and sends a second salvo across the field', () => {
  const run = pilot('rook');
  const { projectiles: p, skill } = run.state;
  run.build.stats['skill-rate'] = 1.5;
  run.state.phase = 'draft';
  useSkill(run);
  expect(skill!.cooldown).toBe(0);
  run.state.phase = 'combat';
  for (const seq of [1, 2]) send(run, { kind: 'skill', tick: 0, seq });
  step(run);
  expect(skill!.cooldownMax).toBe(1000);
  expect(run.events.filter(e => e.kind === 'skill')).toHaveLength(1);
  const missiles = run.skill!.params.missiles!;
  expect(p.count).toBe(missiles);
  // They fly from the first tick on, even under an empty sky.
  expect(p.x[0]).toBeLessThan(20);
  expect(p.x[33]).toBeGreaterThan(FIELD_W - 20);
  for (let i = 1; i < COMBAT.salvoDelay; i++) step(run);
  expect(p.count).toBe(2 * missiles);
  expect(skill!.cooldown).toBe(1000 - COMBAT.salvoDelay);
});

it('Overdrive accelerates a live reload, amplifies hits and extends on a kill', () => {
  const run = pilot('juno');
  const s = run.state;
  s.weapons[0]!.cooldown = 4;
  addEnemy(run, 200, 200, 100);
  useSkill(run);
  step(run);
  expect(s.projectiles.count).toBe(0);
  step(run);
  expect(s.projectiles.count).toBe(1);
  damage(run, 0, 0, 80, false);
  resolveDeaths(run);
  expect(s.kills).toBe(1);
  expect(s.skill!.active).toBe(424);
});

it('Swarm drones wait through an empty field, reacquire and spend exactly two lives', () => {
  const run = pilot('hive');
  const { projectiles: p, enemies: e } = run.state;
  useSkill(run);
  flyProjectiles(run);
  expect(p.count).toBe(45);
  addEnemy(run, 240, 810, 1);
  addEnemy(run, 240, 810, 5000);
  flyProjectiles(run);
  resolveDeaths(run);
  expect(p.count).toBe(45);
  flyProjectiles(run);
  expect(p.count).toBe(0);
  expect(e.hp[0]).toBeCloseTo(5000 - 89 * run.skill!.params.damage! * run.build.stats['damage-green']);
});

it('Deep Freeze applies upgraded damage and frozen bonus, then expires', () => {
  const run = pilot('isla');
  addEnemy(run, 100, 400, 500);
  useSkill(run);
  const e = run.state.enemies;
  expect(e.slow[0]).toBe(0);
  expect(e.hp[0]).toBeCloseTo(500 - 40 * 1.15 * 1.4);
  expect(e.frozenUntil[0]).toBe(210);
  for (let i = 0; i < 210; i++) tickSkill(run);
  expect(run.state.skill!.active).toBe(0);
});

it('Bulwark spends temporary health first and bursts on expiry without losing the wave barrier', () => {
  const run = pilot('bram');
  step(run);
  expect(run.state.barrier?.hp).toBe(25);
  useSkill(run);
  expect(absorb(run, 80, 200)).toBe(0);
  addEnemy(run, TUNING.gun.x, 700);
  for (let i = 0; i < 720; i++) tickSkill(run);
  expect(run.state.barrier).toEqual({ hp: 25, maxHp: 25 });
  expect(run.state.enemies.hp[0]).toBe(30);
});

it('Eclipse temporarily enables all fusions without granting permanent cards', () => {
  const run = pilot('nix');
  for (const y of [500, 470, 440]) addEnemy(run, TUNING.gun.x, y, 1000);
  run.grid.rebuild();
  useSkill(run);
  directHit(run, 0, 0, 700);
  resolveDeaths(run);
  expect(run.events.filter(e => e.kind === 'hit').map(e => e.colour)).toEqual(
    expect.arrayContaining(['yellow', 'cyan', 'magenta']));
  expect(run.state.fusions).toEqual([]);
  run.state.skill!.active = 1;
  tickSkill(run);
  run.events.length = 0;
  run.state.tick++;
  const fresh = addEnemy(run, TUNING.gun.x, 500, 1000);
  run.grid.rebuild();
  directHit(run, 0, fresh, 10);
  expect(run.events).toMatchObject([{ kind: 'hit', amount: 11 }]);
});

it('stores two uses from 17, preserves a running refill and recharges one use at a time', () => {
  expect(pilot('rook', 0).state.skill).toBeNull();
  expect(pilot('rook', 1).skill!.params.missiles).toBe(18);
  expect(pilot('rook', 2).skill!.params.missiles).toBe(34);
  expect(pilot('rook', 3).skill!.params.salvos).toBe(2);
  expect(pilot('rook', 4).skill!.cooldown).toBe(1500);
  expect(pilot('rook', 5).state.skill!.usesMax).toBe(1);
  const run = pilot('juno', 6), skill = run.state.skill!;
  expect(skill).toMatchObject({ usesMax: 2, uses: 2, cooldown: 0 });
  useSkill(run);
  tickSkill(run);
  expect(skill.uses).toBe(1);
  useSkill(run);
  useSkill(run);
  expect(skill).toMatchObject({ uses: 0, cooldown: skill.cooldownMax - 1, active: 839 });
  run.build.stats['skill-rate'] = 2;
  for (let tick = 0; tick < 1050; tick++) tickSkill(run);
  expect(skill).toMatchObject({ uses: 1, cooldown: 1050, cooldownMax: 1050 });
  for (let tick = 0; tick < 1100; tick++) tickSkill(run);
  expect(skill).toMatchObject({ uses: 2, cooldown: 0 });
});

it('both stored barrages send their follow-up volley', () => {
  const run = pilot('rook', 6);
  useSkill(run);
  useSkill(run);
  for (let t = 0; t < COMBAT.salvoDelay; t++) {
    run.state.tick = t;
    tickSkill(run);
  }
  expect(run.state.projectiles.count).toBe(4 * run.skill!.params.missiles!);
});

it('starts restrained and unlocks the larger barrage and longer buffs', () => {
  for (const [name, stat] of [['rook', 'missiles'], ['juno', 'ticks'], ['nix', 'ticks'], ['hive', 'drones']] as const) {
    expect(pilot(name, 1).skill!.params[stat]).toBeLessThan(pilot(name, 2).skill!.params[stat]!);
  }
});

it('saves Overdrive for an opening and does not waste it during the entrance', () => {
  const run = pilot('juno', 1);
  run.state.wave = TUNING.waves;
  startBoss(run);
  run.state.enemies.y[0] = 150;
  driveSkill(run);
  expect(run.state.skill!.uses).toBe(1);
  run.state.boss!.stunned = 60;
  driveSkill(run);
  expect(run.state.skill!.uses).toBe(0);
});

it('uses crowd control earlier than Barrage on a closing pack', () => {
  for (const id of ['isla', 'rook'] as const) {
    const run = pilot(id, 1);
    for (let n = 0; n < 4; n++) addEnemy(run, 200 + n * 12, 650, 1e5);
    run.grid.rebuild();
    driveSkill(run);
    expect(run.state.skill!.uses).toBe(id === 'isla' ? 0 : 1);
  }
});
