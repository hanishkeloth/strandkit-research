import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'strandkit-'));
const cwd = fileURLToPath(new URL('../native/', import.meta.url));
try {
  const obj = join(dir, 'skin.o'),
    out = join(dir, 'skin.wasm');
  execFileSync(
    process.env.CLANG || 'clang',
    [
      '--target=wasm32',
      '-O3',
      '-ffreestanding',
      '-fno-math-errno',
      '-ffp-contract=off',
      '-fno-ident',
      '-mbulk-memory',
      '-nostdlib',
      '-c',
      'reader.c',
      '-o',
      obj,
    ],
    { cwd, stdio: 'inherit' },
  );
  execFileSync(
    process.env.WASM_LD || 'wasm-ld',
    [
      '--strip-all',
      '--no-entry',
      '--export-memory',
      '--export=__heap_base',
      '--export=skin_read',
      '--max-memory=4194304',
      obj,
      '-o',
      out,
    ],
    { cwd, stdio: 'inherit' },
  );
  const bytes = readFileSync(out);
  if (WebAssembly.Module.imports(new WebAssembly.Module(bytes)).length)
    throw Error('Unexpected WASM imports');
  writeFileSync(new URL('../assets/skin.wasm', import.meta.url), bytes);
  console.log('Built skin.wasm', bytes.length, 'bytes');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
