/** Runs `apply` only when the value differs from last time, so an idle frame never touches the page. */
export function memo<T>(apply: (value: T) => void): (value: T) => void {
  let last: T, set = false;
  return (value) => {
    if (set && Object.is(last, value)) return;
    last = value;
    set = true;
    apply(value);
  };
}

type Child = Node | string | null;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.append(...children.filter((c) => c !== null));
  return el;
}

/** `svg` is always a constant from icons.ts, never text from outside. */
export function pic(svg: string, className = ''): HTMLSpanElement {
  const el = h('span', `pw-pic ${className}`);
  el.innerHTML = svg;
  el.setAttribute('aria-hidden', 'true');
  return el;
}

/** Buttons carry what they do. index.ts decides when a press counts. */
export type PressButton = HTMLButtonElement & { onPress?: () => void };

export function button(className: string, onPress: () => void, ...children: Child[]): PressButton {
  const el = h('button', `pw-btn ${className}`, ...children) as PressButton;
  el.type = 'button';
  el.onPress = onPress;
  return el;
}

export interface Bar { readonly el: HTMLElement; readonly set: (share: number) => void }

export function bar(className: string): Bar {
  const fill = h('i'), ghost = h('b');
  const el = h('span', `pw-bar ${className}`, ghost, fill);
  el.setAttribute('aria-hidden', 'true');
  return { el, set: memo((v) => { fill.style.transform = ghost.style.transform = `scaleX(${v})`; }) };
}

export const setText = (el: HTMLElement) => memo<string | number>((v) => { el.textContent = String(v); });
export const setClass = (el: HTMLElement, name: string) => memo<boolean>((on) => { el.classList.toggle(name, on); });
/** Hidden from sight, touch, keyboard and screen readers in one go. */
export const setShown = (el: HTMLElement) => memo<boolean>((on) => { el.hidden = !on; });
export const setInert = (el: HTMLElement) => memo<boolean>((on) => { el.inert = on; });

/** A full panel that takes over. Its title gets the focus, never a choice, so a stray key press picks nothing. */
export function dialog(className: string, id: string, title: string): { el: HTMLElement; heading: HTMLHeadingElement } {
  const heading = h('h2', '', title);
  heading.id = id;
  heading.tabIndex = -1;
  const el = h('section', `pw-panel ${className}`);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', id);
  el.hidden = true;
  return { el, heading };
}

/**
 * On the iPhone's Home Screen the page can end above the bottom of the screen, short by exactly the status bar it draws under.
 * That strip already keeps the page clear of the home bar, so leaving room for the bar again would only double the gap.
 */
export function stripBelow(standalone: boolean, top: number, screenHeight: number, pageHeight: number): number {
  const strip = screenHeight - pageHeight;
  return standalone && top > 0 && Math.abs(strip - top) <= 2 ? strip : 0;
}

/** How far the phone's notch and home bar reach into the game box, which may not touch the screen's edges. */
export function watchSafeArea(root: HTMLElement): () => void {
  const probe = h('div', 'pw-probe');
  root.append(probe);
  const measure = () => {
    const box = root.getBoundingClientRect(), pad = getComputedStyle(probe);
    const inset = (side: string, gap: number) => `${Math.max(0, Math.ceil(parseFloat(pad.getPropertyValue(`padding-${side}`)) - gap))}px`;
    root.style.setProperty('--st', inset('top', box.top));
    root.style.setProperty('--sl', inset('left', box.left));
    root.style.setProperty('--sr', inset('right', window.innerWidth - box.right));
    const strip = stripBelow((navigator as { standalone?: boolean }).standalone === true && innerHeight > innerWidth, parseFloat(pad.paddingTop) || 0, screen.height, window.innerHeight);
    root.style.setProperty('--sb', inset('bottom', window.innerHeight - box.bottom + strip));
  };
  const sizes = new ResizeObserver(measure);
  sizes.observe(root);
  window.addEventListener('resize', measure);
  measure();
  return () => { sizes.disconnect(); window.removeEventListener('resize', measure); };
}
