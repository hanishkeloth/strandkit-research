import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { cases, indexBytes, hash } from './data.mjs';
import { conditions, buildProbe, transfer } from '../src/probes.js';
import { mean, compare } from './stats.mjs';
const load = (path) => JSON.parse(readFileSync(path));
const data = load(process.argv[2] || 'research/mixed.json');
const old = load(process.argv[3] || 'research/context.json');
const pairs = load(process.argv[4] || 'research/paired.json');
const dest = process.argv[5] || 'runs/mixed-summary.json';
assert(data.data === hash(indexBytes) && data.data === old.data && data.data === pairs.data);
assert.deepEqual(
  data.rows.map((r) => r.key),
  cases.filter((r) => r.cohort === 'extension').map((r) => r.key),
);
assert.equal(new Set(Object.values(data.digests)).size, 9);
for (const key in old.digests) assert.equal(old.digests[key], data.digests[key]);
for (const [i, row] of data.rows.entries()) {
  assert.equal(row.key, old.rows[i].key);
  assert.equal(row.key, pairs.rows[i].key);
  for (const key of ['base', ...Object.keys(old.digests)]) {
    assert.equal(row.clean[key], pairs.rows[i].clean[key]);
    for (const name of conditions) assert.deepEqual(row[name][key], old.rows[i][name][key]);
  }
}
function comparison(name, metric) {
  const bySeed = {};
  const one = (r, key) => (name === 'clean' ? r.clean[key] : r[name][key][metric]);
  const values = (key) => data.rows.map((r) => one(r, key));
  for (const key of Object.keys(data.digests)) bySeed[key] = mean(values(key));
  const vector = (arm) =>
    data.rows.map((r) => mean([6217, 6218, 6219].map((seed) => one(r, seed + '-' + arm))));
  const a = vector('refit'),
    b = vector('covers'),
    c = vector('mixed');
  for (const x of [...a, ...b, ...c]) assert(x >= 0 && x <= 1);
  return {
    base: mean(values('base')),
    refit: mean(a),
    covers: mean(b),
    mixed: mean(c),
    bySeed,
    diff: compare(c.map((x, i) => x - b[i])),
    vsStandard: compare(c.map((x, i) => x - a[i])),
  };
}
const table = { clean: comparison('clean') };
console.log('Clean overlap', table.clean.covers.toFixed(5), table.clean.mixed.toFixed(5));
for (const name of [...conditions, ...transfer]) {
  const p = buildProbe(name);
  assert.deepEqual(data.areas[name], [p.area, p.count]);
  const cell = (table[name] = {});
  for (const metric of ['inside', 'iou', 'recall']) cell[metric] = comparison(name, metric);
  console.log(
    name,
    ...['inside', 'iou', 'recall'].map((m) =>
      [cell[m].covers, cell[m].mixed].map((q) => q.toFixed(4)).join(' -> '),
    ),
  );
}
mkdirSync(resolve(dest, '..'), { recursive: true });
writeFileSync(
  dest,
  JSON.stringify(table, (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x), 2) + '\n',
);
