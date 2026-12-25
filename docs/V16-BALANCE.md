# Weapon balance at 4×

## What changed

Players can preview each tier before merging. The pattern follows the weapon’s active tier, so a sleeping gun cannot bypass the early campaign. Damage values were adjusted separately for the two standard builds and their crafted combination in each family. Their standard shots and unique Legendary abilities still apply.

| Active tier | What to watch for |
| --- | --- |
| S | Gold tracers find up to one, two or three different targets depending on the build. |
| SS | A repeatable family attack appears between tracers. See the [seven patterns](GDD.md#weapon-patterns-from-s-to-mythic). |
| SSS | A second attack follows 0.2 seconds later at normal 4× playback. A successful hands-on counter reloads the pattern. |
| Legendary | Each weapon has its own power. The combined builds keep powers from both parents. |
| Mythic | A piercing return follows the original tracer paths a quarter second later at 4×. One enemy cannot take multiple return hits in the same volley. |

## What the test measured

We ran the 21 builds at five working tiers with three matched encounters per tier. Each column compares the earlier SS/SSS draft (394a9b1) with this revision on identical encounters. The 315 runs per build of the game include 15 different stages. These are tuning fixtures. They use the same seeds for tuning and verification, so they cannot predict a player's win rate. The different stage and gear samples also prevent comparing adjacent columns as if they measured the same fight.

A win scores 100. A loss gets up to 50 points for the 14 waves before the final boss and up to 50 for boss health removed. Each cell below shows the mean before → after. Spread is the population standard deviation of 21 weapon means in points. The seven crafted builds intentionally have an advantage.

| Tier | Stages | Cleared out of 63 | Spread |
| --- | --- | --- | --- |
| S | 13, 16, 15 | 8 → 12 | 15.8 → 12.7 |
| SS | 21, 24, 22 | 10 → 14 | 24.9 → 16.6 |
| SSS | 29, 33, 31 | 42 → 43 | 10.7 → 9.7 |
| Legendary | 40, 43, 42 | 17 → 18 | 22.4 → 18.2 |
| Mythic | 46, 49, 47 | 20 → 25 | 21.7 → 14.5 |

## Weapon results

| Family | Weapon | S | SS | SSS | Legendary | Mythic |
| --- | --- | --- | --- | --- | --- | --- |
| Rook | Siege Rocket | 63.0 → 71.1 | 21.4 → 59.5 | 96.9 → 96.6 | 32.0 → 49.6 | 45.9 → 76.5 |
| Rook | Boulder Thrower | 70.2 → 65.7 | 34.2 → 60.5 | 90.5 → 75.8 | 48.2 → 52.4 | 46.3 → 63.6 |
| Rook | Volcano | 58.7 → 87.8 | 34.5 → 63.4 | 77.4 → 81.0 | 54.8 → 58.3 | 49.5 → 60.7 |
| Juno | Lance Laser | 60.9 → 67.4 | 66.8 → 55.1 | 100.0 → 90.3 | 35.7 → 38.1 | 88.4 → 78.8 |
| Juno | Flame Jet | 71.0 → 67.7 | 45.6 → 46.9 | 100.0 → 100.0 | 70.8 → 70.7 | 89.8 → 84.5 |
| Juno | Comet | 100.0 → 100.0 | 80.5 → 74.2 | 100.0 → 99.8 | 61.7 → 87.7 | 100.0 → 100.0 |
| Nix | Blade Thrower | 86.2 → 72.1 | 96.8 → 52.4 | 100.0 → 100.0 | 100.0 → 98.9 | 100.0 → 100.0 |
| Nix | Gravity Staff | 75.6 → 81.1 | 87.7 → 89.6 | 100.0 → 81.0 | 86.7 → 89.1 | 92.6 → 91.6 |
| Nix | Doomcaller | 95.6 → 92.9 | 100.0 → 98.2 | 100.0 → 100.0 | 100.0 → 98.0 | 100.0 → 100.0 |
| Hive | Swarm Launcher | 45.0 → 51.1 | 27.4 → 44.4 | 67.8 → 77.0 | 39.4 → 56.3 | 46.3 → 63.3 |
| Hive | Lightning Coil | 42.1 → 54.3 | 26.2 → 44.3 | 72.5 → 80.1 | 32.1 → 53.6 | 39.2 → 57.1 |
| Hive | Stormcaller | 90.1 → 90.3 | 54.8 → 61.9 | 80.9 → 97.0 | 51.2 → 59.5 | 63.1 → 74.7 |
| Isla | Prism Splitter | 66.1 → 68.7 | 34.5 → 59.5 | 87.4 → 79.4 | 53.6 → 51.6 | 53.6 → 63.1 |
| Isla | Frost Lamp | 42.3 → 60.6 | 33.3 → 42.3 | 75.9 → 100.0 | 42.7 → 58.3 | 47.4 → 56.5 |
| Isla | Aurora | 73.8 → 74.6 | 64.4 → 61.9 | 82.1 → 100.0 | 28.6 → 59.5 | 61.9 → 74.9 |
| Bram | Great Saw | 74.6 → 73.5 | 54.6 → 55.3 | 94.7 → 98.3 | 83.3 → 85.9 | 95.2 → 94.3 |
| Bram | Wall Hammer | 70.7 → 69.8 | 59.5 → 60.1 | 91.6 → 79.5 | 81.0 → 80.6 | 83.9 → 75.9 |
| Bram | Stronghold | 89.2 → 82.6 | 96.9 → 95.4 | 100.0 → 100.0 | 84.0 → 83.7 | 99.8 → 100.0 |
| Cosmo | Ray Gun | 67.4 → 64.5 | 49.6 → 43.9 | 77.1 → 78.0 | 51.2 → 52.4 | 84.3 → 68.4 |
| Cosmo | Sonic Horn | 66.2 → 55.5 | 47.1 → 44.6 | 98.1 → 96.2 | 42.5 → 86.9 | 62.4 → 74.0 |
| Cosmo | Big Bang | 81.0 → 82.6 | 86.8 → 82.1 | 100.0 → 100.0 | 81.0 → 91.7 | 83.0 → 82.1 |

## What still needs playtesting

- Doomcaller and several other combined weapons approach the ceiling on these seeds. Check more boss-heavy stages before raising their damage. Compare the cost of making a pair with how long players keep the finished weapon.
- Legendary Lance Laser and SS Lightning Coil still struggle with these encounters. Check their targeting and time spent firing against several more layouts before another global damage increase.
- Ask returning SSS players to try a wave with the same weapon at SS and SSS without opening its stats. Record whether they recognize the follow-up and deliberately reload it during a boss counter. A bot cannot answer that question.
- Finish any paused run before updating. The simulation replay version changed. Inventory and campaign progress use a separate save.

## Repeat the comparison

Use `runConfig(withGun(save, gun, tier), { stage, seed: stage * 177 + 77, endless: false })`, filter the effects with `independentOfSet`, and run `simulate(createSim, 'lazy', config, 4)`. The bot uses automatic aim and planned card picks. The fixtures exclude six-piece and Odd Socks effects. Start with a new save, set the run count to four times the stage number, mark earlier stages won, and set the stage loss count to 3, 5 or 1 in table order.

Across the five tiers, gear tiers are 4, 5, 6, 7 and 7. Slot levels are 30, 44, 56, 60 and 60. Raise the weapon slot six levels above those, capped at 60. In pack, armour, core, helmet and glove order use Isla, Rook, Rook, Juno, Juno for encounters one and three. For encounter two use Hive, Isla, Bram, Isla, Cosmo. Equip one copy of each. Set missile rack, spark pole, cold lamp and repair crane to level 20 in that order. Use the existing score function in `tools/bots/evenMeasure.ts`.
