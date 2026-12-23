// Deterministic diagram using the same synthetic inputs and scores as the paper.
// Optional generator dependency: @napi-rs/canvas 1.2.1. No remote assets.
import { createCanvas, ImageData } from '@napi-rs/canvas';
import { readFile, writeFile } from 'node:fs/promises';
import { buildProbe } from '../src/probes.js';
import assert from 'node:assert/strict';

const summary = JSON.parse(await readFile('research/mixed-summary.json'));
const frame = {width:384, height:384, data:new Uint8ClampedArray(await readFile('demo/B070.rgba'))};
const canvas = createCanvas(1200,630);
const ctx=canvas.getContext('2d');
const ink='#0e3530', cream='#f7f5eb', jade='#006956', rust='#ab462a';
ctx.fillStyle=cream;
ctx.fillRect(0,0,1200,630);
const text=(line,x,y,font,color=ink,width=1200)=>{
  ctx.font=font;
  ctx.fillStyle=color;
  assert(ctx.measureText(line).width < width, 'Title or label exceeds column: '+line);
  ctx.fillText(line,x,y);
};
const rule=(x,y,w,h=1,c='#afc8bf')=>{
  ctx.fillStyle=c;
  ctx.fillRect(x,y,w,h);
};
const dot=(x,y,r,c)=>{
  ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();
};
dot(75,63,21,jade);
ctx.lineCap='round'; ctx.lineWidth=2.6; ctx.strokeStyle=cream;
for (const [a,b,c,d,e,f] of [[62,67,69,48,87,50],[65,72,74,53,89,56],[71,75,79,62,90,62]]) {
  ctx.beginPath();ctx.moveTo(a,b);ctx.quadraticCurveTo(c,d,e,f);ctx.stroke();
}
text('StrandKit Research',109,72,'bold 28px Arial',jade,370);
text('HANISH KELOTH',947,70,'bold 22px Arial',jade,219);
rule(55,104,1090);
text('When stripes',51,206,'76px Georgia',ink,550);
text('look like hair',51,286,'italic 76px Georgia',ink,550);
text('Mean patch area mislabeled as hair',56,357,'bold 26px Arial',ink,550);
let i=0;
for(const [key,label,color] of [['flatBox','Solid',jade],['stripeBox','Striped',rust]]){
  const n=summary[key].inside.covers;
  const x=56+260*i;
  text((100*n).toFixed(2)+'%',x,439,'64px Georgia',color,249);
  text(label,x+2,480,'bold 25px Arial',ink,175);
  const patch=buildProbe(key).apply(frame);
  const plate=createCanvas(384,384);
  plate.getContext('2d').putImageData(new ImageData(patch.data,384,384),0,0);
  const left=604+276*i,top=141;
  ctx.save();ctx.beginPath();ctx.roundRect(left,top,262,295,15);ctx.clip();
  ctx.drawImage(plate,53,0,246,277,left,top,262,295);
  ctx.restore();
  ctx.save();
  ctx.translate(left+(144-53)*262/246,top+72*295/277);
  ctx.rotate(Math.atan2(0.6,0.8));
  ctx.strokeStyle='#fff3bd';ctx.lineWidth=2.3;
  ctx.strokeRect(-47,-23,94,46);
  ctx.restore();
  text('B070  /  '+label+' patch',left+1,475,'bold 22px Arial',ink,258);
  i++;
}
rule(55,523,1090);
text('103 synthetic portraits   /   3 training seeds   /   Flat model',56,580,'bold 23px Arial',ink,815);
text('PREPRINT  01',977,579,'bold 21px Arial',jade,183);
await writeFile('demo/strandkit-preview.png',canvas.toBuffer('image/png'));
