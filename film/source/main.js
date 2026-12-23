import {createHero} from './scene.js';
const cfg=new URLSearchParams(location.search);
const tall=cfg.get('format')==='portrait';
const scale=Number(cfg.get('scale')||1);
const W=tall?1080:1920,H=tall?1920:1080;
const film=document.getElementById('film');
film.width=W*scale;film.height=H*scale;
const root=document.getElementById('main');
root.dataset.width=W;root.dataset.height=H;root.dataset.duration=tall?'19':'27';
root.style.width=film.width+'px';root.style.height=film.height+'px';
const ctx=film.getContext('2d',{alpha:false});ctx.scale(scale,scale);
const colors={ink:'#10332f',mint:'#9cf1c1',teal:'#006956',rust:'#ac4524',orange:'#f79858',paper:'#f8f6ee',muted:'#47645e',light:'#e0e9e1'};
const {paper,ink,teal,rust,orange,mint,muted,light}=colors;
const sat=x=>Math.min(1,Math.max(0,x)),ease=x=>sat(x)**2*(3-2*sat(x)),out=x=>1-Math.pow(1-sat(x),4),mix=(a,b,t)=>a+(b-a)*t;
const mark=(x,y,size,c)=>{
  ctx.save();ctx.translate(x,y);ctx.scale(size/40,size/40);ctx.fillStyle=c;
  ctx.beginPath();ctx.arc(20,20,20,0,2*Math.PI);ctx.fill();ctx.strokeStyle=c===mint?ink:paper;
  ctx.lineWidth=2.5;ctx.lineCap='round';
  for(const [a,b,d,e,f,g] of [[7,24,14,6,27,8],[9,29,17,11,32,12],[14,32,22,16,34,17]]) {
    ctx.beginPath();ctx.moveTo(a,b);ctx.quadraticCurveTo(d,e,f,g);ctx.stroke();
  }ctx.restore();
};
function rect(x,y,w,h,c,r=0){
  ctx.fillStyle=c;
  if(r===0){ctx.fillRect(x,y,w,h);return}
  ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
}
function line(x,y,u,v,c,w=1){
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke();
}
const text=(s,x,y,px,color=ink,kind='regular',align='left',maxWidth=0)=>{
  ctx.font=(kind==='bold'||kind==='label'?'bold ':kind==='italic'?'italic ':'')+px+'px '+(kind==='title'||kind==='italic'?'Georgia,serif':'Arial,sans-serif');
  ctx.fillStyle=color;ctx.textAlign=align;ctx.textBaseline='alphabetic';
  const width=ctx.measureText(s).width;
  if(maxWidth && width>maxWidth){
    if(width>maxWidth*1.09)window.fitIssues.add(s+' width '+Math.round(width)+' wanted '+maxWidth);
    ctx.fillText(s,x,y,maxWidth);
  }else ctx.fillText(s,x,y);
};
window.fitIssues=new Set();
const enter=(v,draw,d=34)=>{
  if(v<=0)return;ctx.save();ctx.globalAlpha*=ease(v);ctx.translate(0,(1-out(v))*d);draw();ctx.restore();
};
const pad=tall?78:96;
const header=(t,dark=false,last=false)=>{
  const top=tall?118:68;
  const c=dark?mint:teal;
  const sz=tall?58:52;
  mark(pad,top-sz*.5,sz,c);
  text('StrandKit Research',pad+sz+17,top+12,tall?39:34,c,'bold');
  text(tall?'HANISH KELOTH':'HANISH KELOTH     /     2026',W-pad,top+10,tall?27:26,c,'bold','right');
  line(pad,top+54,W-pad,top+54,dark?'#54817a':'#afc9bc',2);
  if(!last){
    const b=tall?H-179:H-67;
    line(pad,b,W-pad,b,dark?'#4c6b61':'#c6d5cd',3);
    line(pad,b,pad+(W-2*pad)*sat(t/(tall?19:27)),b,dark?mint:teal,4);
  }
};
const clip=(x,y,w,h,r,fn)=>{
  ctx.save();ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.clip();fn();ctx.restore();
};
const bg=(dark=false)=>{
  const g=ctx.createLinearGradient(0,0,W,H);
  g.addColorStop(0,dark?'#082625':'#fcfbf5');g.addColorStop(1,dark?'#12423b':'#efeee2');
  rect(0,0,W,H,g);
};
const imgs={};
for(const name of ['flatBox','stripeBox','flatBox-mask','stripeBox-mask']){
  const el=imgs[name]=new Image();el.src='plates/'+name+'.png';
}
const scores=await (await fetch('plates/scores.json')).json();
await Promise.all(Object.values(imgs).map(el=>el.decode()));
const hero=createHero(Math.floor(1080*scale));
const times=tall?[0,3.65,10.05,15.2,19]:[0,4.8,12.65,18.15,23.1,27];
const chapter=(label,x,y,dark=false)=>text(label,x,y,tall?27:26,dark?mint:teal,'bold');
function fibers(t,start,last=false){
  let u=t-start;
  bg();header(t,false,last);
  const size=tall?946:877;
  const cx=tall?540:1400,cy=tall?(last?1018:1070):563;
  ctx.save();
  const g=ctx.createRadialGradient(cx,cy,3,cx,cy,size*.50);
  g.addColorStop(0,'#a6c0ac70');g.addColorStop(.8,'#b3cab329');g.addColorStop(1,'#bbcdb200');
  rect(cx-size*.55,cy-size*.55,size*1.1,size*1.1,g);
  ctx.strokeStyle='#b2cabb';ctx.lineWidth=1.6;
  ctx.beginPath();ctx.arc(cx,cy,size*.423,0,2*Math.PI);ctx.stroke();
  for(let i=0;i<48;i++){
    const a=2*Math.PI*i/48+t*.04;
    const p=size*.423;
    const r=p+(i%4===0?14:6);
    line(cx+Math.cos(a)*p,cy+Math.sin(a)*p,cx+Math.cos(a)*r,cy+Math.sin(a)*r,'#9cbdab',i%4===0?2:1);
  }
  const frame=hero(last?u+4.27:u+.5,last?0:1-ease((u-.55)/1.55),.96+.06*ease(u/3.9));
  ctx.drawImage(frame,cx-size/2,cy-size/2,size,size);ctx.restore();
  if(!last){
    const a=tall?265:282;
    chapter('01    /    HAIR SEGMENTATION',pad,a);
    const font=tall?116:124;
    const y=tall?411:450;
    text('When stripes',pad-6,y+8*(1-out(u/.72)),font,ink,'title','left',tall?920:837);
    text('look like hair',pad-6,y+font*1.06+14*(1-out(u/.85)),font,teal,'italic','left',tall?925:845);
    enter((u-.36)/.72,()=>{
      if(tall){
        text('What happens when only',pad,1595,45,ink,'regular');
        text('the pattern changes?',pad,1652,45,ink,'regular');
      } else {
        text('What happens when only',pad,709,47,muted);
        text('the pattern changes?',pad,768,47,muted);
      }
    });
    text('3D ILLUSTRATION',W-pad,tall?1711:974,tall?23:21,muted,'bold','right');
  }else{
    const a=tall?270:295;
    chapter('OPEN SOURCE    /    STRANDKIT',pad,a);
    const y=tall?407:458;
    enter(u/.36,()=>{
      text('Run the test.',pad-5,y,tall?121:124,ink,'title','left',tall?936:825);
      text('No camera or account needed.',pad,tall?495:559,tall?45:44,teal,'regular','left',tall?940:795);
    });
    const bot=tall?1540:746;
    enter((u-.28)/.45,()=>{
      text('github.com/hanishkeloth',pad,bot,tall?42:40,ink,'bold');
      text('/strandkit-research',pad,bot+56,tall?47:45,teal,'bold');
      text('AI-assisted preprint  ·  Synthetic tests only',pad,tall?1715:959,tall?34:30,muted,'regular','left',W-2*pad);
    });
  }
}
function plates(t,u,duration){
  bg();header(t);
  const z=u/duration;
  const angle=ease((z-.3)/.145)*Math.PI;
  const flipped=angle>Math.PI/2;
  const y=tall?259:193;
  chapter('02    /    ONE SYNTHETIC PORTRAIT',pad,y);
  enter(u/.37,()=>{
    const heading=flipped?'What counted as hair?':'Same shape. Same spot.';
    if(tall){
      text(flipped?'What counted':'Same shape.',pad-3,389,104,ink,'title','left',925);
      text(flipped?'as hair?':'Same spot.',pad-3,498,104,teal,'italic','left',925);
    } else text(heading,pad-3,300,94,ink,'title','left',1660);
  });
  const w=tall?437:628, h=tall?465:387, gap=tall?29:47;
  const top=tall?602:357;
  const left=(W-2*w-gap)/2;
  let i=0;
  for(const [key,label] of [['flatBox','Solid'],['stripeBox','Striped']]){
    const x=left+(w+gap)*i;
    ctx.save();
    const cf=Math.max(.009,Math.abs(Math.cos(angle)));
    const rise=1-out((u-i*.08)/.57);
    ctx.translate(x+w/2,top+h/2+rise*70);
    ctx.globalAlpha=1-rise;
    ctx.transform(cf,.038*Math.sin(angle),0,1-.06*Math.sin(angle),0,0);
    ctx.shadowColor='#06262121';ctx.shadowBlur=22;ctx.shadowOffsetY=14;
    rect(-w/2,-h/2,w,h,'#deebe4',24);
    ctx.shadowBlur=ctx.shadowOffsetY=0;
    const el=imgs[key+(flipped?'-mask':'')];
    const zoom=(flipped?1.31:(tall?1.24:1.12))+.035*ease(z);
    const sw=el.width/zoom,sh=sw*h/w;
    const sx=(el.width-sw)*.5;
    clip(-w/2,-h/2,w,h,24,()=>ctx.drawImage(el,sx,0,sw,sh,-w/2,-h/2,w,h));
    ctx.restore();
    const c=flipped&&i?rust:teal;
    text(label,x+w/2,top+h+(tall?69:57),tall?46:39,ink,'bold','center');
    enter((z-.44)/.095,()=>{
      text(scores[key].single+'%',x+w/2,top+h+(tall?174:128),tall?87:65,c,'title','center');
      if(tall)text(scores[key].error.toLocaleString('en-US')+' of 3,438 pixels',x+w/2,top+h+234,34,muted,'regular','center',w-6);
    });
    i++;
  }
  if(tall){
    text(flipped?'Orange marks the pixels':'Two opaque rectangles.',pad,1440,46,ink,'regular','left',928);
    text(flipped?'mislabeled as hair.':'Only the pattern changes.',pad,1502,46,ink,'regular','left',928);
    text('B070   /   Flat model   /   Seed 6217',pad,1667,33,muted,'bold');
  } else {
    text(flipped?'Orange marks the part of the patch mislabeled as hair.':'Two opaque rectangles differ only in surface pattern.',W/2,938,36,ink,'regular','center',1700);
    text('B070   /   Flat model   /   Seed 6217',W/2,985,25,muted,'bold','center');
  }
}
function graph(t,u){
  bg(true);header(t,true);
  chapter('03    /    103 SYNTHETIC PORTRAITS',pad,tall?262:215,true);
  enter(u/.38,()=>{
    if(tall){
      text('How much of',pad-2,406,110,paper,'title','left',920);
      text('the patch?',pad-2,525,113,mint,'italic','left',920);
      text('Mean area mislabeled as hair',pad,640,45,paper,'regular','left',918);
    }else{
      text('How much of the patch?',pad,361,112,paper,'title','left',1700);
      text('Mean area mislabeled as hair',pad,449,46,'#cdf1d7');
    }
  });
  const begin=tall?821:597, step=tall?298:175;
  for(let i=0;i<2;i++){
    const k=i?'stripeBox':'flatBox', n=Number(scores[k].mean),color=i?orange:mint;
    const f=out((u-.32-i*.39)/1.29),x=pad,y=begin+i*step;
    const length=W-pad*2-12;
    text(i?'Striped rectangle':'Solid rectangle',x,y,tall?45:41,paper,'bold','left',tall?550:920);
    text(n.toFixed(2)+'%',W-pad-8,y+2,tall?79:75,color,'title','right');
    rect(x,y+42,length,36,'#30544f',6);
    rect(x,y+42,Math.max(2,f*n*length/100),36,color,5);
    for(let k=1;k<10;k++)line(x+k*length/10,y+42,x+k*length/10,y+78,'#0a332ec2',2);
    if(i){
      text('0%',x,y+124,tall?29:25,'#bee1d4');
      text('100%',x+length,y+124,tall?29:25,'#bee1d4','regular','right');
    }
  }
  if(tall){
    text('Flat model  /  Three training seeds',pad,1452,40,mint,'bold','left',928);
    text('The test uses synthetic objects.',pad,1570,40,paper,'regular','left',928);
    text('Real-camera accuracy is unknown.',pad,1627,40,paper,'regular','left',928);
  }else text('Flat model   /   Three training seeds   /   Matched position, angle and size',pad,970,30,mint,'bold','left',1700);
}
function trade(t,u){
  bg();header(t);chapter('04    /    TRAINING WITH TEXTURES',pad,209);
  text('One error falls. Another rises.',pad-4,347,101,ink,'title','left',1710);
  text('Mean patch area mislabeled as hair across 103 synthetic portraits',pad,423,39,muted);
  const labelX=pad+56;
  for(let i=0;i<2;i++){
    let x=labelX+879*i;
    let key=i?'dark':'stripe';
    const [base,dest]=scores.trade[key].map(Number),col=i?rust:teal;
    const t0=out((u-.32-.39*i)/1.2);
    enter((u-.11-i*.18)/.47,()=>{
      text(i?'Dark rectangle':'Striped rectangle',x,568,46,ink,'bold');
      for(let k=0;k<2;k++){
        const c=k?col:'#56776c',y=675+k*115;
        text(k?'Mixed':'Flat',x,y,37,c,'regular');
        const n=k?mix(base,dest,t0):base;
        rect(x+144,y-29,340,28,'#d8e2db',6);
        rect(x+144,y-29,340*n/100,28,c,5);
        text((k?dest:base).toFixed(2)+'%',x+735,y+1,55,c,'title','right');
      }
    });
  }
  line(W/2,510,W/2,840,'#b8cbbf',2);
  text('Flat uses solid covers. Mixed also trains on textures. Both average three seeds.',pad,957,34,muted,'regular','left',1690);
}
function render(time){
  const last=times.length-2;
  let chapterId=0;while(chapterId<last&&time>=times[chapterId+1])chapterId++;
  const start=times[chapterId],u=time-start;
  ctx.save();
  if(chapterId===0||chapterId===last)fibers(time,start,chapterId===last);
  else if(chapterId===1)plates(time,u,times[2]-times[1]);
  else if(chapterId===2)graph(time,u);
  else trade(time,u);
  ctx.restore();
  for(const change of times.slice(1,-1)){
    const m=(time-change)/.28;
    if(Math.abs(m)<1){
      const pos=m*W*1.32;
      ctx.fillStyle='#007665';ctx.beginPath();
      ctx.moveTo(pos-W*.06,0);ctx.lineTo(pos+W*1.21,0);
      ctx.lineTo(pos+1.05*W,H);ctx.lineTo(pos-W*.22,H);ctx.fill();
      ctx.fillStyle='#abdcbf';ctx.beginPath();ctx.moveTo(pos-W*.06,0);
      ctx.lineTo(pos+W*.005,0);ctx.lineTo(pos-W*.155,H);ctx.lineTo(pos-W*.22,H);ctx.fill();
    }
  }
}
window.addEventListener('hf-seek',e=>render(e.detail.time));
window.__timelines=window.__timelines||{};
window.__timelines.main={duration:()=>times.at(-1),pause(){return this},seek(t){render(t);return this}};
render(0);
window.filmReady=true;
