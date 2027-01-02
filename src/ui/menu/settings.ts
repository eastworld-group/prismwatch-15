import type { Settings, Track } from '../../contracts';
import { speedsFor } from '../../meta/speed';
import { OPENING } from '../../data';
import { loadHistory, releaseHistory, report, summary } from '../../meta/history';
import { button, h, pic } from '../game/dom';
import { ICONS } from '../game/icons';
import { group, keyed, type Ctx, type Screen } from './parts';

type Flag = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
type Level = 'sound' | 'music' | 'effects';
const WORD = 'RESET';
const TRACK_NAMES: readonly (readonly [Track, string])[] = [['march', 'War march'], ['neon', 'Night drive'], ['drone', 'Quiet']];

export function createSettings(ctx: Ctx, onReset: () => void): Screen {
  const { meta } = ctx;
  let copied = '', imported = '';

  const set = (settings: Partial<Settings>, quiet = false) => ctx.act({ kind: 'settings', settings }, 'tap', quiet);

  const toggle = (name: Flag, label: string, text = '') => {
    const on = meta.save.settings[name];
    const el = keyed(button('pm-setting', () => set({ [name]: !on }), h('span', 'pm-setting-words', h('strong', '', label), text ? h('span', 'pm-dim', text) : null), h('span', `pm-toggle ${on ? 'on' : ''}`, h('i'), h('em', '', on ? 'On' : 'Off'))), `set-${name}`);
    el.setAttribute('role', 'switch');
    el.setAttribute('aria-checked', String(on));
    el.setAttribute('aria-label', label);
    return el;
  };

  const slider = (name: Level, label: string, min: number, max: number, text = '') => {
    const input = h('input'), out = h('em', '', `${Math.round(meta.save.settings[name] * 100)}%`), id = `pm-set-${name}`;
    Object.assign(input, { type: 'range', id, min: String(min), max: String(max), step: '5', value: String(Math.round(meta.save.settings[name] * 100)) });
    const show = () => { out.textContent = `${input.value}%`; input.style.setProperty('--at', `${((Number(input.value) - min) / (max - min)) * 100}%`); };
    show();
    // Saved while it moves, so the player hears the new volume. The page is left alone, or the finger would lose the slider.
    input.addEventListener('input', () => { show(); ctx.act({ kind: 'settings', settings: { [name]: Number(input.value) / 100 } }, undefined, true); });
    input.addEventListener('change', () => ctx.sound('tap'));
    const title = h('label', '', label);
    title.htmlFor = id;
    return h('div', 'pm-setting', h('span', 'pm-setting-words', title, text ? h('span', 'pm-dim', text) : null), h('span', 'pm-slider', keyed(input, id), out));
  };

  const choice = <T extends string | number | boolean>(label: string, now: T, options: readonly (readonly [T, string])[], pick: (v: T) => void, help = '') => {
    // Long names need the whole line, with the label above them.
    const long = options.reduce((n, [, name]) => n + name.length, 0) > 18;
    const box = h('div', `pm-setting ${long ? 'long' : ''}`, h('span', 'pm-setting-words', h('strong', '', label)), h('span', 'pm-switch', ...options.map(([v, name]) => {
      const el = keyed(button(`pm-mode ${v === now ? 'on' : ''}`, () => pick(v), name), `set-${label}-${v}`);
      el.setAttribute('aria-pressed', String(v === now));
      el.setAttribute('aria-label', `${label}: ${name}`);
      return el;
    })));
    if (help) box.append(h('p', 'pm-dim', help));
    return box;
  };

  function saveBox(): HTMLElement {
    const text = h('textarea', 'pm-text');
    text.rows = 3;
    text.spellcheck = false;
    text.placeholder = 'Paste a saved game here';
    text.setAttribute('aria-label', 'Saved game as text');
    keyed(text, 'save-text');
    const status = h('p', 'pm-note', copied || imported);
    status.setAttribute('role', 'status');
    const say = (words: string) => { copied = imported = ''; status.textContent = words; };
    const copy = async () => {
      text.value = meta.exportText();
      try { await navigator.clipboard.writeText(text.value); say('Copied. Keep it somewhere safe.'); ctx.sound('tap'); }
      // Without a secure page the browser gives no clipboard, so the text is selected instead.
      catch { text.focus(); text.select(); say('Selected. Copy it now.'); }
    };
    const paste = async () => {
      try { text.value = await navigator.clipboard.readText(); say('Pasted. Now load it.'); } catch { text.focus(); say('Press and hold in the box to paste.'); }
    };
    const load = () => {
      const value = text.value.trim();
      if (!value) { say('Paste a saved game first.'); ctx.sound('refuse'); return; }
      ctx.ask({ title: 'Load this saved game?', text: 'It takes the place of the one you have now.', yes: 'Load it', no: 'Keep mine' }, () => {
        const ok = meta.importText(value);
        ctx.sound(ok ? 'unlock' : 'refuse');
        if (ok) { imported = 'Loaded.'; ctx.refresh(); } else say('That is not a saved game. Yours is unchanged.');
      });
    };
    return group('Your saved game', h('p', 'pm-dim', 'Copy it as text to keep it or move it to another phone.'), text,
      h('div', 'pm-three', button('pw-plate pw-side', () => void copy(), 'Copy'), button('pw-plate pw-side', () => void paste(), 'Paste'), button('pw-plate pw-side', load, 'Load')), status);
  }

  function showRuns() {
    const history = loadHistory({ getItem: key => localStorage.getItem(key) });
    const s = summary(history), latest = history.at(-1);
    const lines = latest ? [
      `${s.wins} won out of ${s.runs}`,
      `Average time · ${s.averageSeconds} s`,
      `Best win streak · ${s.bestStreak}`,
      s.favourites[0] && 'Most picked · ' + s.favourites[0].name,
      s.breakthrough && 'Most damage · ' + s.breakthrough.name,
      latest.cashedOut ? `Cashed out · Wave ${latest.wave}` : latest.endless ? 'Last run · Endless' : `Stage ${latest.stage} · ${s.tries[latest.stage]} ${s.tries[latest.stage] === 1 ? 'try' : 'tries'}`,
    ] : ['No runs on this device yet.'];
    const text = h('textarea', 'pm-text'), status = h('p', 'pm-note');
    text.setAttribute('aria-label', 'Run report');
    Object.assign(text, { hidden: true, readOnly: true, rows: 4, value: report(history) });
    status.setAttribute('role', 'status');
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(text.value);
        text.hidden = true;
        status.textContent = 'Copied.';
      } catch {
        text.hidden = false;
        text.focus();
        text.select();
        text.setSelectionRange(0, text.value.length);
        status.textContent = 'Selected. Copy it now.';
      }
    };
    const action = keyed(button('pw-plate pw-side', () => void copy(), 'Copy report'), 'copy-report');
    const body = [...lines.map(line => line ? h('p', '', line) : null), action, status, text];
    ctx.sound('tap');
    ctx.sheet({ id: 'history', title: 'Your runs', draw: () => body });
  }

  function runsRow() {
    const row = keyed(button('pm-setting', showRuns, h('strong', '', 'Your runs'), h('span', 'pm-dim', 'View')), 'history');
    row.setAttribute('aria-label', 'Your runs');
    row.setAttribute('aria-haspopup', 'dialog');
    return row;
  }

  function resetBox(): HTMLElement {
    const input = h('input', 'pm-word');
    Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false, id: 'pm-reset' });
    input.setAttribute('autocapitalize', 'characters');
    keyed(input, 'reset-word');
    const go = button('pw-plate pw-side pw-danger', () => { if (input.value.trim().toUpperCase() === WORD && ctx.act({ kind: 'reset' }, 'back', true)) { releaseHistory({ getItem: key => localStorage.getItem(key), setItem: (key, value) => localStorage.setItem(key, value) }); onReset(); } }, 'Delete all progress');
    go.disabled = true;
    input.addEventListener('input', () => { go.disabled = input.value.trim().toUpperCase() !== WORD; });
    const label = h('label', '', `Type ${WORD} to delete all progress. This cannot be undone.`);
    label.htmlFor = 'pm-reset';
    return group('Start over', label, h('div', 'pm-two', input, go));
  }

  return {
    title: 'Settings',
    enter() { copied = imported = ''; },
    draw() {
      const { settings } = meta.save;
      const speeds = speedsFor(meta.save);
      return {
        body: [
          keyed(button('pw-plate pw-side pm-help', () => { ctx.sound('tap'); ctx.guide('items'); }, pic(ICONS.guide), 'How to play'), 'guide'),
          group('Battle',
            choice('Speed', settings.speed, speeds.map((v) => [v, `x${v}`] as const), (speed) => set({ speed }), speeds.includes(4) ? '' : `Win stage ${OPENING.fastAfter} to unlock ×4.`),
            choice('Aim', settings.autoAim, [[true, 'Auto'], [false, 'By hand']], autoAim => set({ autoAim }), 'By hand, Rusty shoots where you touch.')),
          group('Sound', slider('sound', 'Sounds', 0, 100), slider('music', 'Music', 0, 100), choice('Soundtrack', settings.track, TRACK_NAMES, (track) => set({ track })), toggle('vibration', 'Vibration')),
          group('Picture', h('p', 'pm-dim', 'Prismwatch V3 · The camera never moves'), slider('effects', 'Weapon effects', 30, 100, 'Lower makes warnings stand out'), toggle('flashes', 'Flashes'), toggle('steady', 'Steady picture')),
          group('Comfort',
            choice('Text size', settings.textSize, [['normal', 'Normal'], ['large', 'Large']] as const, (textSize) => set({ textSize })),
            choice('Skill button', settings.leftHanded ? 'left' : 'right', [['left', 'Left'], ['right', 'Right']] as const, (side) => set({ leftHanded: side === 'left' }))),
          runsRow(), saveBox(), resetBox(),
          h('p', 'pm-credits', pic(ICONS.energy), 'Prismwatch V3. Built with Phaser (MIT licence). All art and sound is made in code.'),
        ],
      };
    },
  };
}
