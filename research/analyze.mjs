import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { cases, hash, indexBytes } from './data.mjs';
import assert from 'node:assert/strict';
import { mean, compare } from './stats.mjs';
export function summarize(r) {
  const evaluated = r.filter((v) => !v.skip),
    models = ['base', 'direct', 'fixed', 'guarded'];
  const scores = {},
    controls = {};
  for (const k of models) {
    const set = r.filter((v) => v[k]);
    scores[k] = { n: set.length };
    for (const m of ['iou', 'precision', 'recall', 'mae']) scores[k][m] = mean(set.map((v) => v[k][m]));
  }
  for (const value of ['36', '220']) {
    const c = evaluated.map((v) => v.control[value]);
    controls[value] = Object.fromEntries(models.map((k) => [k, mean(c.map((v) => v[k]))]));
    controls[value].diff = compare(c.map((v) => v.guarded - v.base));
    controls[value].vsFixed = compare(c.map((v) => v.guarded - v.fixed));
  }
  const order = r
    .map((v) => ({ key: v.key, delta: v.guarded.iou - v.base.iou }))
    .sort((a, b) => a.delta - b.delta);
  return {
    n: r.length,
    skips: r.length - evaluated.length,
    scores,
    controls,
    guardedVsBase: compare(r.map((v) => v.guarded.iou - v.base.iou)),
    fixedVsBase: compare(evaluated.map((v) => v.fixed.iou - v.base.iou)),
    guardedVsFixed: compare(evaluated.map((v) => v.guarded.iou - v.fixed.iou)),
    meanWithoutTopThree: mean(order.slice(0, -3).map((r) => r.delta)),
    lowest: order.slice(0, 3),
    highest: order.slice(-3).reverse(),
  };
}

const path = process.argv[2] || 'research/results.json';
const data = JSON.parse(readFileSync(path));
assert.equal(data.data, hash(indexBytes), 'Cases differ from the benchmark.');
assert.deepEqual(
  data.rows.map((r) => [r.key, r.cohort]),
  cases.map((r) => [r.key, r.cohort]),
);
const s = Object.fromEntries(
  ['original', 'extension'].map((name) => [name, summarize(data.rows.filter((v) => v.cohort === name))]),
);
const out = process.argv[3] || 'runs/summary.json';
mkdirSync(resolve(out, '..'), { recursive: true });
writeFileSync(
  out,
  JSON.stringify(
    { model: data.model, ...s },
    (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x),
    2,
  ) + '\n',
);
for (const [group, v] of Object.entries(s)) {
  const summary = v.guardedVsBase;
  console.log(
    group,
    v.n,
    'prior',
    v.scores.base.iou.toFixed(4),
    'guarded',
    v.scores.guarded.iou.toFixed(4),
    'mean delta',
    summary.mean.toFixed(4),
    '95% interval',
    ...summary.ci95.map((k) => k.toFixed(4)),
  );
}
