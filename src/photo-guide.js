// A capture hint for a single consultation. No face detection or storage.
// Compare a bounded grayscale grid in the requested framing region.
const SIDE = 48;
const round = (n) => Math.round(n * 100) / 100;
export function createPhotoGuide() {
  let previous, previousTime, width, height, since;
  function reset() {
    previous?.fill(0);
    previous = previousTime = width = height = since = undefined;
  }
  function sample(frame, timeMs) {
    const { width: w, height: h, data } = frame ?? {};
    if (
      !Number.isInteger(w) ||
      !Number.isInteger(h) ||
      Math.min(w, h) < 48 ||
      Math.max(w, h) > 8192 ||
      !(data instanceof Uint8Array || data instanceof Uint8ClampedArray) ||
      data.length !== 4 * w * h
    )
      throw TypeError('Provide an opaque RGBA image with sides between 48 and 8192 pixels.');
    if (!Number.isFinite(timeMs) || timeMs < 0)
      throw TypeError('Provide a non-negative timestamp in milliseconds.');
    if (previous && (w !== width || h !== height || timeMs <= previousTime || timeMs - previousTime > 750))
      reset();
    const now = new Uint8Array(SIDE * SIDE);
    const scale = Math.min(w, h);
    let n = 0,
      total = 0,
      squares = 0,
      dark = 0,
      light = 0,
      gradient = 0,
      delta = 0,
      absolute = 0;
    for (let y = 0; y < SIDE; y++) {
      for (let x = 0; x < SIDE; x++) {
        const u = (x + 0.5) / SIDE;
        const v = (y + 0.5) / SIDE;
        const i = (Math.floor(v * h) * w + Math.floor(u * w)) * 4;
        const k = y * SIDE + x;
        const value = (now[k] = (54 * data[i] + 183 * data[i + 1] + 19 * data[i + 2] + 128) >> 8);
        const dx = ((u - 0.5) * w) / scale,
          dy = ((v - 0.44) * h) / scale;
        if (x === 0 || y === 0) continue;
        if ((dx / 0.27) ** 2 + ((dy - 0.04) / 0.34) ** 2 > 1) continue;
        n++;
        total += value;
        squares += value * value;
        dark += value < 20;
        light += value > 243;
        gradient += Math.abs(value - now[k - 1]) + Math.abs(value - now[k - SIDE]);
        if (previous) {
          const d = value - previous[k];
          delta += d;
          absolute += Math.abs(d);
        }
      }
    }
    if (!n) throw RangeError('Use a less extreme aspect ratio.');
    const mean = total / n,
      spread = Math.sqrt(Math.max(0, squares / n - mean * mean));
    const detail = gradient / (2 * n);
    // Changes in overall brightness count for less than a moving subject.
    const change = previous ? (absolute - 0.7 * Math.abs(delta)) / n : null;
    let hint;
    if (dark / n > 0.87) hint = 'UNDEREXPOSED';
    else if (light / n > 0.68) hint = 'OVEREXPOSED';
    else if (spread < 4 || detail < 1.4) hint = 'LOW_DETAIL';
    else if (change !== null && change > 7.5) hint = 'MOVING';
    if (hint) since = undefined;
    else if (since === undefined) since = timeMs;
    const still = since === undefined ? 0 : timeMs - since;
    previous?.fill(0);
    previous = now;
    previousTime = timeMs;
    width = w;
    height = h;
    return {
      hint: hint ?? (still >= 480 ? 'STEADY' : 'SETTLING'),
      stillMs: Math.floor(still),
      luminance: round(mean),
      detail: round(detail),
      change: change === null ? null : round(change),
    };
  }
  return { sample, reset };
}
