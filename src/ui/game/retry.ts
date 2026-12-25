import type { FamilyId, RunConfig, StageId } from '../../contracts';

// Tab-local coaching only. It cannot change the draft, RNG or stored replays.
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
