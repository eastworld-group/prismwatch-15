import { FINISH } from '../../render/game/finish';
import { comparison } from './change';
import { starsOf } from '../../meta/mythic';
import type { CrateId, ItemKey } from '../../contracts';
import { CRATES, WONDER_TIER } from '../../data';
import { buzz } from '../buzz';
import { button, dialog, h } from '../game/dom';
import { isWonder, itemDef, pieceView, powersAt, tierOf } from './inventory';
import { itemArt } from './art';
import { merge } from './moment';
import { calm, cratePic, replay, type Ctx } from './parts';

/** From this tier on a piece stops the show for a moment. */
const RARE = 3;
const FIRST_MS = 520, STEP_MS = 340, RARE_MS = 950;

export interface Opening {
  readonly el: HTMLElement;
  /** Opens these one after the other, or all at once if the player likes. */
  show(queue: readonly CrateId[], opened?: (count: number) => void): void;
  /** Tap anywhere: open it, show the rest at once, or go on. */
  next(): void;
  hide(): void;
  focus(): void;
}

export function createOpening(ctx: Ctx, closed: () => void): Opening {
  const { el, heading } = dialog('pm-opening', 'pm-opening-title', '');
  let queue: CrateId[] = [], timers: number[] = [], finish: (() => void) | null = null, opened = false, tell: ((count: number) => void) | undefined;
  const stop = () => { timers.forEach((t) => clearTimeout(t)); timers = []; finish = null; };
  const later = (ms: number, run: () => void) => { timers.push(window.setTimeout(run, ms)); };

  function shut(): void {
    stop();
    opened = false;
    const id = queue[0]!;
    heading.textContent = CRATES[id].name;
    el.dataset['state'] = 'shut';
    el.dataset['tier'] = '';
    const left = queue.length - 1;
    el.replaceChildren(h('header', '', heading, h('p', 'pm-dim', left ? `${left} more after this` : `${CRATES[id].pieces} pieces inside`)),
      h('div', 'pm-opening-stage', h('span', 'pm-rays'), cratePic(id)),
      h('p', 'pm-tap', 'Tap to open'),
      h('div', 'pm-foot-row', left ? button('pw-plate pw-side', () => open(queue.length), `Open all ${queue.length}`) : null, button('pw-plate pw-main', () => open(1), 'Open')),
      button('pm-quiet', () => done(), 'Keep it for later'));
  }

  /** The loot is in the save before anything moves, so closing the game here loses nothing. */
  function open(count: number): void {
    const last = queue[0]!, pieces: ItemKey[] = [], before = ctx.meta.save, { worn, guns } = before;
    for (const id of queue.splice(0, count)) pieces.push(...(ctx.meta.openCrate(id) ?? []));
    tell?.(count);
    if (!pieces.length) { done(); return; }
    opened = true;
    ctx.sound(last === 'prime' ? 'chest-prime' : 'crate');
    // The best comes last.
    const weapon = (key: ItemKey) => itemDef(key).slot === 'gun';
    pieces.sort((a, b) => tierOf(a) - tierOf(b) || Number(weapon(a)) - Number(weapon(b)));
    const seen = new Set<string>(guns);
    const { bag } = ctx.meta.info, now = ctx.meta.save.worn;
    const places = pieces.map((k, i) => {
      const { slot } = itemDef(k);
      if (now[slot] === k && worn[slot] !== k && pieces.indexOf(k) === i) return 'Worn now';
      return bag.find(b => b.item === k)?.merges ? 'Can merge' : 'In the bag';
    });
    const tiles = pieces.map((key, i) => {
      const v = pieceView(key), { kind } = itemDef(key), gun = weapon(key);
      const fresh = gun && !seen.has(kind);
      seen.add(kind);
      const li = h('li', gun ? 'pm-loot-gun wait' : 'wait', itemArt(key),
        h('div', '', gun ? h('span', 'pm-eyebrow', fresh ? h('strong', 'pm-new', 'NEW') : null, v.type) : null,
          h('strong', 'pm-tier-name', v.name), gun ? h('em', 'pm-focus-word', v.word) : null,
          h('span', places[i] === 'Worn now' ? 'worn' : 'pm-dim', places[i]!)));
      li.dataset['tier'] = String(v.tier);
      return li;
    });
    const grid = h('ul', `pm-loot ${pieces.some(weapon) ? 'with-guns' : ''} ${pieces.length > 6 ? 'many' : ''}`, ...tiles), scroll = h('div', 'pm-scroll', grid), foot = h('div', 'pm-foot-row wait', ...buttons());
    // Not to be pressed before it can be seen.
    foot.inert = true;
    heading.textContent = count > 1 ? `${count} chests` : CRATES[last].name;
    el.dataset['state'] = 'open';
    el.replaceChildren(h('header', '', heading, h('p', 'pm-dim', `${pieces.length} items`)), h('span', 'pm-rays'), h('div', `pm-opening-stage small ${pieces.length > 6 ? 'many' : ''}`, cratePic(last, 'open')), scroll, foot);

    // By its place in the grid: while it flies in, the piece itself is somewhere else.
    const show = (li: HTMLElement) => { scroll.scrollTop = li.offsetTop + li.offsetHeight - scroll.clientHeight; };
    const reveal = (i: number) => {
      const li = tiles[i]!, tier = tierOf(pieces[i]!);
      li.classList.remove('wait');
      li.classList.add('in');
      show(li);
      if (tier < RARE) { ctx.sound('count'); return; }
      ctx.sound('unlock');
      el.dataset['tier'] = String(tier);
      replay(el, 'glory');
      if (ctx.meta.save.settings.vibration) buzz(30);
    };
    // Compare against the slot before opening, even if the chest auto-equipped
    // the find. A single tap can skip the whole queue to the saved loot.
    const previous = { ...worn };
    const prizes = pieces.flatMap((item, i) => {
      const slot = itemDef(item).slot, old = previous[slot];
      const better = !old || tierOf(item) > tierOf(old);
      if (better) previous[slot] = item;
      return better || isWonder(item) ? [{ item, i, old: better ? old : null, better }] : [];
    });
    const featured = new Set(prizes.map(p => p.i));
    const complete = () => {
      stop();
      el.querySelector('.pm-wonder')?.remove();
      for (const tile of tiles) tile.classList.remove('wait');
      foot.classList.remove('wait');
      foot.inert = false;
      ctx.guard();
      show(tiles.at(-1)!);
      heading.focus({ preventScroll: true });
    };
    function prize(n: number) {
      const p = prizes[n];
      if (!p) { complete(); return; }
      const { item, old, better } = p, tier = tierOf(item);
      const reveal = better ? comparison({ item, old, oldStars: starsOf(before, old) }) : null;
      const { stage, onward } = wonderStage(item, reveal);
      el.append(stage);
      ctx.sound(tier > WONDER_TIER ? 'chest-mythic' : tier === WONDER_TIER ? 'chest-legendary' : 'unlock');
      onward.focus({ preventScroll: true });
      // Rare finds stay twice as long, so there is time to read them. A tap goes on at once.
      later((reveal?.ms ?? FINISH[tier].ms) * (tier >= WONDER_TIER ? 2 : 1), () => {
        stage.remove();
        tiles[p.i]!.classList.remove('wait');
        prize(n + 1);
      });
    }
    finish = complete;
    if (calm() || !ctx.meta.save.settings.flashes) { prize(0); return; }
    // Many crates at once do not take many times as long.
    const rares = pieces.filter((k) => tierOf(k) >= RARE).length, step = Math.max(70, Math.min(STEP_MS, 2400 / pieces.length)), pause = Math.min(RARE_MS, (RARE_MS * 4) / Math.max(1, rares));
    let at = featured.size === pieces.length ? 0 : FIRST_MS;
    pieces.forEach((key, i) => { if (featured.has(i)) return; const rare = tierOf(key) >= RARE; if (rare) at += pause * 0.25; later(at, () => reveal(i)); at += rare ? pause : step; });
    if (at) later(at + 120, () => prize(0));
    else prize(0);
  }

  /** The biggest moment of the game: the piece alone, its name and its power. A tap anywhere goes on, and so does the button, for whoever cannot see or tap. */
  function wonderStage(key: ItemKey, reveal: ReturnType<typeof comparison> | null): { stage: HTMLElement; onward: HTMLElement } {
    const v = pieceView(key), powers = powersAt(key), sleeping = v.tier > ctx.meta.info.limits.tier;
    const words = h('div', 'pm-wonder-words', h('p', 'pm-wonder-tier', v.tierName), h('strong', 'pm-wonder-name', v.name), reveal?.caption ?? null,
        ...(powers.length ? powers.map(p => h('p', 'pm-wonder-power', p.text)) : [h('p', 'pm-wonder-power', v.bonus)]),
        sleeping ? h('p', 'pm-dim', powers.length ? 'Its strength wakes up as you win stages. Its power works now.' : 'Its strength wakes up as you win stages.') : null);
    const onward = button('pm-tap', () => view.next(), 'Tap to go on'), stage = h('div', 'pm-wonder', h('span', 'pm-rays'), reveal?.pair ?? h('div', 'pm-wonder-art', itemArt(key)), words, onward);
    stage.dataset['tier'] = String(v.tier);
    words.id = 'pm-wonder-words';
    onward.setAttribute('aria-describedby', words.id);
    return { stage, onward };
  }

  function buttons(): HTMLElement[] {
    const { merges } = ctx.meta.info;
    if (queue.length) return [button('pw-plate pw-side', () => done(), 'Done'), button('pw-plate pw-main', () => { ctx.sound('tap'); shut(); }, `Next chest, ${queue.length} left`)];
    return [
      ...(merges ? [button('pw-plate pw-side', () => { view.hide(); closed(); merge(ctx); }, `Merge all, ${merges}`)] : []),
      button('pw-plate pw-main', done, 'Done'),
    ];
  }
  const done = () => { ctx.sound('tap'); view.hide(); closed(); };

  const view: Opening = {
    el,
    show(next, heard) { if (!next.length) return; queue = [...next]; tell = heard; el.hidden = false; shut(); },
    next() {
      if (!opened) open(1);
      else if (finish) finish();
      else if (queue.length) { ctx.sound('tap'); shut(); } else done();
    },
    hide() { stop(); el.hidden = true; el.replaceChildren(); },
    focus() { heading.focus({ preventScroll: true }); },
  };
  return view;
}
