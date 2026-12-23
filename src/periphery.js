// A distant face can be hard to see on a 128 pixel view of the entire photo.
// Check overlapping tiles at startup. Ongoing tracks use temporal evidence.
export function tiles(width, height) {
  const size = Math.max(width, height);
  if (size < 160 || Math.min(width, height) < 84) return [];
  // Scale against the short side so that a tall or wide frame does
  // not shrink a bystander's eyes to a few detector samples.
  const narrow = Math.min(width, height);
  const edge = Math.round(narrow * (narrow > 0.92 * size ? 0.425 : 0.375));
  const steps = (n) => Math.min(5, Math.max(0, Math.ceil((n - edge) / (0.695 * edge))));
  const cols = steps(width),
    rows = steps(height),
    result = [];
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= cols; i++)
      result.push({
        x: Math.round((i * (width - edge)) / Math.max(1, cols)),
        y: Math.round((j * (height - edge)) / Math.max(1, rows)),
        edge,
      });
  const middle = Math.min(Math.min(width, height), Math.round(size * 0.63));
  result.unshift({ x: Math.round((width - middle) / 2), y: Math.round((height - middle) / 2), edge: middle });
  return result;
}

// A clipped cheek can pull a side box out of frame. Require the same two
// eyes inside the photo in two tighter landmark views, the second of
// which moves inward from the edge. A single partial feature cannot pass.
async function clippedPair(frame, box, span, presence) {
  const { width, height } = frame;
  const { x, y, a, b } = box;
  const inset = Math.min(x, width - x);
  if (span < 24 || inset < 0.12 * span || inset > 0.36 * span || y < 0.52 * span || height - y < 0.52 * span)
    return false;
  const sign = x < width / 2 ? 1 : -1;
  let first;
  for (const shift of [0, 0.16]) {
    const ref = await presence({ x: x + sign * shift * span, y, a: a * 0.78, b: b * 0.78 }, true);
    if (!(ref?.score > 5) || !ref.points?.[1]) return false;
    const eyes = ref.points.slice(0, 2).map(([u, v]) => [u * width, v * height]);
    if (!eyes.every(([u, v]) => u > 1 && u < width - 1 && v > 1 && v < height - 1)) return false;
    const [[ax, ay], [bx, by]] = eyes;
    const distance = Math.hypot(bx - ax, by - ay);
    if (
      distance < 0.23 * span ||
      distance > 0.55 * span ||
      Math.hypot((ax + bx) / 2 - x, (ay + by) / 2 - y) > 0.38 * span
    )
      return false;
    if (first)
      return eyes.every(([u, v], i) => Math.hypot(first[i][0] - u, first[i][1] - v) < 0.15 * distance);
    first = eyes;
  }
  return false;
}

