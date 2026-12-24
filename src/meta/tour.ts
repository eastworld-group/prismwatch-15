import type { RunResult, Save } from '../contracts';
import { ASCENSION, STAGES } from '../data';
import { TOUR, tourTier } from '../data/tour';
import { hasFeature, type Draft } from './progression';

export function beaten(s: Save) {
  return !s.ascension ? [] : s.ascension <= s.ascensionBest ? TOUR : s.tourWins ?? [];
}

export function nextWorld(s: Save) {
  if (!s.ascension) return;
  const wins = beaten(s);
  return TOUR.find(id => !wins.includes(id) && s.stagesWon.includes(id - 1));
}

/** Only one unfinished level exists. Lower levels are complete, including on old saves. */
export function tourWin(s: Draft, r: RunResult, first: boolean) {
  const { ascension, stage } = r.config;
  if (!r.won || r.config.endless) return;
  if (first && stage === STAGES.at(-1)!.id && !ascension) {
    s.ascension = Math.min(ASCENSION.length, s.ascensionBest + 1);
  }
  if (!hasFeature(s, 'ascension') || ascension !== s.ascensionBest + 1 || ascension > ASCENSION.length ||
      !TOUR.includes(stage) || s.tourWins?.includes(stage)) return;
  s.tourWins = [...(s.tourWins ?? []), stage].sort((a, b) => a - b);
  if (s.tourWins.length < TOUR.length) return { tier: null };
  s.ascensionBest = ascension;
  delete s.tourWins;
  if (s.ascension === ascension && ascension < ASCENSION.length) s.ascension++;
  return { tier: tourTier(ascension) } as const;
}
