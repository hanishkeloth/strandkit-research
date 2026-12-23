// All visible mask decisions are stored bits from the frozen CPU study.
import {conditions, transfer, buildProbe} from '../src/probes.js';

const $ = (id) => document.getElementById(id);
const names = [...conditions,...transfer];
const pairs = {
  box: [['flatBox','stripeBox'],['Solid','Striped']],
  oval: [['flatOval','stripeOval'],['Solid','Striped']],
  tone: [['dark','light'],['Dark','Light']],
  pattern: [['checker','gradient'],['Checks','Gradient']],
};
const notes = {
  Base:'Base uses MediaPipe alone. This model has no training seed in the study.',
  Standard:'Standard refines the base mask without adding synthetic covers during training.',
  Flat:'Flat saw solid rectangles during training. Stripes test whether it learned to reject other fills.',
  Mixed:'Mixed saw both textured and solid covers during training.',
};
const models = Object.keys(notes);
const seeds = ['6217','6218','6219'];
const probes = new Map();
const packs = new Map();
const area = 512 * 512;
const fmt = (x) => (x * 100).toFixed(2)+'%';
const num = (n) => n.toLocaleString('en-US');
const id = (n) => 'B'+String(n).padStart(3,'0');
const mean = (xs) => xs.reduce((sum,x)=>sum+x,0)/xs.length;
const diff = (v) => (v === 0?'':v>0?'+':'−')+(Math.abs(v)*100).toFixed(2);
const readRadio = (name) => document.querySelector('input[name="'+name+'"]:checked').value;
const radio = (name, value) => {
  const input = [...document.getElementsByName(name)].find(el=>el.value===value);
  if(input) input.checked=true;
};
const state = () => ({portrait:+$('portrait').value, pair:$('pair').value,
  seed:$('seed').value, model:readRadio('model'), view:readRadio('view')});
