// Exploratory matched comparison of two training recipes on the extension.
// Use the same base probabilities and detector output for every checkpoint.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { loadModels } from '../src/models.js';
import { cases, hash, indexBytes, decode } from './data.mjs';
import { patch, inside, score } from './metrics.mjs';
import assert from 'node:assert/strict';

const root = process.argv[2] || 'research/pairs';
const dest = process.argv[3] || 'runs/paired.json';
const keys = [6217, 6218, 6219].flatMap((s) => [s + '-refit', s + '-covers']);
const assets = new URL('../assets/', import.meta.url);
const shared = await loadModels(assets, readFile);
const runners = {},
  digests = {},
  rows = [];
const ellipse = (x, y) => {
  const u = x - 144,
    v = y - 72;
  return ((0.8 * u + 0.6 * v) / 46) ** 2 + ((0.8 * v - 0.6 * u) / 21) ** 2;
};
function patterned(frame) {
  const data = frame.data.slice();
  for (let y = 0; y < 384; ++y)
    for (let x = 0; x < 384; ++x) {
      if (ellipse(x + 0.5, y + 0.5) > 1) continue;
      const i = 4 * (384 * y + x);
      const g = (x + 2 * y) % 11 < 5 ? 40 : 66;
      data[i] = g;
      data[i + 1] = g + 6;
      data[i + 2] = g + 11;
    }
  return { ...frame, data };
}
const core = [];
for (let y = 0; y < 512; ++y)
  for (let x = 0; x < 512; ++x)
    if (ellipse((x + 0.5) * 0.75, (y + 0.5) * 0.75) <= 0.8 ** 2) core.push(y * 512 + x);
function fraction(m) {
  let n = 0;
  for (const k of core) n += m[k] >= 0.5;
  return n / core.length;
}

try {
  for (const key of keys) {
    const bytes = await readFile(resolve(root, key, 'correction.tflite'));
    digests[key] = hash(bytes);
    runners[key] = await loadModels(
      assets,
      (p) => {
        assert.equal(p.pathname.split('/').at(-1), 'correction.tflite');
        return bytes;
      },
      ['correction'],
    );
  }
  assert.equal(new Set(Object.values(digests)).size, 6);
  for (const item of cases.filter((x) => x.cohort === 'extension')) {
    const { frame, target } = decode(item);
    const face = await shared.locate(frame);
    assert(face && !face.multiple && face.score >= 0.65, 'Face checks changed: ' + item.key);
    const row = { key: item.key };
    for (const [name, image] of Object.entries({
      clean: frame,
      dark: patch(frame, 36),
      light: patch(frame, 220),
      ellipse: patterned(frame),
    })) {
      const measure = name === 'clean' ? (m) => score(m, target).iou : name === 'ellipse' ? fraction : inside;
      const prior = await shared.hair(image);
      row[name] = { base: measure(prior) };
      for (const key of keys) {
        const result = await runners[key].correct(image, prior.slice(), face.points);
        row[name][key] = measure(result);
      }
    }
    rows.push(row);
    if (rows.length % 20 === 0) console.log('Measured', rows.length);
  }
} finally {
  shared.dispose();
  for (const r of Object.values(runners)) r.dispose();
}
await mkdir(resolve(dest, '..'), { recursive: true });
await writeFile(
  dest,
  JSON.stringify(
    { data: hash(indexBytes), digests, core: core.length, rows },
    (_, x) => (typeof x === 'number' ? Number(x.toFixed(8)) : x),
    2,
  ) + '\n',
);
console.log('Compared six checkpoints on', rows.length, 'extension portraits.');
