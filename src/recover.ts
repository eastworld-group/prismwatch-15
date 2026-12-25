/**
 * When a battle breaks (the phone takes its graphics memory away, or a frame fails), a frozen picture helps nobody. The run is stored
 * at every wave, so the page starts again by itself and offers to go on. Twice in a short time it asks first, so it can never circle.
 */
const KEY = 'prismwatch.broke', SOON = 60_000;
type Shelf = Pick<Storage, 'getItem' | 'setItem'>;
interface Broke { at: number; why: string; told?: boolean }

const read = (shelf: Shelf): Broke | null => {
  try {
    const v = JSON.parse(shelf.getItem(KEY) ?? 'null') as Broke | null;
    return v && typeof v.at === 'number' && typeof v.why === 'string' ? v : null;
  } catch { return null; }
};

export interface Recovery {
  readonly shelf: Shelf;
  readonly now: () => number;
  readonly live: () => boolean;
  readonly reload: () => void;
  /** Asks for a tap when starting again did not help. */
  readonly ask: (why: string) => void;
}

/** The first problem of a battle starts the page again, later ones are only its echo. */
export function recovery({ shelf, now, live, reload, ask }: Recovery) {
  let done = false;
  return (why: string) => {
    if (done || !live()) return;
    done = true;
    const last = read(shelf), short = why.replace(/\s+/g, ' ').slice(0, 90);
    try { shelf.setItem(KEY, JSON.stringify({ at: now(), why: short })); } catch { ask(short); return; }
    if (last && now() - last.at < SOON) ask(short); else reload();
  };
}

/** Why the page had to start again, told once. */
export function broke(shelf: Shelf, now: number): string | null {
  const last = read(shelf);
  if (!last || last.told || now - last.at > SOON) return null;
  try { shelf.setItem(KEY, JSON.stringify({ ...last, told: true })); } catch { /* It is only a line of text. */ }
  return last.why;
}

export function watch(stage: HTMLElement, fail: (why: string) => void): void {
  // Capture: a canvas keeps this event to itself.
  stage.addEventListener('webglcontextlost', () => {
    // Nothing starts again behind the player's back. The event often comes while another app is in front.
    if (!document.hidden) { fail('graphics memory lost'); return; }
    document.addEventListener('visibilitychange', () => fail('graphics memory lost in the background'), { once: true });
  }, true);
  window.addEventListener('error', (e) => { if (e.error) fail(`${e.message} ${/[\w-]+\.js:\d+:\d+/.exec(String((e.error as Error).stack))?.[0] ?? ''}`); });
  window.addEventListener('unhandledrejection', (e) => fail(`promise: ${String((e.reason as Error | undefined)?.message ?? e.reason)}`));
}


/** A phone can hide, freeze or navigate away without delivering the other events.
 * Save synchronously before suspension. Coming back wakes audio, never gameplay. */
export function watchInterruptions(pause: () => void, suspend: (away: boolean) => void) {
  let away = false;
  const interrupt = () => {
    if (away) return;
    away = true;
    suspend(true);
    pause();
  };
  const restore = () => {
    if (document.hidden || !away) return;
    away = false;
    suspend(false);
  };
  const visibility = () => document.hidden ? interrupt() : restore();
  window.addEventListener('pagehide', interrupt);
  window.addEventListener('pageshow', restore);
  window.addEventListener('blur', interrupt);
  window.addEventListener('focus', restore);
  document.addEventListener('freeze', interrupt);
  document.addEventListener('resume', restore);
  document.addEventListener('visibilitychange', visibility);
  visibility();
  return () => away;
}
