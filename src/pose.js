// BlazeFace short-range anchors. Two anchors per 16×16 cell, then six per
// 8×8 cell. Box offsets and keypoints are expressed in 128 px model space.
function overlap(a, b) {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1);
  const h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  return (w * h) / (a.area + b.area - w * h);
}

export function decodeFaces(outputs, width, height, scanSmall = false) {
  const boxes = outputs.find((a) => a.length === 896 * 16);
  const scores = outputs.find((a) => a.length === 896);
  if (!boxes || !scores) throw Error('Unexpected detector dimensions.');
  const candidates = [];
  const threshold = scanSmall ? -2.7 : 0;
  for (let i = 0; i < 896; i++) {
    if (!(scores[i] > threshold)) continue;
    const n = i < 512 ? 16 : 8;
    const cell = i < 512 ? i >> 1 : Math.floor((i - 512) / 6);
    const ax = ((cell % n) + 0.5) * (128 / n);
    const ay = (Math.floor(cell / n) + 0.5) * (128 / n);
    const p = i * 16;
    const x = ax + boxes[p],
      y = ay + boxes[p + 1];
    const w = boxes[p + 2],
      h = boxes[p + 3];
    if (!(w > 0 && h > 0)) continue;
    candidates.push({
      score: 1 / (1 + Math.exp(-scores[i])),
      p,
      ax,
      ay,
      x1: x - w / 2,
      y1: y - h / 2,
      x2: x + w / 2,
      y2: y + h / 2,
      area: w * h,
    });
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (best.score <= 0.5) return null;
  const weighted = new Float32Array(12);
  let total = 0,
    secondary = null,
    more = false,
    distant = null;
  for (const item of candidates) {
    if (overlap(best, item) < 0.3) {
      if (item.score >= 0.68) {
        if (!secondary) secondary = item;
        else if (overlap(secondary, item) < 0.3) more = true;
      } else if (scanSmall && !distant && item.x2 - item.x1 < 32 && overlap(best, item) < 0.04) {
        distant = item;
      }
      continue;
    }
    if (item.score <= 0.5) continue;
    for (let i = 0; i < 12; i++) {
      weighted[i] += (boxes[item.p + i + 4] + (i % 2 ? item.ay : item.ax)) * item.score;
    }
    total += item.score;
  }
  const size = Math.max(width, height);
  const points = [];
  for (let i = 0; i < 12; i += 2) {
    points.push([
      ((weighted[i] * size) / (total * 128) - (size - width) / 2) / width,
      ((weighted[i + 1] * size) / (total * 128) - (size - height) / 2) / height,
    ]);
  }
  const angle = Math.atan2((points[1][1] - points[0][1]) * height, (points[1][0] - points[0][0]) * width);
  const axis = (Math.max(best.x2 - best.x1, best.y2 - best.y1) * size * 1.5) / (128 * 256);
  const region = {
    x: ((best.x1 + best.x2) * size) / 256 - (size - width) / 2,
    y: ((best.y1 + best.y2) * size) / 256 - (size - height) / 2,
    a: Math.cos(angle) * axis,
    b: Math.sin(angle) * axis,
  };
  const result = { score: best.score, multiple: Boolean(secondary), points, region };
  // A second person near the edge of a wide shot may be too small for
  // the first detector pass. Re-run only a distant low-scoring proposal
  // at its own scale. Do not use this proposal to move the primary.
  if (!secondary && distant) {
    const x = ((distant.x1 + distant.x2) * size) / 256 - (size - width) / 2;
    const y = ((distant.y1 + distant.y2) * size) / 256 - (size - height) / 2;
    const span = ((distant.x2 - distant.x1) * size) / 128;
    if (x >= 0 && y >= 0 && x < width && y < height && Math.hypot(x - region.x, y - region.y) > span) {
      const edge = Math.round(Math.min(0.37 * size, 2.5 * span));
      if (edge >= 48) result.window = { x: x - edge / 2, y: y - edge / 2, edge, score: distant.score };
    }
  }
  // Keep the crop of just one ambiguous, much weaker detection for
  // confirmation. Never clear two secondary detections or a strong one.
  if (secondary && !more && secondary.score < 0.78 && best.score > 0.82) {
    const j = secondary.p;
    const angle = Math.atan2(boxes[j + 7] - boxes[j + 5], boxes[j + 6] - boxes[j + 4]);
    const step =
      (Math.max(secondary.x2 - secondary.x1, secondary.y2 - secondary.y1) * size * 1.5) / (128 * 256);
    const candidate = {
      x: ((secondary.x1 + secondary.x2) * size) / 256 - (size - width) / 2,
      y: ((secondary.y1 + secondary.y2) * size) / 256 - (size - height) / 2,
      a: Math.cos(angle) * step,
      b: Math.sin(angle) * step,
    };
    // Only recheck severely tilted candidates with the entire detected
    // box inside the frame. An edge crop alone can hide a second face.
    const { x, y, a, b } = candidate;
    const radius = ((Math.abs(a) + Math.abs(b)) * 128) / 1.5;
    if (scanSmall && best.score > 0.87) result.upperCandidate = { score: secondary.score, region: candidate };
    if (
      scanSmall &&
      secondary.score < 0.75 &&
      best.score > 0.86 &&
      Math.abs(angle) > 0.52 &&
      Math.abs(angle) < 1.25
    ) {
      const span = (step * 256) / 1.5;
      if (span < 0.27 * size && Math.min(x, y, width - x, height - y) > 0.78 * span) {
        result.motionCheck = { x, y, span, angle };
      }
    }
    if (Math.abs(angle) > Math.PI / 4 && radius <= Math.min(x, y, width - x, height - y)) {
      result.secondary = { score: secondary.score, region: candidate };
    }
  }
  return result;
}

// An off-center foreground person can occupy one side of the photo.
// Check the free space on the opposite side at a larger scale. Stay
// entirely outside the primary box so a crop cannot count it twice.
export function sideWindows({ width, height }, primary) {
  if (!primary || !primary.region || (primary.multiple && !primary.secondary)) return [];
  const { x, a, b } = primary.region;
  if (Math.abs(x - width * 0.5) < width * 0.15 || width < 0.92 * height) return [];
  const radius = (Math.hypot(a, b) * 128) / 1.5;
  const right = x < width * 0.5;
  const free = (right ? width - x : x) - radius * 1.15;
  const edge = Math.floor(Math.min(free, height * 0.6));
  if (edge < Math.max(96, height * 0.49)) return [];
  return [0, height - edge].map((y) => ({ x: right ? width - edge : 0, y, edge }));
}

// Sample a roll-normalized face crop for the 256 px landmark network.
export function cropFace({ width, height, data }, { region }, floats, mirror = false) {
  const { x, y, a, b } = region;
  for (let j = -128; j < 128; j++) {
    let offset = ((j + 128) * 256 + (mirror ? 255 : 0)) * 3;
    const stride = mirror ? -3 : 3;
    let u = x - 128 * a - j * b,
      v = y - 128 * b + j * a;
    for (let i = 0; i < 256; i++, u += a, v += b, offset += stride) {
      const l = Math.max(0, Math.min(width - 2, Math.floor(u)));
      const t = Math.max(0, Math.min(height - 2, Math.floor(v)));
      const dx = Math.max(0, Math.min(1, u - l)),
        dy = Math.max(0, Math.min(1, v - t));
      const top = 4 * (t * width + l),
        bottom = top + width * 4;
      for (let c = 0; c < 3; c++) {
        const upper = data[top + c] + dx * (data[top + c + 4] - data[top + c]);
        const lower = data[bottom + c] + dx * (data[bottom + c + 4] - data[bottom + c]);
        floats[offset + c] = (upper + dy * (lower - upper)) / 255;
      }
    }
  }
}

// The API atlas anchors are eye-corner midpoints. Use the same landmarks
// for the live preview even when a person looks away from the lens.
export function refine([mesh, presence], { width, height }, face) {
  if (mesh.length !== 478 * 3 || !Number.isFinite(presence[0])) throw Error('Unexpected face mesh output.');
  if (presence[0] < 0.8) return { ...face, score: 0.5 };
  const { x, y, a, b } = face.region;
  function point(first, second = first) {
    const u = (mesh[first * 3] + mesh[second * 3]) / 2 - 128;
    const v = (mesh[first * 3 + 1] + mesh[second * 3 + 1]) / 2 - 128;
    return [(x + a * u - b * v) / width, (y + b * u + a * v) / height];
  }
  const boundary = [
    10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176,
    149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  ];
  const points = [
    point(33, 133),
    point(362, 263),
    point(1),
    point(13, 14),
    point(234),
    point(454),
    point(152),
    ...boundary.map((i) => point(i)),
  ];
  // Cache the two eyebrow contours in local eye coordinates. A short
  // optical hold moves the pose without moving these offsets on the face.
  const [[lx, ly], [rx, ry]] = points;
  const dx = (rx - lx) * width,
    dy = (ry - ly) * height;
  const s2 = Math.max(1, dx * dx + dy * dy);
  const brows = [
    107, 66, 105, 63, 70, 55, 65, 52, 53, 46, 336, 296, 334, 293, 300, 285, 295, 282, 283, 276,
  ].map((id) => {
    const [px, py] = point(id);
    const sx = (px - (lx + rx) * 0.5) * width,
      sy = (py - (ly + ry) * 0.5) * height;
    return [(sx * dx + sy * dy) / s2, (sy * dx - sx * dy) / s2];
  });
  // Keep only normalized geometric cues for this camera track. Never
  // retain the mesh buffer. Its storage belongs to the model runner.
  const surfaceCues = [];
  const zScale = Math.hypot(a, b) / Math.sqrt(s2);
  const depth = (id) => zScale * mesh[3 * id + 2];
  const local = (id) => {
    const [px, py] = point(id);
    const u = (px - 0.5 * (lx + rx)) * width,
      v = (py - 0.5 * (ly + ry)) * height;
    return [(u * dx + v * dy) / s2, (v * dx - u * dy) / s2];
  };
  for (const [i, j] of [
    [234, 454],
    [33, 263],
    [93, 323],
    [127, 356],
    [67, 297],
    [58, 288],
    [50, 280],
    [98, 327],
  ]) {
    const l = depth(i),
      r = depth(j);
    surfaceCues.push(r - l, 0.5 * (r + l));
  }
  for (const id of [1, 10, 152, 168]) surfaceCues.push(local(id)[0], depth(id));
  for (const [i, j] of [
    [33, 263],
    [61, 291],
    [98, 327],
    [50, 280],
    [70, 300],
    [123, 352],
  ]) {
    const [sx, sy] = local(i),
      [tx, ty] = local(j);
    surfaceCues.push(0.5 * (sx + tx), 0.5 * (sy + ty), ty - sy, tx - sx);
  }
  return {
    ...face,
    points,
    brows,
    meshLogit: presence[0],
    surfaceCues: surfaceCues.every(Number.isFinite) ? surfaceCues : undefined,
  };
}
