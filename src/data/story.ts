import type { BossId, SetId, StageId } from '../contracts/ids';

/** Who has the word: the storyteller, a message on the telegraph wire, a helper or a boss. Rusty never talks. A small bubble over his head says enough. */
export type Speaker = 'teller' | 'wire' | 'rusty' | SetId | BossId;
export type Beat = readonly [who: Speaker, text: string];
/** One place and a few short boxes, one after the other. `stage` decides the place. */
export interface StoryCard { readonly stage: StageId; readonly title: string; readonly beats: readonly Beat[] }

/** The very first pictures of the game. `ms`: how long a scene stays by itself. */
export const INTRO = [
  { scene: 'wire', text: 'There is a wire above the Last City.', ms: 3400 },
  { scene: 'city', text: 'Nobody remembers who hung it there.', ms: 3300 },
  { scene: 'tick', text: 'One night, it began to tick.', ms: 3400 },
  { scene: 'sky', text: 'By morning, the sky was full of machines.', ms: 4000 },
  { scene: 'gone', text: 'Everyone ran.', ms: 2300 },
  { scene: 'one', text: 'Well. Almost everyone.', ms: 3400 },
] as const;

/** One for each chapter, in order. The First Machine sent a last order up the wire, and Rusty follows it to its end. */
export const STORY: readonly StoryCard[] = [
  { stage: 1, title: 'The Slums', beats: [
    ['teller', 'Rusty mends kettles. He has never mended a war.'],
    ['rook', 'That popgun. Does it even work?'],
    ['rusty', '...'],
    ['teller', 'Mostly.'] ] },
  { stage: 6, title: 'The Town', beats: [
    ['teller', 'Every machine he opens has the same wire inside. It is still ticking.'],
    ['hive', 'I know that sound. That is no fault, kid.'],
    ['hive', 'That is an order.'],
    ['rusty', '!'] ] },
  { stage: 11, title: 'The High City', beats: [
    ['teller', 'Up here they are still dancing. The war, they say, is far away.'],
    ['nix', 'Sweet. The wire runs right under the dance floor.'],
    ['wire', 'SEND MORE. STOP.'],
    ['rusty', '...'] ] },
  { stage: 16, title: 'Above the City', beats: [
    ['teller', 'The wire leaves the last roof, and keeps climbing.'],
    ['isla', 'I flew past the Sky Gate once. My ship never came back.'],
    ['rusty', '...'],
    ['teller', 'He ties his scarf a little tighter.'] ] },
  { stage: 21, title: 'The Clouds', beats: [
    ['teller', 'No ground now. Only white, and wind.'],
    ['juno', 'Look down. One light, still burning.'],
    ['rusty', '!'],
    ['teller', 'Somebody left a lamp on for him.'] ] },
  { stage: 26, title: 'Orbit', beats: [
    ['teller', 'So this is where they are made.'],
    ['bram', 'Good welding. I hate that it is good welding.'],
    ['first-machine', 'You are late, little tinker. I have already called.'],
    ['rusty', '!'] ] },
  { stage: 31, title: 'The Moon', beats: [
    ['teller', 'Somebody answered.'],
    ['rook', 'Is that a train?'],
    ['rusty', '...'],
    ['teller', 'It was a train.'] ] },
  { stage: 36, title: 'Deep Space', beats: [
    ['teller', 'These machines have names. They have songs.'],
    ['madame-encore', 'We are not invading, darling. We are running.'],
    ['cosmo', 'Running from what?'],
    ['rusty', '...'] ] },
  { stage: 41, title: 'The Planets', beats: [
    ['teller', 'You hear him before you see him. Tick. Tick. Tick.'],
    ['old-noon', 'When I strike twelve, every clock stops. Every song, too.'],
    ['hive', 'Kid. That is who the wire was for.'],
    ['rusty', '!'] ] },
  { stage: 46, title: 'The Black Hole', beats: [
    ['wire', 'ONE MINUTE LEFT. STOP.'],
    ['old-noon', 'You brought a popgun to the end of time?'],
    ['rook', 'Does it still work?'],
    ['rusty', '...'],
    ['teller', 'Mostly.'] ] },
];

