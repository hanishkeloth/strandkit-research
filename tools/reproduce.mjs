// Rerun all model comparisons. Keep the recorded release rows unchanged.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const dest = 'runs/reproduced';
mkdirSync(dest, { recursive: true });
const out = (f) => join(dest, f + '.json');
const json = (p) => JSON.parse(readFileSync(p));
const run = (name, ...args) =>
  execFileSync(process.execPath, ['research/' + name + '.mjs', ...args], { stdio: 'inherit' });
let worst = 0;
function compare(a, b) {
  if (typeof a === 'number') {
    assert(Number.isFinite(b));
    worst = Math.max(worst, Math.abs(a - b));
    return;
  }
  if (!a || typeof a !== 'object') {
    assert.equal(b, a);
    return;
  }
  assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort());
  for (const key of Object.keys(a)) compare(a[key], b[key]);
}
for (const [label, weights, summary] of [
  ['results', 'assets/correction.tflite', 'summary'],
  ['refit', 'research/refit.tflite', 'refit-summary'],
]) {
  run('benchmark', out(label), weights);
  run('analyze', out(label), out(summary));
}
run('pairs', 'research/pairs', out('paired'));
run('compare', out('paired'), out('comparison'));
run('context', 'research/pairs', out('context'));
run('analyze-context', out('context'), out('paired'), out('context-summary'));
run('context', 'research/pairs', out('mixed'), '--mixed');
run('analyze-mixed', out('mixed'), out('context'), out('paired'), out('mixed-summary'));
for (const f of ['results', 'refit', 'paired', 'context', 'mixed']) {
  compare(json('research/' + f + '.json'), json(out(f)));
}
console.log('Largest absolute change in per-case measurements:', worst);
if (worst > 0.001) throw Error('Inspect per-case changes in ' + dest + ' and report the platform.');
console.log('Reproduced all five datasets. This excludes machine-dependent timings.');
