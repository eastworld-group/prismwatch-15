import { describe, expect, it } from 'vitest';
import { hold, isAndroid } from './steady';

describe('a still picture on Android', () => {
  const phone = { width: 412, height: 839 };
  it('does not move when the address bar comes and goes', () => {
    let size = hold(null, phone);
    for (const height of [895, 839, 788, 880, 839, 810, 895]) { size = hold(size, { width: 412, height }); expect(size).toBe(phone); }
  });
  it('follows a turned phone, split screen and a bar that was hidden at first', () => {
    expect(hold(phone, { width: 839, height: 412 })).toEqual({ width: 839, height: 412 });
    expect(hold(phone, { width: 412, height: 420 })).toEqual({ width: 412, height: 420 });
    expect(hold({ width: 412, height: 420 }, phone)).toBe(phone);
    expect(hold({ width: 412, height: 895 }, phone)).toBe(phone);
  });
  it('is not squeezed by the keyboard', () => expect(hold(phone, { width: 412, height: 520 }, true)).toBe(phone));
  it('knows Android', () => {
    expect(isAndroid('Mozilla/5.0 (Linux; Android 14; Pixel 8)')).toBe(true);
    expect(isAndroid('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(false);
  });
});
