import { expect, it } from 'vitest';
import { flagRetry, retryStart, takeRetry } from './retry';

it('marks the next matching campaign attempt only and can be dismissed', () => {
  const run = { stage: 6, endless: false, ascension: 0 };
  flagRetry(6, 'ice');
  expect(takeRetry({ ...run, endless: true })).toBeNull();
  expect(takeRetry({ ...run, stage: 7 })).toBeNull();
  expect(takeRetry(run)).toBe('ice');
  expect(takeRetry(run)).toBeNull();
  flagRetry(6, 'ice');
  flagRetry(6, null);
  expect(takeRetry(run)).toBeNull();
});

it('swaps only unlocked starters once without changing the save, another mode or the opening', () => {
  const run = { stage: 21, endless: false, ascension: 0, seed: 21, robot: 'rook', gunTier: 6, loadout: [], turrets: [], effects: [], start: ['burn-rounds', 'power-burn'] } as const;
  flagRetry(21, 'ice');
  expect(retryStart(run).start).toEqual(['ice-rounds', 'power-freeze']);
  expect(retryStart({ ...run, start: ['burn-rounds'] }).start).toEqual(['ice-rounds']);
  expect(retryStart({ ...run, start: ['rank-popgun'] }).start).toEqual(['rank-popgun']);
  expect(retryStart({ ...run, endless: true }).start).toEqual(run.start);
  expect(retryStart({ ...run, ascension: 1 }).start).toEqual(run.start);
  expect(retryStart({ ...run, stage: 20 }).start).toEqual(run.start);
  expect(takeRetry(run)).toBe('ice');
  expect(retryStart(run).start).toEqual(['burn-rounds', 'power-burn']);
});

it('a voluntary opening offer leaves starter cards and the saved preference alone', () => {
  const config = { stage: 5, plans: true, endless: false, ascension: 0, seed: 32, robot: 'rook', gunTier: 1, loadout: [], turrets: [], effects: [], start: ['burn-rounds'], wish: 'ice' } as const;
  flagRetry(5, 'blast', true);
  expect(retryStart({ ...config, endless: true }).wish).toBe('ice');
  expect(retryStart({ ...config, stage: 4 }).wish).toBe('ice');
  expect(retryStart(config)).toEqual({ ...config, wish: 'blast' });
  expect(takeRetry(config)).toBe('blast');
  expect(retryStart(config)).toBe(config);
});