export async function additionalFace(frame, main, detect, presence, focus, fixed = detect) {
  const { width, height } = frame;
  if (!main?.region || main.multiple || main.score < 0.62) return false;
  const anchor = main.region;
  const size = (Math.hypot(anchor.a, anchor.b) * 256) / 1.5;
  const windows = tiles(width, height);
  // If a smaller face dominates the full image, temporarily exclude it
  // from the full-frame detector. Always confirm on the unmodified input.
  if (!focus && windows.length && size < 0.52 * Math.max(width, height)) {
    const edge = Math.max(width, height);
    windows[0] = {
      x: (width - edge) * 0.5,
      y: (height - edge) * 0.5,
      edge,
      mask: { x: anchor.x, y: anchor.y, r: 0.37 * size },
    };
  }
  // Scan the lower edge of a larger face at three scales. A tiny entrant
  // can share a tile with the original person and lose the full-frame vote.
  if (!focus && windows.length && main.points?.length >= 2) {
    const [[a, b], [c, d]] = main.points;
    const ax = (c - a) * width,
      ay = (d - b) * height,
      span = Math.hypot(ax, ay);
    const mx = (a + c) * 0.5 * width,
      my = (b + d) * 0.5 * height;
    if (span >= 30) {
      for (const [u, v, scale] of [
        [0, 1.64, 2.32],
        [0.03, 1.46, 1.62],
        [0, 1.98, 2.91],
      ]) {
        const edge = Math.round(Math.min(Math.max(width, height), Math.max(70, span * scale)));
        const x = mx + ax * u - ay * v - edge / 2,
          y = my + ay * u + ax * v - edge / 2;
        windows.push({ x, y, edge, chin: true });
      }
    }
  }
  for (const tile of windows) {
    if (
      focus &&
      (tile === windows[0] ||
        focus.x < tile.x ||
        focus.y < tile.y ||
        focus.x > tile.x + tile.edge ||
        focus.y > tile.y + tile.edge)
    )
      continue;
    // Only the initial background grid has comparable prior tiles.
    // Always run independent detector calls on masks, chin, retries
    // and overlap probes, even when a previous crop was empty.
    const scan = focus || tile.mask || tile.chin ? detect : fixed;
    const found = await scan(tile);
    if (!found?.region || found.score < 0.53) continue;
    const { x: u, y: v, a, b } = found.region;
    const x = u + tile.x,
      y = v + tile.y;
    const span = (Math.hypot(a, b) * 256) / 1.5;
    // A small face in front of the chin can win the first detection.
    // Its box overlaps the original adult's face. Verify both on the
    // unmasked photo and require separate eye lines at different scales.
    const below =
      tile.chin &&
      found.score > 0.74 &&
      span < 0.83 * size &&
      y - anchor.y > 0.14 * size &&
      Math.hypot(anchor.x - x, anchor.y - y) < 0.36 * size;
    if (
      below ||
      (tile.mask &&
        span > 1.12 * size &&
        found.score > 0.66 &&
        anchor.y > height * 0.39 &&
        size < 0.34 * Math.max(width, height) &&
        anchor.y - y > 0.18 * span &&
        Math.abs(anchor.x - x) < 0.69 * span)
    ) {
      const probe = async (region) => {
        const response = await presence(region, true);
        if (!response?.points || !(response.score > 5.5)) return;
        const [[a, b], [c, d]] = response.points;
        return {
          mx: (a + c) * width * 0.5,
          my: (b + d) * height * 0.5,
          distance: Math.hypot((a - c) * width, (b - d) * height),
        };
      };
      const other = { x, y, a, b };
      const top = await probe(below ? anchor : other);
      const low = top && (await probe(below ? other : anchor));
      if (low) {
        const gap = top.distance;
        const dy = low.my - top.my;
        if (
          gap > 10 &&
          low.distance > 8 &&
          dy > 0.57 * gap &&
          Math.hypot(low.mx - top.mx, dy) > 0.72 * Math.max(low.distance, gap)
        )
          return true;
      }
    }

    if (
      !tile.chin &&
      !tile.mask &&
      Math.hypot(x - anchor.x, y - anchor.y) > Math.max(0.68 * size, 0.74 * span) &&
      (await clippedPair(frame, { x, y, a, b }, span, presence))
    )
      return true;
    if (
      span < 15 ||
      Math.min(u, v, tile.edge - u, tile.edge - v) < 0.26 * span ||
      Math.hypot(x - anchor.x, y - anchor.y) < Math.max((tile.chin ? 0.255 : 0.36) * size, 0.42 * span)
    )
      continue;
    if (tile.mask && found.score > 0.73 && (await presence({ x, y, a, b })) > 9) return true;
    const roll = Math.atan2(b, a);
    const crop = (edge) => detect({ x: x - edge / 2, y: y - edge / 2, edge, turn: roll });
    let edge = 2.35 * span;
    let check = await crop(edge);
    if (
      found.score >= 0.78 &&
      span < 0.15 * Math.max(width, height) &&
      check?.score >= 0.58 &&
      check.score < 0.76
    ) {
      edge = 3.4 * span;
      check = await crop(edge);
    }
    if (!check?.region || check.score < 0.76) continue;
    const offset = Math.hypot(check.region.x - edge / 2, check.region.y - edge / 2);
    if (offset > 0.3 * span && !check.multiple) continue;
    const confidence = await presence({ x, y, a, b });
    if (confidence > 5) return true;
    // At very small scales a one-pixel error in the landmark crop can
    // dominate its score. Retry once with the better centered detection.
    // Both detections must agree and the first crop must be positive.
    if (confidence > 0 && span < 0.15 * Math.max(width, height) && offset < 0.2 * span) {
      const ref = check.region;
      const ratio = Math.hypot(ref.a, ref.b) / Math.hypot(a, b);
      if (ratio < 0.7 || ratio > 1.3) continue;
      const length = Math.hypot(a, b);
      const cos = a / length,
        sin = b / length;
      const dx = ref.x - edge / 2,
        dy = ref.y - edge / 2;
      const aligned = {
        x: x + cos * dx - sin * dy,
        y: y + sin * dx + cos * dy,
        a: cos * ref.a - sin * ref.b,
        b: sin * ref.a + cos * ref.b,
      };
      if (
        Math.hypot(aligned.x - anchor.x, aligned.y - anchor.y) >=
          Math.max((tile.chin ? 0.255 : 0.36) * size, 0.42 * span * ratio) &&
        (await presence(aligned)) > 5
      )
        return true;
    }
  }
  return !focus && windows.length > 0 && overlapEyes(frame, main, detect, presence);
}

