// Rebuild the offline payload with Node >=22, unzip, and tar. No install hooks or CDN.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { singleFrameMesh } from './mesh.mjs';
process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const tarball = 'https://registry.npmjs.org/@litertjs/core/-/core-2.6.0.tgz';
const integrity = 'TH6/5zLq57YzyZH6q+vO8be1SvTH76uDFe+CiL0wWtRNTUDhc2GAWm2YCohhnyt4fPvefSNztg5PKFZGAYL0cw==';
const files = {
  'hair_segmenter.tflite': [
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/hair_segmenter/float32/1/hair_segmenter.tflite',
    '2628cf3ce5f695f604cbea2841e00befcaa3624bf80caf3664bef2656d59bf84',
  ],
  'selfie_multiclass.tflite': [
    'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/1/selfie_multiclass_256x256.tflite',
    'c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0',
  ],
  'blaze_face_short_range.tflite': [
    'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
    'b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f',
  ],
  'LICENSE.MEDIAPIPE.txt': [
    'https://raw.githubusercontent.com/google-ai-edge/mediapipe/master/LICENSE',
    '8707eef0533987efc5b155d64761eeb6e20793f50b9bd1a68dad1cf4719d0ed8',
  ],
  'LICENSE.LITERT.txt': [
    'https://raw.githubusercontent.com/google-ai-edge/LiteRT/main/LICENSE',
    'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4',
  ],
  'LICENSE.XNNPACK.txt': [
    'https://raw.githubusercontent.com/google/XNNPACK/master/LICENSE',
    '63f519e15726f4c4f830bd958f694c84fecb4e0a4cacc527d2696bb71ef95ada',
  ],
};

async function verified(url, file, expected, hash = 'sha256', encoding = 'hex') {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(url);
    if (!response.ok) throw Error('Could not fetch ' + url + ' (' + response.status + ')');
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash(hash).update(bytes).digest(encoding) !== expected) {
    throw Error('Unexpected digest for ' + file + '. Review the upstream version before rebuilding.');
  }
  await writeFile(file, bytes);
}

await mkdir('assets/wasm', { recursive: true });
await mkdir('.tmp', { recursive: true });
await Promise.all(Object.entries(files).map(([file, [url, hash]]) => verified(url, 'assets/' + file, hash)));
await verified(tarball, '.tmp/core-2.6.0.tgz', integrity, 'sha512', 'base64');
await verified(
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  '.tmp/face_landmarker.task',
  '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
);
const mesh = singleFrameMesh(
  execFileSync('unzip', ['-p', '.tmp/face_landmarker.task', 'face_landmarks_detector.tflite'], {
    maxBuffer: 4 * 1024 ** 2,
  }),
);
const extract = (file) =>
  execFileSync('tar', ['-xzOf', '.tmp/core-2.6.0.tgz', 'package/' + file], { maxBuffer: 18 * 1024 ** 2 });
function replaceOnce(source, from, to) {
  if (source.split(from).length !== 2) throw Error('Unexpected upstream adapter for ' + from);
  return source.replace(from, () => to);
}

// Keep the CPU path in a self-contained module. In particular, the stock
// environment probes navigator.gpu even for CPU applications. Disable the probe.
const notice =
  '// Copyright 2025 Google LLC. Apache-2.0 (../LICENSE.LITERT.txt).\n' +
  '// Modified for StrandKit. ESM bootstrap, explicit CPU-only initialization and Node test support.\n';
let core = extract('dist/index.js').toString();
core = replaceOnce(core, 'await Environment.create()', 'await Environment.create({webGpuDevice: null})');
core = replaceOnce(
  core,
  'import { createWasmLib } from "@litertjs/wasm-utils";',
  [
    'import factory from "./litert_wasm_compat_internal.js";',
    'async function createWasmLib(Runtime) {',
    '  const module = await factory({',
    '    locateFile: file => new URL(file, import.meta.url).href,',
    '    printErr: line => { if (!/^(INFO:|WARNING: .*NPU accelerator could not be loaded)/.test(line)) console.warn(line); },',
    '  });',
    '  return new Runtime(module);',
    '}',
  ].join('\n'),
);
core = core.replace(/\/\/# sourceMappingURL=.*$/m, '');
let bootstrap = extract('wasm/litert_wasm_compat_internal.js').toString();
bootstrap = replaceOnce(
  bootstrap,
  'var fs = require("node:fs");',
  'var fs = process.getBuiltinModule("fs");',
);
bootstrap = replaceOnce(
  bootstrap,
  'scriptDirectory = __dirname + "/";',
  'scriptDirectory = new URL(".", import.meta.url).href;',
);
bootstrap += '\nexport default ModuleFactory;\n';
const payload = {
  'face_landmarks_single_frame.tflite': mesh,
  'wasm/litert.js': notice + core,
  'wasm/litert_wasm_compat_internal.js': notice + bootstrap,
  'wasm/litert_wasm_compat_internal.wasm': extract('wasm/litert_wasm_compat_internal.wasm'),
};
const recorded = JSON.parse(await readFile('assets/sha256.json', 'utf8'));
for (const [name, data] of Object.entries(payload)) {
  const actual = createHash('sha256').update(data).digest('hex');
  if (actual !== recorded[name]) throw Error('Rebuild differs from recorded asset ' + name);
  await writeFile('assets/' + name, data);
}
console.log('Verified and rebuilt the local LiteRT adapter and MediaPipe dependencies.');
