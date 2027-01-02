import { expect, it } from 'vitest';
import { FAMILY_IDS } from '../../contracts/content';
import { drawEvolution, evolution } from './evolution';
import type { Atlas } from './atlas';
import type { Painter } from './paint';

const steps = { fire: 2, ice: 0, shock: 0, blast: 0, force: 0, swarm: 0, city: 0 };
it('honours a chosen build on ties and upgrades on the third and sixth dots', () => {
  const state = { steps, plan: 'fire' as const, cards: [] };
  expect(evolution(state)).toBeNull();
  expect(evolution({ ...state, steps: { ...steps, ice: 3, fire: 3 } })).toEqual({ family: 'fire', full: false });
  expect(evolution({ ...state, steps: { ...steps, ice: 6, fire: 5 } })).toEqual({ family: 'ice', full: true });
});

it.each(FAMILY_IDS)('keeps the %s effect still in reduced motion and respects zero effects', family => {
  const atlas = new Proxy({} as Atlas, { get: () => ({ w: 32, h: 32 }) });
  function draw(time: number, strength: number) {
    const out: unknown[][] = [];
    const add = (...args: unknown[]) => out.push(args);
    const fx: Painter = { sprite: add, line: add, quad: add };
    drawEvolution(fx, atlas, { family, full: true }, 130, 330, .5, time, true, strength);
    return out;
  }
  expect(draw(0, 1)).toHaveLength(8);
  expect(draw(0, 1)).toEqual(draw(5, 1));
  expect(draw(0, 0)).toEqual([]);
});
