import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { createEngine } from '../src/index.js';
import { cases, decode, hash } from '../research/data.mjs';
import { score, inside, patch, direct } from '../research/metrics.mjs';

test('frozen inputs have distinct hashes and all records decode', () => {
  assert.equal(new Set(cases.map((v) => v.sha256)).size, 123);
  assert.equal(new Set(cases.map((v) => v.source)).size, 123);
  for (const row of cases) {
    const { frame, target } = decode(row);
    assert.equal(frame.data.length, 384 * 384 * 4);
    assert.equal(target.length, 512 * 512);
    assert(target.some((v) => v > 128));
    assert(target.some((v) => v === 0));
  }
});
test('threshold, center sampling and negative controls', () => {
  assert.deepEqual(score([0.5, 1, 0.49, 0], [255, 0, 255, 0]).iou, 1 / 3);
  assert.throws(() => score([NaN], [255]));
  assert.equal(inside(new Float32Array(512 * 512).fill(0.5)), 1);
  const { frame } = decode(cases[0]);
  const changed = patch(frame, 36);
  assert.notEqual(changed.data, frame.data);
  assert.equal(changed.data[4 * (61 * 384 + 145)], 36);
  assert(direct(new Float32Array(96 * 96).fill(0.25)).every((x) => x === 0.25));
});
test('CPU model reproduces both extremes, keeps RGBA unchanged and releases resources', async (t) => {
  const engine = await createEngine({ read: readFile });
  t.after(() => engine.close());
  const results = JSON.parse(await readFile(new URL('../research/results.json', import.meta.url)));
  for (const id of ['A003', 'B055', 'B070']) {
    const entry = cases.find((r) => r.key === id);
    const { frame, target } = decode(entry);
    const untouched = hash(frame.data);
    const pred = await engine.hair(frame);
    const truth = results.rows.find((row) => row.key === id);
    assert.equal(hash(frame.data), untouched);
    for (const [field, stored] of [
      ['prior', 'base'],
      ['refined', 'guarded'],
    ]) {
      assert.equal(pred[field].length, 512 * 512);
      const m = score(pred[field], target);
      assert(Math.abs(m.iou - truth[stored].iou) < 0.0005, id + ' ' + field);
    }
    if (id === 'A003') {
      const [a, b] = await Promise.all([engine.skin(frame, 'x'), engine.skin(frame, 'x')]);
      assert(a.mask.pixels.some(Boolean));
      assert.deepEqual(a.metrics, b.metrics);
      assert.match(a.metrics.zones.image_left_cheek.median_color, /^#[0-9A-F]{6}$/);
      assert.equal(hash(frame.data), untouched);
      await engine.reset();
    }
  }
  const black = { width: 384, height: 384, data: new Uint8ClampedArray(384 * 384 * 4) };
  await assert.rejects(engine.skin(black), (e) => e.retake);
  await assert.rejects(engine.hair(black), (e) => e.retake);
  await assert.rejects(engine.skin({ ...black, width: 0 }), /240/);
  await engine.close();
  await assert.rejects(engine.skin(black), /closed/);
});
test('paired occlusion probes reproduce the paper with one shared base and clean anchors', async (t) => {
  const client = await createEngine({ read: readFile, variant: 'covers' });
  t.after(() => client.close());
  const context = JSON.parse(await readFile(new URL('../research/mixed.json', import.meta.url)));
  const trial = JSON.parse(await readFile(new URL('../research/paired.json', import.meta.url)));
  const sample = cases.find((r) => r.key === 'B070');
  const { frame, target } = decode(sample);
  const before = hash(frame.data);
  const clean = await client.hair(frame);
  assert(
    Math.abs(
      score(clean.refined, target).iou - trial.rows.find((x) => x.key === sample.key).clean['6217-covers'],
    ) < 0.0005,
  );
  const compare = context.rows.find((x) => x.key === sample.key);
  for (const name of [
    'dark',
    'light',
    'flatBox',
    'stripeBox',
    'flatOval',
    'stripeOval',
    'checker',
    'gradient',
  ]) {
    const res = await client.probe(frame, name);
    for (const key of ['prior', 'refit', 'covers', 'mixed']) {
      const stored = compare[name][key === 'prior' ? 'base' : '6217-' + key].inside;
      assert(Math.abs(res.scores[key] - stored) < 0.001);
      assert.equal(res[key].length, 512 ** 2);
    }
  }
  await assert.rejects(client.probe(frame, 'other'), /Unknown obstruction/);
  await assert.rejects(createEngine({ read: readFile, variant: 'wrong' }), /Unknown hair checkpoint/);
  assert.equal(hash(frame.data), before);
});
