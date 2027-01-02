import type { FamilyId, Rewards, StageDef, StageId } from '../../contracts';
import { TOUR, nextChest } from '../../data/tour';
import { beaten, nextWorld } from '../../meta/tour';
import { ASCENSION, CARDS, CHAPTERS, FAMILIES, huntOf, lessonOf, retryAssist, STAR_GOALS, starPay, STARTERS, STARTER_STAGES } from '../../data';
import { worldFile } from '../../art/pixel/files';
import { worldOf } from '../../art/pixel/looks';
import { paintCity } from '../../render/game/city';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { gunArt, portrait } from './art';
import { chosenGoal } from '../../data/goal';
import { kitName, tierOf } from './inventory';
import { familySign } from '../game/pictures';
import { bossProgress, chapterOf, finalBoss, frontier, stageBoss, stageBossTraits, stageLook, stageName, stageTrophy, stageTwists, WAVES } from './logic';
import { chestMark, keyed, stepper, type Ctx, type Sheet } from './parts';
import { hasSprite, still, symbol } from './sprite';
import { stageStars, starGoals } from './stars';

const pictures = new Map<string, string>();
/** The same picture as in the battle, painted once for each size. */
function picture(look: StageDef['look'], ratio: number): string {
  const key = `${look}:${ratio}`, had = pictures.get(key);
  if (had) return had;
  const url = paintCity(look, ratio).city.toDataURL('image/jpeg', 0.86);
  pictures.set(key, url);
  return url;
}

/** Pictures of worlds that have come at least once. */
const arrived = new Set<string>();
/** How long a place stays dark before the painted city stands in for its picture, in milliseconds. */
const STAND_IN = 1500;
/** The world behind a stage, or without a picture of it the painted city. `told` hears which of the two it is, again if that changes. */
export function sky(look: StageDef['look'], ratio: number, stage: StageId, told?: (world: boolean) => void): HTMLElement {
  const world = worldOf(stage), file = world && worldFile(world.image), el = h('div', 'pm-sky');
  el.setAttribute('aria-hidden', 'true');
  const show = (real: boolean) => {
    el.classList.toggle('pm-world', real);
    el.style.backgroundImage = `url(${real ? file : picture(look, ratio)})`;
    told?.(real);
  };
  if (!file || arrived.has(file)) { show(!!file); return el; }
  // It nearly always comes at once, so nobody sees the city first.
  el.classList.add('pm-world');
  told?.(true);
  const image = new Image(), timer = window.setTimeout(() => { if (el.isConnected) show(false); }, STAND_IN);
  image.onload = () => { clearTimeout(timer); arrived.add(file); show(true); };
  image.onerror = () => { clearTimeout(timer); show(false); };
  image.src = file;
  return el;
}

/** The medal of the world a stage lies in, or nothing while there is none. */
function medal(stage: StageId): HTMLElement | null {
  const name = `medal/${/^\d/.test(worldOf(stage)?.image ?? '') ? 'world-' : ''}${worldOf(stage)?.image}`;
  return hasSprite(name) ? still(name, 'pm-medal', () => h('span')) : null;
}

/** The waves of a stage as a line with its four crates, filled as far as the player got. `from` animates the last stretch. */
export function waveLine(ctx: Ctx, stage: StageId, reached: number, from = reached): HTMLElement {
  const marks = ctx.meta.info.milestones(stage), at = (wave: number) => `${(wave / WAVES) * 100}%`;
  const next = marks.find((m) => !m.done);
  const line = h('div', 'pm-waves', h('span', 'pm-waves-bar', h('i')), ...marks.map((m) => {
    const el = h('span', `pm-mile ${m.done ? 'done' : ''} ${m === next ? 'next' : ''}`, chestMark(m.crate), h('em', '', m.done ? pic(ICONS.check) : String(m.wave)));
    el.style.left = at(m.wave);
    return el;
  }));
  line.style.setProperty('--reached', String(reached / WAVES));
  line.style.setProperty('--from', String(from / WAVES));
  line.setAttribute('role', 'img');
  line.setAttribute('aria-label', `${reached} of ${WAVES} waves held. ${next ? `The next chest is at wave ${next.wave}` : 'All chests found'}`);
  return line;
}

