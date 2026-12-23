// Second-person screen for still hair reports. The API uses the same
// OpenCV Zoo YuNet weights. Do not run this full-resolution pass per frame.
const size = 512;

// Top-left aligned 8-bit BGR, with the last row and column replicated.
// Rounding before inference matters on small, defocused faces.
export function overviewInput({ width, height, data }, out, window) {
  const scale = size / Math.max(width, height);
  const w = window ? size : Math.round(width * scale),
    h = window ? size : Math.round(height * scale);
  for (let j = 0, p = 0; j < size; j++) {
    const y = Math.max(
      0,
      Math.min(
        height - 1,
        (window?.y ?? 0) + ((Math.min(h - 1, j) + 0.5) * (window?.edge ?? height)) / h - 0.5,
      ),
    );
    const top = Math.min(height - 2, Math.floor(y)),
      v = y - top;
    for (let i = 0; i < size; i++) {
      const x = Math.max(
        0,
        Math.min(
          width - 1,
          (window?.x ?? 0) + ((Math.min(w - 1, i) + 0.5) * (window?.edge ?? width)) / w - 0.5,
        ),
      );
      const left = Math.min(width - 2, Math.floor(x)),
        u = x - left;
      const a = 4 * (width * top + left),
        b = a + 4 * width;
      for (let c = 2; c >= 0; c--) {
        const lo = data[a + c] + u * (data[a + 4 + c] - data[a + c]);
        const hi = data[b + c] + u * (data[b + 4 + c] - data[b + c]);
        out[p++] = Math.round(lo + v * (hi - lo));
      }
    }
  }
}

export function boxes({ width, height }, rows, window) {
  if (rows?.length !== 5376 * 5) throw Error('Unexpected overview detector output.');
  const scale = size / Math.max(width, height);
  const w = Math.round(width * scale),
    h = Math.round(height * scale);
  const proposals = [];
  for (let k = 0; k < 5376; k++) {
    const p = k * 5,
      score = rows[p];
    if (!(score >= (window ? 0.76 : 0.12) ** 2)) continue;
    const stride = k < 4096 ? 8 : k < 5120 ? 16 : 32;
    const index = k - (k < 4096 ? 0 : k < 5120 ? 4096 : 5120);
    const side = size / stride;
    const x = ((index % side) + rows[p + 1]) * stride;
    const y = (Math.floor(index / side) + rows[p + 2]) * stride;
    if (!(x >= 0 && x < (window ? size : w) && y >= 0 && y < (window ? size : h))) continue;
    const box = { score, x, y, w: Math.exp(rows[p + 3]) * stride, h: Math.exp(rows[p + 4]) * stride };
    proposals.push(box);
  }
  return proposals.sort((a, b) => b.score - a.score);
}

// Count a second, non-overlapping strong box immediately. For a small
// response off to the side, retry one crop and check both location and
// scale. A low score by itself must never stop the report.
export async function multipleFaces(frame, detect) {
  const proposals = await detect();
  const best = proposals[0];
  if (!best || best.score < 0.73 ** 2) return false;
  let probe;
  for (const box of proposals.slice(1)) {
    const dx = Math.min(box.w, best.w, (box.w + best.w) / 2 - Math.abs(box.x - best.x));
    const dy = Math.min(box.h, best.h, (box.h + best.h) / 2 - Math.abs(box.y - best.y));
    const overlap = Math.max(0, dx) * Math.max(0, dy);
    if (overlap > 0.3 * (box.w * box.h + best.w * best.h - overlap)) continue;
    if (box.score >= 0.73 ** 2) return true;
    if (
      !probe &&
      Math.abs(box.x - best.x) > 0.61 * best.w &&
      box.w >= 6 &&
      box.w < 0.2 * best.w &&
      box.h < 0.21 * best.h
    )
      probe = box;
  }
  if (!probe) return false;
  const scale = size / Math.max(frame.width, frame.height);
  const edge = Math.round(size / (3 * scale));
  const x = Math.round(probe.x / scale - edge / 2),
    y = Math.round(probe.y / scale - edge / 2);
  const zoom = await detect({ x, y, edge });
  const ratio = (edge * scale) / size;
  return zoom.some((box) => {
    const distance = Math.hypot(x * scale + box.x * ratio - probe.x, y * scale + box.y * ratio - probe.y);
    const relative = (box.w * ratio) / probe.w;
    return distance < 0.38 * Math.max(probe.w, probe.h) && relative > 0.53 && relative < 1.76;
  });
}
