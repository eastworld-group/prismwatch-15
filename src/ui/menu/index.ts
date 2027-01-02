import '../game/game-ui.css';
import './menu.css';
import './home.css';
import './screens.css';
import './moments.css';
import './living.css';
import './items.css';
import './rack.css';
import './pixel.css';
import './finish.css';
import { watchFinishes } from './art';
import type { Menu, MenuActions, Meta } from '../../contracts';
import { nextWorld } from '../../meta/tour';
import { button, dialog, h, pic, watchSafeArea } from '../game/dom';
import { ICONS } from '../game/icons';
import { wirePresses } from '../game/presses';
import { createChoices } from './choices';
import { snapParts } from './snap';
import { createCrates } from './crates';
import { CRATE_ART } from './icons';
import { createGain } from './gain';
import { createGoals } from './goals';
import { createGuide } from './guide';
import { createHome } from './home';
import { calls, groupOf, GROUPS, landing, mustChoose, openTabs, seenId, unexplained, waits, type Group, type Tab } from './logic';
import { setSeen } from '../../data/goal';
import { createMoment, firstSet, isBig } from './moment';
import { createOpening } from './opening';
import { FLOAT_MS, amount, calm, coinPic, counter, fill, keyed, replay, type Ctx, type Screen } from './parts';
import { framePixels } from './sprite';
import { createItems } from './items';
import { weaponSheet } from './rack';
import { createRobots } from './robots';
import { createResults } from './results';
import { createSettings } from './settings';
import { createSheet } from './sheet';
import { createEnding } from './ending';
import { createIntro } from './intro';
import { createStory } from './story';
import { CHAPTER_ENDS, CHAPTERS, doneId, ENDING_ID, INTRO_ID, STAGES, STORY, storyId, storyOf } from '../../data';
import { createStages } from './stage';
import { createWall } from './wall';

type Place = Tab | 'settings' | 'guide';
const isSide = (place: Place): place is 'settings' | 'guide' => place === 'settings' || place === 'guide';
const TAB_NAMES: Record<Tab, string> = { items: 'Items', robots: 'Crew', wall: 'Wall', home: 'Home', crates: 'Chests', goals: 'Missions' };
const GROUP_NAMES: Record<Group, string> = { rusty: 'Rusty', home: 'Home', rewards: 'Rewards' };
const GROUP_ICONS: Record<Group, string> = { rusty: ICONS.ascension, home: ICONS.robots, rewards: CRATE_ART.salvage };
/** A tap meant for the battle must not land on a result, nor one meant for a button on what it opens. */
const RESULT_PAUSE = 450, MOMENT_PAUSE = 350, STORY_PAUSE = 400, CRATE_PAUSE = 250;
/** Changes that get the large sign. A merge has a picture of its own. */
const SIGNED: readonly string[] = ['first-gun', 'wear', 'wear-best', 'level-slot', 'level-all', 'level-turret', 'refund', 'partner', 'place', 'build-hero', 'buy-turret'];
/** How often the open patrol screen looks for new coins. */
const PATROL_LOOK = 5000;