const fallback = [70,'box','Flat','6217','error'];
function restore(values) {
  const [n,pair,m,s,v]=values;
  $('portrait').value = Number.isInteger(n)&&n>=1&&n<=103 ? n : 70;
  $('pair').value = Object.hasOwn(pairs,pair)?pair:'box';
  radio('model',models.includes(m)?m:'Flat');
  $('seed').value = seeds.includes(s)?s:'6217';
  radio('view',['input','error','mask'].includes(v)?v:'error');
  $('zoom').setAttribute('aria-pressed',String(values[5]==='zoom'));
}
const fromURL = () => {
  const fields=location.hash.slice(1).split('/');
  restore([5,6].includes(fields.length) ? [Number(fields[0].replace(/^B/,'')),...fields.slice(1)]:fallback);
};
function setStatus(message, busy=!!message) {
  $('loading').hidden = !message;
  $('loading').textContent = message;
  $('cases').setAttribute('aria-busy',String(busy));
  for(const figure of $('cases').querySelectorAll('figure'))figure.setAttribute('aria-hidden',String(!!message));
}
function fail(message) {
  $('failure').textContent = message;
  $('failure').hidden = !message;
}
const scores = new Map();
const key = (n,obj,model,seed) => [n,obj,model,model==='Base'?'':seed].join('/');
function row(n,obj,model,seed) {
  return scores.get(key(n,obj,model,seed));
}
function seedMean(n,obj,m) {
  if(m==='Base')return row(n,obj,m,'').inside;
  return mean(seeds.map(s=>row(n,obj,m,s).inside));
}
function parseCSV(text) {
  const [header,...lines]=text.trim().split(/\r?\n/);
  if(header!=='portrait,object,model,seed,interior_pixels,inside,exterior_iou,exterior_recall'||lines.length!==8240)
    throw Error('Unexpected table.');
  for(const line of lines) {
    const [portrait,obj,m,s,count,value,iou,recall]=line.split(',');
    const idx=Number(portrait.substring(1)), k=key(idx,obj,m,s);
    if(!Number.isInteger(idx)||idx<1||idx>103||id(idx)!==portrait||!names.includes(obj)||
        !models.includes(m)||!(m==='Base'?s==='':seeds.includes(s))||
        ![value,iou,recall].every(v=>v && +v>=0 && +v<=1)||
        !Number.isInteger(+count)||+count<1||scores.has(k)) throw Error('Invalid study cell.');
    scores.set(k,{inside:+value,count:+count,iou:+iou,recall:+recall});
  }
}
async function get(url) {
  const r=await fetch(url);
  if(!r.ok)throw Error('Missing study resource.');
  return r;
}
// One initial pack holds up to 12 portraits. Keep only the two latest packs.
function pack(i) {
  if(!packs.has(i)) {
    if(packs.size>=2)packs.delete(packs.keys().next().value);
    const promise=get('./cases-'+i+'.bin').then(r=>r.arrayBuffer());
    packs.set(i,promise);
    promise.catch(()=>{if (packs.get(i)===promise)packs.delete(i)});
  }
  return packs.get(i);
}
const decoded = new Map();
async function decode(n) {
  if(decoded.has(n))return decoded.get(n);
  const raw=await pack(Math.floor((n-1)/12));
  const offsets=new DataView(raw);
  const i=((n-1)%12)*8;
  const at=offsets.getUint32(i,true), mid=offsets.getUint32(i+4,true), end=offsets.getUint32(i+8,true);
  if(!(at<mid && mid<end && end<=raw.byteLength))throw Error('Invalid frame offsets.');
  const stream=new Blob([raw.slice(mid,end)]).stream().pipeThrough(new DecompressionStream('deflate'));
  const bits=new Uint8Array(await new Response(stream).arrayBuffer());
  if(bits.length!==80*area/8)throw Error('Incorrect mask size.');
  const img=await createImageBitmap(new Blob([raw.slice(at,mid)],{type:'image/webp'}));
  const c=document.createElement('canvas');
  c.width=c.height=384;
  const ctx=c.getContext('2d');
  ctx.drawImage(img,0,0);
  img.close();
  const record={bits,frame:ctx.getImageData(0,0,384,384)};
  if(decoded.size>=2)decoded.delete(decoded.keys().next().value);
  decoded.set(n,record);
  return record;
}
function geometry(obj) {
  if(!probes.has(obj)) {
    const p=buildProbe(obj),core=new Uint8Array(area);
    for(const idx of p.coreIndices())core[idx]=1;
    probes.set(obj,{p,core});
  }
  return probes.get(obj);
}
function paint(canvas,record,o,obj,label,j) {
  const measurement=row(o.portrait,obj,o.model,o.seed);
  const {p,core}=geometry(obj);
  const slot=o.model==='Base'?0:seeds.indexOf(o.seed)*3+models.indexOf(o.model);
  const start=(names.indexOf(obj)*10+slot)*(area/8);
  const bytes=record.bits.subarray(start,start+area/8);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const input=p.apply(record.frame);
  const c=document.createElement('canvas');
  c.width=c.height=384;
  c.getContext('2d').putImageData(new ImageData(input.data,384,384),0,0);
  ctx.imageSmoothingEnabled=true;
  ctx.drawImage(c,0,0,512,512);
  const img=ctx.getImageData(0,0,512,512);
  const pix=img.data;
  let hits=0;
  for(let i=0;i<area;i++) {
    const hair=(bytes[i >> 3] >> (i&7))&1;
    const error=core[i]&&hair;
    hits+=error;
    if(o.view==='input')continue;
    const k=4*i;
    if(o.view==='mask') {
      const color=core[i]?(error?[222,75,30]:[255,220,159]):(hair?[9,81,70]:[229,236,232]);
      pix[k]=color[0];pix[k+1]=color[1];pix[k+2]=color[2];
    } else if (error) {
      pix[k]=237+18*((i%512+(i>>9))%9<3);
      pix[k+1]=74+pix[k+1]*.31;
      pix[k+2]=20+pix[k+2]*.28;
    } else if(core[i]&&(!core[i-1]||!core[i+1]||!core[i-512]||!core[i+512])) {
      pix[k]=255;pix[k+1]=229;pix[k+2]=171;
    }
  }
  if(measurement.count!==p.count || +((hits/p.count).toFixed(8))!==measurement.inside)
    throw Error('Measurement mismatch.');
  ctx.putImageData(img,0,0);
  if($('zoom').getAttribute('aria-pressed')==='true') {
    const [x,y] = ['dark','light'].includes(obj)?[256,104]:transfer.includes(obj)?[291,117]:[192,96];
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(canvas,x-88,y-88,176,176,0,0,512,512);
  }
  const rate=fmt(hits/p.count);
  $('rate'+j).textContent=rate;
  $('count'+j).textContent=num(hits)+' of '+num(p.count)+' pixels';
  canvas.setAttribute('aria-label',id(o.portrait)+', '+label+', '+o.model+', '+o.view+' view. '+rate+' of the patch core marked as hair.');
  return rate;
}

