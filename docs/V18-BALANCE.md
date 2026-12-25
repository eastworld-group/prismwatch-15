# Revision 18 · Rusty's wardrobe and 4× balance

## How to customize Rusty

Open Rusty → Items → Appearance. Choose a slot, try an owned design and tap Apply skin. Pick Equipped for a single slot or Restore all to return to the equipment's own colours. The real item still supplies the stats, level, active tier limit and set bonus. Selling or merging away the last copy of a skin clears it. Removing the equipped piece also clears that slot's override.

| Equipped appearance | Isla armour and Cosmo helmet |
|---|---|
| ![Swarm with Juno armour and Hive helmet](v18/equipped.png) | ![Same Swarm with two cosmetic overrides](v18/appearance.png) |

The same test save held Power at 3,454 through preview, application and restoration. Both 320 × 568 and 390 × 844 touch layouts were exercised. The helmet glints and core pulses follow Rusty's pose and respect reduced motion.

## What changes when a weapon evolves

The S tracers, SS family move and [21 SSS finishers](V17-BALANCE.md) continue. Each Legendary build now reaches new targets beyond the first tracer hits. The primary gun pierces the column, the alternate bounces to nearby enemies and the combined gun strikes the toughest unmarked enemy from above. Mythic retains that move and its returning tracers.

Every third completed Mythic finisher adds a Starburst. The gun hits first. Additional attacks share the same five-target budget and cannot strike a machine twice on that beat.

| Family | Starburst effect |
|---|---|
| Rook | Blasts on both flanks |
| Juno | Two beams from opposite upper corners |
| Nix | Full row and column cut |
| Hive | Two vertical lightning strikes |
| Isla | Freezes susceptible survivors hit by the finisher |
| Bram | Reinforces the barrier |
| Cosmo | Pulls nearby machines inward |

## Campaign trials

21 weapons per stage. Tests used automatic aim and the lazy draft bot at 4×, with three previous qualifying losses, zero boss scars and no manual boss taps. The numbers count clears, out of 21. Reaching the boss counts runs that survived at least 14 waves.

| Tier | Stage | Boss reached before → after | Clears before → after |
|---|---:|---:|---:|
| SS | 20 | 21 → 21 | 9 → 12 |
| SS | 21 | 8 → 11 | 3 → 5 |
| SS | 22 | 18 → 20 | 5 → 13 |
| SS | 24 | 7 → 12 | 2 → 6 |
| SSS | 29 | 15 → 16 | 14 → 15 |
| SSS | 31 | 20 → 20 | 17 → 19 |
| SSS | 33 | 21 → 20 | 17 → 16 |
| SSS | 34 | 19 → 19 | 15 → 15 |

SS changed from 19/84 to 36/84 clears. SSS changed from 63/84 to 65/84. Stage 21 remains the toughest test. Stage 33 dropped by one clear. Before another broad buff, check real players' builds, retry counts and active boss counters.

Each version used one matched seed per stage. SS stages were ordered 21, 24, 22, 20 and SSS stages 29, 33, 31, 34. Seed = 177 × stage + 301 + 1447 × zero-based index in that tier. Pack, armour, core, helmet and glove used Isla/Rook/Rook/Juno/Juno at even indices and Hive/Isla/Bram/Isla/Cosmo at odd indices. SS gear was tier 5 at level 44, SSS gear tier 6 at level 56. Gun levels were 50 and 60. Four wall guns were level 20. Set-specific effects were filtered using the repository's independentOfSet helper.

The 378 campaign simulations include the two sets of 168 matched results and 42 additional tuning runs on stages 21 and 24. Initial SS changes improved boss access there, but only 2 and 4 guns cleared. The final campaign bosses now have 20% and 15% less health on those two stages. This adjustment excludes Ascension, mini-bosses and existing replays. Counts describe these controlled tests and cannot predict human win rates.

## Endless trials

| Starting progress and build | Seed | Previous defeat wave | New defeat wave |
|---|---:|---:|---:|
| Stage 15 · S Juno | 71 | 92 | 94 |
| Stage 15 · S Juno | 325 | 81 | 83 |
| Stage 30 · SSS Hive | 71 | 67 | 97 |
| Stage 30 · SSS Hive | 325 | 66 | 98 |

Endless now uses a separate starting curve for enemy and boss health. In a further Stage 45 stress test with a Mythic Juno combined gun, Legendary gear and seed 71, the first tuning pass lasted until wave 140. The first boss wave lasted only 91 simulation ticks. After strengthening high-level entry and early bosses, it lasted 1,532 ticks and the run ended on wave 116. That is one late build. Test more builds before setting goals beyond wave 100.

Starting at wave 60, each boss clear pays five normal waves of base coins. The four-wave bonus repeats on later runs. Gear drops remain capped at 60 clears. Chests remain one-time rewards. On bounty waves, spare cards offer double their usual tactical bonus once per choice. Completed decks now shuffle their remaining options deterministically.

## Mobile release checks

Interrupted fights pause and save. Late taps while paused are ignored. Background audio is suspended. Offline updates wait until fingers are lifted and the menu is idle. Boss warnings communicate the temporary 1× window and still use three taps. New combat paths opt in on fresh runs. Resumed runs receive the improved coin formula too.

Cloud Chromium and simulation tests cannot measure phone battery drain, thermal throttling or iOS audio recovery. Test on physical iOS and Android devices before store packaging, including calls during a boss warning, low storage, offline relaunch and restoring a real save after an update.

![Mythic Juno and five cosmetic pieces during Stage 46 at 4×](v18/mythic.png)
