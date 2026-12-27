# Revision 24 · Pick a build, finish a build

## Rules
- **One pick is one dot.** A card that counts ×2 or ×3 keeps its power but fills one dot of its family (`SimState.steps`, `familySteps`). Runs without `revision24` keep the older rule.
- After wave 1 the player picks a build. That is dot 1 of 6. One hand in three has a trade in the third place. A build marked "Try next" is always offered (`RunConfig.wish`).
- The leading family is in every hand while it has cards left. Cards that were stacked can come back.
- Six dots finish the build and change every shot (`src/data/families.ts`). Seven builds are collected on the run report and under Rewards, Goals. Each pays once when first finished and once for the first win (`src/data/builds.ts`). The log lives in `save.counts`, so `SAVE_VERSION` is unchanged.
- `REPLAY_VERSION` is 11: a paused battle from before ends. Items and progress stay.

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

Four simulated campaigns took 102 to 134 runs (before: 92 to 159), measured before the last small changes. Not tested: real phones, real players, Endless and Ascension balance.
