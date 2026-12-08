'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const Q=require('./chok-shimos-runtime-release.cjs');
const T=require('./chok-shimos-talmud-inverse.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const specs=require('./chok-shimos-runtime-release.json');
const main='public/chok.js',page='src/pages/reader/chok.astro',data='public/reader/chok/shimos-zohar-originals-v1.json';
const physical=p=>fs.readFileSync(path.resolve(__dirname,'..',p));
async function verify(raw=physical){
  const N=require('./chok-next-runtime-cohorts.cjs');
  const phase=N.identify(raw);
  const current=phase?N.verify(phase,raw,Q):null;
  const read=current?current.historicalRead:raw;
  if(current){
    const logical=Q.registerAssets(raw);
    assert.deepEqual(logical.urls(),current.urls());
    for(const url of logical.urls()){
      assert.deepEqual(logical.lookup(url).body(),raw(logical.lookup(url).path));
      assert.equal(logical.lookup(url.split('?')[0]),undefined);
      assert.equal(logical.lookup(url+'&extra=1'),undefined);
    }
    new vm.Script(logical.lookup(logical.urls()[0]).body().toString('utf8'));
  }
  for(const [p,row] of Object.entries(specs.paths)){
    const body=read(p); const old=Q.requireCombined(p,body);
    assert.equal(sha(body),row.after.sha256);
    if(p===data)assert.equal(old,null);
    else {
      assert.equal(sha(old),row.talmud.sha256);
      assert.equal(sha(T.requireCurrent(p,old)),row.before.sha256);
      assert.throws(()=>Q.requireCombined(p,old),/SHIMOS_ZOHAR_REQUIRED_CURRENT/);
      assert.strictEqual(Q.restoreZohar(p,old),old);
    }
    for(const at of [0,Math.floor(body.length/2),body.length-1]){
      const bad=Buffer.from(body);bad[at]^=1;
      assert.throws(()=>Q.requireCombined(p,bad),/SHIMOS_ZOHAR_REQUIRED_CURRENT/);
      assert.strictEqual(Q.restoreOuter(p,bad),bad);
    }
    assert.strictEqual(Q.restoreOuter('foreign-owner',body),body);
  }
  const assets=Q.registerAssets(read);
  assert.deepEqual(assets.urls(),specs.assets.map(a=>a.url));
  for(const a of specs.assets){
    const exact=assets.lookup(a.url);
    assert.deepEqual(exact.body(),read(a.path));
    assert.equal(assets.lookup(a.url.split('?')[0]),undefined);
    assert.equal(assets.lookup(a.url+'&second=1'),undefined);
    assert.equal(assets.lookup(a.url.replace(/.$/,'!')),undefined);
    const mutable=exact.body(); mutable[0]^=1;
    assert.notDeepEqual(mutable,exact.body());
    assert.throws(()=>Q.registerAssets(p=>p===a.path?mutable:read(p)),/SHIMOS_VERSIONED_ASSET_BODY/);
  }
  new vm.Script(assets.lookup(specs.assets[0].url).body().toString('utf8'),{filename:specs.assets[0].url});
  const payload=JSON.parse(assets.lookup(specs.assets[1].url).body());
  const schedule=read('public/reader/chok/schedule.json'),legacy=read('public/reader/chok/zohar-day-passages.json');
  assert.equal(sha(schedule),specs.conserved.schedule);assert.equal(sha(legacy),specs.conserved.legacy);
  assert.deepEqual(Object.keys(payload.days),Object.keys(specs.originals));
  for(const [k,expected] of Object.entries(specs.originals)){
    const r=payload.days[k];
    assert.deepEqual(Object.keys(r),['key','week','day','originalRef','fieldRole','disposition','spans','join','rawBodySha256Utf8','sourceQualification']);
    assert.equal(r.fieldRole,'original-source'); assert.equal(r.disposition,'SOURCE_RANGE_APPROVED');
    assert.deepEqual(r.originalRef,JSON.parse(schedule).weeks[r.week].days[r.day].zohar);
    assert.equal(r.rawBodySha256Utf8,expected);
    assert.equal(sha(r.spans.map(s=>s.rawText).join(r.join)),expected);
    assert(r.spans.every(s=>sha(s.rawText)===s.selectedSha256Utf8));
  }
  const old=JSON.parse(legacy);
  for(const k of specs.holds){assert.equal(payload.days[k],undefined);assert.equal(old.days[k].disposition,'SOURCE_VERIFICATION_PENDING');assert.equal(old.days[k].spans,undefined);}
  // Reuse the exact worker gate on the authenticated intermediate bytes; no historical assertion is replaced.
  await require('./verify-chok-shimos-talmud.cjs').verify(p=>[main,page].includes(p)?Q.requireCombined(p,read(p)):read(p));
  return {gate:'SHIMOS_RUNTIME_RELEASE_CURRENT',paths:Object.keys(specs.paths),assets:assets.urls(),originals:Object.keys(payload.days).length,holds:specs.holds,corruptBodyCases:9,currentSuccessor:phase,actualAssets:current?current.urls():assets.urls(),status:'PASS'};
}
module.exports={verify};
if(require.main===module)verify().then(r=>console.log(JSON.stringify(r))).catch(e=>{console.error(e.stack);process.exitCode=1;});
