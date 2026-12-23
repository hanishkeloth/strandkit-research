import assert from 'node:assert/strict';

export function score(mask, target) {
  assert.equal(mask.length, target.length);
  let intersect = 0,
    pred = 0,
    truth = 0,
    abs = 0;
  for (let i = 0; i < mask.length; ++i) {
    const p = mask[i],
      q = target[i] / 255;
    if (!(p >= 0 && p <= 1)) throw Error('Probability outside [0,1].');
    truth += q >= 0.5;
    pred += p >= 0.5;
    intersect += p >= 0.5 && q >= 0.5;
    abs += Math.abs(p - q);
  }
  assert(truth > 0);
  return {
    iou: intersect / (pred + truth - intersect),
    precision: intersect / Math.max(1, pred),
    recall: intersect / truth,
    mae: abs / mask.length,
  };
}

// Bilinear interpolation on pixel centers. This diagnostic directly uses
// the 96 by 96 output as a mask, without any recovery, gate or base blend.
export function direct(raw) {
  assert.equal(raw.length, 96 * 96);
  const output = new Float32Array(512 * 512);
  for (let y = 0, k = 0; y < 512; y++) {
    const t = Math.max(0, Math.min(95, ((y + 0.5) * 96) / 512 - 0.5)),
      j = Math.min(94, Math.floor(t)),
      v = t - j;
    for (let x = 0; x < 512; x++, k++) {
      const s = Math.max(0, Math.min(95, ((x + 0.5) * 96) / 512 - 0.5)),
        i = Math.min(94, Math.floor(s)),
        u = s - i;
      const a = 96 * j + i,
        b = a + 96;
      output[k] = (1 - v) * ((1 - u) * raw[a] + u * raw[a + 1]) + v * ((1 - u) * raw[b] + u * raw[b + 1]);
    }
  }
  return output;
}

// Diagnostic negative control. Replace a fixed upper-center rectangle
// with a dark or light neutral patch. Exclude the interpolated border.
export function patch(frame, level) {
  assert.equal(frame.width, 384);
  assert.equal(frame.height, 384);
  const data = frame.data.slice();
  for (let y = 60; y < 96; ++y)
    for (let x = 144; x < 240; ++x) {
      const p = 4 * (y * 384 + x);
      data[p] = data[p + 1] = data[p + 2] = level;
    }
  return { ...frame, data };
}
export function inside(mask) {
  let area = 0;
  for (let y = 82; y < 126; ++y) for (let x = 194; x < 318; ++x) area += mask[y * 512 + x] >= 0.5;
  return area / (44 * 124);
}
