// Original instrumental cues. No samples, remote audio or third-party tracks.
import {writeFileSync} from 'node:fs';
const F=48000, tau=2*Math.PI, pitch=n=>440*2**((n-69)/12);
let rand=317;
const white=()=>{rand=(rand*1664525+1013904223)>>>0;return rand/2147483648-1};
const bound=t=>Math.max(0,Math.min(1,t));
function mix(id,duration,points){
  const len=duration*F, l=new Float32Array(len), r=new Float32Array(len);
  function add(t,seconds,pan,fn){
    const offset=Math.round(t*F),end=Math.min(len,Math.ceil(seconds*F)+offset);
    const a=Math.sqrt(.5-.5*pan),b=Math.sqrt(.5+.5*pan);
    for(let i=offset;i<end;i++){
      const u=(i-offset)/F;
      const v=fn(u)*bound((seconds-u)/.012);
      if(i>=0){l[i]+=v*a;r[i]+=v*b}
    }
  }
  function bell(t,nn,gain,p=0,length=1){
    let w=tau*pitch(nn);
    add(t,length*2.35,p,u=>{
      let a=Math.sin(w*u+.26*Math.sin(3.02*w*u)*Math.exp(-17*u));
      return gain*(1-Math.exp(-260*u))*(Math.exp(-4.18*u/length)*(a+.32*Math.sin(w*u*1.002))
      +.24*Math.sin(w*u*2.007)*Math.exp(-10*u)+.08*Math.sin(w*3.01*u)*Math.exp(-17*u));
    });
  }
  function pad(t,nn,gain,p,long){
    let w=tau*pitch(nn);
    add(t,long,p,u=>gain*(Math.sin(w*u)+.65*Math.sin(w*1.004*u)+.12*Math.sin(w*2.002*u))*
      bound(u/.35)*bound((long-u)/.91)*(.9+.1*Math.cos(u*4+.7)));
  }
  function beat(t,g){
    add(t,.45,0,u=>g*(1-Math.exp(-590*u))*Math.exp(-12.2*u)*Math.sin(tau*49*u+8*(1-Math.exp(-43*u))));
  }
  function click(t,g,p){
    let lp=0;
    add(t,.13,p,u=>{const a=white();lp=.66*lp+.34*a;return g*(a-lp)*Math.exp(-59*u)*bound(u/.002)});
  }
  function whoosh(t,g,p){
    let a=0,b=0;
    add(t-.35,.7,p,u=>{const x=white();a+=.12*(x-a);b+=.053*(a-b);return g*(a-b)*Math.exp(-((u-.35)**2)/.021)});
  }
  const step=.58;
  const chords=[[38,45,53,57,64,69],[34,41,53,57,62,65],[41,48,55,60,64,69],[36,43,52,55,62,67],[38,45,53,57,60,65],[34,41,50,57,60,65]];
  for(let bar=0;bar*4*step<duration-2.5;bar++){
    const t=bar*4*step,ch=chords[bar%chords.length];
    for(let k=1;k<=4;k++)pad(t-.04,ch[k],.035+(4-k)*.007,[0,.1,-.55,.46,-.2][k],3.24);
    bell(t+.04,ch[0],.19,0,2.9);
    const motif=bar%3===0?[[0,3],[1.5,4],[2.5,5],[3.25,4]]:bar%3===1?[[0,2],[.75,3],[2,4],[3.5,5]]:[[.5,4],[1,3],[2.5,2]];
    for(const [n,k] of motif)bell(t+.035+n*step,ch[k]+(n===3.5?12:0),n===0?.135:.106,.44*Math.sin(bar+k),1.6);
    for(let j=0;j<4;j++){
      const time=t+j*step;
      if(time>duration-2.75)break;
      if(j%2===0)beat(time,.208);
      if(j%2===1)click(time,.081,-.15);
      click(time+.5*step,.048,j%2===0?.48:-.48);
      if(bar%2===1&&j===3)click(time+.75*step,.027,.35);
    }
  }
  for(const t of points){whoosh(t,.165,-.12);click(t,.066,.16);}
  const end=points.at(-1);
  for(const [i,n] of [41,48,55,60,64,69].entries()){
    pad(end,n,.047,.55*Math.cos(i),duration-end);
    bell(end+i*.112,n,.119,.44*Math.cos(i),2.4);
  }
  const bytes=Buffer.alloc(44+len*4);
  bytes.write('RIFF');bytes.writeUInt32LE(bytes.length-8,4);bytes.write('WAVEfmt ',8);
  for(const [i,x] of [[16,16],[24,F],[28,4*F],[40,len*4]])bytes.writeUInt32LE(x,i);
  for(const [i,x] of [[20,1],[22,2],[32,4],[34,16]])bytes.writeUInt16LE(x,i);
  bytes.write('data',36);
  for(let k=0;k<len;k++){
    if(k>15276){l[k]+=.183*r[k-15276];r[k]+=.191*l[k-13650];}
    for(let j=0;j<2;j++){
      const v=(j?r[k]:l[k])*bound(k/(.045*F))*bound((len-k)/(1.08*F));
      bytes.writeInt16LE(Math.round(.88*Math.tanh(v*2.18)*32766),44+(2*k+j)*2);
    }
  }
  writeFileSync(id+'.wav',bytes);
}
mix('wide',27,[4.8,7.72,12.65,18.15,23.1]);
mix('portrait',19,[3.65,6,10.05,15.2]);
