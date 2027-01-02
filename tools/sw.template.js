// Filled in by tools/offline.ts at build time. One cache per build, so files from two builds never mix.
const BASE = __BASE__, FILES = __FILES__, PREFIX = 'pw:' + BASE + ':', CACHE = PREFIX + __VERSION__, PAGE = __PAGE__;
// Pictures of worlds and bosses, stored when they are first shown. Their names change with their content, so every build shares them.
const LATER = __LATER__, FIRST = __FIRST__, ART = PREFIX + 'art';

// A server can answer for a missing file with a web page. Only what begins like a PNG or a JPEG is a picture.
async function isPicture(answer) {
  const [a, b, c, d] = new Uint8Array(await answer.clone().arrayBuffer());
  return (a === 0x89 && b === 0x50 && c === 0x4e && d === 0x47) || (a === 0xff && b === 0xd8 && c === 0xff);
}
// The stored picture. One that an earlier version stored by mistake is thrown away.
async function stored(art, path) {
  const hit = await art.match(path);
  if (!hit || await isPicture(hit)) return { hit, again: undefined };
  await art.delete(path);
  return { hit: undefined, again: { cache: 'reload' } };
}
async function keep(art, path, answer) {
  if (answer.ok && await isPicture(answer)) await art.put(path, answer);
}
// Without a connection or without room it is stored another time.
async function fetchLater(path) {
  try {
    const art = await caches.open(ART), { hit, again } = await stored(art, path);
    if (!hit) await keep(art, path, await fetch(path, again));
  } catch { /* Not now. */ }
}

self.addEventListener('install', (event) => {
  // "reload" skips the browser's own cache, which may still hold the last build's page.
  // If any file fails, the install fails and the old build stays in charge.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Carry over only unchanged, content-named media from this game. A hotfix
    // shouldn't require hundreds of image requests to succeed on a mobile link.
    const prior = (await caches.keys()).reverse().find(key => key.startsWith(PREFIX) && key !== CACHE && key !== ART);
    const previous = prior && await caches.open(prior);
    const needed = new Set(FILES);
    if (previous) {
      const media = FILES.filter(url => url.startsWith(BASE + 'assets/') && /-[\w-]{8,}\.(png|webp|jpg|ogg|mp3)$/.test(url));
      for (let i = 0; i < media.length; i += 8) {
        await Promise.all(media.slice(i, i + 8).map(async url => {
          const hit = await previous.match(url);
          if (!hit?.ok || !/^(image|audio)\//.test(hit.headers.get('content-type') || '')) return;
          await cache.put(url, hit);
          needed.delete(url);
        }));
      }
    }
    await cache.addAll([...needed].map((url) => new Request(url, { cache: 'reload' })));
    // A static host may rewrite a missing script or style to the app shell
    // and still answer 200. Reject the new cache before it takes control.
    for (const url of FILES) {
      if (!/\.(js|css)$/.test(url)) continue;
      const entry = await cache.match(url);
      const mime = entry?.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      const valid = url.endsWith('.css') ? mime === 'text/css' : /^(application|text)\/(java|ecma)script$/.test(mime);
      if (!valid || /^\s*</.test(await entry.clone().text())) {
        await caches.delete(CACHE);
        throw Error('Invalid offline asset ' + url);
      }
    }
    // While a new build is spreading, the server can still hand out the last build's page. Its script would be missing here.
    const page = await (await cache.match(BASE)).arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', page))].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hash !== PAGE) { await caches.delete(CACHE); throw new Error('The page belongs to another build. The next start tries again.'); }
    if (FIRST) await fetchLater(FIRST);
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith(PREFIX) && key !== CACHE && key !== ART).map((key) => caches.delete(key))))
    .then(() => caches.open(ART))
    .then(async (art) => Promise.all((await art.keys()).filter(({ url }) => !LATER.includes(new URL(url).pathname)).map((old) => art.delete(old)))));
});

// The page asks for this only on an idle Home screen.
self.addEventListener('message', (event) => {
  if (event.data === 'use-new-version') void self.skipWaiting();
  // What a page showed before this worker stood between it and the network.
  const shown = event.data?.shown;
  if (Array.isArray(shown)) event.waitUntil(Promise.all(shown.map((url) => new URL(url).pathname).filter((path) => LATER.includes(path)).map(fetchLater)));
});

self.addEventListener('fetch', (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(BASE)) return;
  if (LATER.includes(url.pathname)) {
    event.respondWith((async () => {
      const art = await caches.open(ART), { hit, again } = await stored(art, url.pathname);
      if (hit) return hit;
      const fresh = await fetch(request, again);
      // A full phone must not keep the picture from being shown.
      event.waitUntil(keep(art, url.pathname, fresh.clone()).catch(() => undefined));
      return fresh;
    })());
    return;
  }
  // The direct update link must also work when bookmarked and launched offline.
  if (request.mode === 'navigate' && url.pathname === BASE + 'steady.html') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request, { cache: 'no-store' });
        if (fresh.ok && fresh.headers.get('content-type')?.includes('text/html')) return fresh;
      } catch { /* Use the verified offline page. */ }
      return (await caches.open(CACHE)).match(BASE);
    })());
    return;
  }
  const page = request.mode === 'navigate' && (url.pathname === BASE || url.pathname === BASE + 'index.html');
  if (!page && !FILES.includes(url.pathname)) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(page ? BASE : url.pathname))
    .then((hit) => hit ?? fetch(request)));
});
