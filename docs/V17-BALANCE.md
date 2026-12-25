# Revision 17  ·  4× playtests

## Rusty with the same SS Swarm

| Take off all | Wear five better items |
|---|---|
| ![Plain Rusty holding Swarm](v17/plain.png) | ![Hive helmet, Rook pack and Juno armour on the same pose](v17/equipped.png) |

Test save at 390 × 844. The same action also worked at 320 × 568 with reduced motion. Power changed from 1,683 to 3,454. The gun stayed equipped. Rusty uses the original weapon pose, so the basic silhouette stays recognizable. Metal finishes use the active tier. The glove follows the hand as the pose changes.

## Campaign results

21 guns × five tiers × two seeds, repeated before and after. Each row uses a different encounter. Compare the two builds within each row. These are stress tests with a fixed inventory and automated choices. They cannot predict live player win rates.

| Active tier | Stage | Wins before → after, out of 42 | Mean progress, % | Spread across guns, points |
|---|---:|---:|---:|---:|
| S | 13 | 6 → 6 | 73.5 → 76.0 | 13.4 → 9.5 |
| SS | 21 | 3 → 4 | 61.8 → 67.0 | 19.8 → 18.9 |
| SSS | 29 | 30 → 35 | 87.6 → 95.0 | 18.3 → 11.5 |
| Legendary | 40 | 18 → 20 | 71.3 → 74.9 | 23.3 → 20.5 |
| Mythic | 46 | 22 → 25 | 79.4 → 86.3 | 23.1 → 19.1 |

Wins rose from 79 to 90 across 210 trials per version. Spread fell at every tier. The largest concern is the SS test on Stage 21. Check Prism, Swarm and Blade there with more seeds and different backpacks before raising enemy health. Watch for losses on Legendary Laser, Frost and Void and Mythic Boulder. The SSS test is near its ceiling. Check another encounter before buffing this tier further.

Progress uses the repository score. The first half comes from clearing 14 waves and the rest from boss HP removed. A win scores 100. Spread is the population standard deviation of the 21 two-seed means. The same seeds were used for tuning, so these results need independent playtests.

### Per-gun mean progress, rounded

| Gun and SSS finisher | S | SS | SSS | Legendary | Mythic |
|---|---:|---:|---:|---:|---:|
| rook-0 · Twin craters | 65 → 65 | 69 → 69 | 36 → 100 | 29 → 70 | 100 → 100 |
| rook-1 · Rockslide | 64 → 64 | 50 → 50 | 100 → 100 | 36 → 54 | 55 → 38 |
| rook-2 · Caldera | 92 → 92 | 58 → 94 | 71 → 100 | 55 → 62 | 41 → 73 |
| juno-0 · Backlight | 82 → 82 | 79 → 79 | 100 → 100 | 69 → 39 | 59 → 86 |
| juno-1 · Fire bloom | 70 → 70 | 74 → 74 | 100 → 100 | 71 → 96 | 100 → 100 |
| juno-2 · Solar cross | 86 → 86 | 84 → 84 | 100 → 100 | 100 → 100 | 100 → 100 |
| nix-0 · Guillotine | 81 → 81 | 46 → 46 | 96 → 96 | 100 → 100 | 100 → 100 |
| nix-1 · Undertow | 87 → 87 | 100 → 100 | 71 → 100 | 100 → 59 | 100 → 100 |
| nix-2 · Razor X | 95 → 96 | 98 → 93 | 100 → 100 | 100 → 100 | 100 → 100 |
| hive-0 · Hornets | 41 → 68 | 29 → 41 | 59 → 60 | 39 → 63 | 73 → 75 |
| hive-1 · Backflash | 66 → 70 | 50 → 60 | 64 → 69 | 38 → 59 | 36 → 59 |
| hive-2 · Thunderhead | 71 → 71 | 57 → 57 | 96 → 96 | 71 → 71 | 73 → 85 |
| isla-0 · Refraction | 66 → 66 | 53 → 58 | 73 → 73 | 62 → 41 | 41 → 45 |
| isla-1 · Cold front | 45 → 63 | 27 → 29 | 100 → 100 | 71 → 69 | 63 → 68 |
| isla-2 · Winter sun | 71 → 71 | 41 → 88 | 100 → 100 | 71 → 71 | 100 → 99 |
| bram-0 · Return saw | 77 → 77 | 53 → 53 | 100 → 100 | 93 → 93 | 96 → 100 |
| bram-1 · Anvil | 74 → 74 | 53 → 53 | 100 → 100 | 89 → 94 | 100 → 100 |
| bram-2 · Battlements | 82 → 82 | 82 → 82 | 100 → 100 | 100 → 100 | 100 → 100 |
| cosmo-0 · Red giant | 74 → 74 | 48 → 51 | 73 → 100 | 44 → 48 | 69 → 98 |
| cosmo-1 · Resonance | 69 → 69 | 69 → 69 | 100 → 100 | 84 → 83 | 61 → 87 |
| cosmo-2 · Event horizon | 88 → 88 | 77 → 77 | 100 → 100 | 71 → 100 | 100 → 100 |

The suffixes 0, 1 and 2 denote primary, alternate and combined guns. The bot picks cards with the lazy policy and automatic aim. Each test used three prior losses and the same Isla pack, Rook armour and core, Juno helmet and glove. Gear tiers by row were 4, 5, 6, 7, 7 and levels were 30, 44, 56, 60, 60. The gun was six levels ahead, capped at 60. Four wall guns were level 20. The harness filtered effects through independentOfSet. Seeds were 177 × stage + 77 and that value plus 1447.

## Endless

| Last stage cleared | Gun | Seed 71 | Seed 325 |
|---|---|---:|---:|
| 15 | S Juno primary | Wave 92 | Wave 81 |
| 30 | SSS Hive primary | Wave 67 | Wave 66 |

These are the waves where the city fell with auto aim and automatic card selection at 4×. Each entry uses a different gear level and starting health scale. The later-stage build falling sooner warrants a check of difficulty versus rewards per minute across entry stages. Four runs do not establish an ideal stopping wave. The new chests above wave 100 were checked through automated tests. Their reachability still needs stronger player builds.

[Late draft layout](v17/draft.png) uses a staged wave 226 state to verify text size. A triple selection gives three damage increments and one secondary bonus. Wall and skill choices require the corresponding equipment. All screen checks used a cloud browser. Battery, heat, speaker mix and actual device frame rates still need a phone test.

## Performance and recovery

The cloud CPU benchmark averaged 0.3311 ms per simulation step with 400 enemies and 600 projectiles over 2,000 measured steps. This excludes drawing. The two screen sizes both quoted 33,317 coins before bonuses for the same staged Stage 45 cash-out. The game reuses the previous quote until its inputs change. Recovery tests cover corrupted save copies, quota failures, concurrent edits and resets.
