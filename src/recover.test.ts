import { expect, it, vi } from 'vitest';
import { broke, recovery, watchInterruptions } from './recover';

function shelf() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); } };
}

it('starts again once, tells why once, and asks when it happens again soon', () => {
  const box = shelf(), reload = vi.fn(), ask = vi.fn();
  let now = 1_000_000;
  const page = () => recovery({ shelf: box, now: () => now, live: () => true, reload, ask });
  const fail = page();
  fail('graphics  memory lost'); fail('its echo');
  expect(reload).toHaveBeenCalledTimes(1);
  expect(broke(box, now + 2000)).toBe('graphics memory lost');
  expect(broke(box, now + 3000)).toBeNull();
  now += 20_000;
  page()('again');
  expect(reload).toHaveBeenCalledTimes(1);
  expect(ask).toHaveBeenCalledWith('again');
  now += 120_000;
  page()('much later');
  expect(reload).toHaveBeenCalledTimes(2);
});

it('leaves the menus alone and survives a full or broken storage', () => {
  const reload = vi.fn(), ask = vi.fn(), box = shelf();
  recovery({ shelf: box, now: () => 5, live: () => false, reload, ask })('x');
  expect(reload).not.toHaveBeenCalled();
  const full = { ...box, setItem: () => { throw new Error('full'); } };
  recovery({ shelf: full, now: () => 5, live: () => true, reload, ask })('x');
  expect(ask).toHaveBeenCalledWith('x');
  box.setItem('prismwatch.broke', '{"at":"no"');
  expect(broke(box, 5)).toBeNull();
});

it('pauses once across overlapping phone interruptions and resumes only audio when visible', () => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', page);
  try {
    const pause = vi.fn(), audio = vi.fn();
    const away = watchInterruptions(pause, audio);
    window.dispatchEvent(new Event('pagehide'));
    expect(away()).toBe(true);
    expect(pause).toHaveBeenCalledOnce();
    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    page.dispatchEvent(new Event('freeze'));
    window.dispatchEvent(new Event('pageshow'));
    expect(audio.mock.calls).toEqual([[true]]);
    page.hidden = false;
    page.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    expect(away()).toBe(false);
    expect(pause).toHaveBeenCalledOnce();
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    expect(pause).toHaveBeenCalledTimes(2);
    expect(audio.mock.calls).toEqual([[true], [false], [true], [false]]);
  } finally { vi.unstubAllGlobals(); }
});
