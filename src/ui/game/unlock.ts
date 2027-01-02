import type { FamilyId, SimState } from '../../contracts';
import { PATTERN } from '../../data/signatures';
import { BUILD_GIFT, BUILD_STEPS, FAMILIES, familySteps } from '../../data';
import { h, pic } from './dom';
import { familySign } from './pictures';

const SHOW_MS = 1900;
const FIRST_GIFT: Record<FamilyId, string> = {
  fire: 'Burning machines leave fire behind', ice: 'Frozen targets take 40% more damage',
  blast: 'A bomb hits the biggest crowd', shock: 'Lightning strikes four targets',
  force: 'The first hit takes off 30%', swarm: 'Three extra missiles every 2 s',
  city: 'A shield returns each wave',
};
/** A finished build changes every shot, so it says how and stays long enough to be read at x4. */
const BUILD_MS = 2600;

const sentence = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** A small non-interactive notification when the third or sixth card of a family has been taken. */
export function createUnlock() {
  const el = h('div', 'pw-unlock');
  el.setAttribute('role', 'status');
  el.hidden = true;
  let known: Record<FamilyId, number> | null = null, seen = -1, until = 0;
  const waiting: { family: FamilyId; name: string; text: string; build: boolean }[] = [];
  return {
    el,
    /** True while it is on the screen. */
    update({ cards, steps, boss, config, plan }: Pick<SimState, 'cards'> & Partial<Pick<SimState, 'steps' | 'boss' | 'config' | 'plan'>>, now: number, covered: boolean): boolean {
      // Choosing a plan can add a dot without adding a card.
      const picks = cards.length * 2 + Number(!!plan);
      if (picks !== seen) {
        const counts = { ...familySteps({ cards, steps }) };
        // A run that is picked up again has nothing new to say.
        if (known && picks > seen) for (const f of FAMILIES) for (const s of f.steps) if (counts[f.id] >= s.at && known[f.id] < s.at) waiting.push({ family: f.id, name: s.name, text: s.text, build: !!steps && s.at === BUILD_STEPS });
        if (known && config?.mobileRevision && config.gunTier >= PATTERN.tracer &&
            !Object.values(known).some(n => n >= 6) && Object.values(counts).some(n => n >= 6)) {
          const last = waiting.at(-1);
          if (last) {
            last.name += ' · Quick cycle';
            last.text += ' Special shots now recharge in 3 seconds.';
          }
        }
        known = counts;
        seen = picks;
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
      const group = [next, ...waiting.splice(0)], build = group.find(g => g.build);
      el.classList.toggle('build', !!build);
      if (build) el.dataset['family'] = build.family;
      el.setAttribute('aria-label', group.map(g => g.name + '. ' + g.text).join(' '));
      if (build) el.replaceChildren(pic(familySign(build.family)), h('span', '', h('b', '', 'Build complete'), h('strong', '', build.name), h('span', '', sentence(BUILD_GIFT[build.family]))));
      else el.replaceChildren(pic(familySign(next.family)), h('span', '',
        h('strong', '', next.name + (group.length > 1 ? ' +' + (group.length - 1) : '')),
        h('small', '', FIRST_GIFT[next.family])));
      until = now + (build ? BUILD_MS : SHOW_MS);
      return true;
    },
    reset() { el.hidden = true; known = null; seen = -1; until = 0; waiting.length = 0; },
  };
}
