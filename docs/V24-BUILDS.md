# Revision 24 · Pick a build, finish a build

## Rules
- **One pick is one dot.** A card that counts ×2 or ×3 keeps its power but fills one dot of its family (`SimState.steps`, `familySteps`). Runs without `revision24` keep the older rule.
- After wave 1 the player picks a build. That is dot 1 of 6. One hand in three has a trade in the third place. A build marked "Try next" is always offered (`RunConfig.wish`).
- The leading family is in every hand while it has cards left. Cards that were stacked can come back.
- Six dots finish the build and change every shot (`src/data/families.ts`). Seven builds are collected on the run report and under Rewards, Missions. Each pays once when first finished and once for the first win (`src/data/builds.ts`). The log lives in `save.counts`, so `SAVE_VERSION` is unchanged.
- `REPLAY_VERSION` is 11: a paused battle from before ends. Items and progress stay.

## Story
Ten chapter cards (`src/data/story.ts`, `src/ui/menu/story.ts`) and an ending film with credits (`src/ui/menu/ending.ts`): Old Noon falls, Rusty goes home through all ten worlds, the wire ticks once, and all 50 bosses take a bow. A chapter shows once, before its first battle, and can be read again on the stage map. The ending comes after the first win on stage 50, before the report. What was seen lives in `save.seen`. The campaign ends at stage 50. Ascension and Endless follow it.

### Opening and chat boxes
The game opens once with six short pictures and its name (`src/ui/menu/intro.ts`, `INTRO`). A new player goes from there into the first battle. Chapters are told in boxes that pop up as in the 16-bit games (`src/ui/menu/story.ts`, `chat.ts`): letters one by one, a name, a blinking arrow. The storyteller, the wire, the seven helpers and three bosses talk. Rusty only shows "..." or "!". It runs by itself, a tap fills the box or goes on. Every line lives in `src/data/story.ts`, at most 72 letters.

A chapter also ends (`CHAPTER_ENDS`). After the first win over its last boss he says his last words and falls, the others talk, and a map of all ten worlds shows Rusty climbing the wire to the next one. It comes once, before the report (`story-done-N` in `save.seen`), and can be read again on the stage map after the opening. Chapter 10 has the ending film instead.

## Fixes
- iPhone: "undefined is not a function" in `src/audio/synth.ts` stopped a battle. Notes are read by index now, and a sound that fails is skipped. The original fault was not reproduced.
- Android: the height no longer follows the address bar (`src/steady.ts`). Vibration is off once and "Steady picture" on. Both are in Settings.
- Short cut, Vacuum shell and Fortress lost runs in paired fights. All three were changed.

## Measured, ×4, auto aim, mostly stages 2 to 6
| Way of playing | Wins |
|---|---:|
| Sensible picks | 59% |
| Chasing one build | 52 to 67% |
| Ignoring families | 49% |
| Random picks | 20% |

Ten complete simulated campaigns reached the ending in 103 to 172 runs, 133 on average, with 3.7 hours of fighting at ×4. With cards and menus that is about 7 hours. Stages 11 to 20 took 47 runs before `middleWave` and `middleBoss` in `tuning.ts`, and 26 after.

## Launch
Home shows the name. The page has a description and a share picture (`public/share.jpg`), and search engines may list it now.

Checks: 3,007 unit tests, the speed test, types and lint passed. The browser suite fails the same outdated tests as the version before. The new story tests pass. A save from the live version loads, and a paused battle ends with a message.

Not tested: real phones, real players, Endless and Ascension balance.
