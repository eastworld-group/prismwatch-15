import { expect, test, vi } from 'vitest';
import type { SkillState } from '../../contracts/sim';
import type { Atlas } from './atlas';
import { Effects } from './effects';
import { AMBER, FILL, type Layers, type Painter, type Pic } from './paint';
import { Skills, SKILL_TINT } from './skills';

const atlas = new Proxy({}, { get: (_, key) => key }) as Atlas;
const paint = () => ({ sprite: vi.fn<Painter['sprite']>(), line: vi.fn<Painter['line']>(), quad: vi.fn<Painter['quad']>() });

function setup(calm = false) {
  const fx = paint(), ground = paint(), trails = paint(), marks = paint(), wash = vi.fn();
  const effects = new Effects(atlas, fx, ground, marks);
  effects.beginFrame(4, 0, calm, true);
  const skills = new Skills(atlas, { trails, ground } as unknown as Layers, effects, wash);
  const seen = (pic: Pic) => fx.sprite.mock.calls.filter(c => c[0] === pic);
  return { effects, skills, ground, fx, marks, trails, seen, wash };
}

test('4× launches use seven distinct shapes below the upper sky, without a screen wash', () => {
  const shapes = new Set<string>();
  for (const skill of Object.keys(SKILL_TINT) as (keyof typeof SKILL_TINT)[]) {
    const { skills, trails, wash } = setup();
    skills.start(skill);
    skills.draw(null, 0, 0.24);
    trails.sprite.mockClear();
    skills.draw(null, 0.24, 0.5);
    const calls = trails.sprite.mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.length).toBeLessThanOrEqual(18);
    expect(calls.every(c => c[2] > 480)).toBe(true);
    shapes.add([...new Set(calls.map(c => c[0]))].join(','));
    trails.sprite.mockClear();
    skills.draw(null, 0.74, 0);
    expect(trails.sprite).not.toHaveBeenCalled();
    expect(wash).not.toHaveBeenCalled();
  }
  expect(shapes.size).toBe(7);
});

test('4× groups confirmed missile hits on the contact point behind the targets', () => {
  const { effects, seen, marks } = setup();
  for (let i = 0; i < 20; i++) {
    effects.hit(120, 340, AMBER, false, 8);
    effects.missile(122, 369, 8, false);
  }
  effects.missile(320, 600, 42, false);
  effects.draw(0.02);
  expect(seen(atlas.ring)).toHaveLength(1);
  expect(seen(atlas.ring)[0]!.slice(1, 3)).toEqual([120, 340]);
  expect(marks.sprite).not.toHaveBeenCalled();
  expect(seen(atlas.star)).toHaveLength(0);
});

test('4× keeps each silhouette at sprite size, caps full blasts and saves a second beat for elites', () => {
  const { effects, ground, seen } = setup();
  for (let i = 0; i < 10; i++) effects.death(i * 42, 300, 20, i === 9, atlas.hulk0, 2, 0, AMBER);
  effects.draw(0.1);
  const ghosts = ground.sprite.mock.calls.filter(c => c[0] === atlas.hulk0);
  expect(ghosts).toHaveLength(10);
  expect(ghosts.every(c => c[3] === 2 && c[4] === 2 && c[8] === FILL)).toBe(true);
  expect(seen(atlas.shock)).toHaveLength(4);
  expect(seen(atlas.corona)).toHaveLength(0);
  effects.draw(0.02);
  expect(seen(atlas.corona)).toHaveLength(1);
});

test('reduced motion uses stationary cues without streaks, debris or screen pulses', () => {
  const { skills, effects, wash, fx, ground, trails, seen } = setup(true);
  skills.start('overdrive', true);
  skills.draw({ id: 'overdrive', active: 45 } as SkillState, 0, 0.1);
  effects.death(80, 310, 20, true, atlas.hulk0, 1, 0, AMBER);
  effects.airburst(140, 260, 14, 1);
  effects.impact(120, 890, 1);
  effects.splash(90, 270, 112, AMBER);
  effects.draw(0.05);
  const sizes = seen(atlas.ring).map(c => c[3]);
  expect(sizes).toHaveLength(5);
  fx.sprite.mockClear();
  effects.draw(0.05);
  expect(seen(atlas.ring).map(c => c[3])).toEqual(sizes);
  expect(wash).not.toHaveBeenCalled();
  expect(fx.line).not.toHaveBeenCalled();
  expect(ground.sprite).not.toHaveBeenCalled();
  expect(trails.sprite.mock.calls.map(c => c[0])).toEqual([atlas.glow]);
});

test('4× shares spark room across bursts and jets until they fade, without losing impact rims', () => {
  const { effects, fx, seen } = setup();
  effects.burst(10, 100, 110, 300, 1, 5, AMBER);
  effects.jet(10, 100, 70, 300, 1, 5, AMBER, 0, 0);
  effects.draw(0.01);
  expect(fx.line).toHaveBeenCalledTimes(96);
  expect(fx.line.mock.calls.at(-1)![4]).toBe(100);
  fx.line.mockClear();
  effects.beginFrame(4);
  effects.splash(10, 100, 80, AMBER);
  effects.draw(2);
  expect(fx.line).toHaveBeenCalledTimes(96);
  expect(seen(atlas.ring)).toHaveLength(1);
  fx.line.mockClear();
  effects.beginFrame(4);
  effects.burst(10, 100, 3, 300, 1, 5, AMBER);
  effects.draw(0.01);
  expect(fx.line).toHaveBeenCalledTimes(3);
});

test('4× never lays one fireball of the big missile over the last, and calm players get the plain ring', () => {
  // A proxy picture has no width, and the fireball is sized by its own.
  const sized = new Proxy({}, { get: (_, key) => key === 'blaze' ? blaze : key }) as Atlas, blaze = { w: 176, h: 176 } as Pic;
  for (const calm of [false, true]) {
    const fx = paint(), effects = new Effects(sized, fx, paint(), paint());
    effects.beginFrame(4, 0, calm, true);
    const fire = () => { fx.sprite.mockClear(); effects.draw(0.01); return fx.sprite.mock.calls.filter(c => c[0] === blaze).length; };
    effects.warhead(100, 300, 90, AMBER, AMBER, 5);
    const one = fire();
    expect(one > 0).toBe(!calm);
    effects.warhead(140, 300, 90, AMBER, AMBER, 5);
    expect(fire()).toBe(one);
  }
});
