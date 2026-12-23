// Visible skin appearance in an upright 8-bit sRGB frame. Shared by the
// browser, API and mobile runtimes. No color class, identity or medical model.
// X/Y are in eye-span units after removing camera roll. Points are the first
// eight entries of the common pose. Output: four rows of eight floats in the
// order forehead, image-left cheek, nose, image-right cheek, then light gap.
// A zero support value marks a whole row unavailable, never a measured zero.
#pragma once

static int skin_luma(const unsigned char* p) { return (54 * p[0] + 183 * p[1] + 19 * p[2] + 128) >> 8; }
static int skin_q(const int* hist, int rank) {
  for (int i = 0; i < 256; i++)
    if ((rank -= hist[i]) < 0) return i;
  return 255;
}
static double skin_abs(double a) { return a < 0 ? -a : a; }

// A continuous filter radius avoids sudden jumps when the eye span
// crosses the rounding boundary between two pixel sizes. Four subpixel
// taps limit the effect of camera sharpening and isolated sensor noise.
static double skin_pixel(const unsigned char* src, int w, double x, double y) {
  int i = (int)x, j = (int)y;
  double u = x - i, v = y - j;
  const unsigned char* a = src + 4 * (j * w + i);
  const unsigned char* b = a + 4 * w;
  return ((1 - u) * skin_luma(a) + u * skin_luma(a + 4)) * (1 - v) +
         ((1 - u) * skin_luma(b) + u * skin_luma(b + 4)) * v;
}
static double skin_sample(const unsigned char* src, int w, double x, double y, double radius) {
  return .25 * (skin_pixel(src, w, x - radius, y - radius) + skin_pixel(src, w, x + radius, y - radius) +
                skin_pixel(src, w, x - radius, y + radius) + skin_pixel(src, w, x + radius, y + radius));
}

