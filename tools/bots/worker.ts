import { parentPort, workerData } from 'node:worker_threads';
import type { Speed } from '../../src/contracts';
import { createSimWith } from '../../src/sim';
import { draft } from '../../src/sim/draft';
import { career } from './career';
import type { Bot } from './play';

export interface Job { readonly players: readonly number[]; readonly length: number; readonly bot: Bot; readonly speed: Speed; readonly fromStage?: number; readonly capture?: boolean }
const { players, length, bot, speed, fromStage, capture } = workerData as Job;
parentPort!.postMessage(players.map(player => {
  const slugs = { fired: 0, hit: 0 };
  return career(createSimWith(draft, slugs), player, length, bot, speed, slugs, fromStage, undefined, capture);
}));
