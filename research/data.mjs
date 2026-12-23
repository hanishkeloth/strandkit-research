import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';

const dir = new URL('./data/', import.meta.url);
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const indexBytes = readFileSync(new URL('index.json', dir));
export const { cases, splitAudit } = JSON.parse(indexBytes);
const N = 384 * 384,
  BYTES = 3 * N + 512 * 512;
let recent, block;

export function decode(record) {
  if (block !== record.block) {
    assert(Number.isInteger(record.block) && record.block >= 0);
    recent = readFileSync(new URL('set-' + String(record.block).padStart(2, '0') + '.bin', dir));
    block = record.block;
  }
  const input = inflateRawSync(recent.subarray(record.offset, record.offset + record.length), {
    maxOutputLength: BYTES,
  });
  assert.equal(input.length, BYTES);
  assert.equal(hash(input), record.sha256, 'Data mismatch for ' + record.key);
  const data = new Uint8ClampedArray(4 * N);
  for (let p = 0, k = 0; p < data.length; p += 4) {
    for (let c = 0; c < 3; c++)
      data[p + c] = (input[k++] + (p % (384 * 4) === 0 ? 0 : data[p + c - 4])) & 255;
    data[p + 3] = 255;
  }
  return { frame: { width: 384, height: 384, data }, target: input.subarray(3 * N) };
}
