import { expect, it } from 'vitest';
import { SETS } from '../contracts';
import { BOSSES, CHAPTERS, ENDING, STAGES, STORY, storyId, storyOf } from '.';

it('has one short card for each chapter, at the stage that opens it, and ends with the last boss', () => {
  expect(STORY.map(c => c.stage)).toEqual(CHAPTERS.map(c => c.first));
  expect(STORY.map(c => c.title)).toEqual(CHAPTERS.map(c => c.name));
  for (const { lines } of ENDING) for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(64);
  for (const { beats } of STORY) for (const [who, text] of beats) {
    expect(text.length, text).toBeLessThanOrEqual(72);
    if (who !== 'teller' && who !== 'wire' && who !== 'rusty') expect([...SETS, ...BOSSES.map(b => b.id)]).toContain(who);
  }
  for (const { id } of STAGES) expect(CHAPTERS[storyOf(id)]).toSatisfy((c: (typeof CHAPTERS)[number]) => id >= c.first && id <= c.last);
  expect(new Set(STORY.map((_, i) => storyId(i))).size).toBe(STORY.length);
  expect(ENDING.at(-1)!.scene).toBe('tick');
});
