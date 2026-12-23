// Supply only the pixel buffers that the skin sampler consumes. All addresses
// are multiples of four. Return JS-owned arrays and clear the scratch area.
export function makeReader(bytes) {
  const { memory, skin_read, __heap_base } = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const start = Number(__heap_base);
  return function measure({ data, width: w, height: h }, face, points) {
    if (
      ![w, h].every((n) => Number.isInteger(n) && n >= 240 && n <= 768) ||
      !(data instanceof Uint8ClampedArray || data instanceof Uint8Array) ||
      data.length !== w * h * 4 ||
      !(face instanceof Float32Array && face.length === 65536) ||
      !(points instanceof Float32Array && points.length === 16)
    )
      throw Error('Unexpected skin input dimensions.');
    const plane = start + data.byteLength,
      pos = plane + face.byteLength,
      out = pos + points.byteLength;
    const end = out + 132 + w * h;
    if (end > memory.buffer.byteLength) memory.grow(Math.ceil((end - memory.buffer.byteLength) / 65536));
    const u8 = new Uint8Array(memory.buffer);
    try {
      u8.set(data, start);
      new Float32Array(memory.buffer, plane, face.length).set(face);
      new Float32Array(memory.buffer, pos, points.length).set(points);
      const hint = skin_read(start, w, h, plane, pos, out);
      return { hint, rows: new Float32Array(memory.buffer, out, 33).slice(), mask: u8.slice(out + 132, end) };
    } finally {
      u8.fill(0, start, end);
    }
  };
}
