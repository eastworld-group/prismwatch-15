/** Sample equipped campaigns and replay each first attempt with random cards
 * on precisely the same inventory and seed. Count actual, resolved warnings. */
import { FIRST_GUNS, TUNING } from '../../src/data';
import { createMeta } from '../../src/meta';
import { createSim } from '../../src/sim';
import { spend } from './career';
import { simulate } from './play';

process.env['GOAL'] = '1';
const count = Number(process.argv[2] ?? 60), start = Number(process.argv[3] ?? 0);
const last = Number(process.argv[4] ?? 5);
for (let i = start; i < start + count; i++) {
  const box = new Map<string, string>();
  const meta = createMeta({ getItem: k => box.get(k) ?? null, setItem: (k,v) => { box.set(k,v); } });
  const gun = FIRST_GUNS[i % 3]!;
  let stage = 1, first = true;
  for (let n = 0; n < last * 6 && stage <= last; n++) {
    const seed = 5021001 + i * 100 + n;
    const cfg = meta.runConfig({ stage, endless: false, seed });
    const plan = (bot: 'lazy' | 'random') => {
      const trace = { taken: [], offered: [], seconds: 0 };
      let breaks = 0, attacks = 0, hp = 0;
      const result = simulate(config => {
        const sim = createSim(config);
        return { ...sim, drainEvents(events) {
          sim.drainEvents(events);
          if (sim.state.wave !== TUNING.waves) return;
          for (const e of events) {
            if (e.kind === 'boss-start') hp = sim.state.hp;
            if (e.kind === 'boss-attack') { attacks++; if (e.stopped) breaks++; }
          }
        } };
      }, bot, cfg, 4, trace);
      const owned = new Set(Object.entries(meta.save.bag).filter(([k,v]) => v && k.startsWith(gun.split('-')[0]! + '-')).map(([k]) => k.split(':')[0]!.slice(k.indexOf('-')+1).replace(/[0-2]/, 'gun')));
      const gear = Object.values(meta.save.worn).filter(k => k?.startsWith(gun.split('-')[0]! + '-')).length;
      console.log([i,gun,n,stage,+first,bot,cfg.loadout[0],cfg.gunTier,gear,+result.won,result.wavesCleared,
        trace.seconds.toFixed(2),trace.taken.length,hp,attacks,breaks,seed,owned.size].join(','));
      return result;
    };
    const result = plan('lazy');
    if (first && n && stage <= 5) plan('random');
    meta.finish(result);
    spend(meta,{first:gun,gun});
    first = result.won || n === 0;
    if (result.won) stage++;
  }
}
