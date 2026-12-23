// Compact CPU hair correction trained from our own synthetic cutouts.
// Inputs mirror training/matte.py. No geometry is inferred for a missing face.
const size = 96;
const clamp = (v) => Math.max(0, Math.min(1, v));

export function validEyes({ width, height }, eyes) {
  if (!eyes?.[0] || !eyes?.[1]) return false;
  const [[x, y], [u, v]] = eyes;
  if (![x, y, u, v].every((coord) => coord > 0 && coord < 1)) return false;
  const dx = (u - x) * width,
    dy = (v - y) * height;
  return dx > Math.abs(dy) && dx > Math.max(8, Math.min(width, height) * 0.065);
}

// Offsets into the 512-square base mask. Preserve a little anti-aliasing in
// both the image and the probability channel when scaling to the guide.
const indices = (length, target) => {
  const out = new Int32Array(target * 2);
  for (let i = 0; i < target; i++) {
    out[2 * i] = Math.floor((length * (i + 0.25)) / target);
    out[2 * i + 1] = Math.floor((length * (i + 0.75)) / target);
  }
  return out;
};
const base = indices(512, size);

export function guideInputs({ data, width, height }, mask, eyes, floats) {
  const [[x1, y1], [x2, y2]] = eyes;
  const aspect = width / height;
  const dx = (x2 - x1) * size * aspect,
    dy = (y2 - y1) * size;
  const inv = 1 / Math.max(1, dx * dx + dy * dy);
  const cx = (x1 + x2) * size * 0.5,
    cy = (y1 + y2) * size * 0.5;
  const xs = indices(width, size),
    ys = indices(height, size);
  const gray = new Float32Array(size * size);
  let skin = 0,
    count = 0;
  for (let j = 0, k = 0; j < size; j++) {
    const y = j + 0.5 - cy;
    const p = 4 * ys[2 * j] * width,
      q = 4 * ys[2 * j + 1] * width;
    const t = 512 * base[2 * j],
      u = 512 * base[2 * j + 1];
    for (let i = 0; i < size; i++, k++) {
      const x = (i + 0.5 - cx) * aspect;
      const l = 4 * xs[2 * i],
        r = 4 * xs[2 * i + 1],
        a = base[2 * i],
        b = base[2 * i + 1];
      const ptr = 8 * k;
      for (let c = 0; c < 3; c++) {
        floats[ptr + c] = (data[p + l + c] + data[p + r + c] + data[q + l + c] + data[q + r + c]) / 510 - 1;
      }
      const v = 0.5 + 0.1495 * floats[ptr] + 0.2935 * floats[ptr + 1] + 0.057 * floats[ptr + 2];
      gray[k] = v;
      const across = Math.abs((x * dx + y * dy) * inv),
        down = (y * dx - x * dy) * inv;
      if (across < 0.42 && down > 0.17 && down < 0.68) {
        skin += v;
        count++;
      }
      floats[ptr + 5] = Math.min(3, across) - 1;
      floats[ptr + 6] = 0.6 * Math.max(-3, Math.min(3, down));
      floats[ptr + 7] = 0.5 * (mask[t + a] + mask[t + b] + mask[u + a] + mask[u + b]) - 1;
    }
  }
  const light = count ? skin / count : 0.5;
  for (let j = 0, k = 0; j < size; j++) {
    const top = Math.max(0, j - 1),
      bot = Math.min(size - 1, j + 1);
    for (let i = 0; i < size; i++, k++) {
      let lo = 1,
        hi = 0;
      const left = Math.max(0, i - 1),
        right = Math.min(size - 1, i + 1);
      for (let y = top; y <= bot; y++)
        for (let x = left; x <= right; x++) {
          const p = gray[y * size + x];
          lo = Math.min(p, lo);
          hi = Math.max(p, hi);
        }
      floats[k * 8 + 3] = 2 * (gray[k] - light);
      floats[k * 8 + 4] = 2 * (hi - lo);
    }
  }
  return { floats, gray };
}