// Two faces can occupy the same detector box. Search above and just
// below the first eye line, then verify both pairs on the original frame.
// A single weak mesh or a detector response on a masked crop never counts.
export async function overlapEyes(frame, main, detect, presence) {
  const { width, height } = frame;
  if (!main?.region || !main.points?.[1] || Math.max(width, height) < 160) return false;
  function eyes(out) {
    if (!out?.points?.[1]) return;
    const [[p, q], [r, t]] = out.points,
      dx = (r - p) * width,
      dy = (t - q) * height;
    return { x: (p + r) * width * 0.5, y: (q + t) * height * 0.5, dx, dy, span: Math.hypot(dx, dy) };
  }
  const center = eyes(main),
    s = center.span;
  if (!(s >= 14 && s < 0.38 * Math.max(width, height))) return false;
  async function mesh(region) {
    const found = await presence(region, true);
    if (!(found?.score > 5.5)) return;
    const pair = eyes(found);
    return pair?.span >= 6 ? pair : undefined;
  }
  function different(top, low) {
    if (!top || !low || top.span < 10 || low.span > 0.88 * top.span) return false;
    const x = low.x - top.x,
      y = low.y - top.y;
    return y > 0.55 * top.span && Math.hypot(x, y) > 0.7 * top.span;
  }
  async function search(offset, extent, cut, vertical = false) {
    const upper = offset < 0;
    const edge = upper && cut === undefined ? s * extent : Math.round(s * extent);
    const x = center.x - edge * 0.5 - (upper || vertical ? 0 : center.dy * offset);
    const y = center.y - edge * 0.5 + (upper || vertical ? s : center.dx) * offset;
    const view = await detect({
      x,
      y,
      edge,
      ...(cut !== undefined ? { cut: 0.5 + ((cut - offset) * s) / edge } : {}),
    });
    if (!view?.region || view.score < (upper ? 0.535 : 0.69) || !view.points?.[1]) return;
    const [[p, q], [r, t]] = view.points;
    const mx = x + (p + r) * edge * 0.5,
      my = y + (q + t) * edge * 0.5;
    const span = Math.hypot(r - p, t - q) * edge;
    if (
      upper
        ? my > center.y - (cut === undefined ? 0.16 : 0.31) * s || span < 0.72 * s
        : my < center.y + 0.27 * s || span > 0.93 * s
    )
      return;
    const { x: u, y: v, a, b } = view.region;
    const scales =
      upper && (cut === undefined || span > 1.1 * s) && view.score > 0.59 ? [1, 0.82, 1.18] : [1];
    for (const k of scales) {
      const result = await mesh({ x: x + u, y: y + v, a: a * k, b: b * k });
      if (result && Math.hypot(mx - result.x, my - result.y) <= 0.4 * result.span) return result;
    }
  }
  let primary,
    checked = false;
  if (s >= 29) {
    const lower = await search(0.98, 0.96);
    if (lower) {
      primary = await mesh(main.region);
      checked = true;
      // This sub-eye-width window is for tiny faces at the mouth.
      // Wider pairs near the nose can be the owner's nostrils.
      if (
        different(primary, lower) &&
        lower.span < 0.36 * primary.span &&
        lower.y - primary.y > 0.77 * primary.span
      )
        return true;
    }
  }
  // A low score can mean that the large box contains part of two
  // faces. Look below the eyes before treating it as a single person.
  if (main.score < 0.81 && s >= 29) {
    const low = await search(1.14, 2.12);
    if (low && low.span < 0.74 * s) {
      if (!checked) primary = await mesh(main.region);
      checked = true;
      if (!primary) {
        const r = main.region;
        primary = await mesh({ ...r, a: r.a * 0.82, b: r.b * 0.82 });
      }
      if (different(primary, low)) return true;
    }
  }
  if (s > 0.265 * Math.max(width, height)) return false;
  for (const [offset, extent, cut] of [
    [-1.13, 5.91, -0.31],
    [-1.48, 5.8, -0.68],
    [-1.12, 4.58, -0.32],
  ]) {
    const top = await search(offset, extent, cut);
    if (!top) continue;
    if (!checked) {
      primary = await mesh(main.region);
      checked = true;
    }
    if (different(top, primary)) return true;
    // A missing mesh in a box straddling both faces needs an independent
    // lower view, not a landmark inferred from the last good video frame.
    if (!primary && different(top, await search(1.01, 2.58))) return true;
  }
  // A merged box can sit halfway between two faces. The masked
  // probes above can clip the upper eyes in this case. Require two
  // independently located pairs on unmasked crops, in this frame.
  if (s >= 29 && main.score < 0.95) {
    const top = await search(-1.66, 3.4);
    if (top && top.span >= 0.71 * s && top.y < center.y - 0.38 * s) {
      const lower = await search(0.67, 3);
      if (different(top, lower) && lower.y - top.y > 0.85 * top.span && lower.span > 0.38 * s) return true;
      if (different(top, checked ? primary : await mesh(main.region))) return true;
    }
    // If the large box is centered on the upper face, look for a
    // smaller face crossing the mouth. Require wide vertical separation.
    const low = await search(1.26, 1.46, undefined, true);
    if (low && low.span < 0.64 * s && low.y > center.y + 0.72 * s) {
      const high = (checked ? primary : await mesh(main.region)) ?? (await search(-1.27, 4.3));
      if (different(high, low) && low.y - high.y > 0.85 * high.span) return true;
    }
  }
  return false;
}

