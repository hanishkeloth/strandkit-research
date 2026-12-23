import {readFile,writeFile,mkdir,realpath} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const tall=process.argv.includes('tall'), preview=process.argv.includes('preview'),one=process.argv.includes('one');
const id=tall?'portrait':'wide';
const scale=preview?.5:1;
const width=(tall?1080:1920)*scale,height=(tall?1920:1080)*scale;
const duration=tall?19:27;
const fps=30;
const output=resolve('../rendered');
await mkdir(output,{recursive:true});
const host=createServer(async (req,res)=>{
  try{
    if(req.headers.host!=='127.0.0.1:'+host.address().port)throw Error();
    const u=new URL(req.url,'http://localhost');
    const p=u.pathname==='/'?'index.html':decodeURIComponent(u.pathname.substring(1));
    if(!['main.js','index.html','scene.js','plates/scores.json'].includes(p)&&
      !/^plates\/(?:flatBox|stripeBox)(?:-mask)?\.png$/.test(p)&&
      !/^node_modules\/three\/[a-zA-Z0-9_./-]+\.js$/.test(p))throw Error();
    if(!resolve(p).startsWith(process.cwd()+'/')||req.method!=='GET'||p.includes('..'))throw Error();
    if(await realpath(p)!==resolve(p))throw Error();
    const b=await readFile(p);
    const ext=extname(p);
    res.writeHead(200,{'Content-Type':({'.js':'text/javascript','.html':'text/html','.json':'application/json','.png':'image/png','.wav':'audio/wav'})[ext]||'application/octet-stream'});
    res.end(b);
  } catch {res.writeHead(404);res.end()}
});
host.listen(0,'127.0.0.1');await once(host,'listening');
const browser=await chromium.launch({headless:true,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--allow-pre-commit-input','--disable-accelerated-2d-canvas']});
let writer;
try{
  const p=await browser.newPage({viewport:{width,height}});
  const errors=[];
  const origin='http://127.0.0.1:'+host.address().port;
  await p.route('**/*',route=>{
    const req=route.request();
    if(new URL(req.url()).origin===origin&&req.method()==='GET')return route.continue();
    errors.push('Unexpected request outside the local render');
    return route.abort();
  });
  p.on('pageerror',e=>{errors.push(e.message);console.warn('Page error',e.message)});
  p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,400))}});
  await p.goto('http://127.0.0.1:'+host.address().port+'/?format='+id+'&scale='+scale);
  await p.waitForFunction(()=>window.filmReady,null,{timeout:48000});
  const frame=async t=>Buffer.from(await p.evaluate(({t,preview})=>{
    window.dispatchEvent(new CustomEvent('hf-seek',{detail:{time:t}}));
    return document.getElementById('film').toDataURL(preview?'image/png':'image/jpeg',.972).split(',')[1];
  },{t,preview}),'base64');
  const stamp=Date.now();
  if(preview){
    await mkdir('proofs',{recursive:true});
    const nums=one?[2.75]:tall?[0.2,2.86,4.78,7.97,12.75,17.62]:[0.2,2.95,6.1,10.3,16.1,21.55,25.9];
    for(const [i,t] of nums.entries()) await writeFile('proofs/'+id+'-'+i+'.png',await frame(t));
  } else {
    writer=spawn('ffmpeg',['-y','-v','error','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0','-i',id+'.wav','-map','0:v:0','-map','1:a:0','-c:v','libx264','-pix_fmt','yuv420p','-preset','fast','-crf','16','-threads','5','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-vf','scale=out_color_matrix=bt709:out_range=tv','-c:a','aac','-b:a','192k','-ar','48000','-movflags','+faststart','-t',String(duration),'-metadata','title=When stripes look like hair — StrandKit Research','-metadata','artist=Hanish Keloth','-metadata','comment=AI-assisted technical preprint. Synthetic portraits and a 3D illustration. https://hanishkeloth.github.io/strandkit-research/paper/',output+'/StrandKit-'+id+'.mp4'],{stdio:['pipe','inherit','inherit']});
    const end=once(writer,'exit');
    for(let i=0;i<fps*duration;i++){
      const b=await frame(i/fps);
      if(!writer.stdin.write(b))await once(writer.stdin,'drain');
      if(i%90===0)console.log(id,i,'of',fps*duration,((Date.now()-stamp)/1000).toFixed(1)+'s');
    }
    writer.stdin.end();const [code]=await end;assert.equal(code,0);
  }
  console.log(id,'seconds',(Date.now()-stamp)/1000,'overflow',await p.evaluate(()=>[...window.fitIssues]));
  assert.deepEqual(errors,[]);
} finally{
  if(writer?.exitCode===null)writer.kill();
  await browser.close();host.close();
}