// Check support for recovering missing strands on a sparse response.
export function agreement({ floats, gray }, output) {
  let extra = 0,
    total = 0,
    support = 0,
    shared = 0,
    light = 0,
    known = 0,
    weightKnown = 0;
  for (let i = 0; i < output.length; i++) {
    const p = output[i],
      q = (floats[8 * i + 7] + 1) * 0.5;
    known += gray[i] * q;
    weightKnown += q;
    if (p < 0.72) continue;
    const missed = Math.max(0, 1 - 1.8 * q);
    extra += missed;
    shared += missed * clamp((q - 0.001) / 0.005);
    light += missed * gray[i];
    total++;
    support += q;
  }
  if (total < 42 || support < 12 || support / total < 0.046) return 0;
  // A weak response throughout the missing region is characteristic of
  // plaits. Total silence often means a shadow or a textured background.
  const signal = clamp((shared / Math.max(extra, 1) - 0.435) / 0.145);
  const shade = clamp((0.166 - Math.abs(known / weightKnown - light / Math.max(1, extra))) / 0.108);
  const weight = clamp((extra / total - 0.075) / 0.19) * signal * shade;
  return weight * weight * (3 - 2 * weight);
}

// Distance through candidate hair to a corroborating prediction. A zero-
// confidence island cannot borrow support through a gap in both masks.
function connected({ floats }, probs) {
  const distances = new Float32Array(probs.length),
    costs = new Float32Array(probs.length);
  for (let i = 0; i < probs.length; i++) {
    const q = 0.5 * (floats[i * 8 + 7] + 1);
    const cost = 1 + 5 * clamp((0.7 - probs[i]) / 0.5);
    costs[i] = cost;
    let d = 36 * clamp(1 - q / 0.021);
    if (i % size) d = Math.min(d, distances[i - 1] + cost);
    if (i >= size) d = Math.min(d, distances[i - size] + cost);
    distances[i] = d;
  }
  for (let i = distances.length - 1; i >= 0; i--) {
    if ((i + 1) % size) distances[i] = Math.min(distances[i], distances[i + 1] + costs[i]);
    if (i + size < distances.length) distances[i] = Math.min(distances[i], distances[i + size] + costs[i]);
    probs[i] *= clamp((28 - distances[i]) / 9);
  }
}

const start = new Int32Array(512);
const offset = new Float32Array(512);
for (let i = 0; i < 512; i++) {
  const x = Math.max(0, Math.min(size - 1, ((i + 0.5) * size) / 512 - 0.5));
  start[i] = Math.min(size - 2, Math.floor(x));
  offset[i] = x - start[i];
}

// A reliable crown or a large mass of individually confident hair allows
// bidirectional refinement, including removal of clothing at the tips.
// Channel 7 is 2 * probability - 1. The crown uses eye-relative positions.
function crownSupport({ floats }, probs) {
  let area = 0,
    given = 0,
    total = 0;
  let baseMass = 0,
    predictedMass = 0,
    difference = 0;
  for (let p = 0, k = 0; p < floats.length; p += 8, k++) {
    const q = (1 + floats[p + 7]) * 0.5;
    baseMass += q;
    predictedMass += probs[k];
    difference += Math.abs(probs[k] - q);
    const strong = floats[p + 7] > 0.46;
    if (strong) total++;
    if (floats[p + 5] > 0.47 || floats[p + 6] > -0.204 || floats[p + 6] < -1.27) continue;
    area++;
    if (strong) given++;
  }
  const support = Math.max(given, 0.64 * total) / Math.max(area, 1);
  // With strong agreement at a similar area the native fine tips carry
  // more information. Fade in correction as support for a change grows.
  const scale = Math.max(1, baseMass, predictedMass);
  const change = Math.max(
    (difference / scale - 0.105) / 0.06,
    (Math.abs(predictedMass - baseMass) / scale - 0.026) / 0.018,
  );
  return clamp((support - 0.215) / 0.13) * clamp(change);
}

