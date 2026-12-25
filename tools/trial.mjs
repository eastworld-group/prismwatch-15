// Builds and uploads version 15 to its own repository and address. The live version 10 lives in another repository and is never touched.
// Both share one web origin, so this one keeps its battles and history under its own names and caches its own build separately.
// `node tools/trial.mjs build` only builds, `node tools/trial.mjs publish` uploads that build. Run the tests first.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PLACE = 'v15', REMOTE = 'v15', BASE = '/prismwatch-15/', OUT = join(tmpdir(), 'prismwatch-trial'), KEYS = ['prismwatch.run', 'prismwatch.history'];
const git = (args, env = {}) => execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim();

function build() {
  execFileSync('npx', ['vite', 'build', '--mode', 'trial', '--base', BASE, '--outDir', OUT, '--emptyOutDir'], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!existsSync(join(OUT, 'sw.js'))) throw new Error('Missing mobile offline worker.');
  const found = new Set();
  for (const name of readdirSync(join(OUT, 'assets')).filter((n) => n.endsWith('.js'))) {
    const file = join(OUT, 'assets', name), text = readFileSync(file, 'utf8');
    const own = text.replace(/(["'`])(prismwatch\.(?:run|history))\1/g, (_, q, key) => { found.add(key); return `${q}${key}.${PLACE}${q}`; });
    if (own !== text) writeFileSync(file, own);
  }
  for (const key of KEYS) if (!found.has(key)) throw new Error(`${key} was not found, so the trial would share it with the live game.`);
  const card = join(OUT, 'manifest.webmanifest'), app = JSON.parse(readFileSync(card, 'utf8'));
  writeFileSync(card, JSON.stringify({ ...app, name: 'Prismwatch', short_name: 'Prismwatch', id: BASE, start_url: BASE, scope: BASE }, null, 2));
  writeFileSync(join(OUT, 'version.txt'), `${git(['rev-parse', '--short', 'HEAD'])}${git(['status', '--porcelain', '--untracked-files=no']) ? '+' : ''}\n`);
  console.log(`Built ${OUT}`);
}

function publish() {
  if (!existsSync(join(OUT, 'index.html'))) throw new Error('Build it first.');
  if (!git(['remote', 'get-url', REMOTE]).includes('prismwatch-15')) throw new Error('This uploads to the repository of version 15 only.');
  writeFileSync(join(OUT, '.nojekyll'), '');
  writeFileSync(join(OUT, 'files.txt'), readdirSync(join(OUT, 'assets')).map(f => `assets/${f}`).join('\n'));
  const temp = mkdtempSync(join(tmpdir(), 'prismwatch-'));
  try {
    const env = { GIT_INDEX_FILE: join(temp, 'index') };
    git(['--work-tree', resolve(OUT), 'add', '--all', '--force', '.'], env);
    const before = git(['ls-remote', REMOTE, 'refs/heads/gh-pages']).split(/\s/)[0];
    if (before) git(['fetch', '--quiet', REMOTE, 'gh-pages']);
    // Whoever plays right now still asks for the files of the last builds. Their names never repeat, so those of three builds stay.
    if (before) {
      const have = new Set(git(['ls-files'], env).split('\n'));
      for (const old of git(['log', '-3', '--format=%H', before]).split('\n')) {
        // Only what that build brought itself, or everything would stay for ever.
        let own = null;
        try { own = new Set(git(['show', `${old}:files.txt`]).split('\n')); } catch { /* An older build without the list. */ }
        for (const line of git(['ls-tree', '-r', old, '--', 'assets/']).split('\n').filter(Boolean)) {
          const [, mode, hash, name] = /^(\d+) blob (\S+)\t(.+)$/.exec(line);
          if (!have.has(name) && (!own || own.has(name))) { git(['update-index', '--add', '--cacheinfo', `${mode},${hash},${name}`], env); have.add(name); }
        }
      }
    }
    const tree = git(['write-tree'], env);
    const build = readFileSync(join(OUT, 'version.txt'), 'utf8').trim();
    const commit = git(['commit-tree', tree, ...(before ? ['-p', before] : []), '-m', `Publish ${build}`]);
    git(['push', '--quiet', REMOTE, `${commit}:refs/heads/gh-pages`]);
    console.log(`Published ${build}`);
  } finally { rmSync(temp, { recursive: true, force: true }); }
}

const step = process.argv[2];
if (step === 'build') build(); else if (step === 'publish') publish(); else throw new Error('Say build or publish.');
