import { TUNING } from '../../src/data/tuning';
/** npx tsx tools/bots/duelRun.ts 60
 * Give both policies the same opening, earned gear and stage seed. Count
 * completed Jaw Slams only, excluding fights that never reach the last wave. */
import { createMeta } from '../../src/meta';
import { createSim } from '../../src/sim';
import { FIRST_GUNS } from '../../src/data';
import { spend } from './career';
import { simulate } from './play';

const pairs = Number(process.argv[2] ?? 60);
const group = () => ({ reached: 0, wins: 0, slams: 0, breaks: 0, fourToSix: 0 });
for (const gun of FIRST_GUNS) {
  const counts = { lazy: group(), random: group() };
  for (let player = 1; player <= pairs; player++) {
    const box = new Map<string, string>();
    const meta = createMeta({ getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); } });
    const options = { seed: 761003 + (player - 1) * 137, stage: 1, endless: false };
    meta.finish(simulate(createSim, 'lazy', meta.runConfig(options), 4));
    spend(meta, { first: gun, gun });
    for (const bot of ['lazy', 'random'] as const) {
      const total = counts[bot], before = total.slams;
      const result = simulate(config => {
        const sim = createSim(config);
        return { ...sim, drainEvents(events) {
          sim.drainEvents(events);
          if (sim.state.wave !== TUNING.waves) return;
          for (const e of events) {
            if (e.kind === 'boss-start') total.reached++;
            if (e.kind === 'boss-attack' && e.attack === 'jaw') {
              total.slams++;
              if (e.stopped) total.breaks++;
            }
          }
        } };
      }, bot, meta.runConfig({ ...options, seed: options.seed + 1 }), 4);
      if (result.won) total.wins++;
      if (total.slams - before >= 4 && total.slams - before <= 6) total.fourToSix++;
    }
  }
  console.log(gun, pairs, 'seeds each', counts);
}
