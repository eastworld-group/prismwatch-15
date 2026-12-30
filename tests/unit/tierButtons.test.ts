import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync('src/ui/menu/items.css', 'utf8'), page = readFileSync('src/ui/page.css', 'utf8');

it('gives every tier a line of its own, as high as a finger and with room for its long name', () => {
  const rule = /\.pm-ui \.pm-tier \{([^}]*)\}/.exec(css)![1]!;
  expect(rule).toMatch(/min-height: 44px/);
  // "Legendary" needs about 5.4em in the heading font.
  expect(Number(/grid-template-columns: ([\d.]+)em/.exec(rule)![1])).toBeGreaterThan(5.4);
  expect(css).toMatch(/\.pm-tier-list \{ display: grid; gap: \d+px; \}/);
});

it('lets a swipe that starts on a picture in a menu scroll', () => {
  const rules = [...page.matchAll(/([^{}]+)\{([^}]*touch-action: none[^}]*)\}/g)].map((m) => m[1]!.split('*/').at(-1)!.trim());
  expect(rules).toEqual(['#stage', '#stage > canvas']);
});
