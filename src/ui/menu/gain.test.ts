import { expect, it } from 'vitest';
import type { MetaAction } from '../../contracts';
import { createMeta } from '../../meta';
import { newSave, toText } from '../../meta/save';
import { gainLines } from './gain';

function change(action: MetaAction) {
  const meta = createMeta({ getItem: () => null, setItem() {} });
  expect(meta.importText(toText({ ...newSave(), runs: 5, coins: 500, stagesWon: [1, 2, 3], bag: { 'hive-0:2': 1, 'hive-core:2': 1, 'hive-helmet:2': 1, 'rook-core:1': 1 },
    worn: { ...newSave().worn, gun: 'hive-0:2', core: 'hive-core:2', helmet: 'hive-helmet:2' } }))).toBe(true);
  const was = meta.info;
  expect(meta.act(action)).toBe(true);
  return { lines: gainLines(was, meta.info), delta: meta.info.power - was.power };
}

it('names the stat and the set bonus that taking something off costs', () => {
  const { lines, delta } = change({ kind: 'wear', slot: 'core', item: null });
  expect(delta).toBeLessThan(0);
  expect(lines[0]!.text).toMatch(/ \+\d+%? → \+0%?$/);
  expect(lines.some(l => l.text === 'Lose Swarm ×2')).toBe(true);
  expect(lines.every(l => l.way === 'down')).toBe(true);
});
it('names every stat that a big upgrade raises', () => {
  const { lines, delta } = change({ kind: 'level-all' });
  expect(delta).toBeGreaterThan(0);
  expect(lines).toHaveLength(6);
  expect(lines.every(l => l.way === 'up')).toBe(true);
});
