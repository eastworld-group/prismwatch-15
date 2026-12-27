> Current work: `docs/V25-PASS.md`.

# Prismwatch: handover for ChatGPT / Codex

You are taking over as lead developer. Read this file first, then `AGENTS.md`, `docs/research/V16.md` and `docs/design/pixel/BRIEF.md`. Where an older page disagrees with this file, this file wins. `docs/STATUS.md`, `docs/GDD.md` and `docs/ITEMS.md` are partly out of date.

## What it is
A portrait missile defense game for the phone browser, with roguelite cards and merge items. The hero is Rusty, a masked rocketman of the 1920s steampunk age. Phaser 4.3.0, TypeScript, Vite, Vitest, Playwright. 50 stages in ten worlds, 50 bosses, Endless mode.

| | Address | Repository |
|---|---|---|
| **Work here (v15, becoming v16)** | https://eastworld-group.github.io/prismwatch-15/ | `eastworld-group/prismwatch-15`, branch `main` |
| **Version 10, never touch** | https://eastworld-group.github.io/prismwatch/ | `eastworld-group/prismwatch` |

## Never do this
- **Never run `npm run deploy`** and never push to `eastworld-group/prismwatch`. That is version 10. Its `version.txt` must stay `dd47671`.
- No personal details in code, docs or commits: the repository is public. Commit with the GitHub noreply address.
- No downloaded assets, nothing copied from other games, no package installs without asking. Do not name other games in prompts or files.
- Do not change save keys or raise `SAVE_VERSION`. New save fields are optional. Raise `REPLAY_VERSION` in `src/meta/run.ts` (now 8) when battle rules change: paused battles then end, items stay.
- `src/sim`, `src/data`, `src/contracts` stay pure and deterministic. All balance numbers live in `src/data`.

## Start
```bash
git clone https://github.com/eastworld-group/prismwatch-15.git
```
```bash
cd prismwatch-15 && npm ci && git remote add v15 https://github.com/eastworld-group/prismwatch-15.git
```
The publishing tool needs the remote name `v15`. On the owner's Mac that remote already exists; the work folder is the git worktree on branch `v12-pixel`. There, run `export DEVELOPER_DIR=/Library/Developer/CommandLineTools` in every shell, and do not accept the Xcode licence for the owner.

**The full-size paintings (about 1 GB, `docs/design/pixel/**/*.png`) are only on the owner's Mac**, not on GitHub. A clone can change code, balance and text. New or recut sprites need that Mac.

## Test and publish
1. `npx tsc --noEmit`, `npx eslint src`, `npx vitest run`. `timing.test.ts` must run alone; it misses its 0.5 ms limit when the computer is busy or in low-power mode.
2. Commit. Build: `node tools/trial.mjs build`. Look at it in a phone-sized WebKit window.
3. `node tools/trial.mjs publish`, then `git push v15 HEAD:main`.
4. Check that https://eastworld-group.github.io/prismwatch-15/version.txt shows the new commit.

Tools: balance `npx tsx tools/bots/balanceRun.ts --from 1 --to 26 --players 8 --workers 5 --rounds 1 --seed 3`; weapons `npx tsx tools/bots/evenRun.ts --tiers 5-9 --guns all --runs 10 --workers 5 --rounds 1`; sprites `python3 -u tools/sprites/build.py`.

## Decisions of the owner
**Play**
- The battle must be winnable hands-free. Strategy sits in cards, weapons and items. Tapping bosses is a bonus.
- Played at x2 and x4: judge length and messages there. Calm, uncluttered screens and short plain words.
- Nine tiers: D, C, B, A, S, SS, SSS, Legendary, Mythic. Three of one slot and tier merge. Mythic and Legendary are hard to get. Never pay to win.
- Weapon ranks need names that explain themselves (Single, Double, Rapid, Mega Barrel), and each upgrade must be visible in the attack.
- A long, rewarding campaign. Goal: stage 1 won in run 2 or 3, later stages in about 2 to 5 tries, never above 12.

**Look (final)**
- Characters, enemies, bosses and items: sharp 16-bit pixel art in front of soft, deep worlds. Do not repaint the ten worlds.
- **Attacks are smooth and glowing, never pixels.** No smoke puffs. The aiming beam is one thin straight blue line.
- **No extremely big missiles or rockets.** The big rocket attack is a round electric bomb.
- Rusty always wears a mask: no face, no knight helmet, no feather wings, no big googly eyes. The same Rusty grows step by step; he never turns into someone else.
- Helpers are small cute robots, never a second Rusty. Bosses are not huge. Nothing creepy.

## Newest work, all live
- Seven cosmic Mythic costumes, worn as soon as the weapon is owned (`src/art/pixel/looks.ts`, `COSMIC` in `src/data/items.ts`).
- Gravity Staff (`nix-1`, weapon id `gravity-charge`): lifts a crowd, then slams it. Won from the stage 6 boss.
- Every weapon has its own rank-four finish. All three first cards are viable. Large rank card pictures.
- Laser weakened, Swarm and Saw strengthened from tier C to A (`EVEN` in `src/data/items.ts`).
- Star chest, take off all, merge all, recovery after a lost graphics context (`src/recover.ts`).

## To do, in this order
1. **Weapon balance from tier S up.** The owner finds the laser too strong. Not measured since the last changes.
2. **Stage balance.** 1 to 8 measured well; re-measure 9 to 26, then 27 to 50 with the new growth (`stageHp` in `src/data/tuning.ts`).
3. **Neutron Star**, a dark cosmic costume. One master exists on the Mac (`docs/design/pixel/hero/mythic2-dark/neutron.png`); shot, aim and aim-shot are missing. Then cosmic costumes for the other Mythic weapons, including the staff, and stronger Legendary ones.
4. **`docs/research/V16.md`**: number 1 is done, 6 partly. Next: shorter unlock banners at x2 and x4, a loss that hints at the next draft, explaining the last road's reward, protecting gear for the chosen helper, wave previews at forks, a remembered goal, simpler chest odds, second endings for worlds.
5. **Clearer items**: explain the gold diamond (new) and green sign (can merge), set names, that levels belong to the place, and the word "sleeping".
6. **Not proven yet**: a real iPhone over a long session (one crash was reported, cause unknown), boss fights and chest openings in the newest build, x4 speed, moving a version 10 save over, the full Playwright suites.
7. Update STATUS, GDD and ITEMS, then score the game again honestly.

Later, not now: App Store release, gentle ad-free purchase, music from the owner.

## Working with the owner
The owner is not a programmer and leaves decisions to you. Reply short and in plain words, show pictures, publish finished steps often, and say honestly what was not tested.