static int skin_measure(const unsigned char* rgba, int w, int h, const float* face, const float* p,
                        float* rows, unsigned char* mask) {
  if (w < 240 || h < 240 || w > 768 || h > 768) return 1;
  for (int j = 0; j < 16; j++)
    if (!(p[j] > -768 && p[j] < 1536)) return 1;
  for (int j = 0; j < 33; j++) rows[j] = 0;
  for (int j = 0; j < w * h; j++) mask[j] = 0;
  double dx = p[2] - p[0], dy = p[3] - p[1], ss = dx * dx + dy * dy;
  double cx = (p[0] + p[2]) * .5, cy = (p[1] + p[3]) * .5;
  if (ss < 54 * 54) return 1;
  double span = __builtin_sqrt(ss);
  double yaw = ((p[4] - cx) * dx + (p[5] - cy) * dy) / ss;
  double pitch = ((p[5] - cy) * dx - (p[4] - cx) * dy) / ss;
  double top = ((p[15] - cy) * dx - (p[14] - cx) * dy) / ss;
  if (dx < .93 * span || skin_abs(yaw) > .205 || pitch < .21 || pitch > .86 || top > -.59 || top < -1.78)
    return 2;
  // Check the eye region for resolved edges, independently of how much
  // surface detail or pigmentation any one patch of skin happens to have.
  int step = (int)(.018 * span + .5);
  if (step < 1) step = 1;
  double focus = 0;
  int count = 0;
  for (int eye = 0; eye < 4; eye += 2) {
    int x0 = (int)p[eye], y0 = (int)p[eye + 1];
    int mx = (int)(.20 * span), my = (int)(.12 * span);
    if (x0 - mx < step || x0 + mx >= w - step || y0 - my < step || y0 + my >= h - step) return 3;
    for (int y = y0 - my; y <= y0 + my; ++y)
      for (int x = x0 - mx; x <= x0 + mx; ++x) {
        const unsigned char* v = rgba + 4 * (y * w + x);
        int avg = skin_luma(v + 4 * step) + skin_luma(v - 4 * step) + skin_luma(v + 4 * step * w) +
                  skin_luma(v - 4 * step * w);
        focus += skin_abs(skin_luma(v) - avg * .25);
        ++count;
      }
  }
  // Only sample the center of each feature. The forehead follows the
  // apparent brow-to-hairline distance, not the top of the hair mask.
  double cheekY = .60 * pitch + .103;
  double zones[4][4] = {{.33 * yaw, .615 * top, .288, -.119 * top},
                        {-.565 + .45 * yaw, cheekY, .169, .129},
                        {.87 * yaw, .74 * pitch, .090, .114},
                        {.565 + .45 * yaw, cheekY, .169, .129}};
  for (int zone = 0; zone < 4; zone++) {
    double u = zones[zone][0], v = zones[zone][1], rx = zones[zone][2], ry = zones[zone][3];
    double x0 = cx + dx * u - dy * v, y0 = cy + dy * u + dx * v;
    int extent = (int)(span * (rx > ry ? rx : ry)) + 2;
    int hist[4][256] = {};
    int area = 0, n = 0, clipped = 0;
    // Temporary labels distinguish this patch from prior patches. No
    // masks are emitted for regions that fail admission below.
    for (int y = (int)y0 - extent; y <= (int)y0 + extent; ++y)
      for (int x = (int)x0 - extent; x <= (int)x0 + extent; ++x) {
        double a = ((x + .5 - x0) * dx + (y + .5 - y0) * dy) / (ss * rx);
        double b = ((y + .5 - y0) * dx - (x + .5 - x0) * dy) / (ss * ry);
        if (a * a + b * b > 1) continue;
        ++area;
        if (x < step || y < step || x >= w - step || y >= h - step) continue;
        // Require the face class, excluding hands, hair, clothes and items.
        int k = ((2 * y + 1) * 128 / h) * 256 + (2 * x + 1) * 128 / w;
        if (!(face[k] >= .78f)) continue;
        int j = y * w + x;
        const unsigned char* c = rgba + 4 * j;
        int light = skin_luma(c);
        for (int q = 0; q < 3; ++q) hist[q][c[q]]++;
        hist[3][light]++;
        clipped += c[0] >= 253 || c[1] >= 253 || c[2] >= 253 || light <= 8;
        mask[j] = 2;
        ++n;
      }
    int mid = skin_q(hist[3], n / 2);
    int issue = n < 64 || n < .64 * area ? 3 : mid < 25 ? 4 : mid > 233 || clipped > .20 * n ? 5 : 0;
    if (issue && (zone == 1 || zone == 3)) return issue;
    float* row = rows + zone * 8;
    int r = skin_q(hist[0], n / 2), g = skin_q(hist[1], n / 2), b = skin_q(hist[2], n / 2);
    int valid = 0, speck = 0, samples = 0;
    double variation = 0, detail = 0;
    int lx = (int)x0 - extent, hx = (int)x0 + extent, ly = (int)y0 - extent, hy = (int)y0 + extent;
    for (int y = ly < step ? step : ly; y <= hy && y < h - step; ++y)
      for (int x = lx < step ? step : lx; x <= hx && x < w - step; ++x) {
        int j = y * w + x;
        if (mask[j] != 2) continue;
        const unsigned char* c = rgba + 4 * j;
        int light = skin_luma(c);
        if (issue || light < .55 * mid || light <= 8) {
          mask[j] = 0;
          continue;
        }
        mask[j] = 1;
        ++valid;
        // Relative bright patches, independent of an assumed skin color.
        speck += light > mid * 1.15 + 8;
        double s = c[0] + c[1] + c[2], t = r + g + b;
        if (t > 0)
          variation += .5 * (skin_abs(c[0] / s - r / t) + skin_abs(c[1] / s - g / t) +
                             skin_abs(c[2] / s - b / t));
      }
    if (issue) continue;
    if (valid < .58 * area) return 3;
    // Normalized high-pass at 2.6% of eye span. Require the entire
    // footprint to be inside the patch, avoiding hair and edge contrast.
    double pitchPx = span * .026, tap = span * .0065;
    int margin = (int)(pitchPx + tap) + 1;
    for (int y = ly < margin ? margin : ly; y <= hy && y < h - margin; ++y)
      for (int x = lx < margin ? margin : lx; x <= hx && x < w - margin; ++x) {
        int j = y * w + x;
        if (!mask[j] || !mask[j - margin] || !mask[j + margin] || !mask[j - margin * w] ||
            !mask[j + margin * w])
          continue;
        double sum =
            skin_sample(rgba, w, x - pitchPx, y, tap) + skin_sample(rgba, w, x + pitchPx, y, tap) +
            skin_sample(rgba, w, x, y - pitchPx, tap) + skin_sample(rgba, w, x, y + pitchPx, tap);
        detail += skin_abs(skin_sample(rgba, w, x, y, tap) - sum * .25);
        ++samples;
      }
    if (samples < 20) return 3;
    row[0] = (float)(100. * valid / area);
    row[1] = (float)r;
    row[2] = (float)g;
    row[3] = (float)b;
    row[4] = (float)mid;
    row[5] = (float)(100. * variation / valid);
    row[6] = (float)(100. * detail / (samples * mid));
    row[7] = (float)(100. * speck / valid);
  }
  rows[32] = (float)(100. * skin_abs(rows[12] - rows[28]) / (rows[12] > rows[28] ? rows[12] : rows[28]));
  if (rows[32] > 38) return 6;
  if (focus < 1.1 * count) return 7;
  return 0;
}
