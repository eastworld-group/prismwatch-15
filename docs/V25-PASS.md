# Revision 25 · The strict pass

**State: live since 2026-12-28, commit `125e276`.** The owner approves every publish.

About nine in ten players use auto aim, and the owner and their friends play at ×4. Every number below was measured with auto aim at ×4. Nothing may shake: a friend got vertigo.

## Results
Eight simulated campaigns from an empty save, then 16 battles on every stage (24 on stages 6 to 10 and 36 to 50, after the last correction). One stage can be off by 12 points; chapters are firmer.

| What | Goal | Measured |
|---|---|---|
| Runs for a campaign | 100 to 135 on average | 121 (85 to 174) |
| Longest losing streak | 10 at most | 9 |
| Ascension 1 | about 60% won | 67% |
| Ascension 2 | harder | 43% |
| Ascension 3 and 6 | harder | 35% and 5%, on slightly different values (`SUMMIT` 1.2 / 1.16 instead of 1.4 / 1.13) |
| Endless | ends between waves 40 and 90 | 47 of 48 runs, waves 39 to 82 |

| Chapter | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|
| Goal | 70 | 65 | 65 | 65 | 62 | 62 | 60 | 60 | 55 | 55 |
| Won at the first visit | 75 | 67 | 67 | 62 | 60 | 66 | 66 | 63 | 62 | 58 |

Stage 1 is not counted: it is played without a weapon and lost by design. Stage 50 is won 54% of the time, easier than the goal of about 42%. The campaigns were played before the last correction of chapters 2, 8, 9 and 10, which made three of them slightly harder.

## Done
**Balance** · `TUNING.grade` for all stages, `EVEN` for all weapons and tiers (the last correction of SSS and above was not measured again weapon by weapon). `SUMMIT` in `src/data/ascension.ts`: every world in Ascension is as tough as the last stage, and each level adds a step. Endless grows faster from wave 10 on. Old records are converted once (`pacedWave`).

**Auto aim first** · "Wide eye" and "Lock echo" were worth 3% and 5% damage with auto aim. They now also add 25% and 40% damage on his targets (`TUNING.lock.wideBonus`, `echoBonus`). A stray tap interrupts Auto for 0.75 s instead of 2.5 s (`autoHandTicks`). Card texts speak of Rusty's targets, not of sights.

**Rusty** · Kicks for every weapon, a turn, an arrival, a victory and a defeat, new gestures on Home. About 13 to 17% smaller on Home, always in whole pixels. A finer light around a full set. No leftovers of the old hat beside a new one. Mythic costumes are shown as painted, never dyed. "Thousand Suns" keeps its gold, its launcher and its mask, with fewer details on the coat (`hero/mythic4`, wins over `mythic2` in `build.py`). A plain navy version (`mythic3`) was rejected by the owner.

**Effects** · `src/render/game/finish.ts`: every tier has its own flash, trail and impact, and SSS, Legendary and Mythic have a light of their own. Merging shows the old and the new look side by side and the new shot.

**Screens** · The kill counter no longer covers the title of the card choice. One shot more never looks like a loss: the card shows all shots together. No double gap under the tabs on the iPhone's Home Screen (`stripBelow`).

## Checks on this state
Types, lint, 3,053 unit tests and the speed test passed. Story, trouble, tabs and history passed in Chromium and WebKit. Of the older browser tests (game, labels, rack, robots, weapons; WebKit only), 29 fail in exactly the same way on the live version: they describe screens that no longer exist. Two more failed because a new weapon now shows itself for a moment; those tests were adapted and pass in both browsers.

Two whole battles at ×4 in WebKit on a Mac, up to 290 kills: 17 ms a frame, 19 ms in the slowest hundredth.

**Not tested:** a real iPhone or Android phone, frame rate and heat there, and the gap under the tabs, which only exists on a real iPhone.

## Left over
- The 29 outdated browser tests: rewrite or remove them.
- "Neutron Star", a dark costume, has one master and needs three more poses.

## Revision 26 (not published yet)
- **A goal** (`src/data/goal.ts`, `src/ui/menu/goal.ts`): the player picks one of seven sets. The items screen shows the progress and the reward, one page shows the finished look, the six pieces and one next step. Merge all lifts the goal piece first and never uses up the best one of a place. The first find of every battle is a piece of the goal, a missing one if possible. Without a pick nothing changes. Kept in `counts['set:goal']`.
- **Names**: gear is called by what it does (`SetDef.kit`: Rocket, Laser, Blade, Swarm, Ice, Fortress, Cosmic). The helpers keep Rook, Juno and so on. The powers of a full set say what happens: Meteor Storm, Giant Beam, Giant Blades, Endless Swarm, Ice Storm, Iron City, Planet Parade.
- **Giant Beam** (`COMBAT.giant`): a full Laser set makes the main beam up to 140 of 540 wide and it hits all it covers. It replaces High Noon. Lasers also get 6% thicker with every weapon tier. Same 128 battles before and after: Laser 61% and 69% won, Comet 62% and 67%, Fire 28% and 52%.

