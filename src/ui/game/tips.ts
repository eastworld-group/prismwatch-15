import { duelOf } from '../../data/duel';
import type { Save, SimState } from '../../contracts';
import { familySteps, TUNING } from '../../data';

type Playing = Pick<SimState, 'phase' | 'cards' | 'draft'> & Partial<Pick<SimState, 'steps' | 'boss' | 'spared' | 'waveTick'>> & { readonly threats: readonly { readonly kind: string }[] };
type Tip = 'tip-weak' | 'tip-pick' | 'tip-watch' | 'tip-family' | 'tip-bomb' | 'tip-burst' | 'tip-boss' | 'tip-slide' | 'tip-hold' | 'tip-order';

interface TipMemory {
  readonly save: Pick<Save, 'seen'>;
  act(action: { kind: 'seen'; id: Tip }): boolean;
}
const SHOW_MS = 4200;
const SPARE_TICKS = 420;

/** One short line at a time, each only once. */
export function createTips(memory?: TipMemory) {
  const learned = new Set<Tip>();
  const known = (id: Tip) => learned.has(id) || memory?.save.seen.includes(id);
  let line = '', until = 0, bossTip: Tip | null = null;
  function say(id: Tip, text: string, now: number) {
    bossTip = id === 'tip-weak' || id === 'tip-burst' || id === 'tip-boss' || id === 'tip-slide' || id === 'tip-hold' || id === 'tip-order' ? id : null;
    learned.add(id);
    memory?.act({ kind: 'seen', id });
    line = text;
    until = now + SHOW_MS;
    return text;
  }
  return {
    reset() { until = 0; },
    update(state: Playing, now: number): string {
      if (state.phase === 'draft') {
        if (state.draft?.visitor) return '';
        if (!state.cards.length) return known('tip-pick') ? '' : 'Tap one for this run';
        if (!known('tip-pick')) { learned.add('tip-pick'); memory?.act({ kind: 'seen', id: 'tip-pick' }); }
        // Stays for the whole of the first choice that can follow a plan.
        if (Object.values(familySteps(state)).some((n) => n === 1 || n === 2) && (!known('tip-family') || line === FAMILY)) { if (!known('tip-family')) say('tip-family', FAMILY, now); return FAMILY; }
        return '';
      }
      if (line === FAMILY) line = '';
      if (state.phase !== 'combat') return '';
      if (state.boss) {
        if (state.boss.duel) return state.boss.attack && state.boss.duel.round === 1 ? `Auto targets the ${duelOf(state.boss.boss)!.part}. Tap on teal to help.` : '';
        if (state.boss.attack?.focus !== undefined) {
          if (state.boss.attack.focus >= 0) return '';
          if (!known('tip-weak')) return say('tip-weak', 'Tap a weak point. Rusty aims there.', now);
          return bossTip === 'tip-weak' && now < until ? line : '';
        }
        if (state.boss.attack?.tap) {
          if (!state.boss.attack.tap.open) return '';
          if (!known('tip-burst')) return say('tip-burst', 'Tap the red button 3 times to stun', now);
          return bossTip === 'tip-burst' && now < until ? line : '';
        }
        const marks = state.boss.attack?.marks;
        if (!marks) return '';
        if (!known('tip-boss') && marks.some(m => m.gesture === 'tap')) return say('tip-boss', 'Tap each mark once', now);
        for (const m of marks ?? []) {
          if (!m.open || m.lit >= m.need) continue;
          if (m.gesture === 'slide' && !known('tip-slide')) return say('tip-slide', 'Trace the line to counter', now);
          if (m.gesture === 'hold' && !known('tip-hold')) return say('tip-hold', 'Hold the core to counter', now);
          if (m.gesture === 'order' && !known('tip-order')) return say('tip-order', 'Swipe through the numbers', now);
        }
        if (!marks.some(m => (m.gesture === 'tap' ? 'tip-boss' : 'tip-' + m.gesture) === bossTip)) return '';
        return bossTip && now < until ? line : '';
      }
      if (bossTip) { line = ''; bossTip = null; }
      if (state.spared && (state.waveTick ?? 0) < SPARE_TICKS) return `${state.spared} spare ${state.spared === 1 ? 'card' : 'cards'}: +${Math.round(100 * state.spared * TUNING.spareCard)}% damage`;
      if (now < until && line) return line;
      if (!known('tip-watch')) return say('tip-watch', 'Rusty fights by himself. You choose his upgrades', now);
      if (!known('tip-bomb') && state.threats.some((t) => t.kind === 'bomb')) return say('tip-bomb', 'A bomb! Rusty saves his Power Shot for it', now);
      return '';
    },
  };
}
const FAMILY = 'Pick 3 cards from one family to unlock its skill';
