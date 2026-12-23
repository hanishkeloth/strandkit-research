import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { cases, indexBytes, hash } from './data.mjs';
import { conditions, buildProbe } from '../src/probes.js';
import { mean, compare } from './stats.mjs';
const load = (p) => JSON.parse(readFileSync(p));
const data = load(process.argv[2] || 'research/context.json');
const pairs = load(process.argv[3] || 'research/paired.json');
const dest = process.argv[4] || 'runs/context-summary.json';
assert.equal(data.data, hash(indexBytes));
assert.equal(pairs.data, data.data);
assert.deepEqual(pairs.digests, data.digests);
assert.deepEqual(
  data.rows.map((x) => x.key),
  cases.filter((x) => x.cohort === 'extension').map((x) => x.key),
);
for (const [i, row] of data.rows.entries()) {
  const known = pairs.rows[i];
  assert.equal(row.key, known.key);
  for (const name of ['dark', 'light', 'stripeOval']) {
    for (const id of ['base', ...Object.keys(data.digests)]) {
      assert.equal(row[name][id].inside, known[name === 'stripeOval' ? 'ellipse' : name][id]);
    }
  }
}
const summary = { cells: {}, contrasts: {} };
const sub = (a, b) => a.map((v, i) => v - b[i]);
function group(name, metric, arm) {
  return data.rows.map((r) =>
    arm === 'base'
      ? r[name].base[metric]
      : mean([6217, 6218, 6219].map((s) => r[name][s + '-' + arm][metric])),
  );
}
for (const name of conditions) {
  const p = buildProbe(name);
  assert.deepEqual(data.areas[name], [p.area, p.count]);
  const cell = (summary.cells[name] = {});
  for (const metric of ['inside', 'iou', 'recall']) {
    const a = group(name, metric, 'refit'),
      b = group(name, metric, 'covers');
    cell[metric] = {
      base: mean(group(name, metric, 'base')),
      refit: mean(a),
      covers: mean(b),
      diff: compare(sub(b, a)),
    };
  }
  console.log(
    name,
    ...['inside', 'iou', 'recall'].map((m) =>
      [cell[m].refit, cell[m].covers].map((q) => q.toFixed(4)).join(' -> '),
    ),
  );
}
for (const arm of ['base', 'refit', 'covers']) {
  const values = (name) => group(name, 'inside', arm);
  const box = sub(values('stripeBox'), values('flatBox'));
  const oval = sub(values('stripeOval'), values('flatOval'));
  summary.contrasts[arm] = { box: compare(box), oval: compare(oval), ovalMinusBox: compare(sub(oval, box)) };
  console.log(arm, 'stripe penalties', mean(box).toFixed(4), mean(oval).toFixed(4));
}
mkdirSync(resolve(dest, '..'), { recursive: true });
writeFileSync(
  dest,
  JSON.stringify(summary, (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x), 2) + '\n',
);
