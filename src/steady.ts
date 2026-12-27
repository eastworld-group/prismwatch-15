/** Keeps the picture still on Android, where the address bar slides in and out and the phone can vibrate. */
export const STEADY_SEEN = 'steady-android';
export const isAndroid = (agent = navigator.userAgent): boolean => /Android/i.test(agent);

export interface Size { readonly width: number; readonly height: number }
/** A bar of the browser is never higher than this. Anything more is a real change, such as split screen. */
const BAR = 140;

/** The size to draw at. A bar that comes or goes changes nothing: the first, smaller height stays. `typing`: the keyboard is up, which is no reason to squeeze the game. */
export function hold(old: Size | null, now: Size, typing = false): Size {
  if (!old || old.width !== now.width) return now;
  if (typing && now.height < old.height) return old;
  const grown = now.height - old.height;
  return grown > 0 && grown <= BAR || !grown ? old : now;
}

/** Sets --hold-h, which src/ui/page.css uses in place of the height that follows the address bar. */
export function holdHeight(): void {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none';
  document.body.append(probe);
  let size: Size | null = null;
  const measure = () => {
    // 100svh is the height with every bar showing, so not even the first bar moves the picture.
    const small = probe.getBoundingClientRect().height, height = small ? Math.min(small, innerHeight) : innerHeight;
    const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
    const next = hold(size, { width: innerWidth, height: Math.round(height) }, typing);
    if (next === size) return;
    size = next;
    document.documentElement.style.setProperty('--hold-h', `${next.height}px`);
  };
  measure();
  addEventListener('resize', measure);
}
