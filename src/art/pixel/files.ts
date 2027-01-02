import rocket from './rocket-start.png?url';
import { ROCKET_SHEET } from './rocketStart';
import scarf from './scarf.png?url';
import { SCARF } from './scarf';

/** The built pictures as addresses the page can load. Only the browser build knows this, so tools read the manifest alone. */
const sheets = import.meta.glob<string>('./sheets/*.png', { eager: true, query: '?url', import: 'default' });
const worlds = import.meta.glob<string>('./worlds/*.jpg', { eager: true, query: '?url', import: 'default' });

export const sheetFile = (name: string): string | undefined => name === SCARF ? scarf : name === ROCKET_SHEET ? rocket : sheets[`./sheets/${name}.png`];
export const worldFile = (image: string): string | undefined => worlds[`./worlds/${image}.jpg`];

/** A picture that has not come by then counts as failed, so that the next call asks for it anew. */
const LIMIT = 30_000;
/** Decoded worlds are large: eight megabytes each. Only the two asked for last are kept, this one and the next. */
const WORLDS_KEPT = 2;
const held = new Map<string, Promise<HTMLImageElement>>(), places = new Set(Object.values(worlds));

/** Forgets a decoded picture. */
export const release = (url: string): void => { held.delete(url); };

/** Loads and decodes a picture once. A failure is forgotten, so the next call tries again. */
export function picture(url: string): Promise<HTMLImageElement> {
  let job = held.get(url);
  if (!job) {
    const image = new Image();
    image.src = url;
    const mine = job = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('The picture did not come.')), LIMIT);
      image.decode().then(() => resolve(image), reject).finally(() => clearTimeout(timer));
    });
    mine.catch(() => { if (held.get(url) === mine) held.delete(url); });
  }
  // The one asked for last comes last.
  held.delete(url);
  held.set(url, job);
  if (places.has(url)) for (const old of [...held.keys()].filter((u) => places.has(u)).slice(0, -WORLDS_KEPT)) held.delete(old);
  return job;
}

/** Whether a job is done within this time, which may be endless. It goes on if not. */
export function inTime(job: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = Number.isFinite(ms) ? setTimeout(() => resolve(false), ms) : undefined;
    job.then(() => { clearTimeout(timer); resolve(true); }, () => { clearTimeout(timer); resolve(false); });
  });
}
