// Recreate and verify every binary mask in the explorer. No uploads or external requests.
// Optional build dependency: @napi-rs/canvas@1.2.1 for WebP display copies.
import { readFile, writeFile, mkdir, rename, mkdtemp, rm } from 'node:fs/promises';
import { deflateSync, inflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import { createCanvas, ImageData } from '@napi-rs/canvas';
import assert from 'node:assert/strict';
import { cases, decode, hash, indexBytes } from '../research/data.mjs';
import { buildProbe, conditions, transfer } from '../src/probes.js';
import { loadModels } from '../src/models.js';
import { validEyes } from '../src/correction.js';

const origin = new URL('../assets/', import.meta.url);
const source = JSON.parse(await readFile('research/mixed.json'));
const portraits = cases.filter(c => c.cohort === 'extension');
const probes = [...conditions, ...transfer].map(name => [name, buildProbe(name)]);
const packSize = 12;
const area = 512 * 512;
const slots = ['base', ...[6217,6218,6219].flatMap(s => ['refit','covers','mixed'].map(m => s+'-'+m))];
assert.equal(source.data, hash(indexBytes));
assert.equal(portraits.length, 103);
assert.deepEqual(portraits.map(r=>r.key),source.rows.map(r=>r.key));

function encode(mask, target, probe, row, out) {
  // Every output bit is the exact decision at threshold 0.5.
  let tp=0, fg=0, selected=0;
  for (let p=0; p<area; p++) {
    const hair = mask[p] >= 0.5;
    if (hair) out[p >> 3] |= 1 << (p & 7);
    if (!probe.visible[p]) continue;
    const truth = target[p] >= 128;
    tp += hair && truth;
    fg += truth;
    selected += hair;
  }
  let n=0;
  for (const p of probe.coreIndices()) n += (out[p >> 3] >> (p & 7)) & 1;
  assert.equal(n/probe.count, probe.fraction(mask));
  for (const [k,v] of Object.entries({inside:n/probe.count,iou:tp/(fg+selected-tp),recall:tp/fg}))
    assert.equal(+v.toFixed(8), row[k], 'Mismatch in '+k);
}

async function pack(images, index, tmp) {
  // Little-endian offset pairs followed by one sentinel. Each pair gives the starts
  // of the WebP thumbnail and DEFLATE bitplanes. The next offset ends that entry.
  const header=Buffer.alloc((images.length+1)*4);
  let offset=header.length;
  for (const [i,b] of images.entries()) {
    header.writeUInt32LE(offset,4*i);
    offset+=b.length;
  }
  header.writeUInt32LE(offset,4*images.length);
  const name='cases-'+index+'.bin';
  await writeFile(resolve(tmp,name),Buffer.concat([header,...images]));
  console.log(name, images.length/2, 'portraits', offset, 'bytes');
}

await mkdir('explore', {recursive:true});
const dst = resolve(process.argv[2]||'explore');
await mkdir(dst,{recursive:true});
const tmp = await mkdtemp(resolve(dst,'build-'));
const base = await loadModels(origin,readFile);
const models=new Map();
try {
  for (const key of slots.slice(1)) {
    const weights=await readFile(resolve('research/pairs',key,'correction.tflite'));
    assert.equal(hash(weights),source.digests[key]);
    models.set(key,await loadModels(origin,(p)=>{
      assert(p.pathname.endsWith('/correction.tflite'));
      return weights;
    },['correction']));
  }
  const canvas=createCanvas(384,384);
  const ctx=canvas.getContext('2d');
  let images=[];
  for (const [i,item] of portraits.entries()) {
    const {frame,target}=decode(item);
    const face=await base.locate(frame);
    assert(face && !face.multiple && face.score>=0.65 && validEyes(frame,face.points));
    const bits=Buffer.alloc(area/8*probes.length*slots.length);
    for (const [j,[name,probe]] of probes.entries()) {
      const input=probe.apply(frame);
      const prior=await base.hair(input);
      for (const [k,key] of slots.entries()) {
        const mask=k===0?prior:await models.get(key).correct(input,prior.slice(),face.points);
        const offset=(j*slots.length+k)*area/8;
        encode(mask,target,probe,source.rows[i][name][key],bits.subarray(offset,offset+area/8));
      }
    }
    // Compress only the backdrop for display, after measuring the lossless source.
    ctx.putImageData(new ImageData(frame.data,384,384),0,0);
    const packed=deflateSync(bits,{level:7});
    assert(inflateSync(packed).equals(bits));
    images.push(canvas.toBuffer('image/webp',92),packed);
    if (images.length===packSize*2 || i===portraits.length-1) {
      await pack(images,Math.floor(i/packSize),tmp);
      images=[];
    }
  }
  for (let i=0;i<Math.ceil(portraits.length/packSize);i++) {
    const name='cases-'+i+'.bin';
    await rename(resolve(tmp,name),resolve(dst,name));
  }
  console.log('Verified 8,240 thresholded masks against all three metrics per row.');
} finally {
  base.dispose();
  for (const m of models.values()) m.dispose();
  await rm(tmp,{recursive:true,force:true});
}
