/** Reproduce the hands-free Chapter 1 sample. Optional arguments are count and first profile index.
 * Each row is a real attempt, including the opening popgun loss. */
import { FIRST_GUNS } from '../../src/data';
import { createMeta } from '../../src/meta';
import { createSim } from '../../src/sim';
import { spend } from './career';
import { simulate } from './play';

const count = Number(process.argv[2] ?? 96), start = Number(process.argv[3] ?? 0);
if (!Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(start) || start < 0) throw Error('Expected a positive count and nonnegative start.');
console.log('profile,starter,attempt,seed,stage,won,wavesCleared');
for (let i = start; i < start + count; i++) {
  const values = new Map<string, string>();
  const meta = createMeta({ getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); } });
  const gun = FIRST_GUNS[i % FIRST_GUNS.length]!;
  let stage = 1;
  for (let attempt = 0; stage <= 5 && attempt < 24; attempt++) {
    const seed = 5021001 + i * 100 + attempt;
    const result = simulate(createSim, 'lazy', meta.runConfig({ stage, endless: false, seed }), 4);
    console.log([i + 1, gun, attempt + 1, seed, stage, result.won, result.wavesCleared].join(','));
    meta.finish(result);
    spend(meta, { first: gun, gun });
    if (result.won) stage++;
  }
  if (stage <= 5) process.exitCode = 1;
}
