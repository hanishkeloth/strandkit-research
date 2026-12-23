import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inflateSync} from 'node:zlib';
import {conditions,transfer,buildProbe} from '../src/probes.js';
import {cases,decode} from '../research/data.mjs';

// An independent read of the hosted files. Compare masks to each original
// target and reconstruct every metric from the actual uncompressed bits.
test('All 8,240 browsable masks reproduce every saved metric at the study threshold',()=>{
  const data=JSON.parse(readFileSync('research/mixed.json','utf8'));
  const portraits=cases.filter(c=>c.cohort==='extension');
  const names=[...conditions,...transfer];
  const slots=['base',...[6217,6218,6219].flatMap(seed=>
    ['refit','covers','mixed'].map(k=>seed+'-'+k))];
  const probes = names.map(name=>buildProbe(name));
  const cores=probes.map(p=>p.coreIndices());
  let bytes,checked=0;
  const area=512*512;
  for(const [index,item] of portraits.entries()) {
    const offset=index%12;
    if(offset===0) {
      bytes=readFileSync('explore/cases-'+Math.floor(index/12)+'.bin');
      const header=(2*Math.min(12,portraits.length-index)+1)*4;
      assert.equal(bytes.readUInt32LE(0),header);
      assert.equal(bytes.readUInt32LE(header-4),bytes.length);
    }
    const a=bytes.readUInt32LE(offset*8),b=bytes.readUInt32LE(offset*8+4),c=bytes.readUInt32LE(offset*8+8);
    assert(a<b && b<c && c<=bytes.length);
    assert.equal(bytes.toString('ascii',a+8,a+12),'WEBP');
    const raw=inflateSync(bytes.subarray(b,c),{maxOutputLength:area*10});
    assert.equal(raw.length,area*10);
    const {target}=decode(item);
    const truth=data.rows[index];
    assert.equal(truth.key,item.key);
    for(const [j,name] of names.entries()) {
      const probe=probes[j],core=cores[j];
      for(const [k,key] of slots.entries()) {
        const off=(j*10+k)*(area/8);
        let errors=0,fg=0,count=0,both=0;
        for(const p of core) errors+=(raw[off+(p>>3)]>>(p&7))&1;
        for(let p=0;p<area;p++) {
          if(!probe.visible[p])continue;
          const y=target[p]>=128,hat=(raw[off+(p>>3)]>>(p&7))&1;
          fg+=y;count+=hat;both+=y&&hat;
        }
        const row=truth[name][key];
        assert.equal(+(errors/core.length).toFixed(8),row.inside);
        assert.equal(+(both/(fg+count-both)).toFixed(8),row.iou);
        assert.equal(+(both/fg).toFixed(8),row.recall);
        checked++;
      }
    }
  }
  assert.equal(checked,8240);
});
