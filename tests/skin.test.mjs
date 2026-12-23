import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { makeReader } from '../src/reader.js';
import { analyzeSkin, skinTrack } from '../src/skin.js';
const points = new Float32Array([
  132, 166, 252, 166, 192, 223, 192, 265, 68, 172, 316, 172, 192, 330, 192, 46,
]);
function chart(color = [113, 84, 64], change) {
  const width = 384,
    height = 384;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const eye = Math.abs(y - 166) < 10 && Math.abs(Math.abs(x - 192) - 60) < 18;
      const c = eye && ((x >> 2) + (y >> 2)) % 2 === 0 ? [240, 240, 240] : change?.(x, y) || color;
      const i = 4 * (y * width + x);
      data.set(c, i);
      data[i + 3] = 255;
    }
  return { width, height, data };
}
const all = new Float32Array(65536).fill(1);
const kernel = { skin: makeReader(await readFile(new URL('../assets/skin.wasm', import.meta.url))) };
const apply = (frame, mask = all, pose = points) => kernel.skin(frame, mask, pose);

test('controlled patches give measured swatches, without a fabricated minimum texture or shine', () => {
  for (const shade of [
    [51, 36, 33],
    [127, 92, 68],
    [224, 190, 161],
  ]) {
    const sample = chart(shade);
    const before = sample.data.slice();
    const { rows, hint, mask } = apply(sample);
    assert.equal(hint, 0);
    assert.deepEqual(sample.data, before);
    assert.equal(rows[32], 0);
    for (let k = 0; k < 4; k++) {
      assert.deepEqual(Array.from(rows.slice(8 * k, 8 * k + 4)), [100, ...shade]);
      for (const v of rows.slice(8 * k + 5, 8 * k + 8)) assert(v < 0.0001);
    }
    assert(mask[212 * 384 + 124]);
    assert(!mask[166 * 384 + 132]);
    assert(!mask[265 * 384 + 192]);
  }
  const patch = apply(
    chart(undefined, (x, y) => x > 110 && x < 123 && y > 206 && y < 216 && [210, 178, 122]),
  );
  assert.equal(patch.hint, 0);
  assert(patch.rows[13] > 0 && patch.rows[14] > 0 && patch.rows[15] > 7 && patch.rows[15] < 15);
  assert.equal(patch.rows[31], 0);
});

test('discard invalid zones, bad exposure, pose, blur and inadequate skin support', async () => {
  const sample = chart();
  const partial = all.slice();
  partial.fill(0, 0, 256 * 84);
  const r = apply(sample, partial);
  assert.equal(r.hint, 0);
  assert.equal(r.rows[0], 0);
  assert(!r.mask.slice(0, 384 * 115).some(Boolean));
  assert.equal(apply(sample, new Float32Array(65536)).hint, 3);
  assert.equal(apply(chart([12, 9, 8])).hint, 4);
  assert.equal(apply(chart([255, 225, 221])).hint, 5);
  assert.equal(apply(chart(undefined, (x) => x < 150 && [61, 41, 30])).hint, 6);
  assert.equal(apply(chart([240, 240, 240])).hint, 5);
  const blurred = chart();
  blurred.data.fill(150);
  assert.equal(apply(blurred).hint, 7);
  const rotated = points.slice();
  rotated[4] += 40;
  assert.equal(apply(sample, all, rotated).hint, 2);
  rotated[0] = NaN;
  assert.equal(apply(sample, all, rotated).hint, 1);
  assert.throws(() => apply(sample, all.subarray(1)), /dimensions/);
  await assert.rejects(
    analyzeSkin({ face: async () => ({ multiple: true }) }, sample),
    (e) => e.retake && /one person/.test(e.message),
  );
});

test('live mask follows the present frame and expires across time, movement and streams', async () => {
  let now = 0,
    calls = 0;
  const cache = skinTrack(() => now);
  const sample = chart();
  const model = {
    person: async () => {
      calls++;
      return all.slice();
    },
  };
  const segment = (f, stream = 1) => cache.segment(model, f, points.slice(), stream);
  const original = await segment(sample);
  now += 50;
  assert.deepEqual(await segment(sample), original);
  assert.equal(calls, 1);
  now += 50;
  await segment(chart(undefined, (x, y) => x > 83 && x < 147 && y > 180 && y < 254 && [22, 22, 22]));
  assert.equal(calls, 2);
  assert(!original.some(Boolean));
  await segment(sample, 2);
  assert.equal(calls, 3);
  now += 1300;
  await segment(sample, 2);
  assert.equal(calls, 4);
  cache.clear();
  await segment(sample, 2);
  assert.equal(calls, 5);
});

test('a slow reading cannot overwrite motion guidance or outlive stop', async (t) => {
  const { scanSkin } = await import('../src/skin-loop.js');
  let emit,
    step = 0,
    finished = 0,
    draws = 0;
  const callbacks = [],
    pending = [];
  const video = {
    videoWidth: 512,
    videoHeight: 512,
    readyState: 4,
    currentTime: 0,
    requestVideoFrameCallback(fn) {
      emit = fn;
      return 1;
    },
    cancelVideoFrameCallback() {
      emit = null;
    },
  };
  const ctx = {
    setTransform() {},
    drawImage() {},
    getImageData(x, y, w, h) {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        const gray = (((i % w) + Math.floor(i / w)) % 2 ? 75 : 165) + step;
        data.set([gray, gray, gray, 255], i * 4);
      }
      return { width: w, height: h, data };
    },
  };
  const original = globalThis.document;
  t.after(() => {
    if (original) globalThis.document = original;
    else delete globalThis.document;
  });
  globalThis.document = {
    createElement() {
      return { width: 1, height: 1, getContext: () => ctx };
    },
  };
  const out = {
    canvas: { width: 1, height: 1 },
    clearRect() {},
    drawImage() {
      draws++;
    },
  };
  const stop = scanSkin(
    video,
    out,
    {
      maxFPS: 12,
      mirror: false,
      onReading(v) {
        callbacks.push(v);
      },
      onError(e) {
        throw e;
      },
    },
    (_, epoch) => new Promise((resolve) => pending.push({ epoch, resolve })),
    () => {
      finished++;
    },
  );
  const tick = (time) => emit(time, { mediaTime: time / 1000 });
  await tick(10);
  const slow = tick(220);
  assert.equal(pending.length, 1);
  // Each small change passes the consecutive-frame guard, but together
  // these frames have moved too far from the sample awaiting inference.
  for (let i = 1; i <= 4; i++) {
    step += 4;
    await tick(220 + 50 * i);
  }
  assert.equal(pending.length, 1);
  pending[0].resolve({ mode: 'skin' });
  await slow;
  assert.equal(draws, 0);
  assert.equal(callbacks.at(-1).report, null);
  assert.match(callbacks.at(-1).hint, /still/);
  await tick(480);
  const next = tick(710);
  assert.equal(pending.length, 2);
  assert.notEqual(pending[1].epoch, pending[0].epoch);
  stop();
  stop();
  pending[1].resolve({ mode: 'skin' });
  await next;
  assert.equal(draws, 0);
  assert.equal(finished, 1);
  assert.equal(emit, null);
});
