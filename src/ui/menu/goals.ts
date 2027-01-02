import { buildLog, ECONOMY } from '../../data';
import { buildList, showBuilds } from './builds';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { PATROL } from './icons';
import { patrolOffer, unexplained } from './logic';
import { disclosure, amount, group, introLine, keyed, meter, price, type Ctx, type Screen } from './parts';

/** How many unfinished achievements show before "Show all". */
const CLOSE = 5;

export function createGoals(ctx: Ctx): Screen {
  const details = disclosure(ctx, 'Achievements and builds');
  const { meta } = ctx;
  let intro: ReturnType<typeof unexplained> = null, all = false;
  const count = (have: number, need: number) => h('span', 'pm-goal-count', `${amount(have)} / ${amount(need)}`);

  function patrol(): HTMLElement | null {
    const { info, save } = meta;
    if (!info.features.patrol) return null;
    const now = Date.now(), { coins, full, perHour, battles } = info.patrol(now), out = save.patrolSince > 0, { hours } = ECONOMY.patrol;
    const upgrade = patrolOffer(meta, now)?.upgrade;
    const { gun } = info.slots;
    const inspect = gun.item && gun.cost !== null && save.coins >= gun.cost && out
      ? keyed(button('pw-plate pw-side', () => { ctx.sound('tap'); ctx.weapons(); },
        `View weapon level ${gun.level + 1} · ${amount(gun.cost)} coins`), 'patrol-upgrade') : null;
    const claim = keyed(button('pw-plate pw-main', () => { ctx.burst('patrol'); ctx.act({ kind: 'claim-patrol', now: Date.now() }, out ? 'buy' : 'tap'); }, out ? h('span', '', 'Collect') : 'Send it out', out ? price(coins, true) : null), 'claim');
    claim.disabled = out && now >= save.patrolSince && (coins === 0 || battles > 0);
    return keyed(h('section', `pm-patrol ${full ? 'full' : ''}`, pic(PATROL), h('div', '', h('h2', '', 'Patrol'), h('p', 'pm-dim', full ? 'Back with a full bag. Nothing is lost by waiting' : battles && coins ? `Finish ${battles === 1 ? 'a battle' : `${battles} battles`} to collect` : `${amount(perHour)} coins an hour while you are away, for up to ${hours} hours`)),
      meter(coins, perHour * hours),
      upgrade ? h('p', 'pm-funding', `Collect to afford weapon level ${upgrade.level} · ${amount(upgrade.cost)} coins`) : null,
      claim, inspect), 'patrol');
  }

  return {
    title: 'Missions',
    enter() { details.reset(); all = false; intro = unexplained(meta, 'goals'); },
    draw() {
      const { info } = meta;
      const orders = info.orders.map((o) => h('li', 'pm-order', h('span', 'pm-order-text', o.text), price(o.coins, true), meter(o.progress, o.need), count(o.progress, o.need)));
      const left = info.achievements.filter((a) => !a.done).sort((a, b) => b.have / b.need - a.have / a.need), done = info.achievements.filter((a) => a.done);
      const goal = (a: (typeof left)[number]) => h('li', `pm-order ${a.done ? 'done' : ''}`, h('span', 'pm-order-text', h('strong', '', a.name), a.text), a.done ? h('span', 'pm-yours', pic(ICONS.check), 'Done') : price(a.coins, true), a.done ? null : meter(a.have, a.need), a.done ? null : count(a.have, a.need));
      const more = left.length > CLOSE || done.length ? keyed(button('pm-quiet', () => { all = !all; ctx.sound('tap'); ctx.refresh(); }, all ? 'Show fewer' : 'Show all'), 'all') : null;
      return {
        body: [
          introLine(intro), patrol(),
          orders.length ? group('Missions', h('ul', 'pm-orders', ...orders)) : null,
          details.control(),
          details.open && showBuilds(ctx) ? group(`Builds, won with ${buildLog(meta.save).filter(b => b.won).length} of 7`, buildList(ctx)) : null,
          details.open ? group(`Achievements, ${done.length} of ${info.achievements.length}`, h('ul', 'pm-orders', ...(all ? [...left, ...done] : left.slice(0, CLOSE)).map(goal)), more) : null,
        ],
      };
    },
  };
}
