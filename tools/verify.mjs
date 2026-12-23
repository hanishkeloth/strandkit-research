// Offline verification. Rebuild every published estimate from the stored portrait rows.
import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { cases, hash, indexBytes, splitAudit, decode } from '../research/data.mjs';
const read = (p) => readFileSync(p);
const json = (p) => JSON.parse(read(p));
const h = (p) => hash(read(p));
const asset = json('assets/sha256.json');
for (const [p, digest] of Object.entries(asset)) assert.equal(h('assets/' + p), digest, p);
const blocks = json('training/data/index.json');
const split = json('training/matte-split.json');
const trainHashes = new Set();
const roots = new Set();
function partition(id, families) {
  const unique = new Set(families);
  assert.equal(families.length, splitAudit[id].count);
  assert.equal(unique.size, splitAudit[id].sourceKeys);
  for (const key of unique) {
    assert(key && !roots.has(key), 'Shared origin: ' + key);
    roots.add(key);
  }
}
for (const group of ['training', 'dev']) {
  const names = [],
    families = [];
  for (const block of blocks.filter((x) => x.split === group)) {
    assert(/^(training|dev)-[0-9]{2}\.npz$/.test(block.file));
    assert.equal(h('training/data/' + block.file), block.sha256, block.file);
    for (const row of block.cases) {
      names.push(row.id);
      families.push(row.family);
      if (row.sha256) {
        assert(!trainHashes.has(row.sha256));
        trainHashes.add(row.sha256);
      }
    }
  }
  assert.deepEqual(names, split[group]);
  assert.equal(names.length, new Set(names).size);
  partition(group === 'training' ? group : 'development', families);
}
const test = json('training/matte-test.json');
assert.deepEqual([split.training.length, split.dev.length, test.length, cases.length], [133, 8, 20, 123]);
const original = cases.filter((i) => i.cohort === 'original');
const extension = cases.filter((i) => i.cohort === 'extension');
const heldOut = original.map(
  (r, i) => r.generation.family || (r.generation.origin === 'replacement' ? test[i] : null),
);
assert.deepEqual(heldOut, test);
partition('original', heldOut);
partition(
  'extension',
  extension.map((r) => r.generation.family),
);
for (const k of ['key', 'sha256', 'source']) assert.equal(new Set(cases.map((i) => i[k])).size, cases.length);
for (const row of cases) {
  assert(!trainHashes.has(row.source));
  const { frame, target } = decode(row);
  assert(target.some((n) => n >= 128) && target.some((n) => n < 128));
  if (['B055', 'B070'].includes(row.key)) assert.equal(hash(frame.data), h('demo/' + row.key + '.rgba'));
}
console.log(
  'Verified 264 synthetic examples, distinct source groups across partitions and',
  Object.keys(asset).length,
  'runtime files.',
);
const historical = json('training/training-record.json');
const splitHash = h('training/matte-split.json');
assert.equal(historical.sha256, asset['correction.tflite']);
assert.equal(historical.run.split_sha256, splitHash);
const pairs = json('research/paired.json'),
  mixed = json('research/mixed.json');
assert.equal(mixed.data, hash(indexBytes));
for (const seed of [6217, 6218, 6219])
  for (const arm of ['refit', 'covers', 'mixed']) {
    const name = seed + '-' + arm,
      dir = 'research/pairs/' + name + '/';
    const run = json(dir + 'run.json'),
      best = json(dir + 'best.json'),
      report = json(dir + 'export.json');
    assert.deepEqual(
      [run.seed, run.steps, run.train, run.dev, run.params, run.split_sha256],
      [seed, 2700, 133, 8, 20237, splitHash],
    );
    assert.equal(Boolean(run.covers), arm !== 'refit');
    assert.equal(Boolean(run.textured), arm === 'mixed');
    assert.equal(best.step, run.history.reduce((a, b) => (b.mean.net.iou > a.mean.net.iou ? b : a)).step);
    assert.deepEqual(
      best.rows.map((t) => t.style),
      split.dev,
    );
    assert.equal(report.sha256, h(dir + 'correction.tflite'));
    assert.equal(report.bytes, 83760);
    assert.equal(read(dir + 'correction.tflite').length, report.bytes);
    assert(report.max_abs_err < 0.00001);
    assert.equal(mixed.digests[name], report.sha256);
    if (arm !== 'mixed') assert.equal(pairs.digests[name], report.sha256);
  }
assert.equal(h('research/refit.tflite'), mixed.digests['6217-refit']);
assert.deepEqual(json('training/refit-best.json'), json('research/pairs/6217-refit/best.json'));
assert.deepEqual(json('training/refit-run.json').history, json('research/pairs/6217-refit/run.json').history);
const frozen = json('research/results.json'),
  refit = json('research/refit.json');
assert.equal(frozen.model, historical.sha256);
assert.equal(refit.model, h('research/refit.tflite'));
for (const [i, row] of frozen.rows.entries()) {
  assert.deepEqual(row.base, refit.rows[i].base);
  for (const [key, metric] of Object.entries(row.base)) {
    assert(Number.isFinite(metric) && metric >= 0 && metric <= 1, key);
  }
}
const timing = json('research/timing.json');
assert.equal(timing.weights, historical.sha256);
assert.equal(timing.calls, cases.length * 4);
assert.deepEqual(
  timing.samples.map((i) => i.key),
  cases.flatMap((i) => Array(4).fill(i.key)),
);
for (const key of ['base', 'correction', 'both']) {
  const values = timing.samples.map((r) => r[key]).sort((a, b) => a - b);
  assert(values.every((v) => Number.isFinite(v) && v > 0));
  for (const n of [50, 95])
    assert.equal(values[Math.ceil((values.length * n) / 100) - 1], timing.summary[key]['p' + n]);
}
console.log(
  'Verified original model, nine matched exports, checkpoint choices and',
  timing.calls,
  'timings.',
);
const dir = mkdtempSync(join(tmpdir(), 'strandkit-verify-'));
try {
  const analyze = (script, files, expected) => {
    const output = join(dir, 'measured.json');
    execFileSync(process.execPath, [
      'research/' + script + '.mjs',
      ...files.map((f) => 'research/' + f + '.json'),
      output,
    ]);
    assert.deepEqual(json(output), json('research/' + expected + '.json'), expected);
  };
  analyze('analyze', ['results'], 'summary');
  analyze('analyze', ['refit'], 'refit-summary');
  analyze('compare', ['paired'], 'comparison');
  analyze('analyze-context', ['context', 'paired'], 'context-summary');
  analyze('analyze-mixed', ['mixed', 'context', 'paired'], 'mixed-summary');
} finally {
  rmSync(dir, { force: true, recursive: true });
}
console.log('Recomputed all five statistical reports and checked agreement on repeated measurements.');
if (existsSync('SHA256SUMS')) {
  const list = read('SHA256SUMS').toString().trimEnd().split('\n');
  for (const line of list) {
    const [digest, file] = line.split('  ');
    assert(file && /^[A-Za-z0-9._/-]+$/.test(file) && !file.startsWith('/') && !file.includes('..'));
    assert.equal(h(file), digest, file);
  }
  console.log('Verified', list.length, 'release checksums.');
}
