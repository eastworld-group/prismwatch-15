import { expect, it } from 'vitest';
import { waveRecord } from './logic';

it('lights the record only after a whole wave beyond the best has ended', () => {
  expect(waveRecord(0, 1)).toBeNull();
  expect(waveRecord(15, 2)).toBeNull();
  expect(waveRecord(7, 8)).toMatchObject({ target: 8, held: 7, improved: false });
  expect(waveRecord(7, 9)).toMatchObject({ held: 8, improved: true });
  expect(waveRecord(14, 15)?.improved).toBe(false);
});
