import type { FamilyId, RunConfig, StageId } from '../../contracts';

import { STARTERS } from '../../data';

// A one-run starter swap, included in the new config for replay and resume.
// Never grant extra cards or replace the first run's Double Barrel.
export function retryStart(config: RunConfig): RunConfig {
  if (!pending || pending.stage !== config.stage || config.endless || config.ascension || !config.start?.length) return config;
  const start = config.start;
  if (!Object.values(STARTERS).some(pair => start.every((card, i) => card === pair[i]))) return config;
  return { ...config, start: STARTERS[pending.family].slice(0, start.length) };
}

let pending: { stage: StageId; family: FamilyId } | null = null;
export function flagRetry(stage: StageId, family: FamilyId | null) {
  pending = family ? { stage, family } : null;
}
export function takeRetry(config: Pick<RunConfig, 'stage' | 'endless' | 'ascension'>) {
  if (config.endless || config.ascension || pending?.stage !== config.stage) return null;
  const { family } = pending;
  pending = null;
  return family;
}
