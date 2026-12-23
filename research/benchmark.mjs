import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadModels } from '../src/models.js';
import { recover, validEyes } from '../src/correction.js';
import { cases, decode, hash, indexBytes } from './data.mjs';
import { score, direct, patch, inside } from './metrics.mjs';

const fixed = new URL('../assets/', import.meta.url);
const path = process.argv[2] || 'runs/current.json';
const candidate = process.argv[3]
  ? pathToFileURL(resolve(process.argv[3]))
  : new URL('correction.tflite', fixed);
const weights = await readFile(candidate);
const models = await loadModels(fixed, (p) =>
  p.pathname.endsWith('/correction.tflite') ? weights : readFile(p),
);
const rows = [];
const round = (x) => Number(x.toFixed(8));
const freeze = (value) => JSON.parse(JSON.stringify(value, (_, x) => (typeof x === 'number' ? round(x) : x)));
assert.equal(new Set(cases.map((x) => x.source)).size, cases.length);
assert.equal(new Set(cases.map((x) => x.sha256)).size, cases.length);
assert.equal(new Set(cases.map((x) => x.key)).size, cases.length);

try {
  for (const item of cases) {
    const { key, cohort } = item,
      { frame, target } = decode(item);
    const face = await models.locate(frame);
    const prior = await models.hair(frame);
    const row = { key, cohort, base: score(prior, target) };
    rows.push(row);
    const why = !face
      ? 'no_face'
      : face.multiple
        ? 'multiple'
        : face.score < 0.65
          ? 'weak'
          : !validEyes(frame, face.points)
            ? 'geometry'
            : null;
    if (why) {
      // Policy comparison over ALL cases: unmeasurable inputs keep the baseline.
      row.skip = why;
      row.guarded = row.base;
      continue;
    }
    const eyes = face.points;
    const { guide, raw } = await models.predictGuide(frame, prior, eyes);
    row.direct = score(direct(raw), target);
    const fixedBlend = recover(frame, prior.slice(), guide, raw.slice(), true);
    row.fixed = score(fixedBlend, target);
    const guarded = await models.correct(frame, prior.slice(), eyes);
    row.guarded = score(guarded, target);
    row.changed = guarded.some((p, k) => p !== prior[k]);
    row.control = {};
    for (const level of [36, 220]) {
      const modified = patch(frame, level);
      const base = await models.hair(modified);
      const corrected = await models.correct(modified, base.slice(), eyes);
      const h = await models.predictGuide(modified, base, eyes);
      const fixedPatch = recover(modified, base.slice(), h.guide, h.raw.slice(), true);
      row.control[level] = {
        base: inside(base),
        direct: inside(direct(h.raw)),
        fixed: inside(fixedPatch),
        guarded: inside(corrected),
      };
    }
    if (rows.length % 20 === 0) console.log('Evaluated', rows.length);
  }
} finally {
  models.dispose();
}
const payload = freeze({ schema: 1, model: hash(weights), data: hash(indexBytes), rows });
await mkdir(resolve(path, '..'), { recursive: true });
await writeFile(path, JSON.stringify(payload, null, 2) + '\n');
console.log(
  'Wrote',
  rows.length,
  'paired cases including',
  rows.filter((r) => r.skip).length,
  'fallbacks to',
  path,
);
