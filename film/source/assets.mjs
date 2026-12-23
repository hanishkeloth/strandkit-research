import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createCanvas,ImageData} from '@napi-rs/canvas';
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
const defaultRoot=existsSync('../strandkit-research/research/mixed.json')?'../strandkit-research':'../..';
const root=pathToFileURL(resolve(process.env.STRANDKIT_ROOT || defaultRoot)+sep);
const {buildProbe}=await import(new URL('src/probes.js',root));
const {createEngine}=await import(new URL('src/index.js',root));
const read=async file=>readFile(new URL(file,root));
const raw=JSON.parse(await read('research/mixed.json'));
const table=JSON.parse(await read('research/mixed-summary.json'));
const row=raw.rows.find(r=>r.key==='B070');
const frame={width:384,height:384,data:new Uint8ClampedArray(await read('demo/B070.rgba'))};
const engine=await createEngine({read:readFile});
const target='plates';
await mkdir(target,{recursive:true});
const results={};
async function png(name,pixels,width) {
  const canvas=createCanvas(width,width);
  const g=canvas.getContext('2d');
  g.putImageData(new ImageData(pixels,width,width),0,0);
  await writeFile(target+'/'+name+'.png',canvas.toBuffer('image/png'));
}
try {
  for(const key of ['flatBox','stripeBox']){
    const probe=buildProbe(key),input=probe.apply(frame);
    const trial=await engine.probe(frame,key);
    const expected=row[key]['6217-covers'].inside;
    assert(Math.abs(trial.scores.covers-expected)<.00001);
    const pixels=new Uint8ClampedArray(512*512*4);
    let total=0,error=0;
    for(let i=0;i<512*512;i++){
      const x=((i%512)+.5)*.75-144,y=(Math.floor(i/512)+.5)*.75-72;
      const a=(.8*x+.6*y)/46,b=(.8*y-.6*x)/21;
      const r=Math.max(a*a,b*b)*4/Math.PI;
      const core=r<=.8**2, inside=r<=1, selected=trial.covers[i]>=.5;
      if(core){total++;error+=Number(selected)}
      const color=core?(selected?[210,69,27]:[255,223,166]):inside?[255,248,221]:selected?[11,85,77]:[227,233,225];
      const at=i*4;
      for(let j=0;j<3;j++)pixels[at+j]=color[j];
      pixels[at+3]=255;
    }
    assert.equal(total,probe.count);
    assert(Math.abs(error/total-expected)<.00001);
    await png(key,input.data,384);await png(key+'-mask',pixels,512);
    results[key]={total,error,mean:(table[key].inside.covers*100).toFixed(2),single:(expected*100).toFixed(2)};
  }
} finally {await engine.close()}
const score=(obj,method)=>(table[obj].inside[method]*100).toFixed(2);
results.trade={stripe:[score('stripeBox','covers'),score('stripeBox','mixed')],dark:[score('dark','covers'),score('dark','mixed')]};
await writeFile(target+'/scores.json',JSON.stringify(results,null,2));
console.log(results);
