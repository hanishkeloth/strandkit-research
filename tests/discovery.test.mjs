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
    'data/index.html':['data/','Dataset'],'publications/index.html':['publications/','ProfilePage'],
    'film/index.html':['film/','VideoObject'],'explore/index.html':['explore/','WebApplication']};
  const sitemap=read('sitemap.xml');
  assert.equal([...sitemap.matchAll(/<loc>/g)].length,Object.keys(pages).length);
  for (const [file,[path,kind]] of Object.entries(pages)) {
    const html=read(file);
    assert(sitemap.includes('<loc>'+root+path+'</loc>'));
    assert(html.includes('<link rel="canonical" href="'+root+path+'">'));
    assert(html.includes('<meta property="og:url" content="'+root+path+'">'));
    const preview=kind==='VideoObject'?'film/poster.png':'demo/strandkit-preview.png';
    assert(html.includes('<meta property="og:image" content="'+root+preview+'">'));
    assert(!html.includes('noindex'));
    const markup=JSON.parse(html.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1]);
    assert.equal(markup['@type'],kind);
    assert.equal(markup.url,root+path);
    assert.equal((markup.author||markup.creator||markup.mainEntity).name,'Hanish Keloth');
    if(path==='explore/') {
      assert.equal(markup.sameAs,'https://huggingface.co/spaces/Hanish/strandkit-mask-explorer');
      assert(read('data/index.html').includes('href="'+markup.sameAs+'"'));
      assert(read('publications/index.html').includes('href="'+markup.sameAs+'"'));
    }
    if(kind==='VideoObject') {
      assert.equal(markup.duration,'PT27S');
      assert.equal(markup.contentUrl,root+'film/strandkit-wide.mp4');
      assert.equal(markup.thumbnailUrl,root+preview);
      assert(sitemap.includes('<video:thumbnail_loc>'+markup.thumbnailUrl+'</video:thumbnail_loc>'));
      assert(sitemap.includes('<video:content_loc>'+markup.contentUrl+'</video:content_loc>'));
      assert(html.includes('src="strandkit-wide.mp4"') && !html.includes('autoplay'));
      assert(html.includes('id="transcript"') && html.includes('src="descriptions.vtt"'));
      assert(html.includes('href="brief.pdf"') && read('publications/index.html').includes('href="../film/brief.pdf"'));
      assert.equal(readFileSync('film/brief.pdf').subarray(0,5).toString(),'%PDF-');
      const scores=json('film/source/plates/scores.json');
      const example=json('research/mixed.json').rows.find(r=>r.key==='B070');
      const actual=json('research/mixed-summary.json');
      for(const obj of ['flatBox','stripeBox']) {
        const rate=example[obj]['6217-covers'].inside;
        assert.deepEqual(scores[obj],{total:3438,error:Math.round(rate*3438),
          mean:(actual[obj].inside.covers*100).toFixed(2),single:(rate*100).toFixed(2)});
      }
      for(const [k,obj] of [['stripe','stripeBox'],['dark','dark']]) {
        assert.deepEqual(scores.trade[k],['covers','mixed'].map(m=>(actual[obj].inside[m]*100).toFixed(2)));
      }
      const cues=read('film/descriptions.vtt');
      assert(cues.startsWith('WEBVTT') && cues.includes('00:00:27.000'));
      assert.equal([...cues.matchAll(/ --> /g)].length,6);
      for(const name of ['wide','portrait']) {
        const video=readFileSync('film/strandkit-'+name+'.mp4');
        assert.equal(video.subarray(4,8).toString(),'ftyp');
        assert(video.indexOf('moov')>0 && video.indexOf('moov')<video.indexOf('mdat'));
      }
    }
    if(kind==='Dataset') assert.equal(markup.distribution[0].contentUrl,root+'data/occlusion.csv');
    if(kind==='ScholarlyArticle') {
      const mirror='https://www.alphaxiv.org/abs/2612.hair-mask-refinement-occlusion';
      const authorPage=read('publications/index.html');
      const profile=JSON.parse(authorPage.match(/<script type="application\/ld\+json">(.+)<\/script>/)[1]);
      assert.deepEqual(markup.sameAs,['https://doi.org/'+markup.identifier,mirror]);
      assert.equal(profile.hasPart[0]['@id'],markup['@id']);
      assert.deepEqual(profile.hasPart[0].sameAs,markup.sameAs);
      assert.equal(profile.hasPart[0].identifier,markup.identifier);
      assert(authorPage.includes('https://www.reddit.com/r/computervision/comments/1yrvecp/'));
      assert(authorPage.includes('https://www.quora.com/profile/Hanish-Keloth-1/When-does-a-hair-mask-mistake-stripes-for-hair'));
      for (const doc of [html,authorPage]) assert(doc.includes('href="'+mirror+'"'));
      for (const doc of ['README.md','llms.txt']) assert(read(doc).includes(']('+mirror+')'));
      for (const id of ['B070','B051']) {
        const row=json('research/mixed.json').rows.find(r=>r.key===id);
        assert(authorPage.includes('href="../explore/#'+id+'/box/Flat/6217/error"'));
        for(const obj of ['flatBox','stripeBox']) {
          const value=row[obj]['6217-covers'].inside;
          assert(authorPage.includes(value===0?'to zero':(value*100).toFixed(2)+'%'));
        }
      }
      assert.equal(markup.headline,'Hair mask refinement under occlusion');
      assert.equal(markup.encoding.contentUrl,root+'paper/strandkit.pdf');
      assert(html.includes('name="citation_pdf_url" content="'+markup.encoding.contentUrl+'"'));
      assert(html.includes('name="citation_author" content="Hanish Keloth"'));
      const doi='10.5281/zenodo.25569109';
      assert.equal(markup.identifier,doi);
      assert(html.includes('name="citation_doi" content="'+doi+'"'));
      assert(html.includes('href="https://doi.org/'+doi+'"'));
      assert(read('paper/citation.bib').includes('doi = {'+doi+'}'));
      assert(read('paper/citation.ris').includes('DO  - '+doi));
      const [software,preprint]=read('CITATION.cff').split('preferred-citation:');
      assert(preprint.includes('doi: "'+doi+'"') && !software.includes(doi));
    }
  }
  const png=readFileSync('demo/strandkit-preview.png');
  assert.equal(png.readUInt32BE(16),1200);
  assert.equal(png.readUInt32BE(20),630);
  assert(png.length<5000000);
});