// An isolated weak box can follow the top of a bun. Require the
// unaltered frame to contradict it at three scales, in both directions.
// This only allows a fresh search. It cannot accept the frame by itself.
export async function checkUpperBox(frame, main, presence) {
  const box = main?.upperCandidate;
  if (
    !box?.region ||
    !main.multiple ||
    !main.region ||
    !main.points?.[1] ||
    !(main.score > 0.87 && box.score >= 0.68 && box.score < 0.78)
  )
    return false;
  const { x, y, a, b } = box.region;
  const { width: w, height: h } = frame;
  const size = (Math.hypot(a, b) * 256) / 1.5;
  const ratio = Math.hypot(a, b) / Math.hypot(main.region.a, main.region.b);
  if (!(size >= 36 && ratio > 0.28 && ratio < 0.65 && Math.min(x, y, w - x, h - y) > 0.4 * size))
    return false;
  const [[p, q], [r, t]] = main.points;
  const dx = (r - p) * w,
    dy = (t - q) * h,
    s2 = dx * dx + dy * dy;
  const u = x - (p + r) * 0.5 * w,
    v = y - (q + t) * 0.5 * h;
  const across = (u * dx + v * dy) / s2,
    above = (u * dy - v * dx) / s2;
  if (!(s2 >= 900 && Math.abs(across) < 0.64 && above > 1.48 && above < 2.52)) return false;
  for (const factor of [1, 0.82, 1.18]) {
    const region = { x, y, a: a * factor, b: b * factor };
    for (const flip of [false, true]) {
      const value = await presence(region, flip);
      if (!Number.isFinite(value) || value >= -6) return false;
    }
  }
  return true;
}

// A rolled curl can trigger both face detectors on one shoulder. Limit
// this check to a single, small proposal adjacent to a strong primary
// face. A possible face in ANY of the six crops keeps the restriction.
export async function rejectShoulderArtifact(main, other, presence) {
  const win = main?.window,
    large = main?.region,
    small = other?.region;
  if (
    !win ||
    !large ||
    !small ||
    main.multiple ||
    other.multiple ||
    !(main.score > 0.79 && win.score < 0.62 && other.score < 0.85)
  )
    return false;
  const x = win.x + small.x,
    y = win.y + small.y;
  const scale = Math.hypot(large.a, large.b),
    width = (scale * 256) / 1.5;
  const step = Math.hypot(small.a, small.b);
  const across = Math.abs(((x - large.x) * large.a + (y - large.y) * large.b) / (scale * width));
  const down = ((y - large.y) * large.a - (x - large.x) * large.b) / (scale * width);
  if (!(
    width > 122 &&
    step > 0.31 * scale &&
    step < 0.48 * scale &&
    across > 0.46 &&
    across < 0.76 &&
    down > 0.37 &&
    down < 0.72 &&
    small.a * large.a + small.b * large.b > 0.78 * step * scale
  ))
    return false;
  let sum = 0;
  for (const [factor, limit, flip] of [
    [1, -4.5, false],
    [1.18, -7, false],
    [1.32, -8, false],
    [1.5, -10, false],
    [1, -8, true],
    [1.18, -8, true],
  ]) {
    const confidence = await presence({ x, y, a: small.a * factor, b: small.b * factor }, flip);
    if (!Number.isFinite(confidence) || confidence >= limit) return false;
    sum += confidence;
  }
  return sum < -59;
}

