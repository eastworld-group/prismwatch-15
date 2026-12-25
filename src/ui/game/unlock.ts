import type { FamilyId, SimState } from '../../contracts';
import { PATTERN } from '../../data/signatures';
import { FAMILIES, familyCounts } from '../../data';
import { h, pic } from './dom';
import { familySign } from './pictures';

const SHOW_MS = 1100;

/** A small non-interactive notification when the third or sixth card of a family has been taken. */
export function createUnlock() {
  const el = h('div', 'pw-unlock');
  el.setAttribute('role', 'status');
  el.hidden = true;
  let known: Record<FamilyId, number> | null = null, seen = -1, until = 0;
  const waiting: { family: FamilyId; name: string; text: string }[] = [];
  return {
    el,
    /** True while it is on the screen. */
    update({ cards, boss, config }: Pick<SimState, 'cards'> & Partial<Pick<SimState, 'boss' | 'config'>>, now: number, covered: boolean): boolean {
      if (cards.length !== seen) {
        const counts = familyCounts(cards);
        // A run that is picked up again has nothing new to say.
        if (known && cards.length > seen) for (const f of FAMILIES) for (const s of f.steps) if (counts[f.id] >= s.at && known[f.id] < s.at) waiting.push({ family: f.id, name: s.name, text: s.text });
        if (known && config?.mobileRevision && config.gunTier >= PATTERN.tracer &&
            !Object.values(known).some(n => n >= 6) && Object.values(counts).some(n => n >= 6)) {
          const last = waiting.at(-1);
          if (last) {
            last.name += ' · Quick cycle';
            last.text += ' Special shots now recharge in 3 seconds.';
          }
        }
        known = counts;
        seen = cards.length;
      }
      // Never cover a boss, even when the last draft queued more than one unlock.
      if (boss) { el.hidden = true; until = 0; waiting.length = 0; return false; }
      if (covered) { el.hidden = true; until = 0; return false; }
      if (now < until) return true;
      // A simultaneous family unlock shares one short cue.
      const next = waiting.shift();
      el.hidden = !next;
      if (!next) return false;
      el.dataset['family'] = next.family;
      const group = [next, ...waiting.splice(0)];
      el.setAttribute('aria-label', group.map(g => g.name + '. ' + g.text).join(' '));
      el.replaceChildren(pic(familySign(next.family)), h('strong', '', next.name + (group.length > 1 ? ' +' + (group.length - 1) : '')));
      until = now + SHOW_MS;
      return true;
    },
    reset() { el.hidden = true; known = null; seen = -1; until = 0; waiting.length = 0; },
  };
}
