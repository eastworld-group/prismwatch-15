import './ui/page.css';
import type { RunConfig, StageId, UiSound } from './contracts';
import { createAudio } from './audio';
import { STAGES } from './data';
import { Session, WIN_SECONDS } from './game/session';
import { createMeta } from './meta';
import { releaseHistory } from './meta/history';
import { canUpdate, clearRun, loadRun, storeRun, type StoredRun } from './meta/run';
import { broke, recovery, watch, watchInterruptions } from './recover';
import { startOffline } from './offline';
import type { Box } from './meta/save';
import { holdHeight, isAndroid, STEADY_SEEN } from './steady';
import { turns } from './turn';
import { buzz } from './ui/buzz';
import { retryStart } from './ui/game/retry';
import { createMenu } from './ui/menu';
import { frontier } from './ui/menu/logic';

const params = new URLSearchParams(location.search);
const stage = document.querySelector<HTMLElement>('#stage')!;
const message = document.querySelector<HTMLElement>('#message')!;

/** Private browsing can refuse storage, even by throwing when it is named. The save handles that and says so. */
const storage: Box = { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) };

/** A line over everything. An empty text takes it away. With `tap` it can be pressed. */
function notice(text: string, tap?: () => void): void {
  let note = document.querySelector<HTMLElement>('#notice');
  if (!text) { note?.remove(); return; }
  if (!note) {
    note = document.createElement('p');
    note.id = 'notice';
    note.setAttribute('role', 'status');
    stage.append(note);
  }
  if (note.textContent === text) return;
  if (!tap) { note.textContent = text; return; }
  const button = document.createElement('button');
  button.textContent = text;
  button.addEventListener('click', tap);
  note.replaceChildren(button);
}
const UNSAVED = 'This browser is not saving your progress. Copy your save in Settings.';
const UNKEPT = 'This browser has no room to keep your run. Finish it before you close the game.';
const TROUBLE = {
  rescued: 'Your saved game was damaged. We got back what could still be read. Tap to go on.',
  kept: 'Your saved game was damaged and could not be read, so a new one began. The old text is kept on this phone. Tap to go on.',
  lost: 'Your saved game was damaged and could not be read, so a new one began. Tap to go on.',
};
const INCOMPATIBLE = 'This version can’t continue the battle. It’s saved for its original version.';

