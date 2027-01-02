# Prismwatch V3 playtest

## Playing locally

Unzip the package first. Use **Play.command** on macOS or **Play.bat** on Windows with Python 3 installed. Running `python3 Play.py` inside the unzipped folder also works. Leave the terminal open during play. Press Ctrl+C there to stop. Return using the same browser to keep progress.

The game opens at http://127.0.0.1:4312/prismwatch-playtest/ on that computer. Reserve port 4312 for this game. The build refuses other origins before opening storage. There is no automatic upload, purchase or cost to retry. Do not put a trial on the live Pages branch. Hosting on phones will require an approved, separate HTTPS origin and an updated origin check.

## First playthrough

1. Play with Auto. Pick the cards you want. Record the starter weapon, attempts per stage and time from opening the game to beating stage 5.
2. During the Jaw Slam, watch the valve. Afterward, describe what stopped the hit or why it landed. Try a tap when the valve turns teal on a later run.
3. Check that ×4 becomes available after beating stage 3. Existing profiles have access from the start.
4. Pause and reopen mid-battle. Check that the wave, cards and health return. Report any slowdown, heat, missed taps, confusing instructions or missing progress.

## Reproducing the checks

- `npm run check` runs type, lint, unit, production build and simulation speed checks.
- `node tools/trial.mjs build` writes the local package. Run its Play.py and set `SHOTS_URL=http://127.0.0.1:4312/prismwatch-playtest/` for named browser tests.
- `npx tsx tools/bots/duelRun.ts 30` compares planned and random picks on 30 paired seeds per starter. Count breaks only for resolved slams. A kill before impact cancels the hit.
- `npx tsx tools/bots/chapterOne.ts 96` produces the chapter CSV. The first equipped attempt excludes the opening popgun run. The simulator forces ×4 to stress the combat rules. It does not measure time players spend reading or choosing.
- Before public release, check installed updates interrupted mid-download, offline reopening, audio, touch, reduced motion and sustained frame pacing on physical iPhones and Android phones.
