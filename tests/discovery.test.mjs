import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = 'https://hanishkeloth.github.io/strandkit-research/';
const read = (file) => readFileSync(file, 'utf8');
const json = (file) => JSON.parse(read(file));

test('The public table reproduces all object error rates without counting Base three times', () => {
  const source = json('research/mixed.json');
  const summary = json('research/mixed-summary.json');
  const raw = read('data/occlusion.csv');
  assert.equal(createHash('sha256').update(raw).digest('hex'),read('data/occlusion.csv.sha256').split(' ')[0]);
  const [header, ...lines] = raw.trimEnd().split('\n');
  assert.equal(header,'portrait,object,model,seed,interior_pixels,inside,exterior_iou,exterior_recall');
  assert.equal(lines.length,8240);
  const lookup = new Map(source.rows.map((x)=>[x.key,x]));
  const arms={Base:'base',Standard:'refit',Flat:'covers',Mixed:'mixed'};
  const seen=new Set();
  const means=new Map();
  for (const line of lines) {
    const [image,object,method,seed,n,inside,iou,recall] = line.split(',');
    const arm=arms[method];
    assert(arm && (arm==='base' ? !seed : /^621[789]$/.test(seed)));
    const version=seed ? seed + '-' + arm : arm;
    const key=[image,object,version].join('/');
    assert(!seen.has(key));
    seen.add(key);
    const cell=lookup.get(image)[object][version];
    assert.deepEqual([+n,+inside,+iou,+recall],[source.areas[object][1],cell.inside,cell.iou,cell.recall]);
    const name=object+'/'+arm;
    if(!means.has(name)) means.set(name,[]);
    means.get(name).push(+inside);
  }
  assert.equal(means.size,32);
  for (const [name,values] of means) {
    const [object,arm]=name.split('/');
    assert.equal(values.length,arm==='base'?103:309);
    const mean=values.reduce((a,b)=>a+b,0)/values.length;
    assert(Math.abs(mean-summary[object].inside[arm])<1e-7);
    assert(read('data/index.html').includes((mean*100).toFixed(2)+'%'));
  }
});

test('Canonical study pages have consistent author, citations and public links without scripts', () => {
  const pages={'demo/index.html':['','WebApplication'],'paper/index.html':['paper/','ScholarlyArticle'],
    'data/index.html':['data/','Dataset'],'publications/index.html':['publications/','ProfilePage']};
  const sitemap=read('sitemap.xml');
  assert.equal([...sitemap.matchAll(/<loc>/g)].length,Object.keys(pages).length);
  for (const [file,[path,kind]] of Object.entries(pages)) {
    const html=read(file);
    assert(sitemap.includes('<loc>'+root+path+'</loc>'));
    assert(html.includes('<link rel="canonical" href="'+root+path+'">'));
    assert(html.includes('<meta property="og:url" content="'+root+path+'">'));
    assert(html.includes('<meta property="og:image" content="'+root+'demo/strandkit-preview.png">'));
    assert(!html.includes('noindex'));
    const markup=JSON.parse(html.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1]);
    assert.equal(markup['@type'],kind);
    assert.equal(markup.url,root+path);
    assert.equal((markup.author||markup.creator||markup.mainEntity).name,'Hanish Keloth');
    if(kind==='Dataset') assert.equal(markup.distribution[0].contentUrl,root+'data/occlusion.csv');
    if(kind==='ScholarlyArticle') {
      assert.equal(markup.headline,'Hair mask refinement under occlusion');
      assert.equal(markup.encoding.contentUrl,root+'paper/strandkit.pdf');
      assert(html.includes('name="citation_pdf_url" content="'+markup.encoding.contentUrl+'"'));
      assert(html.includes('name="citation_author" content="Hanish Keloth"'));
    }
  }
  const png=readFileSync('demo/strandkit-preview.png');
  assert.equal(png.readUInt32BE(16),1200);
  assert.equal(png.readUInt32BE(20),630);
  assert(png.length<5000000);
});
