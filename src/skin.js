import { bitmap, round } from './fields.js';

const names = ['forehead', 'image_left_cheek', 'nose', 'image_right_cheek'];
const hints = [
  'Face the camera with both cheeks visible.',
  'Move closer so your face fills the center.',
  'Look straight ahead and keep your head upright.',
  'Keep both cheeks in view and remove any obstructions.',
  'Face a brighter light so both cheeks are visible.',
  'Step away from glare or direct light.',
  'Turn toward the light to brighten both cheeks evenly.',
  'Hold still and let the camera focus on your eyes.',
  'Keep just one person in the frame.',
];

function retake(code) {
  throw Object.assign(Error(hints[code]), { retake: true });
}

export async function analyzeSkin(models, frame, track, stream) {
  const { width, height } = frame;
  const detected = track ? await models.locate(frame, false) : undefined;
  if (track && !detected) retake(0);
  const face = await models.face(frame, detected);
  if (face?.multiple) retake(8);
  if (!face || face.score < 0.62 || !face.points?.[7]) retake(0);
  if (await models.multipleFaces(frame)) retake(8);
  const points = new Float32Array(face.points.slice(0, 8).flatMap(([x, y]) => [x * width, y * height]));
  const plane = track
    ? await track.segment(models, frame, points, stream)
    : await models.person(frame, 'face');
  const { hint, rows, mask } = await models.skin(frame, points, plane);
  if (hint) retake(hint);
  const warnings = [],
    zones = {};
  for (const [i, name] of names.entries()) {
    const [coverage, r, g, b, brightness, variation, texture, highlights] = rows.subarray(i * 8);
    if (!coverage) {
      zones[name] = null;
      warnings.push(name === 'forehead' ? 'CHECK_FOREHEAD' : 'CHECK_NOSE');
      continue;
    }
    zones[name] = {
      median_color:
        '#' +
        [r, g, b]
          .map((c) => c.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase(),
      brightness,
      coverage_pct: round(coverage, 2),
      tone_variation_pct: round(variation, 2),
      texture_pct: round(texture, 2),
      highlights_pct: round(highlights, 2),
    };
  }
  if (rows[32] > 16) warnings.push('UNEVEN_LIGHT');
  return {
    metrics: { zones, cheek_light_difference_pct: round(rows[32], 2) },
    mask: bitmap(mask, width, height),
    warnings,
  };
}

// Keep only a sparse color grid and the face-class plane in worker memory.
// Reproject the plane for a short interval, always anchored to a new mesh.
// Compare against the ORIGINAL sample, never an accumulating chain of warps.
function signature({ width, height, data }, p) {
  const dx = p[2] - p[0],
    dy = p[3] - p[1];
  const out = new Uint8Array(32 * 32 * 3);
  let n = 0;
  for (let j = 0; j < 32; j++) {
    const v = (j - 16) / 18;
    for (let i = 0; i < 32; i++) {
      const u = (i - 16) / 18;
      const x = Math.round(p[0] + dx * (u + 0.5) - dy * v);
      const y = Math.round(p[1] + dy * (u + 0.5) + dx * v);
      const k = (y * width + x) * 4;
      if (x >= 0 && y >= 0 && x < width && y < height) {
        for (let c = 0; c < 3; c++) out[n + c] = data[k + c];
      }
      n += 3;
    }
  }
  return out;
}

function reproject(prior, sample, p, w, h) {
  const old = prior.points;
  const dx = p[2] - p[0],
    dy = p[3] - p[1];
  const ox = old[2] - old[0],
    oy = old[3] - old[1];
  const ss = dx * dx + dy * dy;
  const a = (ox * dx + oy * dy) / ss,
    b = (oy * dx - ox * dy) / ss;
  if (!(a > 0.87 && a < 1.13 && Math.abs(b) < 0.14)) return;
  const span = Math.sqrt(ss);
  if (Math.hypot(old[0] - p[0], old[1] - p[1]) > 0.28 * span) return;
  for (let j = 4; j < 16; j += 2) {
    const u = p[j] - p[0],
      v = p[j + 1] - p[1];
    if (Math.hypot(old[0] + a * u - b * v - old[j], old[1] + b * u + a * v - old[j + 1]) > 0.065 * span)
      return;
  }
  // Block checks prevent a small obstruction at one cheek or the nose
  // from being averaged away by the rest of a stationary face.
  for (let j = 0; j < 32; j += 4) {
    for (let i = 0; i < 32; i += 4) {
      let error = 0;
      for (let y = j; y < j + 4; y++) {
        let k = (y * 32 + i) * 3;
        for (let c = 0; c < 12; c++, k++) error += Math.abs(sample[k] - prior.grid[k]);
      }
      if (error > 48 * 24) return;
    }
  }
  const plane = new Float32Array(65536);
  const sx = w / 256,
    sy = h / 256;
  for (let y = 0; y < 256; y++) {
    const v = (y + 0.5) * sy - p[1];
    for (let x = 0; x < 256; x++) {
      const u = (x + 0.5) * sx - p[0];
      const l = Math.floor((old[0] + a * u - b * v) / sx);
      const t = Math.floor((old[1] + b * u + a * v) / sy);
      if (l >= 0 && l < 256 && t >= 0 && t < 256) plane[y * 256 + x] = prior.plane[t * 256 + l];
    }
  }
  return plane;
}

export function skinTrack(clock) {
  let prior;
  function clear() {
    prior?.grid.fill(0);
    prior?.points.fill(0);
    prior?.plane.fill(0);
    prior = undefined;
  }
  return {
    clear,
    async segment(models, frame, points, stream) {
      const { width, height } = frame;
      const grid = signature(frame, points);
      const age = clock() - prior?.at;
      if (
        prior?.stream === stream &&
        prior.width === width &&
        prior.height === height &&
        age >= 0 &&
        age < 1250
      ) {
        const next = reproject(prior, grid, points, width, height);
        if (next) return next;
      }
      clear();
      const plane = await models.person(frame, 'face');
      prior = { grid, points, width, height, stream, plane, at: clock() };
      return plane;
    },
  };
}
