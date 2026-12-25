import { expect, it } from 'vitest';
import { flagRetry, takeRetry } from './retry';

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