// Both bars use full health as the scale. The map shows the next starting
// health and the best finish, the report shows the run that just ended.
export function bossBar(stage: StageId, progress: NonNullable<Rewards['boss']>, compact = false) {
  const { left, before, scar } = progress, words = bossProgress(progress);
  const marker = h('i', 'pm-boss-best');
  if (before !== null) {
    marker.style.left = `${before * 100}%`;
    marker.title = words.best!;
    marker.setAttribute('role', 'img');
    marker.setAttribute('aria-label', words.best!);
  }
  const track = h('span', 'pm-boss-track', h('i', 'pm-boss-left'), h('i', 'pm-boss-scar'), before === null ? null : marker);
  track.style.setProperty('--left', `${(compact ? 1 - scar : left) * 100}%`);
  track.style.setProperty('--scar', `${scar * 100}%`);
  const name = stageBoss(stage) ?? 'Boss';
  return h('span', compact ? 'pm-boss-bar compact' : 'pm-boss-bar',
    h('strong', '', name),
    compact ? h('span', '', words.start) : words.badge ? h('b', 'pm-closest', words.badge) : null,
    track, compact ? null : h('span', 'pm-boss-line', words.line));
}

/** A family as a sign in its colour, with its name for whoever cannot see it. */
export const sign = (id: FamilyId) => {
  const el = h('span', 'pm-sign', pic(familySign(id)));
  el.dataset['family'] = id;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', FAMILIES.find((f) => f.id === id)!.name);
  return el;
};
/** The rules of a stage, each with the colours that do well against it. */
const twistList = (id: StageId): HTMLElement | null => {
  const twists = stageTwists(id);
  return twists.length ? h('ul', 'pm-twists', ...twists.map((t) => h('li', '', h('span', '', h('strong', '', t.name), t.text), h('span', 'pm-helps', h('span', 'pm-dim', 'Try'), ...t.helps.map(sign))))) : null;
};

export interface Stages {
  readonly stage: StageId;
  readonly endless: boolean;
  /** Follows a finished run, so Play means what the player just did, or the stage it opened. */
  choose(stage: StageId, endless: boolean): void;
  /** Where Play leads, in one line. A tap opens the map. */
  line(): HTMLElement;
  starters(): Sheet;
  map(): Sheet;
}

