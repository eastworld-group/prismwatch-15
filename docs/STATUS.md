# Status

> **On branch `v3`, read `docs/V3.md` first.** It has the decisions, the rules and the open tasks for version 3.

> **Read `docs/V25-PASS.md` first.** It has the current state, the audit and the open tasks. The live game is revision 25. The text below is from version 11.

**The eleventh version: weapons start small and grow in front of the player, and bosses can be touched.** Rules: `docs/ITEMS.md` and `docs/GDD.md`.

## New in this version
- **Weapons change with every tier.** A swarm starts with two missiles and ends with twelve, two of them giants. Tiers open with the stages won, so nobody holds an SS weapon in stage 1. What a player already owns stays, sleeps, and wakes up step by step
- **The swarm** fans out and gives every missile its own machine. **Ricochets** are back, as cards and as a power-up. Four **power-ups** fall in battle
- **Bosses**: marks to tap, slide along, hold and tap in order, weak spots, combos with prizes, a last phase. Hands-free still wins
- **Aim by hand or automatically**, with a button in battle
- **Six new machines** with a rule of their own, and every machine looks different in each of four worlds
- **Coins come back** when a place or wall gun is reset. Spare items can be sold
- A boss is always seen to blow up, stay or leave before the results come
- Machines get used to black holes, so nothing hangs in the air for good

## Already there
- 30 stages in 3 chapters, 30 bosses, three stars a stage, 10 Ascension levels, six small helper robots, city wall guns, missions, patrol, chests, three soundtracks, Endless
- The robot can do everything in a battle. The game is choosing upgrades with a plan
- Runs can be continued. Offline play. Nothing costs money, no ads, no energy, no daily chores
- Settings, Your runs: the last 60 runs, stored on the device only. `npx tsx tools/bots/insight.ts` prints which stages, cards and enemies decide simulated runs

## Last full test (2026-12-24)
- `npm run check`: types, lint, build and all unit tests, and the speed test on its own
- Playwright: 123 browser tests passed in Chromium and WebKit, 5 skipped where an engine cannot do them
- Half a million simulated shots: none hangs in the air. Endings filmed: a beaten boss blows up, a winning one stays in the picture
- Simulated careers from an empty save: `docs/reports/career-human.md`
- Reviews: `docs/reports/v11-review.md`

## Not tested
- Frame rate, heat and touch on a real iPhone
- How the sound sounds. Only its loudness was measured
- A real person's difficulty. Simulated players buy a good upgrade every time and do not get tired

## Known limits, best next steps
- Tier SSS is rare: simulated players get their first SSS item between run 95 and 190, some only in Ascension
- Weapons are equally strong only within about a tenth of a stage. Simulated players have one favourite and seldom swap, a person can
- The first start of this version ends a run that was left waiting in version 10. Everything else carries over

## Good to know
- Progress from older versions carries over. An old save stays on the device, untouched
- git and python3 on this Mac stop until the human accepts Xcode's licence. Prefix commands with `DEVELOPER_DIR=/Library/Developer/CommandLineTools`
- Publishing uses the `gh-pages` branch, because the GitHub sign-in lacks the `workflow` permission
- How to add content: `docs/ADDING.md`. Design: `docs/GDD.md`. Items and merging: `docs/ITEMS.md`. Reviews: `docs/reports/`
