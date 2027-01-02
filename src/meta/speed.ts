import { SPEEDS, type Save } from '../contracts';
import { OPENING } from '../data';

const early = SPEEDS.filter(speed => speed !== 4);

/** Only profiles created under the new rule have to earn the fast setting. */
export function speedsFor(save?: Save) {
  return save?.earnSpeed && !save.stagesWon.includes(OPENING.fastAfter) ? early : SPEEDS;
}