async function start(): Promise<void> {
  // Changing a path alone does not isolate browser storage. Refuse misplaced packages before reading a save.
  if (import.meta.env.MODE === 'trial' && (location.origin !== 'http://127.0.0.1:4312' || !location.pathname.startsWith(import.meta.env.BASE_URL))) {
    message.textContent = 'Open this playtest on its dedicated local server. No saved games were opened.';
    return;
  }
  const meta = createMeta(storage), audio = createAudio();
  if (isAndroid()) {
    holdHeight();
    // Only Android browsers can shake the phone, and that made people dizzy. Off once, also for old saves. Whoever turns it on again keeps it.
    if (!meta.save.seen.includes(STEADY_SEEN)) { meta.act({ kind: 'settings', settings: { vibration: false, steady: true } }); meta.act({ kind: 'seen', id: STEADY_SEEN }); }
  }
  const test = params.has('test');
  const mobile = matchMedia('(pointer: coarse)').matches;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let where: { stage: StageId; endless: boolean } = { stage: 1, endless: false };
  const newRun = (): RunConfig => retryStart(meta.runConfig({ ...where, seed: test && params.has('seed') ? Number(params.get('seed')) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]! }));

  // Test pages keep no run, so each starts clean. `keep` turns it on.
  const keeps = !test || params.has('keep');
  let incompatible = false;
  let waiting = keeps ? loadRun(storage, () => { incompatible = true; }) : null;
  let starting = false, live = false, kept = true, outfit = meta.info.outfit;
  const forget = () => { incompatible = false; waiting = null; if (keeps) clearRun(storage); };
  let trouble = meta.trouble;
  const status = () => trouble ? notice(TROUBLE[trouble], () => { trouble = null; notice(''); status(); }) : notice(!meta.saved ? UNSAVED : kept ? '' : UNKEPT);
  /** This run is over. What another tab has left there stays. */
  const ended = (seed: number | undefined) => {
    const there = keeps ? loadRun(storage) : null;
    if (there && there.config.seed !== seed) waiting = there; else forget();
  };
  let setViewSettings: typeof import('./render/game').setViewSettings | undefined;
  const picture = () => {
    const s = meta.save.settings, calm = mobile && reducedMotion.matches;
    // Only tone down the picture. Keep the player's saved settings for later.
    setViewSettings?.({ flashes: !calm && s.flashes,
      effects: calm ? 0.3 : s.effects, steady: s.steady, largeText: s.textSize === 'large' });
  };
  if (mobile) reducedMotion.addEventListener('change', picture);
  const settings = () => {
    const s = meta.save.settings;
    audio.setVolumes(s.sound, s.music);
    audio.setTrack(s.track);
    picture();
  };

  /** The menus play the music of the world he has reached. */
  const newest = () => audio.setStage(meta.info.stages.filter(s => s.open).at(-1)?.id ?? 1);
  const quiet = () => { newest(); audio.setScene('menu'); };
  const menu = createMenu(stage, meta, {
    play: (id, endless) => { void enter(id, endless); },
    resume: () => { if (waiting) void enter(waiting.config.stage, waiting.config.endless, waiting); },
    waiting: () => waiting && { stage: waiting.config.stage, wave: waiting.wave },
    sound: (name: UiSound) => audio.ui(name),
  });
  meta.onChange = () => { settings(); status(); };
  meta.onReplaced = () => { forget(); newest(); };
  newest();
  settings();
  status();
  if (!test) { menu.showHome(); menu.intro(); }
  if (incompatible) notice(INCOMPATIBLE);

  let current: Session | undefined, interruptedStart = false;
  let interruptUi: ((away: boolean) => void) | undefined;
  const away = watchInterruptions(() => {
    if (live) current?.actions.setPaused(true);
  }, value => {
    if (mobile && starting && value) interruptedStart = true;
    if (mobile && live) interruptUi?.(value);
    audio.setSuspended(value);
  });
  let graphics = true;
  async function loadBattle() {
    const [render, { createSim }, { createGameUi }] = await Promise.all([import('./render/game'), import('./sim'), import('./ui/game')]);
    setViewSettings = render.setViewSettings;
    settings();
    const view = render.createGameView(stage, true);
    try { await view.ready; } catch (error) { graphics = false; view.destroy(); throw error; }
    let reveal: (() => void) | undefined, remaining = 0;
    const session = new Session({
      mobile, createSim, newRun, settings: () => meta.save.settings,
      onSettings: (settings) => { meta.act({ kind: 'settings', settings }); },
      onSnapshot: (run) => {
        if (!live || !keeps) return;
        if (!run) { ended(waiting?.config.seed); return; }
        waiting = { ...run, outfit };
        // The list of old runs gives way to the one that can still be played.
        kept = storeRun(storage, waiting) || (releaseHistory(storage) && storeRun(storage, waiting));
        status();
      },
      onFrame: (frame, seconds) => {
        // Count only frames the view gets to paint, even if the phone slept.
        if (reveal && (remaining -= seconds) <= 0) {
          const show = reveal;
          reveal = undefined;
          show();
          return;
        }
        if (meta.save.settings.vibration && !(mobile && (frame.paused || away()))) {
          let force = 0;
          for (const e of frame.events) {
            if (e.kind === 'boss-tap') force = Math.max(force, e.on === 'spot' ? 22 : 10);
            if (e.kind === 'boss-combo') force = 32 + e.step * 12;
          }
          if (force) buzz(force);
        }
        try {
          audio.frame(frame);
          if (!menu.visible) audio.setScene(frame.state.boss ? 'boss' : 'battle');
        } catch (error) { console.warn('A sound was skipped.', error); }
      },
      onResult: (result) => {
        live = false;
        // Paid once, whatever happens in other tabs. Test pages repeat one seed.
        const rewards = meta.finish(result, test ? undefined : result.config.seed);
        // Only a stored reward takes the place of its checkpoint.
        if (!meta.saved) waiting = null;
        else ended(result.config.seed);
        remaining = result.won ? WIN_SECONDS : 2.7;
        const show = () => {
          view.hide(); quiet();
          if (rewards) menu.showResult(result, rewards);
          else { menu.showHome(); notice('That run has already ended.'); }
        };
        if (result.cashedOut) show();
        else reveal = show;
      },
      onLeave: () => { live = false; view.hide(); quiet(); menu.showHome(); },
    });
    const takeTurn = turns(() => {
      if (!live) return;
      live = false;
      session.actions.leave();
      waiting = keeps ? loadRun(storage) : null;
      menu.showHome();
      notice('The game goes on in another tab.');
    });
    const ui = createGameUi(stage, { ...session.actions, restart: () => { void enter(where.stage, where.endless); } }, meta);
    session.attach(view, ui);
    interruptUi = ui.interrupt;
    // This layer arrived after the menu covered its siblings. Keep its shortcuts quiet too.
    const controls = stage.querySelector<HTMLElement>('.pw-ui:not(.pm-ui)')!;
    controls.inert = menu.visible;
    current = session;
    if (test) Object.assign(window, { session, meta, menu });
    // An outfit that fails to decode gets another chance on Play.
    const likely = waiting?.config.stage ?? frontier(meta);
    if (!starting) await view.prepare(waiting?.outfit ?? meta.info.outfit, STAGES.find(s => s.id === likely)?.look ?? 'night', likely).catch(() => {});
    return { view, session, controls, takeTurn };
  }

  // Give Home a paint before fetching and booting Phaser. Early taps join the same preparation.
  const painted = new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  let battle = painted.then(loadBattle).catch(() => null);
  async function enter(next: StageId, endless: boolean, run?: StoredRun) {
    if (starting || (!run && (!meta.info.stages.some(s => s.id === next && s.open) || (endless && !meta.info.features.endless)))) return;
    if (!run && incompatible) {
      if (!window.confirm('Starting over will replace the saved battle from another version. Start a new battle?')) return;
      forget();
    }
    starting = true;
    // A call can begin and end while the art is loading, before there is a live run.
    interruptedStart = mobile && away();
    const panel = stage.querySelector<HTMLElement>('.pm-ui')!;
    panel.inert = true;
    message.inert = false;
    message.textContent = 'Preparing the battle…';
    message.setAttribute('role', 'status');
    Object.assign(message.style, { zIndex: '10', background: 'rgba(7,22,26,.9)', color: 'var(--bone)' });
    stage.append(message);
    try {
      let ready = await battle;
      // A lost connection is the usual reason, so every Play tries again.
      if (!ready) ready = await (battle = loadBattle().catch(() => null));
      if (!ready) {
        if (!menu.visible) menu.showHome();
        if (graphics) notice('The battle couldn’t be loaded. Check your connection, then tap here to reload.', () => location.reload());
        else notice('Battle graphics couldn’t start. You can still copy your save in Settings.');
        return;
      }
      const { view, session, takeTurn } = ready;
      await takeTurn();
      if (run && keeps) {
        // Another tab may have played on with it, or finished it.
        const now = loadRun(storage);
        if (!now && kept) { forget(); menu.showHome(); notice('That run has already ended.'); return; }
        // Without room to store it, the copy in memory is the newest.
        if (now && (now.config.seed !== run.config.seed || now.tick > run.tick)) run = waiting = now;
        next = run.config.stage;
        ({ endless } = run.config);
      }
      where = { stage: next, endless };
      outfit = run?.outfit ?? meta.info.outfit;
      await view.prepare(outfit, STAGES.find(s => s.id === next)?.look ?? 'night', next);
      if (run) {
        if (!await session.resume(run)) { incompatible = true; waiting = null; menu.showHome(); notice(INCOMPATIBLE); return; }
        live = true;
      } else {
        live = true;
        session.actions.restart();
        if (interruptedStart || away()) session.actions.setPaused(true);
      }
      ready.controls.inert = false; // Continue focuses the pause title on the first frame.
      view.show();
      menu.hide();
      status();
    } catch {
      live = false;
      (await battle)?.view.hide();
      quiet();
      if (!menu.visible) menu.showHome();
      notice('That robot could not be loaded. Try again.');
    } finally {
      starting = false;
      panel.inert = false;
      message.remove();
    }
  }

  const wake = () => audio.unlock();
  for (const kind of ['pointerup', 'touchend', 'keydown', 'click'] as const) window.addEventListener(kind, wake, { capture: true, passive: true });
  startOffline(() => menu.visible && !starting && !live && canUpdate(storage, waiting) && meta.saved &&
    !!stage.querySelector('.pm-frame[data-place="home"]:not([hidden], [inert], .sheeted)'));
  // The getter itself can throw in restricted tabs. Only access it inside recovery's guards.
  const shelf: Box = { getItem: k => sessionStorage.getItem(k), setItem: (k, v) => sessionStorage.setItem(k, v) };
  watch(stage, recovery({ shelf, now: () => Date.now(), live: () => live, reload: () => location.reload(),
    ask: (why) => notice(`The battle stopped (${why}). Tap here to go on.`, () => location.reload()) }));
  const why = broke(shelf, Date.now());
  if (why) notice(`The battle stopped (${why}). ${waiting ? 'Tap Continue to go on.' : ''}`);
  message.remove();
  if (test) await enter(1, false);
  document.documentElement.dataset['ready'] = 'true';
}

stage.addEventListener('contextmenu', (e) => e.preventDefault());
start().catch((error: unknown) => {
  message.textContent = `The game could not start on this browser: ${error instanceof Error ? error.message : String(error)}`;
});
