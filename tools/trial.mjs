// Package only. This command has no publishing or Git write capability.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

if (process.argv[2] !== 'build') throw new Error('Local builds only. Use node tools/trial.mjs build.');
const base = '/prismwatch-playtest/';
const root = join(tmpdir(), 'prismwatch-trial');
const out = join(root, base);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();

execFileSync('npx', ['vite', 'build', '--mode', 'trial', '--base', base, '--outDir', out, '--emptyOutDir'], { stdio: ['ignore', 'ignore', 'inherit'] });
const app = JSON.parse(readFileSync(join(out, 'manifest.webmanifest'), 'utf8'));
if (!existsSync(join(out, 'sw.js')) || [app.id, app.start_url, app.scope].some(value => value !== base)) {
  throw new Error('Missing offline worker or unsafe playtest scope.');
}
writeFileSync(join(out, 'version.txt'), `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '+' : ''}\n`);
console.log(`Built ${out}\nServe ${root} on 127.0.0.1:4312 and open http://127.0.0.1:4312${base}`);
