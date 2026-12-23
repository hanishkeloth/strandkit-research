// Render the measured masks and exact input RGBs used in the paper.
// Node 22 provides both zlib compression and PNG chunk checksums.
import { crc32, deflateSync } from 'node:zlib';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { cases, decode } from '../research/data.mjs';
import { score } from '../research/metrics.mjs';
import { loadModels } from '../src/models.js';
const dir = resolve(process.argv[2] || 'paper/figures');
await mkdir(dir, { recursive: true });
const num = (x) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(x, 0);
  return b;
};
const chunk = (id, data = Buffer.alloc(0)) => {
  const part = Buffer.concat([Buffer.from(id), data]);
  return Buffer.concat([num(data.length), part, num(crc32(part))]);
};
function png(name, n, get) {
  const scan = Buffer.alloc((1 + 3 * n) * n);
  for (let y = 0, c = 0; y < n; y++) {
    c++;
    for (let x = 0; x < n; x++) for (const val of get(y * n + x)) scan[c++] = val;
  }
  const hdr = Buffer.concat([num(n), num(n), Buffer.from([8, 2, 0, 0, 0])]);
  return writeFile(
    resolve(dir, name + '.png'),
    Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      chunk('IHDR', hdr),
      chunk('IDAT', deflateSync(scan, { level: 9 })),
      chunk('IEND'),
    ]),
  );
}
const rows = JSON.parse(await readFile(new URL('../research/results.json', import.meta.url))).rows;
const network = await loadModels(new URL('../assets/', import.meta.url), readFile);
const dark = [20, 78, 71],
  light = [237, 243, 240];
try {
  for (const id of ['B055', 'B070']) {
    const { frame, target } = decode(cases.find((r) => r.key === id));
    await png(id + '-rgb', 384, (k) => frame.data.subarray(4 * k, 4 * k + 3));
    const face = await network.locate(frame);
    const prior = await network.hair(frame);
    const final = await network.correct(frame, prior.slice(), face.points);
    const row = rows.find((r) => r.key === id);
    for (const [method, mask] of Object.entries({ base: prior, guarded: final })) {
      assert(Math.abs(score(mask, target).iou - row[method].iou) < 0.0005);
      await png(id + '-' + method, 512, (k) => (mask[k] >= 0.5 ? dark : light));
    }
    await png(id + '-target', 512, (k) => (target[k] >= 128 ? dark : light));
  }
} finally {
  network.dispose();
}

// A diagnostic view of the same case as in the browser walkthrough.
const { buildProbe } = await import('../src/probes.js');
const { createEngine } = await import('../src/index.js');
const client = await createEngine({ read: readFile });
try {
  const { frame } = decode(cases.find((r) => r.key === 'B070'));
  const study = JSON.parse(await readFile(new URL('../research/mixed.json', import.meta.url))).rows.find(
    (x) => x.key === 'B070',
  );
  const trial = await client.probe(frame, 'dark');
  const input = buildProbe('dark').apply(frame);
  await png('occlusion-input', 384, (k) => input.data.subarray(4 * k, 4 * k + 3));
  for (const key of ['prior', 'refit', 'covers', 'mixed']) {
    const score = study.dark[key === 'prior' ? 'base' : '6217-' + key].inside;
    assert(Math.abs(trial.scores[key] - score) < 0.0005);
    await png('occlusion-' + key, 512, (k) => {
      const x = k % 512,
        y = Math.floor(k / 512);
      const inside = x >= 194 && x < 318 && y >= 82 && y < 126;
      const selected = trial[key][k] >= 0.5;
      if (inside) return selected ? [177, 65, 37] : [255, 232, 195];
      return selected ? dark : light;
    });
  }
} finally {
  await client.close();
}
