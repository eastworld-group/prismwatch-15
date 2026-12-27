import { expect, it } from 'vitest';
import { CHAPTERS, ENDING, STAGES, STORY, storyId, storyOf } from '.';

it('has one short card for each chapter, at the stage that opens it, and ends with the last boss', () => {
  expect(STORY.map(c => c.stage)).toEqual(CHAPTERS.map(c => c.first));
  expect(STORY.map(c => c.title)).toEqual(CHAPTERS.map(c => c.name));
  for (const { lines } of [...STORY, ...ENDING]) for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(64);
  for (const { id } of STAGES) expect(CHAPTERS[storyOf(id)]).toSatisfy((c: (typeof CHAPTERS)[number]) => id >= c.first && id <= c.last);
  expect(new Set(STORY.map((_, i) => storyId(i))).size).toBe(STORY.length);
  expect(ENDING[0]!.stage).toBe(STAGES.at(-1)!.id);
});