export function createMenu(parent: HTMLElement, meta: Meta, actions: MenuActions): Menu {
  let place: Place = 'home', before: Tab = 'home', bursts: string[] = [], toTop = false, inSheet = false;
  /** The page seen last in each group. */
  const last: Partial<Record<Group, Tab>> = {};
  framePixels(document.documentElement);
  const sound = actions.sound.bind(actions);

  // ---------- Frame ----------
  const coinText = h('span'), title = h('h1'), side = h('span', 'pm-side');
  title.tabIndex = -1;
  const coins = counter(coinText, meta.save.coins), purse = h('div', 'pm-coins', coinPic(), coinText);
  purse.setAttribute('role', 'img');
  const head = h('header', 'pm-head', purse, title, side);
  const body = h('div', 'pm-scroll'), foot = h('div', 'pm-foot-slot'), nav = h('nav', 'pm-tabs');
  nav.setAttribute('aria-label', 'Menu');
  const pages = h('div', 'pm-pages');
  pages.setAttribute('role', 'group');
  pages.setAttribute('aria-label', 'Pages');
  const sheet = createSheet(() => { sound('back'); ctx.sheet(null); });
  const frame = h('div', 'pm-frame', head, pages, body, foot, nav, sheet.el);

  // A moment takes the focus. What was pressed gets it back.
  let pressed = '', opener = '';
  const focused = () => document.activeElement instanceof HTMLElement ? document.activeElement.dataset['key'] ?? '' : '';
  const moment = createMoment(() => sound('tap'), () => { settle(200); draw(); focusKey(pressed); gain.release(); });
  const gain = createGain(calm);
  const ask = dialog('pm-ask', 'pm-ask-title', '');
  let answer: (() => void) | null = null, otherwise: (() => void) | undefined;
  const askText = h('p'), no = button('pw-plate pw-main', () => closeAsk(false)), yes = button('pw-plate pw-side pw-danger', () => closeAsk(true));
  ask.el.append(h('div', 'pm-ask-box', ask.heading, askText, h('div', 'pm-two', no, yes)));
  const closeAsk = (sure: boolean) => {
    const run = answer;
    answer = null;
    ask.el.hidden = true;
    settle();
    if (sure) run?.(); else { sound('back'); otherwise?.(); }
  };

  const ctx: Ctx = {
    meta, sound,
    act(action, name, quiet = false) {
      const was = meta.info, ok = meta.act(action), more = meta.info.power - was.power;
      if (!ok) { if (action.kind !== 'seen') sound('refuse'); bursts = []; }
      else if (name) { sound(name); }
      if (ok && (action.kind === 'first-gun' || (action.kind === 'wear' && action.slot === 'gun')) && results.el.hidden) armed = true;
      if (!quiet) draw();
      if (ok && !root.hidden) {
        if (SIGNED.includes(action.kind)) gain.note(was, meta.info, action.kind);
        else if (more > 0 && !['merge', 'merge-all', 'fuse'].includes(action.kind) && results.el.hidden) { if (place === 'home') home.cheer(more); else float(more); }
      }
      return ok;
    },
    refresh: () => draw(),
    go,
    guide(chapter) { guide.open(chapter); go('guide'); },
    play() {
      if (mustChoose(meta)) { ctx.chooseWeapon(); return; }
      const run = actions.waiting(), begin = () => start(stages.stage, stages.endless);
      if (run) ctx.ask({ title: 'Start a new run?', text: `The one waiting at wave ${run.wave} would be lost.`, yes: 'New run', no: 'Keep it' }, begin); else begin();
    },
    waiting: () => actions.waiting(),
    resume() { sound('tap'); actions.resume(); },
    moment(m) {
      if (root.hidden) return;
      if (moment.el.hidden) pressed = focused();
      sheet.show(null);
      gain.hold();
      moment.show(m);
      settle(m.change && !isBig(m) ? 0 : MOMENT_PAUSE);
    },
    ask(question, run, not) {
      ask.heading.textContent = question.title;
      askText.textContent = question.text;
      no.textContent = question.no;
      yes.textContent = question.yes;
      yes.className = question.primary ? 'pw-btn pw-plate pw-main' : 'pw-btn pw-plate pw-side pw-danger';
      no.className = question.primary ? 'pw-btn pw-plate pw-side' : 'pw-btn pw-plate pw-main';
      keyed(yes, 'confirm');
      keyed(no, 'cancel');
      answer = run;
      otherwise = not;
      ask.el.hidden = false;
      settle(200);
    },
    sheet(next) {
      const was = sheet.id;
      if (next && !was) opener = focused();
      sheet.show(next); settle(); draw();
      if (!next && was) focusKey(opener);
    },
    openCrates(queue, opened) { opening.show(queue, opened); settle(CRATE_PAUSE); },
    guard: () => presses.rearm(moment.el.hidden ? undefined : 0),
    weapons(preview) {
      const elsewhere = place !== 'items';
      if (elsewhere) go('items');
      ctx.sheet(weaponSheet(ctx, preview));
      // The button that led here is on a page that is gone.
      if (elsewhere) opener = 'slot-gun';
      ctx.guard();
    },
    chooseColour() { ctx.sheet(stages.starters()); },
    chooseWeapon() {
      if (root.hidden || !choice.el.hidden || !mustChoose(meta)) return;
      if (!sheet.id) opener = focused();
      sheet.show(null); choice.show(); settle(CRATE_PAUSE);
    },
    story(chapter) {
      const after = () => { settle(); focusKey(`story-${chapter}`); };
      const tell = () => { settle(); story.show(STORY[chapter]!, chapter + 1, chapter === STORY.length - 1 && meta.save.stagesWon.includes(STAGES.at(-1)!.id)
        ? () => { ending.show(after); settle(STORY_PAUSE); }
        : CHAPTER_ENDS[chapter] && meta.save.stagesWon.includes(CHAPTERS[chapter]!.last) ? () => { story.show(STORY[chapter]!, chapter + 1, after, CHAPTER_ENDS[chapter]); settle(STORY_PAUSE); }
        : after); settle(STORY_PAUSE); };
      // The first chapter begins where the game begins.
      if (chapter) tell(); else { intro.show('Next', tell); settle(STORY_PAUSE); }
    },
    burst(...keys) { bursts.push(...keys); },
    toTop() { toTop = true; },
  };
  const opening = createOpening(ctx, () => { settle(200); draw(); });
  const choice = createChoices(ctx, () => { settle(200); draw(); focusKey(opener); });
  const stages = createStages(ctx), home = createHome(ctx, stages);
  const guide = createGuide(ctx);
  const screens: Record<Place, Screen> = {
    home, guide, items: createItems(ctx), robots: createRobots(ctx, stages), wall: createWall(ctx), crates: createCrates(ctx), goals: createGoals(ctx),
    settings: createSettings(ctx, () => { stages.choose(1, false); go('home'); }),
  };
  const results = createResults(ctx, () => go('home'), start);

  const ending = createEnding(() => sound('tap'), () => meta, () => settle(STORY_PAUSE));
  const blip = () => sound('count');
  const story = createStory(() => sound('tap'), blip, () => meta.info.outfit), intro = createIntro(() => sound('tap'), blip);
  const root = h('div', 'pw-ui pm-ui', h('div', 'pm-fit', frame, results.el, choice.el, opening.el, moment.el, story.el, ending.el, intro.el, ask.el, gain.el));
  root.hidden = true;
  parent.append(root);
  watchFinishes(root);
  watchSafeArea(root);
  root.addEventListener('pointerdown', (e) => { inSheet = e.target instanceof Node && sheet.el.contains(e.target); }, true);
  /** A tap on nothing in particular, or Escape: one step on or back. */
  function step(key: boolean): void {
    if (!ask.el.hidden) { if (key) closeAsk(false); }
    else if (!intro.el.hidden) intro.next();
    else if (!ending.el.hidden) { if (key || ending.el.dataset['scene'] !== 'credits') ending.next(); }
    else if (!story.el.hidden) story.next();
    else if (!moment.el.hidden) moment.next();
    else if (!opening.el.hidden) opening.next();
    else if (!choice.el.hidden) { if (key) choice.back(); }
    else if (!results.el.hidden) results.skip();
    else if (sheet.id) { if (key || !inSheet) { sound('back'); ctx.sheet(null); } }
    else if (key && place !== 'home') { sound('back'); go(isSide(place) ? before : 'home'); }
  }
  const presses = wirePresses(root, { strict: () => true, elsewhere: () => step(false) });
  // The patrol earns while its screen is open, and while the game is in the background.
  let earned = 0;
  const patrolled = () => {
    if (root.hidden || document.hidden || place !== 'goals' || presses.anyHeld) return;
    const { coins } = meta.info.patrol(Date.now());
    if (coins !== earned) { earned = coins; draw(); }
  };
  setInterval(patrolled, PATROL_LOOK);
  document.addEventListener('visibilitychange', () => {
    if (place !== 'home') { patrolled(); return; }
    if (!root.hidden && !document.hidden && !frame.hidden && !frame.inert && !sheet.id && !presses.anyHeld) draw();
  });
  // Safari gives a tapped button no focus, so the key is heard anywhere.
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !root.hidden) { e.preventDefault(); step(true); } });

  /** Only the layer on top can be reached. Its title gets the focus. */
  function settle(pause = 0): void {
    const base = results.el.hidden ? frame : results.el;
    frame.hidden = base !== frame;
    const layers = [ask.el, intro.el, ending.el, story.el, moment.el, opening.el, choice.el, base], top = layers.find((l) => !l.hidden)!;
    for (const l of layers) l.inert = l !== top;
    const covered = sheet.id !== null;
    frame.classList.toggle('sheeted', covered);
    head.inert = pages.inert = body.inert = foot.inert = nav.inert = covered;
    presses.rearm(pause);
    if (top === ask.el) ask.heading.focus({ preventScroll: true });
    else if (top === intro.el) intro.focus();
    else if (top === ending.el) ending.focus();
    else if (top === story.el) story.focus();
    else if (top === moment.el) moment.focus();
    else if (top === opening.el) opening.focus();
    else if (top === choice.el) choice.focus();
    else if (top === results.el) results.focus();
    else if (covered && !sheet.el.contains(document.activeElement)) sheet.focus();
  }

  function start(stage: number, endless: boolean): void {
    stages.choose(stage, endless);
    sound('tap');
    // A new chapter opens with its picture, once. Ascension and Endless have seen it all.
    const chapter = storyOf(stage), id = storyId(chapter);
    if (!endless && !meta.save.ascension && !meta.save.seen.includes(id)) {
      meta.act({ kind: 'seen', id });
      story.show(STORY[chapter]!, chapter + 1, () => { settle(); actions.play(stage, endless); });
      settle(STORY_PAUSE);
      return;
    }
    // The game hides the menu once the battle is ready, so a robot that fails to load leaves the player here.
    actions.play(stage, endless);
  }

  // ---------- Drawing ----------
  /** More Power, on a screen that does not show the number. */
  function float(gain: number): void {
    const el = h('span', 'pm-float', `+${amount(gain)} Power`);
    setTimeout(() => el.remove(), FLOAT_MS);
    frame.querySelector('.pm-float')?.remove();
    frame.append(el);
  }

  /** Three buttons below, and above the page a switch between the pages of its group. A dot says that something waits. */
  function drawTabs(): void {
    const tabs = openTabs(meta), now = Date.now(), here = isSide(place) ? null : groupOf(place);
    const groups = (Object.keys(GROUPS) as Group[]).filter((g) => tabs.some((t) => GROUPS[g].includes(t)));
    const one = (className: string, on: boolean, dot: boolean, name: string, icon: string | null, key: string, press: () => void) => {
      const el = keyed(button(`${className} ${on ? 'on' : ''}`, press, icon && pic(icon), h('span', '', name), dot ? h('span', 'pm-dot') : null), key);
      if (on) el.setAttribute('aria-current', 'page');
      el.setAttribute('aria-label', `${name}${dot ? ', something waits' : ''}`);
      return el;
    };
    nav.hidden = !here;
    nav.style.setProperty('--tabs', String(groups.length));
    nav.replaceChildren(...groups.map((g) => one('pm-tab', g === here, g !== here && waits(meta, g, now), GROUP_NAMES[g], GROUP_ICONS[g], `tab-${g}`, () => { if (g !== here) { sound('tap'); go(landing(meta, g, last[g], now)); } })));
    const beside = here ? tabs.filter((t) => GROUPS[here].includes(t)) : [];
    pages.hidden = beside.length < 2;
    pages.style.setProperty('--tabs', String(beside.length));
    pages.replaceChildren(...beside.map((t) => one('pm-page', t === place, t !== place && calls(meta, t, now), TAB_NAMES[t], null, `page-${t}`, () => { if (t !== place) { sound('tap'); go(t); } })));
  }

  function drawSide(): void {
    if (place === 'home') {
      const settings = keyed(button('pm-cog', () => { sound('tap'); go('settings'); }, pic(ICONS.settings)), 'settings');
      settings.setAttribute('aria-label', 'Settings');
      side.replaceChildren(settings);
    } else if (isSide(place)) side.replaceChildren(keyed(button('pw-plate pw-side pm-mini', () => { sound('back'); go(before); }, 'Done'), 'done'));
    // One tap from any upgrade to the next run.
    else side.replaceChildren(keyed(actions.waiting() ? button('pw-plate pw-side pm-mini', () => ctx.resume(), 'Go on') : button('pw-plate pw-side pm-mini', () => ctx.play(), 'Play'), 'play'));
  }

  // The last outfit actually shown. A merge can change several pieces behind a moment.
  let worn = meta.save.worn, armed = false;
  function draw(): void {
    if (root.hidden) return;
    const before = worn;
    worn = meta.save.worn;
    root.dataset['text'] = meta.save.settings.textSize;
    root.style.setProperty('--weapon-light', String(meta.save.settings.effects));
    root.dataset['flashes'] = meta.save.settings.flashes ? 'on' : 'off';
    if (!results.el.hidden) { results.refresh(); burst(results.el); snapParts(meta, results.el, before); return; }
    const active = document.activeElement, key = active instanceof HTMLElement && frame.contains(active) ? active.dataset['key'] : undefined, top = toTop ? 0 : body.scrollTop;
    toTop = false;
    drawSide(); drawTabs();
    const screen = screens[place], { body: parts, foot: action } = screen.draw();
    frame.dataset['place'] = place;
    title.textContent = pages.hidden || isSide(place) ? screen.title : GROUP_NAMES[groupOf(place)];
    coins.to(meta.save.coins);
    purse.setAttribute('aria-label', `${amount(meta.save.coins)} coins`);
    fill(body, parts.filter((p) => p !== null));
    foot.replaceChildren(...(action ? [action] : []));
    body.scrollTop = top;
    sheet.draw();
    // Wear and merge can open a growth moment after closing the sheet.
    if (meta.info.sets.some(row => row.pieces === 6 && !meta.save.seen.includes(setSeen(row.set)))) queueMicrotask(() => {
      if (!root.hidden && results.el.hidden && intro.el.hidden && ending.el.hidden && story.el.hidden && moment.el.hidden && opening.el.hidden && choice.el.hidden && ask.el.hidden) firstSet(ctx);
    });
    if (key) focusKey(key);
    burst(frame);
    if (place === 'items' || place === 'crates') snapParts(meta, frame, before, armed);
    armed = false;
  }
  function focusKey(key: string): void {
    if (key && results.el.hidden) frame.querySelector<HTMLElement>(`[data-key="${key}"]`)?.focus({ preventScroll: true });
  }
  function burst(inside: HTMLElement): void {
    for (const key of bursts) for (const el of inside.querySelectorAll(`[data-key="${key}"]`)) replay(el, 'pm-burst');
    bursts = [];
  }

  function go(next: Place): void {
    if (isSide(next) && !isSide(place)) before = place;
    results.stop();
    sheet.show(null);
    place = next;
    if (!isSide(next)) last[groupOf(next)] = next;
    toTop = true;
    const usedKeys = root.querySelector(':focus-visible') !== null;
    screens[next].enter?.();
    // Explained once. The line stays until the player leaves the tab.
    const fresh = isSide(next) ? null : unexplained(meta, next);
    if (fresh) meta.act({ kind: 'seen', id: seenId(fresh.feature) });
    settle();
    draw();
    replay(frame, 'enter');
    if (usedKeys) title.focus({ preventScroll: true });
  }

  // ---------- In and out ----------
  /** The battle below must not hear keys or taps while the menu covers it. */
  const cover = (on: boolean) => { for (const el of parent.children) if (el !== root && el.id !== 'notice' && el instanceof HTMLElement) el.inert = on; };
  function show(): void { root.hidden = false; cover(true); }
  function clear(): void {
    results.stop();
    gain.hide();
    gain.release();
    moment.hide();
    story.hide();
    ending.hide();
    intro.hide();
    opening.hide();
    choice.hide();
    sheet.show(null);
    ask.el.hidden = true;
    answer = null;
  }

  return {
    get visible() { return !root.hidden; },
    showHome() { show(); clear(); go('home'); },
    intro() {
      if (root.hidden || meta.save.seen.includes(INTRO_ID)) return;
      const fresh = !meta.save.runs && !actions.waiting();
      intro.show(fresh ? 'Start' : 'Continue', (skipped) => {
        meta.act({ kind: 'seen', id: INTRO_ID });
        settle();
        // Whoever is new goes straight into the first battle.
        if (fresh && !skipped) start(1, false);
      });
      settle();
    },
    showResult(result, rewards) {
      show();
      clear();
      const next = rewards.unlocks.find((u) => u.kind === 'stage');
      stages.choose(nextWorld(meta.save) ?? (next ? Number(next.id) : result.config.stage), result.config.endless);
      const report = () => { results.show(result, rewards); draw(); settle(RESULT_PAUSE); };
      // The last boss, for the first time: the story ends before the coins are counted.
      if (result.won && !result.config.endless && !result.config.ascension && result.config.stage === STAGES.at(-1)!.id && !meta.save.seen.includes(ENDING_ID)) {
        meta.act({ kind: 'seen', id: ENDING_ID });
        ending.show(report);
        settle(STORY_PAUSE);
      } else {
        // The last boss of a chapter, for the first time: he falls, and the map shows how far it has come.
        const { stage, endless, ascension } = result.config, chapter = storyOf(stage), finale = CHAPTER_ENDS[chapter];
        if (result.won && !endless && !ascension && finale && stage === CHAPTERS[chapter]!.last && !meta.save.seen.includes(doneId(chapter))) {
          meta.act({ kind: 'seen', id: doneId(chapter) });
          story.show(STORY[chapter]!, chapter + 1, report, finale);
          settle(STORY_PAUSE);
        } else report();
      }
    },
    hide() { clear(); root.hidden = true; cover(false); },
  };
}