## Revision 27: a strict player's test (not published yet)
Played as a player who loves builds, by hand and in simulated battles at x4 with auto aim. `tools/bots/setsRun.ts` compares every weapon, every path, and mixed gear against a full set.

- **A full set was weaker than mixed gear** (48% against 55% of hard battles). Now `WHOLE` in `src/data/items.ts` adds damage for each weapon, and Power counts a finished set (`ECONOMY.setPower`).
- **Every full set changes how the weapons shoot** (`GROWN` in `src/data/quirks.ts`), not only Laser. The Ice set's lasers are prism light.
- **The game completes the goal set in one press** (`together` in `src/meta/items.ts`). The weapon is swapped only when it is the last piece and of the same tier. Without this, one simulated player wore five of six pieces for a whole campaign: 233 runs, now 90.
- Measured at the end, same players and luck for every weapon: normal weapons 33% of hard battles in mixed gear and about 53% in a full set, special weapons 59% and about 73%. After the last correction only the seven corrected weapons were measured again.
- A finished set is never broken up again by "Wear better items" from tier 3 on.
- **The seven paths are closer** (`src/data/families.ts`; `was` keeps the old step for paused battles without `revision27`).
- **Stage health** rises by 15 to 35% from chapter 2 on (`TUNING.rise`), because full sets win more. Eight campaigns with a goal: 77 to 173 runs, 108 on average.
- One celebration for each finished set, a star on the stages that drop the goal's gear, "Missions" instead of a second thing called "Goals", unlock hints that are never cut off, and less glare on giant blades and boulders.
- 21 battles recorded in the live version, one with each weapon, end in the same state after a replay in this one.

## Revision 28: cooler, not bigger (not published yet)
The owner: rings look weird, lightning should be Zeus, the blast is too round and big, the Ice Storm should shoot ice. All in `src/render/game/elements.ts`.

- **Lightning**: jagged, branched bolts that strike again within a quarter of a second. Every level adds a colour (green, red, violet, gold). At the last level, or with the full Swarm set, a thunderstorm stands over the city and the sky strikes too, about twice a second at most (`SKY_REST`), never with calm effects on. As a second weapon lightning stays thin and in one colour.
- **Ice**: the Frost Beam throws icicles, the Frost Lamp and the last levels hail too. With the full Ice set the lasers do it as well.
- **Boulders** are jagged burning meteors. The stone is smaller than what it hits, the fire fills the rest.
- **Rings** are small ringed planets with comets. The ring reaches exactly as far as it hits. In a long train two of three are moons.
- **Black holes**: the Gravity Staff shoots them. A dark heart in a burning ring, one more light round it with every level. Where it lands it opens, swallows light from its rim and falls into itself. The weapon works as before, and its levels are called Gravity Ball, Dark Star, Black Hole and Star Eater.
- **Crowds**: the more shots fly, the smaller and dimmer each is. From the third lightning bolt on, each is dimmer.
- **Full sets**: Rocket and Cosmic get one more shot and hardly any size (`GROWN`). Same battles again for these six weapons.

## Tools
- `npx tsx tools/bots/stageCurve.ts careers saves.json 1-8`, then `... curve saves.json 1-50 2`.
- One career takes about two minutes of one core.

## Small update after the release
- "Thousand Suns": calmer ivory and gold coat (`hero/mythic4`).
- A weapon card that brings the last form carries a gold "Max" mark.
- Reroll, Ban and Skip have room for their words on wide phones.
- `dev-render.html?scene=play&solo=<weapon>:<level>` shows one picked weapon at one level in the real battle. All 13 weapons change their picture and gain at every level.
- **Shots grow in the battle** (`revision26`, `VOLLEY` in `src/data/boosts.ts`): the extra shots of a good weapon unlock with its level in the battle, 10, 40, 70 and 100%. The whole volley deals the same damage at every step, so only the look and the feel change. Before, a Mythic weapon was already full at level 1 and a level card changed nothing one could see. Swarm at stage 45: 13 missiles in the air at level 1 instead of 59, 73 at level 4 as before; with the full set 23 instead of 85, then 87.
- One card offers the next level of the main weapon from waves 2, 5 and 9 on, unless a recent hand had it.
- Balance, same battles before and after: 767 battles over all 13 weapons, 40% won and 40%; 400 campaign battles, 62% and 61%.
- Level cards show a painted picture for every weapon and level (`<weapon>-<level>.png`, from `cards/levels`), in the style of the 146 finished cards. Those stay as they are. The pictures drawn by code are gone.
- A laser is one beam that gets thicker with every level (`LASER_WIDTH` in `forms.ts`), not two or three lines. Beams that split off to other targets stay thin. Names: Laser, Thick Laser, Heavy Laser, Mega Laser. Damage is unchanged.
- `tools/cards/pixels.py` leaves finished cards alone. Two of them were corrected by hand after their masters; `--again` would undo that.