// Guided upsampling follows luminance at the full resolution of the base
// mask. On sparse crops only add evidence corroborated by both networks.
export function recover({ data, width, height }, mask, guide, probs, ungated = false) {
  const blend = agreement(guide, probs);
  const support = ungated ? 1 : crownSupport(guide, probs);
  if (support < 0.01 && blend <= 0.005) return mask;
  if (!ungated) connected(guide, probs);
  const g = guide.gray,
    m = new Float32Array(g.length);
  for (let j = 0, k = 0; j < size; j++) {
    for (let i = 0; i < size; i++, k++) {
      const x0 = Math.max(i - 1, 0),
        x1 = Math.min(i + 1, size - 1);
      const y0 = Math.max(j - 1, 0),
        y1 = Math.min(j + 1, size - 1);
      let sum = 0,
        second = 0,
        alpha = 0,
        cross = 0;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const pos = y * size + x,
            p = g[pos],
            q = probs[pos];
          sum += p;
          second += p * p;
          alpha += q;
          cross += p * q;
        }
      const inv = 1 / ((y1 - y0 + 1) * (x1 - x0 + 1));
      m[k] = (cross - sum * alpha * inv) / (second - sum * sum * inv + 0.023);
    }
  }
  for (let j = 0, k = 0; j < 512; j++) {
    const row = 4 * width * Math.floor(((j + 0.5) * height) / 512),
      v = offset[j],
      top = start[j] * size;
    for (let i = 0; i < 512; i++, k++) {
      const l = top + start[i],
        b = l + size,
        u = offset[i];
      const t1 = probs[l] + u * (probs[l + 1] - probs[l]),
        t2 = probs[b] + u * (probs[b + 1] - probs[b]);
      const p = t1 + v * (t2 - t1);
      const k1 = m[l] + u * (m[l + 1] - m[l]),
        k2 = m[b] + u * (m[b + 1] - m[b]);
      const w1 = g[l] + u * (g[l + 1] - g[l]),
        w2 = g[b] + u * (g[b + 1] - g[b]);
      const px = row + 4 * Math.floor(((i + 0.5) * width) / 512);
      const gray = (0.299 * data[px] + 0.587 * data[px + 1] + 0.114 * data[px + 2]) / 255;
      const estimate = clamp(p + (k1 + v * (k2 - k1)) * (gray - (w1 + v * (w2 - w1))));
      const original = mask[k];
      const sparse = original + blend * Math.max(0, estimate - original);
      const gain = estimate > original ? 0.78 : 0.75;
      const refined = original + gain * (estimate - original);
      mask[k] = sparse + support * (refined - sparse);
    }
  }
  return mask;
}

// A high probability confined to the collar is not enough to add a new
// silhouette. Sample the upper head in local eye coordinates. A clear,
// bare head can still receive a style layer.
export function crownEvidence({ width, height }, eyes, mask) {
  const [[a, b], [c, d]] = eyes;
  const dx = (c - a) * width,
    dy = (d - b) * height;
  let count = 0,
    mass = 0,
    confident = 0,
    high = 0;
  for (let j = 0; j < 44; j++) {
    const y = -2.12 + ((j + 0.5) * 1.78) / 44;
    for (let i = 0; i < 66; i++) {
      const x = -1.47 + ((i + 0.5) * 2.94) / 66;
      const u = Math.floor(512 * (0.5 * (a + c) + (x * dx - y * dy) / width));
      const v = Math.floor(512 * (0.5 * (b + d) + (x * dy + y * dx) / height));
      if (u < 0 || u >= 512 || v < 0 || v >= 512) continue;
      const p = mask[v * 512 + u];
      count++;
      mass += p;
      if (p > 0.73) confident++;
      if (p > 0.9) high++;
    }
  }
  const scale = (2.94 * 1.78) / Math.max(count, 1);
  return { mass: mass * scale, confident: confident * scale, high: high * scale };
}
