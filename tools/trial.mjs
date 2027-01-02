// Package only. This command has no publishing or Git write capability.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.argv[2] !== 'build') throw new Error('Local builds only. Use node tools/trial.mjs build.');
const origin = process.env.VITE_TRIAL_ORIGIN || '';
if (origin) {
  const url = new URL(origin);
  if (url.origin !== origin || url.protocol !== 'https:' || !url.hostname.startsWith('playtest-') ||
      url.hostname.endsWith('.github.io')) throw Error('Use a separate HTTPS playtest- subdomain, without a path.');
}
const base = '/prismwatch-playtest/';
const root = join(tmpdir(), origin ? 'prismwatch-v3-web' : 'prismwatch-v3-local');
const out = join(root, base);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

execFileSync('npx', ['vite', 'build', '--mode', 'trial', '--base', base, '--outDir', out, '--emptyOutDir'], { stdio: ['ignore', 'ignore', 'inherit'] });
const app = JSON.parse(readFileSync(join(out, 'manifest.webmanifest'), 'utf8'));
if (!existsSync(join(out, 'sw.js')) || [app.id, app.start_url, app.scope].some(value => value !== base)) {
  throw new Error('Missing offline worker or unsafe playtest scope.');
}
copyFileSync('docs/PLAYTEST-V3.md', join(root, 'README.md'));
copyFileSync('tools/playtest.py', join(root, 'Play.py'));
writeFileSync(join(root, 'Play.command'), '#!/bin/sh\ncd "$(dirname "$0")" || exit 1\nexec python3 Play.py\n', { mode: 0o755 });
writeFileSync(join(root, 'Play.bat'), '@echo off\r\ncd /d "%~dp0"\r\npy -3 Play.py\r\npause\r\n');
writeFileSync(join(out, 'version.txt'), `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '+' : ''}\n`);
if (origin) console.log(`Prepared only for ${origin}${base} in ${out}`);
else console.log(`Built ${out}\nServe ${root} on 127.0.0.1:4312 and open http://127.0.0.1:4312${base}`);
