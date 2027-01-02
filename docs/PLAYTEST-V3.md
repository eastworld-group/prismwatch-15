# Prismwatch V3 playtest

## Playing locally

Unzip the package first. Use **Play.command** on macOS or **Play.bat** on Windows with Python 3 installed. Running `python3 Play.py` inside the unzipped folder also works. Leave the terminal open during play. Press Ctrl+C there to stop. Return using the same browser to keep progress.

The game opens at http://127.0.0.1:4312/prismwatch-playtest/ on that computer. Reserve port 4312 for this game. The build refuses other origins before opening storage. There is no automatic upload, purchase or cost to retry. Do not put a trial on the live Pages branch. The phone build requires its own approved HTTPS origin.

## First playthrough

1. Play with Auto. Pick the cards you want. Record the starter weapon, attempts per stage and time from opening the game to beating stage 5.
2. During the Jaw Slam, watch the valve. Afterward, describe what stopped the hit or why it landed. Try a tap when the valve turns teal on a later run.
3. Start at ×4, change to ×2 and reopen. The chosen speed should persist.
4. Pause and reopen mid-battle. Check that the wave, cards and health return. Report any slowdown, heat, missed taps, confusing instructions or missing progress.

## Reproducing the checks

- `npm run check` runs type, lint, unit, production build and simulation speed checks.
- `node tools/trial.mjs build` writes the local package. Use Play.py for local play. Browser automation uses a separate QA build with `npm run shots -- -g "first pass compact screens"`. The trial omits the session controls.
- `npx tsx tools/bots/duelRun.ts 30` compares planned and random picks on 30 paired seeds per starter. Count breaks only for resolved slams. A kill before impact cancels the hit.
- `npx tsx tools/bots/chapterOne.ts 96` produces the chapter CSV. The first equipped attempt excludes the opening popgun run. The simulator forces ×4 to stress the combat rules. It does not measure time players spend reading or choosing.
- Before public release, check installed updates interrupted mid-download, offline reopening, audio, touch, reduced motion and sustained frame pacing on physical iPhones and Android phones.

## Private phone build

After a dedicated address has been approved, set `VITE_TRIAL_ORIGIN` to its exact HTTPS origin when running `node tools/trial.mjs build`. Use a new host beginning with `playtest-`, without a path or trailing slash. The web package goes to the separate temporary folder `prismwatch-v3-web`. It expects `/prismwatch-playtest/` on that host. A different origin fails before the game opens saves. The phone package prefixes game data again for isolation. Keep authentication restricted to the owner.

The package command only builds files. It does not publish anything. Use the local package for development and never deploy the QA output.
