// Bundle the same checked outputs as the hosted viewer. No package install,
// service worker, file-system privileges in the browser or network required.
import { createHash } from 'node:crypto';
import { readFile, realpath, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const root=new URL('../',import.meta.url);
const site='https://hanishkeloth.github.io/strandkit-research/';
export const offlineName='StrandKit-Offline.html';
async function bytes(name) {
  const file=fileURLToPath(new URL(name,root));
  assert.equal(await realpath(file),file);
  return readFile(file);
}
const text=async name=>(await bytes(name)).toString('utf8').replace(/\r\n/g,'\n');
const encode=s=>createHash('sha256').update(s).digest('base64');
const escapeHTML=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const once=(s,a,b)=>{
  assert.equal(s.split(a).length,2,'Expected exactly one '+a);
  return s.replace(a,()=>b);
};

// Only CSV and mask reads are replaced. Keep rendering and validation identical.
const embedded=String.raw`
const csvFile=new Blob([document.getElementById('rows').textContent],{type:'text/csv'});
const csvButton=document.getElementById('csv');
csvButton.href=URL.createObjectURL(csvFile);
csvButton.download='occlusion.csv';
function bundledFile(url) {
  if(url===csvButton.href)return new Response(csvFile);
  const match=/^\.\/cases-([0-8])\.bin$/.exec(url);
  if(!match)throw Error('Unknown study resource.');
  const base64=document.getElementById('pack-'+match[1]).textContent;
  if(Uint8Array.fromBase64)return new Response(Uint8Array.fromBase64(base64));
  const raw=atob(base64),data=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;++i)data[i]=raw.charCodeAt(i);
  return new Response(data);
}
`;

export async function offlineHTML() {
  let shell=await text('explore/index.html');
  const css=(await text('explore/lab.css'))+
    '\n.terms pre{font-size:.82rem;white-space:pre-wrap;overflow-wrap:anywhere}\n';
  const probes=(await text('src/probes.js')).replace(/^export /gm,'');
  let code=await text('explore/lab.js');
  code=once(code,"import {conditions, transfer, buildProbe} from '../src/probes.js';",probes+embedded);
  code=once(code,'await fetch(url)','bundledFile(url)');
  assert(!/<\/script|\bfetch\(|\bimport\s|^\s*export /im.test(code));
  assert(!/<\/style|@import|url\(/i.test(css));

  const rows=await text('data/occlusion.csv');
  assert(/^[A-Za-z0-9_,.\-\n]+$/.test(rows));
  const packed=['<script type="text/plain" id="rows">'+rows+'</script>'];
  for(let i=0;i<9;i++) {
    const data=await bytes('explore/cases-'+i+'.bin');
    packed.push('<script type="application/octet-stream" id="pack-'+i+'">'+data.toString('base64')+'</script>');
  }
  const mark='data:image/svg+xml;base64,'+(await bytes('demo/mark.svg')).toString('base64');
  const meta=`<title>StrandKit mask explorer · Offline · Hanish Keloth</title>
  <meta name="robots" content="noindex,follow">
  <meta name="author" content="Hanish Keloth">
  <link rel="canonical" href="${site}explore/">`;
  const csp=`default-src 'none'; img-src data: blob:; connect-src 'none'; script-src 'sha256-${encode(code)}'; style-src 'sha256-${encode(css)}'; base-uri 'none'; form-action 'none'`;
  shell=shell.replace(/<!-- discovery:start -->[\s\S]*?<!-- discovery:end -->/,()=>meta)
    .replace(/<meta http-equiv="Content-Security-Policy" content="[^"]*">/,
      ()=>'<meta http-equiv="Content-Security-Policy" content="'+csp+'">')
    .replaceAll('../demo/mark.svg',mark);
  shell=once(shell,'<link rel="stylesheet" href="lab.css">','<style>'+css+'</style>');
  shell=once(shell,'<script type="module" src="lab.js"></script>','');
  shell=once(shell,'id="csv" href="../data/occlusion.csv" download','id="csv" download="occlusion.csv"');
  shell=shell.replaceAll('href="../','href="'+site)
    .replaceAll('<a href="https://','<a target="_blank" rel="noopener noreferrer" href="https://');
  shell=once(shell,'Mask explorer</p>','Offline explorer</p>');
  const license=`<details class="terms">
  <summary>Offline edition, source and licenses</summary>
  <p>The masks and table are embedded in this file. No server or camera is needed. Study links open online. Share a case with its public link or save a PNG for a slide.</p>
  <p>Hanish Keloth (2026). <i>Hair mask refinement under occlusion</i>. AI-assisted preprint.
  <a href="https://doi.org/10.5281/zenodo.25569109">DOI 10.5281/zenodo.25569109</a> ·
  <a href="https://github.com/hanishkeloth/strandkit-research/blob/main/tools/offline.mjs">Build source</a></p>
  <p>Copyright 2026 Hanish Keloth. Original code uses Apache 2.0. The study measurements, masks and synthetic display copies use CC BY 4.0 to the extent applicable. Identify changes and credit the author and source.</p>
  <pre>${escapeHTML(await text('LICENSE'))}</pre>
  <pre>${escapeHTML(await text('LICENSE-CC-BY-4.0.txt'))}</pre>
</details>`;
  shell=once(shell,'</main>',license+'\n</main>');
  for(const value of [csp,meta])assert(shell.includes(value));
  assert(!/<(?:script|link|img)\b[^>]*(?:src|href)="(?!data:|https:\/\/hanishkeloth\.github\.io\/strandkit-research\/explore\/")/.test(shell));
  return once(shell,'</body>',packed.join('\n')+'\n<script type="module">'+code+'</script>\n</body>');
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url) {
  const dest=new URL('runs/'+offlineName,root);
  await mkdir(new URL('./',dest),{recursive:true});
  const html=await offlineHTML();
  await writeFile(dest,html);
  console.log('Wrote runs/'+offlineName,Buffer.byteLength(html),'bytes');
}