export function createStages(ctx: Ctx): Stages {
  const { meta } = ctx;
  let stage: StageId | null = null, endless = false;
  // A loaded or deleted save can close what was chosen before.
  const current = () => meta.info.stages.find((s) => s.open && s.id === stage)?.id ?? nextWorld(meta.save) ?? frontier(meta);
  const isEndless = () => endless && meta.info.features.endless;
  const pick = (id: StageId, noEnd: boolean) => { stage = id; endless = noEnd; ctx.sound('tap'); ctx.sheet(null); };

  const cardsFor = (family: FamilyId) => STARTERS[family]
    .filter((_, i) => meta.save.stagesWon.includes(STARTER_STAGES[i]!))
    .map(id => CARDS.find(card => card.id === id)!);

  function starters(): Sheet {
    return {
      id: 'starters', title: 'Starting cards',
      draw() {
        const two = meta.save.stagesWon.includes(STARTER_STAGES[1]);
        return [
          h('p', 'pm-dim', two ? 'Start every run with two free cards. Switch on the stage map.' :
            'Pick one free card for every run. Switch on the stage map. Clear Stage 20 for a second card.'),
          ...FAMILIES.map(f => {
            const tile = keyed(button('pm-starter', () => {
              if (ctx.act({ kind: 'colour', family: f.id }, 'tap', true)) {
                ctx.sheet(null);
                ctx.refresh();
              }
            }, symbol('family-' + f.id, familySign(f.id)), h('span', '',
              ...cardsFor(f.id).map(card => h('span', '', h('strong', '', card.name), h('span', 'pm-dim', card.text)))),
            h('b', '', f.name)), 'starter-' + f.id);
            tile.dataset['family'] = f.id;
            return tile;
          }),
        ];
      },
    };
  }

  function map(): Sheet {
    let open: StageId | null = null, chapter = chapterOf(current());
    const turn = (by: number) => { 
      const used = document.activeElement?.closest('.pm-chapter');
      chapter += by; open = null; ctx.sound('tap'); ctx.refresh();
      // At the last chapter the arrow just used is closed. The other one takes over.
      if (used && !document.activeElement?.closest('.pm-chapter')) document.querySelector<HTMLElement>('.pm-chapter button:not(:disabled)')?.focus({ preventScroll: true });
    };
    const ascension = (by: number) => {
      const { save } = meta;
      if (!ctx.act({ kind: 'ascension', level: save.ascension + by }, 'tap', true)) return;
      stage = null;
      endless = false;
      open = null;
      chapter = chapterOf(current());
      ctx.refresh();
    };
    return {
      id: 'map', title: 'Where to?',
      draw() {
        const { save, info } = meta;
        const wins = beaten(save), wave = nextChest(save.bestEndless);
        const row = (key: string, look: StageDef['look'] | null, on: boolean, title: string, text: string, tag: HTMLElement | null, press: () => void, ...extra: HTMLElement[]) => {
          const el = keyed(button(`pm-place ${on ? 'on' : ''}`, press, look ? sky(look, 0.45, Number(key.slice(6)) as StageId) : null, h('span', 'pm-place-words', h('strong', '', title), text ? h('span', 'pm-dim', text) : null, ...extra), tag), key);
          if (on) el.setAttribute('aria-current', 'true');
          return el;
        };
        let collapse: (() => void) | undefined;
        const part = CHAPTERS[chapter]!, here = info.stages.filter((s) => s.id >= part.first && s.id <= part.last), done = here.filter((s) => s.won).length;
        const earned = here.reduce((n, s) => n + s.stars.filter(Boolean).length, 0);
        const total = here.length * STAR_GOALS.length;
        const progress = done === here.length ? earned === total ? '★ Mastered · All stars' : `Cleared · ${earned}/${total} stars` : done ? `${done} of ${here.length} won` : part.text;
        const starts = save.colour ? cardsFor(save.colour).map(c => c.name).join(' and ') : '';
        const colours = !info.features.colour ? null : h('section', 'pm-colours', h('strong', '', 'Starting cards'),
          h('span', 'pm-dim', save.colour ? `Free every run · ${starts}. Tap a family to switch.` : 'Pick a family for a free starting card. Switch any time.'),
          h('div', '', ...FAMILIES.map((f) => {
            const el = keyed(button(`pm-colour ${save.colour === f.id ? 'on' : ''}`, () => { ctx.act({ kind: 'colour', family: f.id }, 'tap', true); ctx.refresh(); }, symbol(`family-${f.id}`, familySign(f.id)), h('span', '', f.name)), `colour-${f.id}`);
            el.dataset['family'] = f.id;
            el.setAttribute('aria-pressed', String(save.colour === f.id));
            return el;
          })));
        return [
          info.features.ascension ? h('div', 'pm-ascension', stepper('Lower Ascension', ICONS.left, save.ascension > 0, () => ascension(-1), 'asc-down'),
            h('span', '', save.ascension ? `Ascension ${save.ascension}: ${wins.length} of ${TOUR.length} worlds beaten` : 'Ascension off'),
            stepper('Higher Ascension', ICONS.right, save.ascension < Math.min(ASCENSION.length, save.ascensionBest + 1), () => ascension(1), 'asc-up')) : null,
          isEndless() ? null : waveLine(ctx, current(), info.stages.find((s) => s.id === current())!.best),
          colours,
          h('div', 'pm-chapter', stepper('Chapter before', ICONS.left, chapter > 0, () => turn(-1), 'chapter-down'),
            h('span', '', medal(part.first), h('strong', '', `Chapter ${chapter + 1}: ${part.name}`), save.ascension ? null : h('span', 'pm-dim', progress)),
            stepper('Next chapter', ICONS.right, chapter < CHAPTERS.length - 1, () => turn(1), 'chapter-up')),
          here.some(s => s.open) ? keyed(button('pm-quiet pm-story-again', () => { ctx.sound('tap'); ctx.story(chapter); }, 'Read the story'), `story-${chapter}`) : null,
          ...here.map((s) => {
            const left = info.milestones(s.id).filter((m) => !m.done).length, boss = stageBoss(s.id);
            const set = huntOf(s.id), gun = info.guns.find(g => g.gun === s.gun);
            const drop = gun ? `Boss has: ${gun.name}` : `${set === chosenGoal(save) ? '★ ' : ''}Drops ${kitName(set)} gear`;
            const picture = gun ? gunArt(gun.gun, save.worn.gun ? tierOf(save.worn.gun) : 1) : portrait(set, 1);
            const tour = save.ascension && TOUR.includes(s.id);
            const mark = tour ? h('span', 'pm-left', pic(ICONS.ascension), wins.includes(s.id) ? 'Won' : chestMark('prime')) : null;
            mark?.setAttribute('aria-label', wins.includes(s.id) ? 'Ascension won' : 'Ascension, Prime chest');
            const tag = h('span', 'pm-place-tag', mark ?? stageStars(s.stars),
              !s.open ? symbol('lock', ICONS.padlock) : left ? h('span', 'pm-left', chestMark('salvage'), `x${left}`) : null);
            const goals = starGoals(STAR_GOALS.map(({ text }, i) => ({ text, have: s.stars[i]!, fresh: false })));
            const choose = s.open ? keyed(button('pw-plate pw-main', () => pick(s.id, false), `Choose stage ${s.id}`), `choose-${s.id}`)
              : h('p', 'pm-dim', `Win stage ${s.id - 1} to open`);
            const twists = stageTwists(s.id).map((t) => t.name).join(' and ');
            const lesson = Math.round(100 * lessonOf(save.losses[s.id], s.id));
            const assist = s.won || save.ascension ? 0 : retryAssist(s.id, save.losses[s.id]);
            const traits = stageBossTraits(s.id);
            const scar = save.scars[s.id];
            const progress = scar === undefined || Math.round(100 * scar) < 1 ? [] : [bossBar(s.id, { scar, left: 1 - scar, before: save.bossLeft[s.id] ?? null }, true)];
            const cue = s.open && !s.won ? finalBoss(s.id, !save.ascension)?.text : null;
            const detail = h('div', 'pm-place-detail',
              traits.length ? h('div', 'pm-boss-traits', h('strong', '', boss),
                ...traits.map((t) => h('p', 'pm-dim', h('b', '', t.name), ' · ', t.text))) : null,
              cue ? h('p', 'pm-prize', h('span', '', h('strong', '', boss), ' · ', cue)) : null,
              twistList(s.id),
              assist ? h('p', 'pm-prize', `Retry bonus · +${Math.round(100 * assist)}% base damage`) : null,
              lesson ? h('p', 'pm-prize', pic(ICONS.battle), h('span', '', h('strong', '', 'Lessons '), `+${lesson}% damage here until you win`)) : null,
              h('p', 'pm-prize', symbol('trophy', ICONS.goals), h('span', '', h('strong', '', s.won ? 'Trophy won ' : 'Trophy '), stageTrophy(s.id))), goals,
              h('p', 'pm-dim', s.stars.every(Boolean) ? 'All stars earned' : `${starPay(s.id)} coins per new star · All three earn a Prime chest`), choose);
            const place = row(`stage-${s.id}`, stageLook(s.id), !isEndless() && s.id === current(),
              `${s.id}. ${stageName(s.id)}`, scar !== undefined ? twists : s.best && !s.won ? `${twists || boss}. Best: ${s.best} of ${WAVES} waves` : `${twists ? `${twists}. ` : ''}${boss ?? 'No boss'}`, tag, () => {
                ctx.sound('tap');
                const expand = detail.hidden;
                collapse?.();
                if (!expand) return;
                show(true);
                entry.scrollIntoView({ block: 'nearest' });
              }, h('span', 'pm-drop-set', picture, drop), ...progress);
            const show = (on: boolean) => {
              detail.hidden = !on;
              place.setAttribute('aria-expanded', String(on));
              open = on ? s.id : null;
              collapse = on ? () => show(false) : undefined;
            };
            if (s.id === open) show(true); else { detail.hidden = true; place.setAttribute('aria-expanded', 'false'); }
            if (!s.open) {
              place.classList.add('locked');
              place.setAttribute('aria-label', `Stage ${s.id}, ${stageName(s.id)}, locked, ${drop}, 0 of ${s.stars.length} stars`);
            }
            const entry = h('div', 'pm-stage-entry', place, detail);
            return entry;
          }),
          info.features.endless ? row('endless', null, isEndless(), 'Endless', wave ? `Next chest: wave ${wave}` : `Best: wave ${save.bestEndless}`, null, () => pick(current(), true)) : null,
        ];
      },
    };
  }

  return {
    starters,
    get stage() { return current(); },
    get endless() { return isEndless(); },
    map,
    choose(next, noEnd) { stage = next; endless = noEnd; },
    line() {
      const { save, info } = meta, id = current(), noEnd = isEndless(), where = noEnd ? 'Endless' : `Stage ${id}`;
      const wave = nextChest(save.bestEndless);
      const name = noEnd ? wave ? `Next chest: wave ${wave}` : `Best: wave ${save.bestEndless}` : stageName(id);
      const el = keyed(button('pm-where', () => { ctx.sound('tap'); ctx.sheet(map()); },
        h('strong', '', where), h('span', '', name, !noEnd && stageTwists(id).length ? `: ${stageTwists(id).map((t) => t.name).join(' and ')}` : null, info.features.ascension && save.ascension && !noEnd ? `, Ascension ${save.ascension}` : null), pic(ICONS.right)), 'map');
      el.setAttribute('aria-label', `${where}, ${name}. ${noEnd ? '' : [...stageTwists(id).map((t) => `${t.name}. `), save.ascension ? `Ascension ${save.ascension}. ` : ''].join('')}Choose another`);
      return el;
    },
  };
}