const indices=Array.from({length:103},(_,i)=>i+1);
function table(o,objs,labels) {
  const tbody=$('measure');
  tbody.replaceChildren();
  $('table-title').textContent=id(o.portrait);
  objs.forEach((obj,j)=>{
    for(const m of models) for(const s of m==='Base'?['']:seeds) {
      const {inside,iou,recall}=row(o.portrait,obj,m,s);
      const tr=tbody.insertRow();
      tr.classList.toggle('active',m===o.model&&(!s||s===o.seed));
      for (const v of [labels[j],m,s||'—',fmt(inside),iou.toFixed(4),fmt(recall)])tr.insertCell().textContent=v;
    }
  });
}
function drawChart(o,objs,labels) {
  const bars=$('bars');
  bars.replaceChildren();
  for (const m of models) {
    const b=document.createElement('div');
    b.className='row'+(o.model===m?' selected':'');
    const title=document.createElement('strong');
    title.textContent=m;b.append(title);
    const vals=objs.map(obj=>mean(indices.map(i=>seedMean(i,obj,m))));
    for (const [j,val] of vals.entries()) {
      const bar=document.createElement('progress');
      bar.max=1;bar.value=val;bar.className='bar'+j;
      bar.setAttribute('aria-label',m+' '+labels[j]+' error');
      const value=document.createElement('span');value.textContent=fmt(val);
      b.append(bar,value);
    }
    bars.append(b);
  }
  $('method').textContent=notes[o.model];
  const delta=indices.map(n=>seedMean(n,objs[1],o.model)-seedMean(n,objs[0],o.model));
  const picked=o.portrait-1;
  $('changed').textContent=diff(delta[picked])+' pp';
  $('focusCase').textContent=id(o.portrait)+' · '+o.model;
  $('explain').textContent=labels[1]+' minus '+labels[0].toLowerCase()+' error, in percentage points (pp). '+
    'Each bar is one portrait'+(o.model==='Base'?'.':', averaged over three seeds.')+
    ' Error rose on '+delta.filter(d=>d>1e-7).length+' of 103 portraits.';
  const plot=$('plot');
  const shape=(tag,values)=>{
    const s=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [k,v] of Object.entries(values))s.setAttribute(k,v);
    plot.append(s);
  };
  plot.replaceChildren();
  shape('line',{x1:0,x2:1030,y1:100,y2:100,stroke:'#b4c9c2','stroke-width':2});
  delta.forEach((v,i)=>{
    const x=i*10+5;
    shape('rect',{x:x-3.4,y:100-Math.max(0,v)*98,width:6.8,height:Math.max(.6,Math.abs(v)*98),fill:v>0?'#ca5631':'#007560'});
  });
  const x=picked*10+5;
  shape('line',{x1:x,x2:x,y1:0,y2:200,stroke:'#082d2a','stroke-width':3});
  shape('circle',{cx:x,cy:100-delta[picked]*98,r:6,fill:'#082d2a'});
  $('item').value=o.portrait;
  $('item').setAttribute('aria-valuetext',id(o.portrait)+' '+diff(delta[picked])+' percentage points');
  $('plot').setAttribute('aria-label',$('explain').textContent);
}
// Share only the last verified rendering. The canonical link reproduces the
// selection even inside a Space iframe or a local, portable HTML file.
const publicView='https://hanishkeloth.github.io/strandkit-research/explore/';
let serial=0, displayed=null;
function allowOutput(info) {
  displayed=info;
  $('figure').disabled=$('case-link').disabled=!info;
  $('share-status').textContent='';
  $('share-url').value='';
  $('share-url').hidden=true;
}
async function copyCase() {
  const selection=displayed;
  if(!selection)return;
  const url=publicView+selection.hash;
  try {
    await navigator.clipboard.writeText(url);
    if(displayed===selection) {
      $('share-url').hidden=true;
      $('share-status').textContent='Case link copied.';
    }
  } catch {
    if(displayed!==selection)return;
    // Embedded apps and local files may have no clipboard permission.
    const field=$('share-url');
    field.value=url;field.hidden=false;
    field.focus();field.select();
    $('share-status').textContent='Copy the selected link.';
  }
}
function figurePNG({o,zoomed}) {
  const canvas=document.createElement('canvas');
  canvas.width=1200;canvas.height=996;
  const pen=canvas.getContext('2d');
  const ink='#10342f',green='#00685a',rust='#ad421f',muted='#425e57';
  pen.fillStyle='#f8f6ed';pen.fillRect(0,0,1200,996);
  const write=(value,x,y,font,color=ink,align='left',w=1072)=>{
    pen.font=font;pen.fillStyle=color;pen.textAlign=align;
    pen.fillText(value,x,y,w);
  };
  const rule=y=>{pen.fillStyle='#c1d1c6';pen.fillRect(64,y,1072,2)};
  write('StrandKit Research   /   Hair segmentation',64,53,'bold 25px Arial',green);
  write('Hanish Keloth',1136,53,'bold 25px Arial',green,'right');
  rule(77);
  write($('pair').selectedOptions[0].text,64,143,'54px Georgia');
  const arm=o.model==='Base'?'Base (MediaPipe)':o.model+'  ·  Seed '+o.seed;
  write('Synthetic portrait '+id(o.portrait)+'  ·  '+arm,64,192,'25px Arial',muted,'left',754);
  const mode={input:'Input',mask:'Mask',error:'Errors'}[o.view];
  write(mode+'  /  '+(zoomed?'Patch detail':'Full portrait'),1136,192,'bold 23px Arial',ink,'right',307);
  for(const [j,x] of [64,624].entries()) {
    pen.drawImage($(j?'right':'left'),x,222,512,512);
    write(pairs[o.pair][1][j],x,797,'bold 32px Arial',ink,'left',240);
    write($('rate'+j).textContent,x+512,797,'48px Georgia',j?rust:green,'right',249);
    write($('count'+j).textContent+' marked as hair',x,841,'25px Arial',muted,'left',512);
  }
  rule(875);
  const legend={input:'One example. Percentages measure errors inside the opaque patch, excluding its edge.',
    error:'Orange shows pixels mistaken for hair. The count excludes the edge of the patch.',
    mask:'Green marks predicted hair. Inside the patch, orange is wrong and cream is correct.'};
  write(legend[o.view],64,917,'24px Arial',ink);
  write('Preprint   ·   doi.org/10.5281/zenodo.25569109',64,963,'bold 23px Arial',green);
  write('CC BY 4.0',1136,963,'bold 23px Arial',green,'right');
  return canvas;
}
function saveFigure() {
  const selection=displayed;
  if(!selection)return;
  const {o,zoomed}=selection;
  const name=['StrandKit',id(o.portrait),o.pair,o.model];
  if(o.model!=='Base')name.push(o.seed);
  name.push(o.view);
  if(zoomed)name.push('zoom');
  const failure=()=>{if(displayed===selection)$('share-status').textContent='Image export failed. Try again.'};
  try {
    // The canvas is copied before toBlob. A rapid selection change cannot
    // combine the previous masks with a later pair of captions.
    figurePNG(selection).toBlob(blob=>{
      if(!blob)return failure();
      const a=document.createElement('a');
      const url=URL.createObjectURL(blob);
      a.href=url;a.download=name.join('-')+'.png';
      document.body.append(a);
      try {a.click()} finally {
        a.remove();
        setTimeout(()=>URL.revokeObjectURL(url),60000);
      }
    },'image/png');
  } catch {failure()}
}
async function render() {
  clearTimeout(slideTimer);
  const current=++serial, o=state();
  allowOutput(null);
  const [objs,labels]=pairs[o.pair];
  $('seed').disabled=o.model==='Base';
  for(let j=0;j<2;j++)for(const el of document.querySelectorAll('.label'+j))el.textContent=labels[j];
  $('legend').textContent=({input:'Opaque test patches on the same portrait.',error:'Orange shows false positives inside the patch core.',mask:'Green is predicted hair. Orange marks mistakes, and cream marks correct exclusions in the core.'})[o.view];
  table(o,objs,labels);
  drawChart(o,objs,labels);
  const zoomed=$('zoom').getAttribute('aria-pressed')==='true';
  $('zoom').textContent=zoomed?'Full portrait':'Zoom to patch';
  const newHash='#'+[id(o.portrait),o.pair,o.model,o.seed,o.view].join('/')+(zoomed?'/zoom':'');
  if(location.hash!==newHash) {
    try { history.replaceState(null,'',newHash); } catch { /* Some sandboxed embeds forbid history changes. */ }
  }
  setStatus('Loading '+id(o.portrait)+'…');
  fail('');
  try {
    const record=await decode(o.portrait);
    if(current!==serial)return;
    const rates=objs.map((obj,i)=>paint($(i?'right':'left'),record,o,obj,labels[i],i));
    setStatus('');
    allowOutput({o,zoomed,hash:newHash});
    $('announce').textContent=id(o.portrait)+' '+o.model+'. '+labels[0]+' '+rates[0]+'. '+labels[1]+' '+rates[1]+'.';
  } catch(error) {
    if(current!==serial)return;
    setStatus('Mask images unavailable',false);
    fail('The images could not be verified or displayed. Try a different portrait, reload in an up-to-date browser or use the data table below.');
  }
}
function choose(n) {
  clearTimeout(slideTimer);
  $('portrait').value=(n-1+103)%103+1;
  render();
}
let slideTimer;
try {
  const resp=await get($('csv').href);
  parseCSV(await resp.text());
  $('portrait').replaceChildren(...indices.map(n=>new Option(id(n),String(n))));
  fromURL();
  $('controls').disabled=false;
  $('controls').addEventListener('change',ev=>{if(ev.target.id!=='item') render()});
  $('prev').onclick=()=>choose(state().portrait-1);
  $('next').onclick=()=>choose(state().portrait+1);
  $('reset').onclick=()=>{restore(fallback);render()};
  $('case-link').onclick=copyCase;
  $('figure').onclick=saveFigure;
  $('zoom').onclick=()=>{
    const btn=$('zoom');
    btn.setAttribute('aria-pressed',String(btn.getAttribute('aria-pressed')!=='true'));
    render();
  };
  $('item').addEventListener('input',()=>{
    const n=+$('item').value;
    clearTimeout(slideTimer);
    slideTimer=setTimeout(()=>choose(n),65);
  });
  window.addEventListener('hashchange',()=>{fromURL();render()});
  await render();
} catch {
  setStatus('Study data unavailable',false);
  fail('The study table could not load. Reload the page or use the Data link above to read the results.');
}
