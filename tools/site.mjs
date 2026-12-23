// Only files needed by the browser and the paper enter the static site.
// The repository and the deployment have separate trees.
import { mkdir, copyFile, writeFile, readdir, rename, mkdtemp, rm, lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';
import {offlineHTML, offlineName} from './offline.mjs';
const files = [
  'LICENSE',
  'LICENSE-CC-BY-4.0.txt',
  'NOTICE',
  'THIRD_PARTY.md',
  'DATA.md',
  'llms.txt',
  'sitemap.xml',
  'publications/index.html',
  'film/index.html',
  'film/brief.pdf',
  'film/poster.png',
  'film/descriptions.vtt',
  'film/strandkit-wide.mp4',
  'film/strandkit-portrait.mp4',
  'explore/index.html',
  'explore/lab.js',
  'explore/lab.css',
  ...Array.from({length:9},(_,i)=>'explore/cases-'+i+'.bin'),
  'data/index.html',
  'data/occlusion.csv',
  'data/occlusion.csv.sha256',
  'paper/index.html',
  'paper/strandkit.pdf',
  'paper/screen.css',
  'paper/citation.bib',
  'paper/citation.ris',
];
for (const dir of ['src', 'paper/figures', 'demo']) {
  for (const name of await readdir(dir)) {
    if (/^[a-zA-Z0-9-]+\.(js|png|svg|css|webp|rgba)$/.test(name)) files.push(dir + '/' + name);
  }
}
const { default: assets } = await import('../assets/sha256.json', { with: { type: 'json' } });
for (const path of Object.keys(assets)) if (!path.endsWith('.onnx')) files.push('assets/' + path);
for (const arm of ['refit', 'covers', 'mixed'])
  files.push('research/pairs/6217-' + arm + '/correction.tflite');
await mkdir('dist', { recursive: true });
const tmp = await mkdtemp('dist/static-');
try {
  for (const origin of [...files, 'demo/index.html']) {
    assert(!origin.includes('..') && !origin.startsWith('/') && (await lstat(origin)).isFile());
    const where = join(tmp, origin === 'demo/index.html' ? 'index.html' : origin);
    await mkdir(dirname(where), { recursive: true });
    await copyFile(origin, where);
  }
  await writeFile(join(tmp, '.nojekyll'), '');
  await writeFile(join(tmp,'explore',offlineName),await offlineHTML());
  await rm('dist/site', { recursive: true, force: true });
  await rename(tmp, 'dist/site');
} finally {
  await rm(tmp, { recursive: true, force: true });
}
console.log('Built', files.length + 3, 'static files under dist/site.');
