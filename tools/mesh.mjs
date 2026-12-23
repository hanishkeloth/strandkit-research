import { createHash } from 'node:crypto';

// LiteRT.js 2.6 checks static tensor signatures. Specialize only the batch
// entries of the hash-verified FaceMesh bundle. No learned weights change.
// TFLite Model.subgraphs[2], SubGraph.tensors[0], Tensor.shape[0] and
// Tensor.shape_signature[7] are field ordinals in the LiteRT FlatBuffer spec.
export function singleFrameMesh(upstream) {
  const hash = (buffer) => createHash('sha256').update(buffer).digest('hex');
  if (hash(upstream) !== 'c7d54204ce0448474c7f3fa9af494787c0965cbdd6f20fc72867e43046bd43d5') {
    throw Error('Unexpected upstream face landmark model.');
  }
  const bytes = Buffer.from(upstream);
  const int = (offset) => bytes.readInt32LE(offset);
  const short = (offset) => bytes.readUInt16LE(offset);
  function vector(table, index, references = false) {
    const vtable = table - int(table),
      field = 4 + index * 2;
    if (short(vtable) <= field || !short(vtable + field)) return [];
    const offset = table + short(vtable + field);
    const start = offset + int(offset);
    return Array.from({ length: int(start) }, (_, i) => {
      const p = start + 4 * (i + 1);
      return references ? p + int(p) : p;
    });
  }
  for (const graph of vector(int(0), 2, true)) {
    for (const tensor of vector(graph, 0, true)) {
      const signature = vector(tensor, 7);
      if (!signature.length || int(signature[0]) !== -1) continue;
      if (int(vector(tensor, 0)[0]) !== 1) throw Error('Unexpected batch dimension.');
      bytes.writeInt32LE(1, signature[0]);
    }
  }
  if (hash(bytes) !== '1daa04f631a8592b92cca082240645b8c1cb0b0c1ff7ee9b031fa4fb8842dbc2') {
    throw Error('Unexpected single-frame model hash.');
  }
  return bytes;
}
