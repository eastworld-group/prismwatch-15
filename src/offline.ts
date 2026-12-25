/** Register in the background. Even an already downloaded update waits for an idle Home. */
export function startOffline(idle: () => boolean): void {
  // A trial build stands beside the real game and must not touch what that has stored on the phone.
  if (!import.meta.env.PROD || import.meta.env.MODE === 'trial' || !('serviceWorker' in navigator)) return;
  try {
    const workers = navigator.serviceWorker;
    keepFresh(workers, idle);
    void workers.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => {});
    tellShown(workers);
  } catch {
    // Private browsing can refuse this. The game still works online.
  }
}

/**
 * On the first visit no worker stands between the page and the network, and taking the page over would look like an update.
 * So the page tells the worker which pictures it has loaded, and the worker stores those that did not come with the installation.
 */
export function tellShown(workers: ServiceWorkerContainer): void {
  if (workers.controller || typeof PerformanceObserver === 'undefined') return;
  const shown: string[] = [];
  let home: ServiceWorkerRegistration | null = null;
  const tell = () => { if (home?.active && shown.length) home.active.postMessage({ shown: shown.splice(0) }); };
  void workers.ready.then((registration) => { home = registration; tell(); });
  new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) if (/\.(png|jpg)$/.test(name)) shown.push(name);
    tell();
  }).observe({ type: 'resource', buffered: true });
}

const QUIET = 4000, AGAIN = 10 * 60 * 1000;

/** A phone can keep the game open for days. Never reload over a screen the player has started using. */
export function keepFresh(workers: ServiceWorkerContainer, idle: () => boolean): void {
  let touched = performance.now(), looked = touched, busy = false, changed = false;
  const held = new Set<number>();
  const activity = () => { touched = performance.now(); };
  const reset = () => { held.clear(); activity(); };
  window.addEventListener('pointerdown', e => held.add(e.pointerId), true);
  const release = (e: PointerEvent) => { held.delete(e.pointerId); activity(); };
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
  window.addEventListener('blur', reset);
  window.addEventListener('pageshow', reset);
  for (const kind of ['click', 'keydown', 'input', 'paste', 'wheel', 'scroll']) {
    window.addEventListener(kind, activity, { capture: true, passive: true });
  }
  const safe = () => !document.hidden && !held.size && performance.now() - touched >= QUIET && idle();
  // Activation can finish after a tap or even while another tab is in charge of the update.
  const reload = () => { if (changed && safe()) location.reload(); };
  workers.addEventListener('controllerchange', () => { changed = true; reload(); });
  const check = async () => {
    if (changed) return reload();
    if (busy || document.hidden || !workers.controller) return;
    busy = true;
    try {
      const registration = await workers.getRegistration(import.meta.env.BASE_URL), now = performance.now();
      if (registration?.waiting && safe()) registration.waiting.postMessage('use-new-version');
      else if (now - looked > AGAIN) { looked = now; await registration?.update(); }
    } catch {
      // No connection. The next look is soon enough.
    } finally { busy = false; }
  };
  document.addEventListener('visibilitychange', () => { reset(); looked = -AGAIN; void check(); });
  window.setInterval(() => void check(), QUIET);
}
