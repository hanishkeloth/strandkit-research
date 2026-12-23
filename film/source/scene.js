import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

let rseed = 143982;
const rand=()=>{rseed=(rseed*1664525+1013904223)>>>0;return rseed/4294967296};
const TAU=Math.PI*2;
const V=(...xyz)=>new THREE.Vector3(...xyz);
const block=(x,y,z,w,h,d,r,mat)=>{
  const obj=new THREE.Mesh(new RoundedBoxGeometry(w,h,d,3,r),mat);
  obj.position.set(x,y,z);
  return obj;
};
const shader=new THREE.ShaderMaterial({
  side:THREE.DoubleSide,
  uniforms:{tick:{value:0.0}},
  vertexShader:`
    attribute vec3 localTangent;
    attribute vec3 fiberColor;
    attribute float lane;
    varying vec3 d, tint, n, v;
    varying float a, shade;
    uniform float tick;
    void main(){
      vec3 p=position;
      p.x+=.024*sin(1.32*p.y+tick*1.4+lane*.05);
      p.z+=.016*cos(1.82*p.x+tick*.84+p.y);
      vec4 sp=modelViewMatrix * vec4(p,1.);
      n=normalMatrix*normal;
      d=normalize(normalMatrix*localTangent);
      tint=fiberColor;
      v=-sp.xyz;
      a=lane;
      shade=clamp(1.1+p.z*.65,.26,1.);
      gl_Position=projectionMatrix*sp;
    }`,
  fragmentShader:`
    varying vec3 d, tint,n,v;
    varying float a, shade;
    uniform float tick;
    float spec(vec3 dir, vec3 halfVec, float rough, float offset){
      float u=dot(dir,halfVec)-offset;
      return exp(-u*u/(rough*rough));
    }
    void main(){
      vec3 nor=normalize(n), tangent=normalize(d);
      vec3 key=normalize(vec3(-.55,.88+.23*sin(tick*.82),.55));
      vec3 fill=normalize(vec3(1.,-.18,-.3));
      vec3 eye=normalize(v);
      vec3 h=normalize(key+eye);
      float shine=spec(tangent,h,.085,.04)+.35*spec(tangent,h,.2,-.09);
      float rim=spec(tangent,normalize(fill+eye),.135,.0);
      float occ=.52+.48*clamp(nor.z,0.,1.);
      float f=pow(max(0.,1.-dot(eye,nor)),2.8);
      float diffuse=.3+.75*max(0.,dot(nor,key))+.23*max(0.,dot(nor,fill));
      vec3 rgb=tint*diffuse + (vec3(.11,.064,.035)+tint*1.9)*shine*(.5+.5*a)
             + vec3(.056,.119,.102)*rim*(.45+.55*a)+vec3(.02,.019,.018)*f;
      gl_FragColor=vec4(rgb*shade*occ,1.);
      #include <colorspace_fragment>
    }`,
});

