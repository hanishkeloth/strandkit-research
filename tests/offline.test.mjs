import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { offlineName, offlineHTML } from '../tools/offline.mjs';
const playwright = await import('playwright').catch((e) => {
  if(e.code!=='ERR_MODULE_NOT_FOUND')throw e;
  return null;
});
const folder='runs/offline-check';
const target=join(folder,offlineName);
const online='https://hanishkeloth.github.io/strandkit-research/explore/';
const build=offlineHTML();

test('Portable HTML embeds exact mask files and measurements with no remote code', async()=>{
  const html=await build;
  assert.equal(html,await offlineHTML());
  const packs=[...html.matchAll(/id="pack-(\d)">([A-Za-z0-9+/=]+)<\/script>/g)];
  assert.equal(packs.length,9);
  for(const [i,[,num,raw]] of packs.entries()) {
    assert.equal(+num,i);
    assert.deepEqual(Buffer.from(raw,'base64'),await readFile('explore/cases-'+i+'.bin'));
  }
  const csv=await readFile('data/occlusion.csv','utf8');
  assert(html.includes('id="rows">'+csv+'</script>'));
  assert(!html.includes('<script src=')&&!html.includes('src="http')&&!html.includes('unsafe-inline'));
  assert(html.includes("connect-src 'none'")&&html.includes('content="noindex,follow"'));
  for(const [tag,attr] of [['script',' type="module"'],['style','']]) {
    const script=html.split('<'+tag+attr+'>')[1].split('</'+tag+'>')[0];
    const hash=createHash('sha256').update(script).digest('base64');
    assert(html.includes(tag+"-src 'sha256-"+hash+"'"));
  }
});

test('Offline case links, PNG exports and CSV download work with networking off', {
  skip:playwright?false:'Optional. Install Playwright with Chromium to check offline interactions.',
  timeout:65000
},async t=>{
  await mkdir(folder,{recursive:true});
  await writeFile(target,await build);
  const browser=await playwright.chromium.launch({args:['--disable-gpu']});
  t.after(()=>browser.close());
  const ctx=await browser.newContext({offline:true,permissions:[],viewport:{width:320,height:830}});
  const page=await ctx.newPage();
  const local=pathToFileURL(target).href;
  const errors=[];
  page.on('request',r=>{if(!r.url().startsWith(local)&&!r.url().startsWith('blob:'))errors.push(r.url().slice(0,60))});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))});
  // The mock is isolated to this browser context. Never touch the OS clipboard.
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      async writeText(value){if(window.deny)throw Error('unavailable');window.copied=value}
    }});
  });
  page.setDefaultTimeout(6500);
  const q=sel=>page.locator(sel);
  const ready=async()=>{
    await q('#figure:enabled').waitFor();
    assert.equal(await q('#failure').isVisible(),false);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const download=async(sel,name)=>{
    const [file]=await Promise.all([page.waitForEvent('download'),q(sel).click()]);
    assert.equal(file.suggestedFilename(),name);
    await file.saveAs(join(folder,name));
    return readFile(join(folder,name));
  };
  const png=async name=>{
    const raw=await download('#figure',name);
    assert.equal(raw.toString('ascii',1,4),'PNG');
    assert.equal(raw.readUInt32BE(16),1200);
    assert.equal(raw.readUInt32BE(20),996);
  };
  try {
    await page.goto(local);
    await ready();
    assert.equal(await q('#rate1').textContent(),'85.72%');
    await q('#case-link').click();
    assert.equal(await page.evaluate(()=>window.copied),online+'#B070/box/Flat/6217/error');
    await png('StrandKit-B070-box-Flat-6217-error.png');
    await q('#zoom').click();
    await ready();
    await page.evaluate(()=>window.deny=true);
    await q('#case-link').click();
    await q('#share-url').waitFor({state:'visible'});
    assert.equal(await q('#share-url').inputValue(),online+'#B070/box/Flat/6217/error/zoom');
    assert(await q('#share-url').evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length));
    await q('#zoom').click();
    await ready();
    assert.equal(await q('#share-url').isVisible(),false);
    for(const n of [1,13,25,37,49,61,73,85,103]){
      await q('#portrait').selectOption(''+n);
      await ready();
      assert.equal(await q('#portrait').inputValue(),String(n));
    }
    await q('#pair').selectOption('pattern');
    await q('input[value="Base"] + span').click();
    await q('input[value="mask"] + span').click();
    await q('#zoom').click();
    await ready();
    await png('StrandKit-B103-pattern-Base-mask-zoom.png');
    await q('details:not(.terms) summary').click();
    assert.deepEqual(await download('#csv','occlusion.csv'),await readFile('data/occlusion.csv'));
    await q('.terms summary').click();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  } finally {
    assert.deepEqual(errors,[]);
  }
});
