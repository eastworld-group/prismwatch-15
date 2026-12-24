import { expect, it, vi } from 'vitest';
import { broke, recovery } from './recover';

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
