import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdir } from 'node:fs/promises';
const playwright = await import('playwright').catch((e) => {
  if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
  return null;
});
test(
  'synthetic camera, local-only processing, freeze and responsive layout',
  {
    skip: playwright ? false : 'Optional. Install Playwright and Chromium to test the demo.',
    timeout: 115000,
  },
  async (t) => {
    const server = spawn(process.execPath, ['tools/serve.mjs'], {
      env: { ...process.env, PORT: '0', DEMO_PREFIX: '/strandkit-research/' },
    });
    t.after(() => server.kill());
    const [msg] = await once(server.stdout, 'data');
    const url = new URL(String(msg).match(/http:\/\/127\.0\.0\.1:\d+\/strandkit-research\//)[0]);
    const browser = await playwright.chromium.launch({ headless: true, args: ['--disable-gpu'] });
    t.after(() => browser.close());
    const c = await browser.newContext({ permissions: [], viewport: { width: 1280, height: 925 } });
    const errors = [];
    await c.route('**/*', (r) => {
      const req = r.request(),
        u = new URL(req.url());
      if (['blob:', 'data:'].includes(u.protocol)) return r.continue();
      if (u.origin !== url.origin || req.method() !== 'GET') {
        errors.push('Unexpected ' + req.method() + ' ' + u.pathname);
        return r.abort();
      }
      return r.continue();
    });
    await c.addInitScript(() => {
      const sim = (window.sim = { mode: 'normal', streams: [], requests: [] });
      Object.defineProperty(navigator, 'mediaDevices', {
        value: {
          async getUserMedia(opts) {
            sim.requests.push(opts);
            if (sim.mode === 'denied') throw new DOMException('Test', 'NotAllowedError');
            const img = new Image();
            img.src = 'demo/portrait.webp';
            await img.decode();
            const el = document.createElement('canvas');
            el.width = 512;
            el.height = 640;
            const g = el.getContext('2d');
            const paint = () => {
              g.fillStyle = 'black';
              g.fillRect(0, 0, 512, 640);
              if (sim.mode !== 'dark') g.drawImage(img, 0, 64, 512, 512);
            };
            paint();
            const media = el.captureStream(24);
            sim.streams.push(media);
            const timer = setInterval(() => {
              if (!media.active) clearInterval(timer);
              else paint();
            }, 42);
            if (sim.mode === 'delay')
              await new Promise((r) => {
                sim.grant = r;
              });
            return media;
          },
        },
      });
    });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 180));
    });
    p.setDefaultTimeout(16000);
    const q = (s) => p.locator(s),
      click = (s) => q(s).click(),
      displayed = (s) => q(s).waitFor({ state: 'visible' });
    const mode = (value) => p.evaluate((value) => (window.sim.mode = value), value);
    const stopped = () =>
      p.waitForFunction(() =>
        window.sim.streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended')),
      );
    const ready = () => displayed('#freeze:enabled');
    const shot = async (name) => {
      await p.evaluate(() => window.scrollTo(0, 0));
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await mkdir('runs/screens', { recursive: true });
      await p.screenshot({ path: 'runs/screens/' + name + '.png', fullPage: true });
    };
    await p.goto(url.href);
    try {
      await displayed('#hair-data');
      assert.equal(await p.evaluate(() => window.sim.requests.length), 0);
      await click('[data-image="none"]');
      await click('[data-image="prior"]');
      await click('[data-image="refined"]');
      await shot('hair');
      for (const key of ['B055', 'B070']) {
        await q('#reset').selectOption(key);
        await displayed('#hair-data');
        await shot(key);
        assert.match(await q('#status').textContent(), new RegExp(key));
      }
      await click('#probe');
      await displayed('#probe-data');
      assert.equal(await q('#errors strong').nth(1).textContent(), '100.0%');
      assert.equal(await q('#errors strong').nth(2).textContent(), '17.4%');
      await click('[data-model="refit"]');
      await shot('standard');
      await click('[data-model="covers"]');
      await shot('probe');
      await q('#object').selectOption('stripeOval');
      await displayed('#probe-data');
      assert.equal(await q('#errors strong').nth(2).textContent(), '45.5%');
      await shot('oval');
      await click('[data-model="mixed"]');
      await q('#object').selectOption('checker');
      await displayed('#probe-data');
      assert.equal(await q('#errors strong').count(), 4);
      await shot('mixed');
      await click('#hair');
      await displayed('#hair-data');
      await q('#reset').selectOption('portrait');
      await displayed('#hair-data');
      await click('#skin');
      await displayed('#skin-data');
      assert.match(await q('#color').innerText(), /^#[0-9A-F]{6}$/);
      await click('[data-key="nose"]');
      await shot('skin');
      await click('#live');
      await ready();
      await shot('live');
      await mode('dark');
      await p.waitForFunction(() => document.getElementById('freeze').disabled);
      assert(await q('#skin-data').isHidden());
      await mode('normal');
      await ready();
      await click('#freeze');
      await displayed('#skin-data');
      await stopped();
      assert.equal(await q('#badge').innerText(), 'Frozen frame');
      await q('#file').setInputFiles(fileURLToPath(new URL('../demo/portrait.webp', import.meta.url)));
      await displayed('#skin-data');
      assert.equal(await q('#badge').innerText(), 'Your photo');
      await mode('denied');
      await click('#live');
      await displayed('#status.error');
      assert.match(await q('#status').textContent(), /declined/);
      await mode('delay');
      await click('#live');
      await p.waitForFunction(() => !!window.sim.grant);
      await click('#stop');
      await p.evaluate(() => window.sim.grant());
      await stopped();
      await mode('normal');
      await p.setViewportSize({ width: 390, height: 845 });
      await click('#live');
      await ready();
      await shot('mobile');
      await click('#hair');
      await stopped();
      await displayed('#hair-data');
      await p.setViewportSize({ width: 320, height: 740 });
      await shot('narrow');
      await click('#probe');
      await displayed('#probe-data');
      await shot('narrow-probe');
      assert(await p.evaluate(() => window.sim.requests.every((r) => r.audio === false)));
      assert.equal((await c.request.get(url.href + 'training/matte.py')).status(), 404);
      assert.equal((await c.request.post(url.href)).status(), 405);
      assert.equal(
        (await c.request.get(url.href + 'research/pairs/6218-refit/correction.tflite')).status(),
        404,
      );
      assert.equal(
        (await c.request.get(url.href + 'paper/strandkit.pdf')).headers()['content-type'],
        'application/pdf',
      );
      assert.equal(await q('header a[href="paper/"]').count(), 1);
      await p.goto(url.href + 'paper/');
      assert.equal(await q('h1').innerText(), 'Hair mask refinement under occlusion');
      assert.equal(await q('meta[name="citation_author"]').getAttribute('content'), 'Hanish Keloth');
      assert.equal(await q('table').count(), 5);
      assert.equal(await q('ol li').count(), 12);
      assert(
        await p.evaluate(
          () =>
            Array.from(document.images).length === 13 &&
            Array.from(document.images).every((el) => el.complete && el.naturalWidth > 0),
        ),
      );
      const paperShot = async (filename, width) => {
        await p.setViewportSize({ width, height: 950 });
        assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await p.screenshot({ path: 'runs/screens/' + filename + '.png' });
      };
      await paperShot('paper-narrow', 320);
      await paperShot('paper', 1024);
      for (const section of ['publications/', 'data/', 'explore/', 'film/']) {
        await p.goto(url.href + section);
        assert.equal(await q('link[rel="canonical"]').getAttribute('href'),
          'https://hanishkeloth.github.io/strandkit-research/' + section);
        if(section==='data/') {
          const name='StrandKit-Offline.html';
          const [offline]=await Promise.all([p.waitForEvent('download'),
            q('a[download][href="../explore/'+name+'"]').click()]);
          assert.equal(offline.suggestedFilename(),name);
          const {readFile}=await import('node:fs/promises');
          const {offlineHTML}=await import('../tools/offline.mjs');
          assert.equal((await readFile(await offline.path(),'utf8'))===await offlineHTML(),true);
        }
        if(section==='explore/') {
          const settled=async()=> {
            await displayed('#cases[aria-busy="false"]');
            assert.equal(await q('#failure').isVisible(),false);
          };
          const label=(name,value)=>q('input[name="'+name+'"][value="'+value+'"] + span');
          await settled();
          assert.equal(await q('#rate0').textContent(),'0.35%');
          assert.equal(await q('#rate1').textContent(),'85.72%');
          assert.deepEqual(await q('#bars .selected span').allTextContents(),['1.78%','60.26%']);
          const hash=p.url();
          await click('#zoom');
          await settled();
          assert(p.url().endsWith('/zoom'));
          assert.equal(await q('#rate1').textContent(),'85.72%');
          await shot('explore-zoom');
          await click('#zoom');
          await settled();
          assert.equal(p.url(),hash);
          await q('#portrait').selectOption('103');
          await settled();
          await click('#next');
          await settled();
          assert.equal(await q('#portrait').inputValue(),'1');
          assert.deepEqual(await q('#bars .selected span').allTextContents(),['1.78%','60.26%']);
          await click('#prev');
          await settled();
          assert.equal(await q('#portrait').inputValue(),'103');
          for(const model of ['Base','Standard','Flat','Mixed']) {
            await label('model',model).click();
            assert.equal(await q('#seed').isDisabled(), model==='Base');
            for(const pair of ['box','oval','tone','pattern']) {
              await q('#pair').selectOption(pair);
              await settled();
              if(model!=='Base') {
                await q('#seed').selectOption('6219');
                await settled();
              }
            }
          }
          await label('view','input').click();
          await settled();
          await label('view','mask').click();
          await settled();
          await q('summary').click();
          assert.equal(await q('#measure tr').count(),20);
          assert.equal(await q('#measure tr.active').count(),2);
          await q('#item').focus();
          await p.keyboard.press('Home');
          await p.waitForFunction(()=>document.querySelector('#portrait').value==='1');
          await settled();
          await p.goto(hash);
          await p.waitForFunction(()=>document.querySelector('#portrait').value==='70');
          await settled();
          assert.equal(await q('#rate1').textContent(),'85.72%');
          await q('summary').click();
          await click('#reset');
          await settled();
          await shot('explore-mobile');
          for(const width of [360,390,560,600,760,834,900,1024,1280]) {
            await p.setViewportSize({width,height:925});
            assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Overflow at '+width);
          }
          await shot('explore-desktop');
          await label('view','mask').click();
          await settled();
          await shot('mask-desktop');
          await label('view','error').click();
          await settled();
          assert.equal(await p.evaluate(()=>window.sim.requests.length),0);
          await p.route('**/data/occlusion.csv',async r=>{
            const response=await r.fetch();
            const text=await response.text();
            const body=text.replace(/B070,stripeBox,Flat,6217,3438,[^,]+,/,'B070,stripeBox,Flat,6217,3438,0,');
            assert.notEqual(body,text);
            await r.fulfill({response,body});
          });
          await p.reload();
          await displayed('#failure');
          assert.equal(await q('#cases figure').first().getAttribute('aria-hidden'),'true');
          assert.equal(await q('#figure').isDisabled(),true);
          assert.equal(await q('#case-link').isDisabled(),true);
          assert.match(await q('#failure').innerText(),/could not be verified/);
          await p.unroute('**/data/occlusion.csv');
          await p.reload();
          await settled();
        }
        await paperShot(section.slice(0,-1), 990);
        await paperShot(section.slice(0,-1) + '-narrow', 320);
      }
      const movie=url.href+'film/strandkit-wide.mp4';
      assert.equal((await c.request.head(movie)).headers()['content-type'],'video/mp4');
      const part = (range) => c.request.get(movie, { headers: { Range: 'bytes='+range } });
      const first = await part('0-7');
      assert.equal(first.status(),206);
      assert.equal((await first.body()).subarray(4).toString(),'ftyp');
      assert.equal((await (await part('-16')).body()).length,16);
      assert.equal((await part('999999999-')).status(),416);
      assert.equal((await part('0-7,55-66')).status(),416);
      assert.equal((await c.request.get(url.href+'film/private.mp4')).status(),404);
      assert.equal(await q('video').getAttribute('poster'),'poster.png');
      assert.equal(await q('video track[kind="descriptions"]').count(),1);
      if (await q('video').evaluate(v=>v.canPlayType('video/mp4; codecs="avc1.640028, mp4a.40.2"'))) {
        await p.waitForFunction(()=>document.querySelector('video').readyState>=1);
        const state=await q('video').evaluate(async v=>{
          const startPaused=v.paused;
          v.muted=true;
          await v.play();
          v.currentTime=13;
          return [startPaused,v.duration,v.videoWidth,v.videoHeight];
        });
        assert.deepEqual(state,[true,27,1920,1080]);
        await p.waitForFunction(()=>document.querySelector('video').currentTime>13.05);
        await q('video').evaluate(v=>v.pause());
      }
      await p.goto(url.href + '#stripes');
      await displayed('#probe-data');
      assert.equal(await q('#object').inputValue(), 'stripeBox');
      assert.equal(await q('#reset').inputValue(), 'B070');
      assert.equal(await q('#errors strong').nth(2).textContent(), '85.7%');
      assert.equal(await p.evaluate(() => window.sim.requests.length), 0);
      await click('.study a[href="#solid"]');
      await p.waitForFunction(() => document.getElementById('object').value === 'flatBox');
      await displayed('#probe-data');
      assert.equal(await q('#object').inputValue(),'flatBox');
      assert.equal(await q('#errors strong').nth(2).textContent(), '0.3%');
      await p.goBack();
      await p.waitForFunction(() => document.getElementById('object').value === 'stripeBox');
      await displayed('#probe-data');
      assert.equal(await q('#errors strong').nth(2).textContent(), '85.7%');
      assert.equal(await p.evaluate(() => window.sim.requests.length), 0);
      await p.goto(url.href + 'data/');
      await p.goto(url.href + '#camera');
      await displayed('#hair-data');
      assert.equal(await p.evaluate(() => window.sim.requests.length), 0);
    } catch (e) {
      console.error('Last status:', await p.evaluate(()=>document.querySelector('#status')?.textContent), errors);
      throw e;
    }
    assert.deepEqual(errors, []);
  },
);
