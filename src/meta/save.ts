import { SAVE_VERSION, type Save, type Settings } from '../contracts';
import { generationOf } from './progression';
import { clean, cleanSettings, newSave, record } from './validate';

export { clean, cleanSettings, newSave };
export interface Box { getItem(key: string): string | null; setItem(key: string, value: string): void }

const KEYS = ['prismwatch.v6.a', 'prismwatch.v6.b'] as const;
/** Newest first. Copied once and then left alone: an older game in another tab may still write here, and would throw away every item it does not know. */
const BEFORE = [['prismwatch.v5.a', 'prismwatch.v5.b'], ['prismwatch.v3.a', 'prismwatch.v3.b'], ['prismwatch.v2.a', 'prismwatch.v2.b']] as const;
const LEGACY = ['prismwatch.save.a', 'prismwatch.save.b'] as const;

function sum(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export function pack(save: Save): string {
  const body = JSON.stringify(save);
  return `${sum(body)}.${body}`;
}

function decode(text: string | null): unknown {
  if (!text) return null;
  const dot = text.indexOf('.'), body = text.slice(dot + 1);
  if (dot < 1 || sum(body) !== text.slice(0, dot)) return null;
  try { return JSON.parse(body); } catch { return null; }
}

export const unpack = (text: string | null) => clean(decode(text));

export function toText(save: Save): string {
  const bytes = new TextEncoder().encode(pack(save));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromText(text: string): Save | null {
  try { return unpack(new TextDecoder().decode(Uint8Array.from(atob(text.trim()), c => c.charCodeAt(0)))); }
  catch { return null; }
}

function legacySettings(box: Box): Settings | null {
  let settings: Settings | null = null, revision = -1;
  for (const key of LEGACY) {
    const v = decode(box.getItem(key));
    if (!record(v) || v.version !== 1 || typeof v.revision !== 'number' || v.revision <= revision || !record(v.settings)) continue;
    revision = v.revision;
    settings = cleanSettings(v.settings);
  }
  return settings;
}

// Only explicit imports and older storage keys go through migrations. Never
// let a repaired revision or generation decide which current copy wins.
const counter = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
function currentCopy(text: string | null) {
  const v = decode(text);
  if (!record(v) || v.version !== SAVE_VERSION || !counter(v.revision) ||
      (v.generation !== undefined && !counter(v.generation))) return null;
  const save = clean(v);
  return save?.revision === v.revision ? save : null;
}

/** Unreadable storage might contain a newer copy. Never overwrite it until both reads succeed. */
export function readSave(box: Box, keys: readonly string[] = KEYS) {
  let save: Save | null = null, readable = true, empty = true;
  for (const key of keys) {
    try {
      const text = box.getItem(key);
      if (text !== null) empty = false;
      const found = KEYS.some(k => k === key) ? currentCopy(text) : unpack(text);
      if (found && (!save || found.revision > save.revision)) save = found;
    } catch { readable = false; }
  }
  return { save, readable, empty };
}

/** Where a damaged save is kept word for word before a new one takes its place. */
export const DAMAGED = 'prismwatch.v6.damaged';

/** The text up to its last whole field. A save is often cut off, not scrambled. */
function wholeFields(body: string): string | null {
  let depth = 0, quoted = false, end = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quoted) { if (c === '\\') i++; else if (c === '"') quoted = false; }
    else if (c === '"') quoted = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (c === ',' && depth === 1) end = i;
  }
  return end ? body.slice(0, end) + '}' : null;
}

function salvage(text: string): { save: Save; whole: boolean } | null {
  const body = text.slice(text.indexOf('{'));
  for (const part of [body, wholeFields(body)]) {
    if (!part?.startsWith('{')) continue;
    try {
      const v: unknown = JSON.parse(part), found = record(v) && v.version === SAVE_VERSION ? clean(v) : null;
      if (found) return { save: found, whole: part === body };
    } catch { /* Try the shorter part. */ }
  }
  return null;
}

/**
 * Both copies are damaged, so nothing could be loaded. Keeps their text and takes out of it what is still readable.
 * `kept` is false when the browser had no room for that copy. Null when nothing is damaged.
 */
export function rescue(box: Box): { save: Save | null; kept: boolean } | null {
  let texts: string[];
  try { texts = KEYS.map(key => box.getItem(key)).filter((text): text is string => !!text); } catch { return null; }
  if (!texts.length || texts.some(currentCopy)) return null;
  let kept = true;
  try { box.setItem(DAMAGED, JSON.stringify(texts)); } catch { kept = false; }
  // Nothing from before a reset. Then a whole copy is worth more than a slightly newer piece of one.
  const [best, ...others] = texts.flatMap(text => salvage(text) ?? [])
    .sort((x, y) => generationOf(y.save) - generationOf(x.save) || Number(y.whole) - Number(x.whole) || y.save.revision - x.save.revision);
  if (!best) return { save: null, kept };
  // A run that any copy has paid stays paid.
  return { save: { ...best.save, paid: [...new Set([...best.save.paid, ...others.flatMap(o => o.save.paid)])] }, kept };
}

export function initialSave(box: Box) {
  const state = readSave(box);
  if (state.empty && state.readable) {
    let broken = false;
    for (const keys of BEFORE) {
      const before = readSave(box, keys);
      if (!before.readable || before.save) return { ...before, empty: before.readable };
      // Both copies are damaged: an even older one may still be whole.
      broken ||= !before.empty;
    }
    if (broken) return { ...state, empty: false };
    try {
      const settings = legacySettings(box);
      if (settings) return { ...state, save: { ...newSave(), settings } };
    } catch { return { ...state, readable: false }; }
  }
  return state;
}

export const loadSave = (box: Box): Save => initialSave(box).save ?? newSave();

export function storeSave(box: Box, save: Save): boolean {
  if (!counter(save.revision)) return false;
  const slot = save.revision % 2, primary = KEYS[slot]!, other = KEYS[1 - slot]!;
  try {
    const before = box.getItem(other), previous = currentCopy(before);
    const target = box.getItem(primary);
    for (const copy of [previous,currentCopy(target)]) {
      if (copy && (copy.revision >= save.revision || generationOf(copy) > generationOf(save))) return false;
    }
    const text = pack(save);
    if (box.getItem(primary) !== target || box.getItem(other) !== before) return false;
    box.setItem(primary, text);
    // Normally the previous revision is our fallback. Seed both slots on
    // first save/migration and retire pre-reset progress only after success.
    if (!previous || generationOf(previous) !== generationOf(save)) {
      const unchanged = () => box.getItem(primary) === text && box.getItem(other) === before;
      try {
        if (unchanged()) box.setItem(other, text);
      } catch {
        // Quota may allow only a shorter value. Never report an already
        // committed action as pending: another tab could replay it.
        try { if (previous && unchanged()) box.setItem(other, ''); } catch { /* Storage refused. */ }
      }
    }
    return true;
  } catch { return false; }
}