/** How a chapter ends: its last boss, and what is said while he falls. He falls after his own last words, or at once if he has none. */
export interface ChapterEnd { readonly boss: BossId; readonly beats: readonly Beat[]; /** He gives up and stays where he is. */ readonly yields?: true }
/** One for each chapter but the last, which has a film of its own. */
export const CHAPTER_ENDS: readonly ChapterEnd[] = [
  { boss: 'hail-cabinet', beats: [
    ['teller', 'The Hail Cabinet rattles once, and goes quiet.'],
    ['rook', 'You beat it. With the popgun.'],
    ['rusty', '...'],
    ['teller', 'Inside it he finds a wire. It is still warm.'] ] },
  { boss: 'hollow-crown', beats: [
    ['hollow-crown', 'The order... came from above...'],
    ['hive', 'Above? There is only the High City above us, kid.'],
    ['rusty', '!'] ] },
  { boss: 'dead-channel', beats: [
    ['dead-channel', 'This... is... the last... broad--'],
    ['nix', 'Rude. It hung up on us.'],
    ['teller', 'The wire does not end here. It goes up.'] ] },
  { boss: 'iron-regent', beats: [
    ['iron-regent', 'Nobody climbs past me.'],
    ['isla', 'Somebody just did.'],
    ['teller', 'Rusty looks down. The city is very small.'] ] },
  { boss: 'white-engine', beats: [
    ['teller', 'The White Engine falls for a long time. Nobody hears it land.'],
    ['juno', 'Trains come from somewhere, Rusty.'],
    ['rusty', '...'] ] },
  { boss: 'first-machine', beats: [
    ['first-machine', 'Too late. They have... heard me.'],
    ['bram', 'Who is "they"?'],
    ['wire', 'WE ARE COMING. STOP.'],
    ['rusty', '!'] ] },
  { boss: 'miss-cutoff', beats: [
    ['miss-cutoff', 'Please hold the line, dear. Please... hold...'],
    ['hive', 'She only passed the calls on.'],
    ['teller', 'The call came from much further out.'] ] },
  { boss: 'roaring-forty', beats: [
    ['roaring-forty', 'You cannot stop it. We tried.'],
    ['cosmo', 'Stop what?'],
    ['teller', 'He looks into the dark, and his fire goes out.'] ] },
  { boss: 'the-visitors', yields: true, beats: [
    ['the-visitors', 'We vote to surrender. All in favour?'],
    ['rook', 'First clever thing I have heard out here.'],
    ['the-visitors', 'Then hurry, little one. It is almost noon.'],
    ['rusty', '!'] ] },
];
/** The box before which the boss falls: right after his last words. -1 for one who gave up. */
export const fallsAt = ({ boss, beats, yields }: ChapterEnd): number => {
  if (yields) return -1;
  const words = beats.map(([who], i) => who === boss ? i : -1).filter(i => i >= 0);
  return words.length ? words.at(-1)! + 1 : 0;
};

/** The film after Old Noon falls for the first time. The credits follow. `ms`: how long a scene stays by itself. */
export const ENDING = [
  { scene: 'noon', title: '11:59', lines: ['Old Noon stops, one minute early.', 'For the first time, the wire is quiet.'], ms: 7500 },
  { scene: 'journey', title: 'The long way home', lines: ['Past the planets. Past the moon.', 'All the way down.'], ms: 16_000 },
  { scene: 'home', title: 'Home', lines: ['The city is still here.', 'So is the lamp.'], ms: 7500 },
  { scene: 'tick', title: 'Tick', lines: ['Late that night, the wire ticks. Just once.', 'Rusty smiles under his mask.'], ms: 8000 },
] as const;

/** What rolls after the curtain call of the bosses. */
export const CREDITS = [
  ['A game by', 'Eastworld Group'],
  ['Starring', 'Rusty, and seven small helpers'],
  ['Built with', 'Phaser'],
  ['Pictures and sound', 'All original'],
  ['Tested at', '×4, always'],
] as const;

export const storyId = (chapter: number) => `story-${chapter + 1}`;
export const doneId = (chapter: number) => `story-done-${chapter + 1}`;
export const ENDING_ID = 'story-end';
export const INTRO_ID = 'story-intro';
/** The chapter a stage lies in, counted from 0. */
export const storyOf = (stage: number) => Math.min(STORY.length - 1, Math.floor((stage - 1) / 5));