// A beard over a high collar can produce a second proposal just under
// the original chin. It must be central, weak and aligned with the main
// face. Keep the refusal unless four views emphatically reject a face.
// The caller must still check the rest of the image for other people.
export async function rejectChinArtifact(main, other, presence) {
  const win = main?.window,
    origin = main?.region,
    box = other?.region;
  if (
    !origin ||
    !win ||
    !box ||
    main.multiple ||
    other.multiple ||
    !(main.score > 0.79 && win.score < 0.36 && other.score < 0.9)
  )
    return false;
  const x = win.x + box.x,
    y = win.y + box.y;
  const len = Math.hypot(origin.a, origin.b),
    step = Math.hypot(box.a, box.b),
    size = (len * 256) / 1.5;
  const dx = x - origin.x,
    dy = y - origin.y;
  const across = (dx * origin.a + dy * origin.b) / (len * size),
    down = (dy * origin.a - dx * origin.b) / (len * size);
  if (!(
    Math.abs(across) < 0.18 &&
    down > 0.5 &&
    down < 1.03 &&
    size > 94 &&
    step > 0.32 * len &&
    step < 0.8 * len &&
    box.a * origin.a + box.b * origin.b > 0.88 * len * step
  ))
    return false;
  // Require a strongly negative average in addition to each view.
  let total = 0;
  for (const [scale, limit] of [
    [1, -4.5],
    [1.18, -4.5],
    [1.32, -7],
    [1.5, -9],
  ]) {
    const value = await presence({ x, y, a: box.a * scale, b: box.b * scale });
    if (!Number.isFinite(value) || value >= limit) return false;
    total += value;
  }
  if (total < -36) return true;
  // A symmetric collar can produce a borderline mean. Require two
  // further negative views and a stronger combined rejection.
  if (!(
    total < -32 &&
    Math.abs(across) < 0.07 &&
    down > 0.6 &&
    down < 0.9 &&
    box.a * origin.a + box.b * origin.b > 0.96 * len * step &&
    other.score < 0.84
  ))
    return false;
  for (const [scale, limit] of [
    [1.42, -9],
    [1.6, -12],
  ]) {
    const value = await presence({ x, y, a: box.a * scale, b: box.b * scale });
    if (!Number.isFinite(value) || value >= limit) return false;
    total += value;
  }
  return total < -60;
}

// A central beard or a small curl can just clear the enlarged candidate
// threshold. Require strong evidence of absence in both orientations.
// Return false on any uncertain mesh, leaving the refusal in place.
export async function rejectWeakDetail(main, other, presence) {
  const a = main?.region,
    b = other?.region,
    w = main?.window;
  if (
    !a ||
    !b ||
    !w ||
    main.multiple ||
    other.multiple ||
    !(main.score > 0.84 && w.score < 0.26 && other.score < 0.82)
  )
    return false;
  const x = w.x + b.x,
    y = w.y + b.y;
  const scale = Math.hypot(a.a, a.b),
    step = Math.hypot(b.a, b.b),
    size = (scale * 256) / 1.5;
  const across = Math.abs(((x - a.x) * a.a + (y - a.y) * a.b) / (scale * size));
  const down = ((y - a.y) * a.a - (x - a.x) * a.b) / (scale * size);
  const align = (a.a * b.a + a.b * b.b) / (scale * step);
  const chin =
    across < 0.08 && down > 0.6 && down < 0.89 && step > 0.47 * scale && step < 0.68 * scale && align > 0.96;
  const outer =
    step > 0.19 * scale &&
    step < 0.36 * scale &&
    ((down > 0.5 && down < 0.93 && across > 0.4 && across < 0.8) ||
      (down < -0.5 && down > -1.1 && across > 0.5 && across < 1.26 && Math.abs(align) < 0.46));
  if (!(size > 138 && (chin || outer))) return false;
  let total = 0;
  for (const flip of [false, true]) {
    for (const [factor, limit] of [
      [1, -3.8],
      [1.18, -3.8],
      [1.32, -8],
      [1.5, -10],
    ]) {
      const value = await presence({ x, y, a: b.a * factor, b: b.b * factor }, flip);
      if (!Number.isFinite(value) || value >= (outer ? Math.min(-8, limit) : limit)) return false;
      total += value;
    }
  }
  return total < (outer ? -88 : -73);
}
