import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { cases, indexBytes, hash } from './data.mjs';
import { mean, compare } from './stats.mjs';
import assert from 'node:assert/strict';
const data = JSON.parse(readFileSync(process.argv[2] || 'research/paired.json'));
assert.equal(hash(indexBytes), data.data);
assert.deepEqual(
  data.rows.map((x) => x.key),
  cases.filter((x) => x.cohort === 'extension').map((x) => x.key),
);
const table = {};
for (const condition of ['clean', 'dark', 'light', 'ellipse']) {
  const cases = data.rows.map((x) => x[condition]);
  const one = (table[condition] = { base: mean(cases.map((x) => x.base)), runs: {} });
  for (const key of Object.keys(data.digests)) one.runs[key] = mean(cases.map((x) => x[key]));
  const average = (variant) =>
    cases.map((row) => mean([6217, 6218, 6219].map((s) => row[s + '-' + variant])));
  const a = average('refit'),
    b = average('covers');
  one.refit = mean(a);
  one.covers = mean(b);
  one.diff = compare(b.map((v, i) => v - a[i]));
  console.log(
    condition,
    ...[one.refit, one.covers, one.diff.mean, ...one.diff.ci95].map((n) => n.toFixed(5)),
  );
}
const out = process.argv[3] || 'runs/comparison.json';
mkdirSync(resolve(out, '..'), { recursive: true });
writeFileSync(
  out,
  JSON.stringify(table, (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x), 2) + '\n',
);
