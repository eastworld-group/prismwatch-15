import type { StageId } from '../contracts/ids';

/** One picture with two short lines. `stage` decides the place behind him. */
export interface StoryCard { readonly stage: StageId; readonly title: string; readonly lines: readonly [string, string]; /** Rusty is not in the picture. */ readonly alone?: true; /** No spark on the wire, or a single one. */ readonly wire?: 'quiet' | 'once' }

/** One for each chapter, in order. The First Machine sent a last order up the wire, and Rusty follows it to its end. */
export const STORY: readonly StoryCard[] = [
  { stage: 1, title: 'The Slums', lines: ['Machines fall on the Last City. Everyone runs.', 'Rusty picks up a popgun.'] },
  { stage: 6, title: 'The Town', lines: ['Every wreck has the same wire inside.', 'It is still ticking.'] },
  { stage: 11, title: 'The High City', lines: ['The rich said the war was far away.', 'The wire runs right under their floor.'] },
  { stage: 16, title: 'Above the City', lines: ['The wire goes up.', 'So does Rusty.'] },
  { stage: 21, title: 'The Clouds', lines: ['There is no ground here any more.', 'Down at home, they leave a lamp on for him.'] },
  { stage: 26, title: 'Orbit', lines: ['So this is where they are made.', 'The First Machine is waiting. It has already called for help.'] },
  { stage: 31, title: 'The Moon', lines: ['Somebody answered the call.', 'They came by train.'] },
  { stage: 36, title: 'Deep Space', lines: ['These machines have names, and songs.', 'They are running from something too.'] },
  { stage: 41, title: 'The Planets', lines: ['It is a clock. Old Noon.', 'When it strikes twelve, everything stops.'] },
  { stage: 46, title: 'The Black Hole', lines: ['One minute left.', 'Rusty winds up and takes aim.'] },
];

/** After Old Noon falls for the first time. */
export const ENDING: readonly StoryCard[] = [
  { stage: 50, title: '11:59', lines: ['Old Noon stops, one minute early.', 'For the first time, the wire is quiet.'], wire: 'quiet' },
  { stage: 1, title: 'Home', lines: ['Rusty walks all the way back.', 'The lamp is still on.'], wire: 'quiet' },
  { stage: 1, title: 'Tick', lines: ['Late that night, the wire ticks. Just once.', 'Rusty smiles under his mask.'], alone: true, wire: 'once' },
];

export const storyId = (chapter: number) => `story-${chapter + 1}`;
export const ENDING_ID = 'story-end';
/** The chapter a stage lies in, counted from 0. */
export const storyOf = (stage: number) => Math.min(STORY.length - 1, Math.floor((stage - 1) / 5));
