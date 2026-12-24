interface Animation {
  fit(still: boolean): void;
  draw(seconds: number): void;
  seconds: number;
}
const known = new WeakMap<Element, Animation>(), visible = new Set<Animation>();
let observer: ResizeObserver, media: MediaQueryList, next = 0, last = 0;

function schedule(): void {
  if (document.hidden || media.matches || !visible.size) {
    cancelAnimationFrame(next);
    next = last = 0;
  } else if (!next) next = requestAnimationFrame(tick);
}

function tick(now: number): void {
  next = requestAnimationFrame(tick);
  // Sample twice per pose without rounding each interval up to three 60 Hz frames.
  if (Math.floor(now * .024) === Math.floor(last * .024)) return;
  const delta = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  for (const a of visible) a.draw(a.seconds += delta);
}

/** Detached pages come back when selected again. Only measure on resize. */
export function animate(el: Element, fit: Animation['fit'], draw: Animation['draw']): void {
  if (!observer) {
    media = matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener('change', () => {
      for (const a of visible) a.fit(media.matches);
      schedule();
    });
    document.addEventListener('visibilitychange', schedule);
    observer = new ResizeObserver(entries => {
      for (const { target, contentRect } of entries) {
        const a = known.get(target)!;
        if (target.isConnected && contentRect.width && contentRect.height) {
          visible.add(a);
          a.fit(media.matches);
        } else visible.delete(a);
      }
      schedule();
    });
  }
  known.set(el, { fit, draw, seconds: 0 });
  observer.observe(el);
}
