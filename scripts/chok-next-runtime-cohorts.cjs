'use strict';
// Private exact-cohort QA adapter and self-test. No product loader is changed.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const H=(b,alg='sha256',enc='hex')=>createHash(alg).update(b).digest(enc);
const read=n=>fs.readFileSync(path.join(__dirname,n));
const cf=read('chok-next-runtime-cohorts.json');
assert.equal(H(cf),'303676a1ad7d90fd1023dac480b4e986e68a9703d45dd604baa913589dc96d5d');
const c=JSON.parse(cf);
assert.equal(c.schema,'chok-private-successor-cohort-v1');
const histPins=require('./chok-shimos-runtime-release.json');
const main='public/chok.js',template='src/pages/reader/chok.astro';
const names=[main,template];
const pins=(b,p)=>Buffer.isBuffer(b)&&b.length===p.bytes&&H(b)===p.sha256;
function apply(data,ops,reverse) {
  for(const op of ops.slice().reverse()) {
    const at=reverse?op.atAfter:op.atBefore;
    const from=Buffer.from(reverse?op.after:op.before);
    const to=Buffer.from(reverse?op.before:op.after);
    assert.deepEqual(data.subarray(at,at+from.length),from,'SUCCESSOR_LITERAL_PREIMAGE');
    data=Buffer.concat([data.subarray(0,at),to,data.subarray(at+from.length)]);
  }
  return data;
}
function verify(phase,readRaw,Q) {
  assert(Object.hasOwn(c.steps,phase),'UNSUPPORTED_SUCCESSOR_COHORT');
  const live=Object.fromEntries(names.map(n=>[n,readRaw(n)]));
  const data=readRaw(c.originalAsset.path), legacy=readRaw(c.unchangedOldBonus.path), bonus=readRaw(c.extendedBonus.path);
  assert(pins(data,c.originalAsset),'SUCCESSOR_ORIGINAL_ASSET');
  assert(pins(legacy,c.unchangedOldBonus),'SUCCESSOR_LEGACY_BONUS');
  assert(pins(bonus,c.extendedBonus),'SUCCESSOR_NEW_BONUS');
  for(const n of names) assert(pins(live[n],c.phases[phase][n]),'SUCCESSOR_CURRENT_COHORT:'+n);
  let state=phase, operands={...live};
  const chain=[];
  while(state!=='historical') {
    const {parent,paths}=c.steps[state];
    for(const n of names) {
      const before=apply(operands[n],paths[n],true);
      assert(pins(before,c.phases[parent][n]),'SUCCESSOR_PARENT_COHORT:'+n);
      assert.deepEqual(apply(before,paths[n],false),operands[n]);
      operands[n]=before;
    }
    chain.push(parent);
    state=parent;
  }
  const historicalRead=n=>Object.hasOwn(operands,n)?Buffer.from(operands[n]):n===c.originalAsset.path?Buffer.from(data):n===c.unchangedOldBonus.path?Buffer.from(legacy):readRaw(n);
  for(const n of [...names,c.originalAsset.path]) Q.requireCombined(n,historicalRead(n));
  const oldRegistry=Q.registerAssets(historicalRead);
  assert.deepEqual(oldRegistry.urls(),histPins.assets.map(a=>a.url));
  const ast=live[template].toString(), predecessor=operands[template].toString();
  const mainURL='/chok.js?v='+H(live[main]);
  const sri='sha384-'+H(live[main],'sha384','base64');
  const tag=`<script is:inline src="${mainURL}" integrity="${sri}" crossorigin="anonymous" defer>`;
  const mainTag=s=>[...s.matchAll(/<script\b[^>]*\bsrc="\/chok\.js(?:\?[^" ]*)?"[^>]*>/g)].map(x=>x[0]);
  assert.deepEqual(mainTag(ast),[tag]);
  const defers=s=>[...s.matchAll(/<script\b[^>]*\bsrc="([^" ]+)"[^>]*\bdefer>/g)].map(x=>x[1]);
  assert.deepEqual(defers(ast).map(u=>u===mainURL?histPins.assets[0].url:u),defers(predecessor));
  const origURL=histPins.assets[1].url;
  assert(live[main].includes(Buffer.from(`'${origURL.split('?v=')[0]}?v=' + SHIMOS_ZOHAR_SHA256`)));
  assert(live[main].includes(Buffer.from(`var SHIMOS_ZOHAR_SHA256 = '${H(data)}';`)));
  assert(live[main].includes(Buffer.from(`fetchJSON('${c.extendedBonus.url}')`)));
  const item=(p,b,i)=>Object.freeze({path:p,sha256:H(b),integrity:i,body:()=>Buffer.from(b)});
  const registry=new Map([[mainURL,item(main,live[main],sri)],[origURL,item(c.originalAsset.path,data,null)],[c.extendedBonus.url,item(c.extendedBonus.path,bonus,null)]]);
  assert.equal(registry.size,3);
  return Object.freeze({chain,historicalRead,urls:()=>[...registry.keys()],lookup:url=>registry.get(url)});
}
function identify(readRaw) {
 const b=Object.fromEntries(names.map(n=>[n,readRaw(n)]));
 const hits=Object.entries(c.phases).flatMap(([id,map])=>names.filter(n=>pins(b[n],map[n])).map(n=>[id,n]));
 if(!hits.some(([id])=>id!=='historical'))return null;
 assert.equal(hits.length,2,'SUCCESSOR_MIXED_MAIN_AND_TEMPLATE');
 assert.equal(hits[0][0],hits[1][0],'SUCCESSOR_MIXED_MAIN_AND_TEMPLATE');
 return hits[0][0]==='historical'?null:hits[0][0];
}
function toHistorical(relative,body) {
 if(!names.includes(relative))return body;
 const phase=Object.keys(c.steps).find(k=>pins(body,c.phases[k][relative]));
 let state=phase;
 while(state&&state!=='historical') {
  const {parent,paths}=c.steps[state]; const before=apply(body,paths[relative],true);
  assert(pins(before,c.phases[parent][relative]),'SUCCESSOR_PARENT_COHORT:'+relative);
  assert.deepEqual(apply(before,paths[relative],false),body);
  body=before;state=parent;
 }
 return body;
}
module.exports={identify,verify,toHistorical};
