import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { keepFresh, tellShown } from '../../src/offline';

it('waits for idle Home before activation and checks again when the controller changes', async () => {
  vi.useFakeTimers();
  const reload = vi.fn(), postMessage = vi.fn(), events = new EventTarget();
  const workers = Object.assign(new EventTarget(), {
    controller: {}, getRegistration: async () => ({ waiting: { postMessage } }),
  });
  vi.stubGlobal('window', Object.assign(events, { setInterval }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('location', { reload });
  try {
    let home = false;
    keepFresh(workers as unknown as ServiceWorkerContainer, () => home);
    const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    await advance(8000);
    home = true;
    for (const kind of ['keydown', 'input', 'paste', 'click']) {
      await advance(3500);
      events.dispatchEvent(new Event(kind));
      await advance(500);
    }
    expect(postMessage).not.toHaveBeenCalled();
    await advance(4000);
    expect(postMessage).toHaveBeenCalledWith('use-new-version');
    events.dispatchEvent(new Event('pointerdown'));
    workers.dispatchEvent(new Event('controllerchange'));
    expect(reload).not.toHaveBeenCalled();
    await advance(8000);
    expect(reload).not.toHaveBeenCalled();
    events.dispatchEvent(new Event('pointercancel'));
    home = false;
    await advance(8000);
    home = true;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();
    await advance(4000);
    expect(reload).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it('tells the worker of a first visit what the page has shown, and reloads nothing', async () => {
  let report!: (list: { getEntries: () => { name: string }[] }) => void, ready!: (r: unknown) => void;
  const postMessage = vi.fn(), show = (...names: string[]) => report({ getEntries: () => names.map((name) => ({ name })) });
  vi.stubGlobal('PerformanceObserver', class { constructor(cb: typeof report) { report = cb; } observe() {} });
  try {
    const workers = { controller: null, ready: new Promise((done) => { ready = done; }) };
    tellShown(workers as unknown as ServiceWorkerContainer);
    show('https://x.test/a.jpg', 'https://x.test/code.js');
    expect(postMessage).not.toHaveBeenCalled();
    ready({ active: { postMessage } });
    await workers.ready;
    expect(postMessage.mock.calls).toEqual([[{ shown: ['https://x.test/a.jpg'] }]]);
    show('https://x.test/boss.png');
    expect(postMessage).toHaveBeenLastCalledWith({ shown: ['https://x.test/boss.png'] });
    // A page that already has its worker says nothing.
    const other = vi.fn();
    vi.stubGlobal('PerformanceObserver', class { constructor() { other(); } });
    tellShown({ controller: {}, ready: workers.ready } as unknown as ServiceWorkerContainer);
    expect(other).not.toHaveBeenCalled();
  } finally { vi.unstubAllGlobals(); }
});

describe('the worker', () => {
  const PNG = [0x89, 0x50, 0x4e, 0x47, 1, 2], JPG = [0xff, 0xd8, 0xff, 1], HTML = [...'<!doctype html>'].map((c) => c.charCodeAt(0));
  const site = 'https://x.test', answer = (bytes: number[], status = 200) => new Response(Uint8Array.from(bytes), { status });
  function worker(net: Record<string, () => Response>, files: string[] = []) {
    const stores = new Map<string, Map<string, Response>>(), asked: string[] = [], on: Record<string, (event: unknown) => void> = {};
    const path = (r: string | { url: string }) => new URL(typeof r === 'string' ? r : r.url, site).pathname;
    const fetching = async (r: string | { url: string }, init?: RequestInit) => { asked.push(path(r) + (init?.cache ? ` ${init.cache}` : '')); const a = net[path(r)]; if (!a) throw new TypeError('offline'); return a(); };
    const open = async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>(); stores.set(name, store);
      return { match: async (r: string) => store.get(path(r))?.clone(), put: async (r: string, a: Response) => void store.set(path(r), a), delete: async (r: string | { url: string }) => store.delete(path(r)),
        keys: async () => [...store.keys()].map((k) => ({ url: site + k })), addAll: async (all: { url: string }[]) => { for (const r of all) store.set(path(r), await fetching(r)); } };
    };
    const self = { location: { origin: site }, addEventListener: (kind: string, act: (event: unknown) => void) => { on[kind] = act; }, skipWaiting: vi.fn() };
    const values: Record<string, unknown> = { BASE: '/g/', VERSION: 'v', FILES: ['/g/', ...files], LATER: ['/g/one.jpg', '/g/boss.png'], FIRST: '/g/one.jpg', PAGE: createHash('sha256').update(Uint8Array.from(HTML)).digest('hex') };
    const code = readFileSync('tools/sw.template.js', 'utf8').replace(/__([A-Z]+)__/g, (_, name: string) => JSON.stringify(values[name]));
    new Function('self', 'caches', 'fetch', 'Request', code)(self, { open, keys: async () => [...stores.keys()], delete: async (k: string) => stores.delete(k) }, fetching, class { constructor(readonly url: string) {} });
    const send = async (kind: string, more: object = {}) => {
      const jobs: Promise<unknown>[] = []; let reply: Promise<Response> | undefined;
      on[kind]!({ waitUntil: (p: Promise<unknown>) => jobs.push(p), respondWith: (p: Promise<Response>) => { reply = p; }, ...more });
      const got = await reply; await Promise.all(jobs); return got;
    };
    const get = async (name: string) => [...new Uint8Array(await (await send('fetch', { request: { url: site + name, method: 'GET', mode: 'no-cors' } }))!.arrayBuffer())];
    return { stores, asked, send, get, self, open };
  }
  const art = (w: ReturnType<typeof worker>) => [...w.stores.get('pw:/g/:art')?.keys() ?? []];

  it.each(['js','css'])('rejects 200 HTML masquerading as a .%s asset', async ext => {
    const asset = '/g/missing.' + ext;
    const w = worker({ '/g/': () => answer(HTML), [asset]: () => new Response('<html>fallback</html>', {
      headers: { 'content-type': ext === 'js' ? 'text/javascript' : 'text/css' },
    }) }, [asset]);
    await expect(w.send('install')).rejects.toThrow('Invalid offline asset');
    expect(w.stores.has('pw:/g/:v')).toBe(false);
  });

  it('updates a cached install without redownloading unchanged art or reusing old scripts', async () => {
    const image = '/g/assets/city-12345678.webp', js = '/g/assets/game-12345678.js';
    const w = worker({ '/g/': () => answer(HTML), [js]: () => new Response(Uint8Array.of(2), { headers: { 'content-type': 'application/javascript' } }) }, [image, js]);
    const old = await w.open('pw:/g/:old');
    await old.put(image, new Response(Uint8Array.of(1), { headers: { 'content-type': 'image/webp' } }));
    await old.put(js, answer([1]));
    await w.send('install');
    expect(w.asked).not.toContain(image);
    expect(await w.get(image)).toEqual([1]);
    expect(await w.get(js)).toEqual([2]);
  });

  it('loads the direct update link from the network with an offline fallback', async () => {
    const root = '/g/steady.html';
    const net: Record<string, () => Response> = {
      '/g/': () => answer(HTML), [root]: () => new Response('current', { headers: { 'content-type': 'text/html' } }),
    };
    const w = worker(net);
    await w.send('install');
    const open = async () => (await w.send('fetch', { request: { url: site + root, method: 'GET', mode: 'navigate' } }))!.text();
    expect(await open()).toBe('current');
    net[root] = () => answer([], 503);
    expect(await open()).toBe('<!doctype html>');
    delete net[root];
    expect(await open()).toBe('<!doctype html>');
  });

  it('cleans its own previous builds without deleting another game on the same host', async () => {
    const w = worker({});
    for (const name of ['prismwatch-art', 'pw:/other/:v', 'pw:/g/:old', 'pw:/g/:v']) await w.open(name);
    await w.send('activate');
    expect([...w.stores.keys()]).toEqual(['prismwatch-art', 'pw:/other/:v', 'pw:/g/:v', 'pw:/g/:art']);
  });

  it('brings the first world along, but installs without it too', async () => {
    const w = worker({ '/g/': () => answer(HTML), '/g/one.jpg': () => answer(JPG) });
    await w.send('install');
    expect(art(w)).toEqual(['/g/one.jpg']);
    for (const net of [{}, { '/g/one.jpg': () => answer(HTML) }] as Record<string, () => Response>[]) {
      const poor = worker({ '/g/': () => answer(HTML), ...net });
      await poor.send('install');
      expect(art(poor)).toEqual([]); expect(poor.stores.get('pw:/g/:v')!.size).toBe(1);
    }
  });

  it('stores what the page has shown, and only pictures of its own', async () => {
    const w = worker({ '/g/boss.png': () => answer(PNG), '/g/other.png': () => answer(PNG) });
    await w.send('message', { data: { shown: [`${site}/g/boss.png`, `${site}/g/other.png`, `${site}/g/one.jpg`] } });
    expect(art(w)).toEqual(['/g/boss.png']);
    expect(w.self.skipWaiting).not.toHaveBeenCalled();
    await w.send('message', { data: 'use-new-version' });
    expect(w.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('keeps no web page as a picture, and throws out one that was kept before', async () => {
    let up = false;
    const w = worker({ '/g/boss.png': () => answer(up ? PNG : HTML) });
    expect(await w.get('/g/boss.png')).toEqual(HTML);
    expect(art(w)).toEqual([]);
    // The version before this one did keep it.
    await (await w.open('pw:/g/:art')).put('/g/boss.png', answer(HTML));
    up = true;
    expect(await w.get('/g/boss.png')).toEqual(PNG);
    expect(await w.get('/g/boss.png')).toEqual(PNG);
    expect(w.asked).toEqual(['/g/boss.png', '/g/boss.png reload']);
  });
});
