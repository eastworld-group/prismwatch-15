import type { FamilyId, StageId } from '../../contracts';
import { BUILD_GIFT, buildLog, FAMILIES, nextBuild, PLANS_FROM, wishOf } from '../../data';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { familySign } from '../game/pictures';
import { flagRetry } from '../game/retry';
import { keyed, type Ctx } from './parts';

const nameOf = (id: FamilyId) => FAMILIES.find(f => f.id === id)!.steps[1].name;
const sentence = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/** Before his third run there is no build to pick, so nothing here is worth showing. */
export const showBuilds = ({ meta }: Ctx) => !!meta.save.worn.gun && meta.save.runs >= PLANS_FROM;

/** Seven signs in a row: grey until the build was finished once, with a tick once it has won. */
export function buildRow(ctx: Ctx, fresh?: FamilyId): HTMLElement {
  const row = h('ul', 'pm-build-row');
  for (const { family, made, won } of buildLog(ctx.meta.save)) {
    const f = FAMILIES.find(x => x.id === family)!;
    const li = h('li', `${made ? 'made' : ''} ${won ? 'won' : ''} ${fresh === family ? 'fresh' : ''}`, pic(familySign(family)), won ? pic(ICONS.check) : null);
    li.dataset['family'] = family;
    li.style.setProperty('--tone', f.colour);
    li.setAttribute('role', 'img');
    li.setAttribute('aria-label', `${nameOf(family)}, ${won ? 'won with it' : made ? 'finished' : 'not finished yet'}`);
    row.append(li);
  }
  return row;
}

/** Marks a build, so the next run offers it. A second tap takes the mark away. */
function tryButton(ctx: Ctx, family: FamilyId, className: string, stage?: StageId): HTMLElement {
  const { meta } = ctx, words = () => wishOf(meta.save) === family ? '✓ Next run' : 'Try next', label = () => `${words()}: ${nameOf(family)}`;
  const el = keyed(button(className, () => {
    const on = wishOf(meta.save) !== family;
    ctx.act({ kind: 'wish', family: on ? family : null }, 'tap', true);
    if (stage) flagRetry(stage, on ? family : null);
    el.textContent = words();
    el.setAttribute('aria-label', label());
    el.setAttribute('aria-pressed', String(on));
    if (!stage) ctx.refresh();
  }, words()), `wish-${family}`);
  el.setAttribute('aria-pressed', String(wishOf(meta.save) === family));
  el.setAttribute('aria-label', label());
  return el;
}

/** On the run report: what he built, how many of the seven he has, and one build to try next. */
export function buildReport(ctx: Ctx, stage: StageId | undefined, build?: { readonly family: FamilyId; readonly made: boolean; readonly won: boolean }): HTMLElement | null {
  if (!showBuilds(ctx)) return null;
  const { save } = ctx.meta, next = wishOf(save) ?? nextBuild(save, build?.family), log = buildLog(save), won = log.filter(b => b.won).length;
  const title = build ? `${build.won ? 'First win with' : build.made ? 'New build:' : 'Your build:'} ${nameOf(build.family)}` : 'No build finished this time';
  return h('section', `pm-builds ${build?.made || build?.won ? 'new' : ''}`,
    h('header', '', h('strong', '', title), h('span', 'pm-dim', `Won with ${won} of ${log.length}`)),
    buildRow(ctx, build?.family),
    next ? h('div', 'pm-build-next', h('span', '', h('strong', '', nameOf(next)), h('span', 'pm-dim', sentence(BUILD_GIFT[next]))), tryButton(ctx, next, 'pw-plate pw-side pm-build-try', stage)) : null);
}

/** The whole collection, on the Rewards page. */
export function buildList(ctx: Ctx): HTMLElement {
  return h('ul', 'pm-orders pm-build-list', ...buildLog(ctx.meta.save).map(({ family, made, won }) => {
    const f = FAMILIES.find(x => x.id === family)!;
    const li = h('li', `pm-order ${made ? 'made' : ''}`, pic(familySign(family)), h('span', 'pm-order-text', h('strong', '', nameOf(family)), `Fill 6 ${f.name} dots: ${BUILD_GIFT[family]}`,
      h('span', 'pm-build-state', won ? '✓ Won with it' : made ? 'Finished. Now win with it' : 'Not finished yet')), tryButton(ctx, family, 'pm-build-pick'));
    li.style.setProperty('--tone', f.colour);
    li.dataset['family'] = family;
    return li;
  }));
}
