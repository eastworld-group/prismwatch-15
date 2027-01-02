import type { FamilyId, RunConfig, StageId } from '../../contracts';

import { STARTERS } from '../../data';

// A one-run starter swap, included in the new config for replay and resume.
// Never grant extra cards or replace the first run's Double Barrel.
export function retryStart(config: RunConfig): RunConfig {
  if (!pending || pending.stage !== config.stage || config.endless || config.ascension) return config;
  // One voluntary opening offer. Never replace a starter or auto-pick the card.
  if (pending.offer) return config.plans ? { ...config, wish: pending.family } : config;
  if (!config.start?.length) return config;
  const start = config.start;
  if (!Object.values(STARTERS).some(pair => start.every((card, i) => card === pair[i]))) return config;
  return { ...config, start: STARTERS[pending.family].slice(0, start.length) };
}

let pending: { stage: StageId; family: FamilyId; offer: boolean } | null = null;
export function flagRetry(stage: StageId, family: FamilyId | null, offer = false) {
  pending = family ? { stage, family, offer } : null;
}
export function takeRetry(config: Pick<RunConfig, 'stage' | 'endless' | 'ascension'>) {
  if (config.endless || config.ascension || pending?.stage !== config.stage) return null;
  const { family } = pending;
  pending = null;
  return family;
}
