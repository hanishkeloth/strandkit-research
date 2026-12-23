import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { arch, cpus, platform } from 'node:os';
import { cases, decode, hash } from './data.mjs';
import { loadModels } from '../src/models.js';
const assets = new URL('../assets/', import.meta.url);
const engine = await loadModels(assets, readFile);
const samples = [];
try {
  for (const item of cases) {
    const { frame } = decode(item);
    const face = await engine.locate(frame);
    if (!face || face.multiple || face.score < 0.65) continue;
    const now = () => performance.now();
    const one = async (keep) => {
      const start = now();
      const mask = await engine.hair(frame);
      const mid = now();
      await engine.correct(frame, mask, face.points);
      const finish = now();
      if (keep)
        samples.push({ key: item.key, base: mid - start, correction: finish - mid, both: finish - start });
    };
    if (samples.length === 0) for (let i = 0; i < 8; ++i) await one(false);
    for (let i = 0; i < 4; ++i) await one(true);
  }
} finally {
  engine.dispose();
}
const summary = {};
for (const part of ['base', 'correction', 'both']) {
  const sorted = samples.map((s) => s[part]).sort((a, b) => a - b);
  const q = (f) => sorted[Math.ceil(f * sorted.length) - 1];
  summary[part] = { p50: q(0.5), p95: q(0.95) };
}
const out = process.argv[2] || 'runs/timing.json';
await mkdir(resolve(out, '..'), { recursive: true });
await writeFile(
  out,
  JSON.stringify(
    {
      node: process.version,
      platform: platform(),
      arch: arch(),
      cpu: cpus()[0].model,
      weights: hash(await readFile(new URL('correction.tflite', assets))),
      warmups: 8,
      calls: samples.length,
      summary,
      samples,
    },
    (_, x) => (typeof x === 'number' ? Number(x.toFixed(5)) : x),
    2,
  ) + '\n',
);
console.log(samples.length, 'warm calls in milliseconds', summary);
