import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

/** Files copied from public/ that the installed game needs. Vite does not list them in the bundle. */
const PUBLIC = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

/** Worlds and bosses are stored when they are first shown, and stay over updates that do not change them. */
const LATER = /art\/pixel\/(worlds\/|sheets\/boss-)/;
/** Every new player starts here, so it comes with the installation. */
const FIRST = /art\/pixel\/worlds\/01-/;

/** Writes sw.js, which stores the whole build on the phone so the game opens without a connection. */
export function offline(): Plugin {
  let base = '/', trial = false;
  return {
    name: 'prismwatch-offline',
    apply: 'build',
    configResolved(config) { base = config.base; trial = config.mode === 'trial'; },
    transformIndexHtml(html) {
      // A local package must never advertise the live game as its own address.
      if (trial) return html.replace(/^.*<meta property="og:(url|image[^"]*)".*\n/gm, '');
    },
    // After writing, so the page is hashed exactly as it will be served.
    writeBundle({ dir }, bundle) {
      const out = dir ?? 'dist', hash = createHash('sha256');
      if (trial) {
        const file = join(out, 'manifest.webmanifest');
        const app = JSON.parse(readFileSync(file, 'utf8'));
        writeFileSync(file, JSON.stringify({ ...app, name: 'Prismwatch V3 Playtest', short_name: 'Prismwatch V3', id: base, start_url: base, scope: base }, null, 2));
      }
      const drawn = (what: RegExp) => Object.values(bundle).filter((file) => file.type === 'asset' && file.originalFileNames.some((name) => what.test(name))).map((file) => file.fileName);
      const later = drawn(LATER), [first] = drawn(FIRST);
      const files = [...Object.keys(bundle).filter((name) => name !== 'index.html' && !name.endsWith('.map') && !later.includes(name)), ...PUBLIC];
      const page = readFileSync(join(out, 'index.html')), template = readFileSync('tools/sw.template.js', 'utf8');
      // Older workers always serve their cached HTML at / and /index.html, even with a query.
      // Keep this same-scope entry point outside their manifest so it loads the current game.
      writeFileSync(join(out, 'steady.html'), page);
      hash.update(page).update(template);
      for (const name of files) hash.update(name).update(readFileSync(join(out, name)));
      const values: Record<string, unknown> = {
        __VERSION__: hash.digest('hex').slice(0, 12), __PAGE__: createHash('sha256').update(page).digest('hex'),
        __FILES__: [base, ...files.map((name) => base + name)], __BASE__: base, __LATER__: later.map((name) => base + name), __FIRST__: first ? base + first : null,
      };
      writeFileSync(join(out, 'sw.js'), template.replace(/__(VERSION|PAGE|FILES|BASE|LATER|FIRST)__/g, (name) => JSON.stringify(values[name])));
    },
  };
}
