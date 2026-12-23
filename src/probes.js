// Synthetic objects used by the paper and the interactive example.
// No test labels are needed to count pixels inside a known opaque cover.
export const conditions = ['dark', 'light', 'flatBox', 'stripeBox', 'flatOval', 'stripeOval'];
export const transfer = ['checker', 'gradient'];
export function buildProbe(condition) {
  if (!conditions.includes(condition) && !transfer.includes(condition))
    throw RangeError('Unknown obstruction.');
  const rectangle = condition === 'dark' || condition === 'light';
  const oval = condition.endsWith('Oval');
  const stripes = condition.startsWith('stripe');
  const extra = transfer.includes(condition);
  function radius(x, y) {
    if (extra) {
      const u = x - 218,
        v = y - 88;
      return Math.sqrt(((0.8 * u - 0.6 * v) / 41) ** 4 + ((0.6 * u + 0.8 * v) / 19) ** 4);
    }
    const u = x - 144,
      v = y - 72;
    const a = (0.8 * u + 0.6 * v) / 46,
      b = (0.8 * v - 0.6 * u) / 21;
    return oval ? a * a + b * b : (Math.max(a * a, b * b) * 4) / Math.PI;
  }
  const cover = new Uint8Array(384 * 384);
  const core = [],
    visible = new Uint8Array(512 * 512);
  const pad = new Uint8Array(384 * 384);
  for (let y = 0; y < 384; y++)
    for (let x = 0; x < 384; x++) {
      if (!(rectangle ? x >= 144 && x < 240 && y >= 60 && y < 96 : radius(x + 0.5, y + 0.5) <= 1)) continue;
      cover[y * 384 + x] = 1;
      for (let j = y - 3; j <= y + 3; j++) pad.fill(1, j * 384 + x - 3, j * 384 + x + 4);
    }
  for (let y = 0, k = 0; y < 512; y++)
    for (let x = 0; x < 512; x++, k++) {
      const u = (x + 0.5) * 0.75,
        v = (y + 0.5) * 0.75;
      const i = 384 * Math.floor(v) + Math.floor(u);
      if (rectangle ? x >= 194 && x < 318 && y >= 82 && y < 126 : radius(u, v) <= 0.8 ** 2) {
        if (!cover[i]) throw Error('Measured pixel is outside the occluder.');
        core.push(k);
      }
      visible[k] = 1 - pad[i];
    }
  return {
    count: core.length,
    // Give visualizations a copy of the exact output pixels used by fraction().
    coreIndices: () => Uint32Array.from(core),
    visible,
    area: cover.reduce((a, b) => a + b, 0),
    apply(frame) {
      if (frame.width !== 384 || frame.height !== 384) throw RangeError('Use a 384 by 384 study frame.');
      const data = frame.data.slice();
      for (let y = 0, k = 0; y < 384; y++)
        for (let x = 0; x < 384; x++, k++) {
          if (!cover[k]) continue;
          if (extra) {
            if (condition === 'checker') {
              const v = (Math.floor(x / 7) + Math.floor(y / 9)) % 2 ? 36 : 86;
              data[4 * k] = v + 8;
              data[4 * k + 1] = v;
              data[4 * k + 2] = v + 18;
            } else {
              const a = (x - 218) / 50,
                b = (y - 88) / 50;
              data[4 * k] = Math.round(75 + 36 * a - 16 * b);
              data[4 * k + 1] = Math.round(53 + 16 * a + 22 * b);
              data[4 * k + 2] = Math.round(43 + 24 * b);
            }
            continue;
          }
          const g = rectangle
            ? condition === 'dark'
              ? 36
              : 220
            : stripes
              ? (x + 2 * y) % 11 < 5
                ? 40
                : 66
              : 54;
          data[4 * k] = g;
          data[4 * k + 1] = g + (rectangle ? 0 : 6);
          data[4 * k + 2] = g + (rectangle ? 0 : 11);
        }
      return { width: 384, height: 384, data };
    },
    fraction(mask) {
      let hits = 0;
      for (const i of core) hits += mask[i] >= 0.5;
      return hits / core.length;
    },
  };
}