function threads(){
  const pos=[],normal=[],tan=[],colors=[],lanes=[],index=[];
  const around=4, steps=47;
  const palette=[0x4a2819,0x5b321f,0x743f20,0x42251b,0x875233,0x3e251d,0x67412d];
  const groups=31, count=49;
  for(let i=0;i<groups;i++){
    const center=(i/(groups-1)-.5)*3.86, scale=rand()*1.3+.39, phi=TAU*rand();
    const rgb=new THREE.Color(palette[Math.floor(rand()*palette.length)]);
    const dz=(rand()-.5)*.27;
    for(let j=0;j<count;j++){
      const first=pos.length/3, angle=rand()*TAU;
      const wid=(j%2?1:.85)*(.006+.006*rand()), radial=Math.sqrt(rand());
      const x0=center+Math.cos(angle)*.145*radial;
      const z0=Math.sin(angle)*radial*.138;
      const strandColor=rgb.clone().multiplyScalar((rand()*.92+.5)*scale);
      if(rand()<.024)strandColor.setHex(0xb77d45);
      const stray=rand()<.052;
      const start=rand()*.42, end=rand()*.56;
      const lane=rand();
      const curl=rand()*6.283;
      let previous;
      function point(u){
        const t=(u-.5)*2;
        let y=2.6-start-(5.2-start-end)*u;
        let x=x0*(.82+.11*Math.cos(3.9*t)+.07*Math.sin(2.6*t+x0))
          +.43*Math.sin(4*t-.1)+.06*Math.sin(5.8*t+phi)+.06*Math.cos(3*t+x0*1.8);
        x+=.042*Math.sin(5.3*t+phi+angle*.28)+(stray?.117:.008)*Math.sin(8*t+curl);
        let z=.16-.165*x0*x0-.2*t*t+dz+z0+.29*Math.cos(5.4*t+center*.99)
          +.083*Math.cos(7*t+phi)+.026*Math.sin(8*t+angle);
        if(stray)z+=.11*Math.cos(9*t+curl);
        let ring=1-.19*Math.pow(Math.abs(t),3);
        return V(x*ring,y,z);
      }
      for(let s=0;s<=steps;++s){
        const u=s/steps;
        const pt=point(u);
        const dir=point(u+.001).sub(point(u-.001)).normalize();
        const side=dir.clone().cross(V(0,0,1)).normalize();
        const up=side.clone().cross(dir).normalize();
        const radius=wid*(.01+.99*Math.pow(Math.max(0,Math.sin(Math.PI*u)),.30));
        for(let k=0;k<around;k++){
          const theta=TAU*k/around;
          const norm=side.clone().multiplyScalar(Math.cos(theta)).addScaledVector(up,Math.sin(theta)).normalize();
          const p=pt.clone().addScaledVector(norm,radius);
          pos.push(...p.toArray()); normal.push(...norm.toArray());tan.push(...dir.toArray());
          colors.push(strandColor.r,strandColor.g,strandColor.b);lanes.push(lane);
        }
        if(s>0)for(let k=0;k<around;++k){
          const l=first+(s-1)*around+k, r=first+(s-1)*around+(k+1)%around;
          index.push(l,r,l+around,r,r+around,l+around);
        }
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  for(const [key,a] of Object.entries({position:pos,normal,localTangent:tan,fiberColor:colors,lane:lanes}))
    geo.setAttribute(key,new THREE.Float32BufferAttribute(a,key==='lane'?1:3));
  geo.setIndex(index);
  return new THREE.Mesh(geo,shader);
}

function platePattern(){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const g=canvas.getContext('2d');g.fillStyle='#1d3738';g.fillRect(0,0,1024,512);
  g.lineWidth=24;g.strokeStyle='#96c5b1';
  for(let i=-512;i<1600;i+=66){g.beginPath();g.moveTo(i,0);g.lineTo(i-257,512);g.stroke()}
  const tex=new THREE.CanvasTexture(canvas);tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;return tex;
}
function groupFrame(){
  const set=new THREE.Group();
  const edge=new THREE.MeshStandardMaterial({color:0xc18d55,metalness:.52,roughness:.26});
  const cover=block(0,0,0,2.35,1.09,.14,.058,edge);set.add(cover);
  const solid=new THREE.MeshStandardMaterial({color:0x284d49,metalness:.08,roughness:.36});
  const striped=new THREE.MeshStandardMaterial({map:platePattern(),metalness:.10,roughness:.49});
  set.add(block(0,0,.065,2.29,1.035,.055,.025,striped));
  set.add(block(0,0,-.065,2.29,1.035,.055,.025,solid));
  const shadow=document.createElement('canvas');shadow.width=512;shadow.height=256;
  const g=shadow.getContext('2d');g.filter='blur(15px)';g.fillStyle='#110702c8';
  g.fillRect(47,33,425,195);
  const under=new THREE.Mesh(new THREE.PlaneGeometry(2.75,1.43),new THREE.MeshBasicMaterial({
    transparent:true,map:new THREE.CanvasTexture(shadow),depthWrite:false
  }));
  return {set,under};
}
export function createHero(size){
  const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
  renderer.setPixelRatio(1);renderer.setSize(size,size,false);
  renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;
  const world=new THREE.Scene(),bundle=new THREE.Group();
  const camera=new THREE.PerspectiveCamera(32,1,.1,40);camera.position.set(.15,.1,10.7);
  const key=new THREE.DirectionalLight(0xffe4bd,2.1);
  key.position.set(-3,5,5);
  const cool=new THREE.DirectionalLight(0x98dedd,1.35);
  cool.position.set(3,-3,3);
  world.add(new THREE.HemisphereLight(0xfff4dd,0x1a5349,1.45),key,cool,bundle);
  bundle.add(threads());
  const {set,under}=groupFrame();
  bundle.add(under,set);
  const render=(time,flip,zoom,final=false)=>{
    shader.uniforms.tick.value=time;
    bundle.rotation.set(.04*Math.sin(time*.9),-.4+.49*Math.sin(.72*time),.36+.055*Math.sin(.58*time));
    const z=1.09+.095*Math.sin(time*1.7);
    set.rotation.set(.02*Math.sin(time*2),Math.PI*flip,-.91+.035*Math.cos(time*1.1),'ZXY');
    set.position.set(.08+.08*Math.sin(time),.22+.04*Math.cos(time*1.3),z+.75*Math.sin(Math.PI*flip));
    under.position.set(set.position.x+.09,set.position.y-.14,.725);
    under.rotation.z=set.rotation.z;
    under.scale.x=.5+.55*Math.abs(Math.cos(Math.PI*flip));
    under.material.opacity=.74-.53*Math.sin(Math.PI*flip);
    camera.position.z=10.7/zoom;
    camera.position.x=.3*Math.cos(time*.57);
    camera.lookAt(0,0,.25);
    renderer.render(world,camera);
    return renderer.domElement;
  };
  return render;
}
