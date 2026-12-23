// Comparison of texture and shape at the same position, size and angle.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { cases, decode, hash, indexBytes } from './data.mjs';
import { conditions, buildProbe, transfer } from '../src/probes.js';
import { score } from './metrics.mjs';
import { loadModels } from '../src/models.js';
import { validEyes } from '../src/correction.js';
const mixed = process.argv.includes('--mixed');
const args = process.argv.slice(2).filter((arg) => arg !== '--mixed');
const root = args[0] || 'research/pairs';
const dest = args[1] || (mixed ? 'runs/mixed.json' : 'runs/context.json');
const names = mixed ? [...conditions, ...transfer] : conditions;
const assets = new URL('../assets/', import.meta.url);
const probes = Object.fromEntries(names.map((name) => [name, buildProbe(name)]));
function measure(mask, target, probe) {
  let tp = 0,
    fg = 0,
    pred = 0;
  for (let j = 0; j < mask.length; ++j) {
    if (!probe.visible[j]) continue;
    const hair = mask[j] >= 0.5,
      truth = target[j] >= 128;
    fg += truth;
    pred += hair;
    tp += hair && truth;
  }
  assert(fg > 0);
  return { inside: probe.fraction(mask), iou: tp / (fg + pred - tp), recall: tp / fg };
}
const arms = mixed ? ['refit', 'covers', 'mixed'] : ['refit', 'covers'];
const keys = [6217, 6218, 6219].flatMap((s) => arms.map((arm) => s + '-' + arm));
const engines = {},
  digests = {},
  rows = [];
const base = await loadModels(assets, readFile);
try {
  for (const key of keys) {
    const bytes = await readFile(resolve(root, key, 'correction.tflite'));
    digests[key] = hash(bytes);
    engines[key] = await loadModels(
      assets,
      (p) => {
        assert(p.pathname.endsWith('/correction.tflite'));
        return bytes;
      },
      ['correction'],
    );
  }
  for (const item of cases.filter((r) => r.cohort === 'extension')) {
    const { frame, target } = decode(item);
    const face = await base.locate(frame);
    assert(face && !face.multiple && face.score >= 0.65 && validEyes(frame, face.points));
    const row = { key: item.key };
    if (mixed) {
      const prior = await base.hair(frame);
      row.clean = { base: score(prior, target).iou };
      for (const id of keys)
        row.clean[id] = score(await engines[id].correct(frame, prior.slice(), face.points), target).iou;
    }
    for (const [name, probe] of Object.entries(probes)) {
      const input = probe.apply(frame);
      const prior = await base.hair(input);
      const result = (row[name] = { base: measure(prior, target, probe) });
      for (const id of keys)
        result[id] = measure(await engines[id].correct(input, prior.slice(), face.points), target, probe);
    }
    rows.push(row);
    if (rows.length % 20 === 0) console.log('Measured exterior masks', rows.length);
  }
} finally {
  base.dispose();
  for (const engine of Object.values(engines)) engine.dispose();
}
const areas = Object.fromEntries(names.map((name) => [name, [probes[name].area, probes[name].count]]));
await mkdir(resolve(dest, '..'), { recursive: true });
await writeFile(
  dest,
  JSON.stringify(
    { data: hash(indexBytes), digests, areas, rows },
    (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x),
    2,
  ) + '\n',
);
