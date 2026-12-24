// node --import tsx tools/bots/planRun.ts sample.json [--capture]
// Capture once before tuning. Reuse the same starting builds, retries and seeds for every plan.
import { readFileSync, writeFileSync } from 'node:fs';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import type { RunConfig } from '../../src/contracts';
import { PLANS } from '../../src/data';
import { runConfig } from '../../src/meta';
import { createSimWith } from '../../src/sim';
import { draft } from '../../src/sim/draft';
import { collect } from './evenPlan';
import { simulate } from './play';

function capture() {
  const trials: RunConfig[] = [];
  for (let player = 1; player <= 4; player++) {
    const pool = collect({ player, from: 3, to: 50 });
    for (let band = 0; band < 5; band++) {
      const here = pool.filter(s => Math.floor((s.stage - 1) / 10) === band);
      for (let i = 0; i < 2; i++) {
        const { save, seed, stage } = here[Math.floor((i + (player - 0.5) / 4) * here.length / 2)]!;
        trials.push(runConfig(save, { seed, stage, endless: false }));
      }
    }
  }
  return trials;
}

function measure(configs: RunConfig[], side: number) {
  return PLANS.filter((_, i) => i % 2 === side).map(plan => {
    let wins = 0, progress = 0, picks = 0;
    const sim = createSimWith({ ...draft, open(run, visitor) {
      draft.open(run, visitor);
      if (run.state.draft?.visitor === 'planner') {
        run.state.draft.offers = ['plan-' + plan.id];
        picks++;
      }
    } });
    for (const config of configs) {
      const r = simulate(sim, 'lazy', config);
      wins += Number(r.won);
      progress += 1 - (r.bossLeft ?? 1);
    }
    if (picks !== configs.length) throw Error('Missing plan choice');
    return [plan.name, wins, (100 * progress / configs.length).toFixed(1)];
  });
}

if (isMainThread) {
  const path = process.argv[2]!;
  if (process.argv.includes('--capture')) writeFileSync(path, JSON.stringify(capture()), { flag: 'wx' });
  const configs = JSON.parse(readFileSync(path, 'utf8')) as RunConfig[];
  console.log(configs.length, 'trials per plan, wins and mean final boss health removed (%)');
  const rows = await Promise.all([0, 1].map(side => new Promise<ReturnType<typeof measure>>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { configs, side }, execArgv: ['--import', 'tsx'] });
    worker.once('error', reject);
    worker.once('message', resolve);
  })));
  console.table(rows.flat());
} else parentPort!.postMessage(measure(workerData.configs, workerData.side));
