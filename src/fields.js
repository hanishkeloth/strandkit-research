export const round = (x, places = 3) => Number(x.toFixed(places));
export function bitmap(data, w, h) {
  const scale = Math.min(1, 256 / Math.max(w, h));
  const width = Math.round(w * scale),
    height = Math.round(h * scale);
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const t = Math.round((y * h) / height),
        b = Math.round(((y + 1) * h) / height);
      const l = Math.round((x * w) / width),
        r = Math.round(((x + 1) * w) / width);
      let sum = 0;
      for (let j = t; j < b; j++) for (let i = l; i < r; i++) sum += data[j * w + i];
      pixels[y * width + x] = sum > 0.42 * (b - t) * (r - l) ? 255 : 0;
    }
  return { width, height, pixels };
}
