# Revision 25 · The strict pass (handover)

**State: work in progress on the branch `v25-pass`. Do not publish it yet.** The live game is commit `6e078e8`. The new crowds and weapon strengths make the campaign harder than it is live, and the stage curve is not corrected (task 1).

The owner and his friends always play at ×4 with auto aim, on iPhone and Android. They want survivor-style builds that are easy to understand. Nothing may shake: a friend got vertigo. The owner approves every publish.

## The audit, measured
Simulated players at ×4 with auto aim, on saves of eight complete campaigns. "Follows a build" means: picks one of the offered builds after wave 1 and takes its cards when they come.

| What | Result | Verdict |
|---|---|---|
| Builds | Every run that reached wave 12 finished its build, on average at wave 8.5. That leaves about 70 of 113 seconds at full power. Seven in ten reach a second family power | Pass |
| Weapons, before | With the same gear, from 0 to 7% wins (Great Saw, Wall Hammer, Sonic Horn at tier S and SS) to 57 to 71% | Fail |
| Weapons, after | Spread of the score within a tier 0.13 to 0.17 before, 0.05 to 0.07 after from tier A up, on battles not used for tuning. Tier C is still 0.10. Sonic Horn is the weakest: 21% on average | Nearly |
| Live stage curve | First visits won: chapters 7 to 10 between 79 and 100%, stage 19 42% | Fail |
| Stage curve on this branch | See the table below. Campaigns take 107 to 276 runs, 157 on average, against 107 live. Longest losing streak 24 | Fail |
| Ascension 1 to 4 | Four players won all but three of about 145 fights | Fail, far too easy |
| Endless | Every run went to wave 160 to 186, which is 13 to 15 minutes at ×4, even with a save from stage 6 | Fail, too long |
| Learning | The build choice came only in the fourth run | Fixed |

### First visits won on this branch, following a build
16 battles a stage, so one stage can be off by 12 points. Chapters are firmer.

| Chapter | Stages | Chapter average |
|---|---|---:|
| 1 | 0, 62, 18, 50, 43 | 35% (stage 1 is played without a weapon) |
| 2 | 25, 50, 43, 68, 25 | 42% |
| 3 | 93, 62, 62, 81, 87 | 77% |
| 4 | 56, 87, 75, 75, 37 | 66% |
| 5 | 87, 87, 93, 100, 56 | 85% |
| 6 | 43, 68, 62, 75, 62 | 62% |
| 7 | 43, 100, 87, 87, 37 | 71% |
| 8 | 81, 68, 93, 81, 56 | 76% |
| 9 | 37, 18, 66, 66, 13 | 40% |
| 10 | 73, 40, 33, 60, 26 | 46% |

## Done on this branch
**Battle** · A growing crowd (`TUNING.crowd`, flag `revision25`): light machines on top of every wave, 40% more bodies in wave 1 and 118% more in wave 14, with 35% of the usual health and no energy, so cards come as before. Not in Endless. Kill count under the battle header and on the run report. Damage from a million on ends in "m". Kill missions ask for more. `TUNING.grade` scales crowds and the last boss of single stages.

**Weapons** · `EVEN` measured again for 21 weapons and nine tiers, at ×4 with auto aim and the new crowds.

**Gear** · Power sign after every change (`src/ui/menu/gain.ts`). Max on every place and wall gun (`most`), Max all (`level-all`), which asks first.

**Learning** · Builds from the second run on (`PLANS_FROM` 1). A hand that counts more than once says so. Missions come before builds under Rewards. "+9 Power" no longer lies over the title, and the disabled weapon button can be read.

## To do, in this order
1. **Stage curve.** Start with the `grade` below, then repeat `tools/bots/stageCurve.ts` until each chapter is close to its goal: 70% for chapter 1 without stage 1, 65% for chapters 2 to 4, 62% for 5 and 6, 60% for 7 and 8, 55% for 9 and 10, and about 42% for stage 50. Done when no simulated campaign loses more than 10 times in a row and the average is 100 to 135 runs. The proposal is calculated, not tested:
   `{ 2: 0.94, 3: 0.7, 4: 0.87, 5: 0.84, 6: 0.77, 7: 0.9, 8: 0.87, 10: 0.77, 11: 1.28, 14: 1.11, 15: 1.18, 16: 0.94, 17: 1.18, 18: 1.06, 19: 1.06, 20: 0.84, 21: 1.21, 22: 1.21, 23: 1.3, 24: 1.42, 25: 0.96, 26: 0.89, 29: 1.08, 31: 0.9, 32: 1.42, 33: 1.22, 34: 1.22, 35: 0.87, 36: 1.15, 37: 1.05, 38: 1.32, 39: 1.15, 41: 0.9, 42: 0.78, 43: 1.09, 44: 1.52, 46: 1.74, 47: 1.44, 48: 1.38, 49: 1.61, 50: 1.62 }`
2. **Sonic Horn** (`cosmo-1`), and tier C of all weapons: measure `EVEN` again. `tools/bots/evenRun.ts` plays its lazy bot at ×1. Change that to ×4 first (`simulate(..., bot === 'human' ? 2 : 1)` in `evenMeasure.ts`).
3. **Ascension.** `middleWave`, `middleBoss` and `grade` do not apply there, but the crowd does. Make each level a step: about 60% wins on Ascension 1, then harder.
4. **Endless.** A run should end between waves 40 and 90 for most saves.
5. **Weak cards.** "Wide eye", "Focus" and "Remember" only help the aim. Check if they do anything with auto aim. If not, change them or stop offering them.
6. **Look at it.** The kill count and the Goals page look right at 390 px. Check 320, 360 and 412 px, the kills on the run report, and the frame rate with the larger crowds. Waves 4 to 6 of the first stages still look a little empty: raise `TUNING.crowd.from` there if the curve allows it.
7. All checks, then the browser tests. Ask the owner before publishing.

## Checks on this state
Types, lint, 3,013 unit tests and the speed test passed. Eight browser tests (story, trouble, tabs, history) passed in Chromium. The rest of the browser suite was **not** run: about 24 of its tests were already outdated before revision 24. WebKit and real phones were not used.

## Tools
- `npx tsx tools/bots/stageCurve.ts careers saves.json 1-8`, then `... curve saves.json 1-50 2`: the table above.
- One career takes about two minutes of one core.
