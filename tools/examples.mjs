import { cases, decode } from '../research/data.mjs';
import { writeFileSync } from 'node:fs';
for (const id of ['B055', 'B070']) {
  const { frame } = decode(cases.find((v) => v.key === id));
  writeFileSync(new URL('../demo/' + id + '.rgba', import.meta.url), frame.data);
}
