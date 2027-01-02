# Chapter 1 results

180 fresh simulated saves. Each starter has 60 players. Auto ran at ×4 with a set goal. The opening Popgun loss counts towards elapsed time only. Each first equipped attempt was repeated with random cards using the same seed, starter and inventory. The strategy called lazy in the raw data is the hands-free planner. Only resolved warnings count towards breaks. The active gun can change during a campaign.

| Stage | Planned | Rocket | Laser | Blade | Random | Planned breaks | Random breaks |
|---|---|---|---|---|---|---|---|
| 1 | 98.3% | 95.0% | 100.0% | 100.0% | 47.2% | 67.2% | 32.8% |
| 2 | 68.3% | 61.7% | 76.7% | 66.7% | 13.9% | 66.0% | 32.0% |
| 3 | 70.6% | 66.7% | 73.3% | 71.7% | 18.3% | 61.4% | 39.8% |
| 4 | 68.9% | 65.0% | 76.7% | 65.0% | 13.3% | 66.6% | 51.6% |
| 5 | 47.2% | 46.7% | 48.3% | 46.7% | 7.8% | 55.8% | 43.6% |

All 180 players cleared Chapter 1. Including the opening and retries, mean combat time was 9.0 minutes over 7.9 runs. Allowing seven seconds for each card, 35 seconds per run in menus and 1.65 seconds per boss notice gives an estimated 25.8 minutes. The menu time is an assumption. The longest equipped losing streak was 4.

Run `npx tsx tools/bots/firstPass.ts 180 600 5` to regenerate the sample. Columns follow this order.

```
profile,starter,attempt_index,stage,first_attempt,strategy,active_weapon,tier,goal_worn,won,waves,combat_sec,cards,city_hp_at_boss,warnings,breaks,seed,goal_owned
```

The Chapter 1 win rates are within the proposed overall ranges. The widest starter spread was 15 percentage points at stage 2. This is a tuning sample, so fresh human runs matter. The counter target of around seven in ten is still high for the final boss. Random builds can also stop more attacks than intended at stage 4. The modeled chapter is shorter than 30–45 minutes. Measure menu time on phones before changing the pace.

## Readiness

Keep this build private. No energy meter, play charge or paid speed was added. Neither live branch is a target for these changes.

| Independent baseline finding | Change in this build |
|---|---|
| Home could repeat the opening loss | Play checks for an unclaimed starter. |
| Truncated checkpoint hid a readable backup | Check the recovery copy after a failed checksum. Keep incompatible versions separate. |
| Replacement could erase a battle before loading | Wait for the view to prepare and let the new session save its first snapshot. |
| A stale writer could overwrite the latest slot | Check revisions and generation in both slots, then re-read before writing. Browser storage has no atomic multi-key write. |
| Debug controls and trial isolation | Restrict session controls to development and QA builds. Web trials require a single dedicated origin and prefix storage. |
| HTML fallback cached as a script | Check the response type and reject markup before worker activation. |
| Recovery message hid Settings | The message can be dismissed by touch or keyboard. |
| Intro had no focus target | Focus the active words and announce complete lines. |

Phone launch still needs sustained frame timing, heat, audio interruptions, offline upgrades and a playthrough on real iPhone and Android hardware. The independent review used an AI reviewer. No external studio certification was obtained.

## Equipment pacing

Six additional Auto campaigns ran through stage 18 with a chosen goal, two per starter. All six owned two distinct goal slots at entry to stage 4, four at stage 10 and six at stage 18. At stage 18 the bot actually wore four to six matching pieces because it can favour stronger equipment from a different family. This small sample tests the timing of unlocks. It does not estimate the average time it will take a human player.

The main flamethrower uses its normal cone for close enemies. When it has no nearby target, the simulator already permits fire against a boss outside that cone. Visible embers now bridge the remaining distance to the boss or its next intact target. They add no splash, extra hits or range against ordinary enemies.

Every Chapter 1 duel gets a real-time warning before its first attack. Later bosses keep their slower arrival and hazard card. Mini bosses arrive within a wave without interrupting play.
