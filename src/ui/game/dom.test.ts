import { expect, it } from 'vitest';
import { stripBelow } from './dom';

it('counts the strip iOS leaves under a Home Screen page only when it is the status bar', () => {
  expect(stripBelow(true, 62, 956, 894)).toBe(62);
  // A full page, a browser tab, and a page that starts under the status bar.
  expect(stripBelow(true, 62, 956, 956)).toBe(0);
  expect(stripBelow(false, 62, 956, 760)).toBe(0);
  expect(stripBelow(true, 0, 956, 894)).toBe(0);
  // The keyboard is not that strip.
  expect(stripBelow(true, 62, 956, 560)).toBe(0);
});
