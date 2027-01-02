// Long campaign fixtures can hit their wall-clock timeout when compilation
// competes for the same cores. Run the test suite and speed gate separately.
import { spawn } from 'node:child_process';

const names = ['types', 'lint', 'build'];
const run = (name) =>
  new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('npm', ['run', '--silent', name], { env: { ...process.env, FORCE_COLOR: '0' } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', (e) => resolve({ name, code: 1, output: String(e), ms: Date.now() - started }));
    child.on('close', (code) => resolve({ name, code: code ?? 1, output, ms: Date.now() - started }));
  });

const results = await Promise.all(names.map(run));
results.push(await run('test'));
results.push(await run('speed'));
for (const r of results) {
  console.log(`\n=== ${r.name}: ${r.code === 0 ? 'PASS' : 'FAIL'} (${(r.ms / 1000).toFixed(1)}s)`);
  if (r.output.trim()) console.log(r.output.trim());
}
process.exit(results.every((r) => r.code === 0) ? 0 : 1);
