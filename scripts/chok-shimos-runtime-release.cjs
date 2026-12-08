'use strict';
// QA only: an exact read-only projection and logical versioned asset registry.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const sha = (b, alg='sha256', enc='hex') => createHash(alg).update(b).digest(enc);
const configBytes = readFileSync(join(__dirname,'chok-shimos-runtime-release.json'));
assert.equal(sha(configBytes), '2ce0f10e80322c1d70fdbb3485164d34a9547a277c5e4f93e5c361c004935ae8','SHIMOS_RELEASE_AUTHORITY_PIN');
const config = JSON.parse(configBytes);
const main='public/chok.js', page='src/pages/reader/chok.astro', data='public/reader/chok/shimos-zohar-originals-v1.json';
assert.equal(config.schema,'chok-shimos-runtime-release-v1');
assert.deepEqual(Object.keys(config.paths),[main,page,data]);
const fits = (body,pin) => !!pin && Buffer.isBuffer(body) && body.length===pin.bytes && sha(body)===pin.sha256;
function splice(body,from,to){
  const first=body.indexOf(from);
  assert(first>=0 && body.indexOf(from,first+from.length)<0,'SHIMOS_ZOHAR_LITERAL_MEMBERSHIP');
  return Buffer.concat([body.subarray(0,first),to,body.subarray(first+from.length)]);
}
function requireCombined(relative,body){
  const row=Object.hasOwn(config.paths,relative) && config.paths[relative];
  assert(row && fits(body,row.after),'SHIMOS_ZOHAR_REQUIRED_CURRENT:'+relative);
  if(relative===data)return null;
  let projected=body;
  for(const op of row.outerInverse)projected=splice(projected,Buffer.from(op.after),Buffer.from(op.before));
  assert(fits(projected,row.talmud),'SHIMOS_ZOHAR_TALMUD_PREIMAGE:'+relative);
  let forward=projected;
  for(const op of row.outerInverse.slice().reverse())forward=splice(forward,Buffer.from(op.before),Buffer.from(op.after));
  assert.deepEqual(forward,body,'SHIMOS_ZOHAR_FORWARD:'+relative);
  return projected;
}
function restoreZohar(relative,body){
  const row=Object.hasOwn(config.paths,relative) && config.paths[relative];
  return row && fits(body,row.after) ? requireCombined(relative,body) : body;
}
function restoreOuter(relative,body){
  const before=require('./chok-next-runtime-cohorts.cjs').toHistorical(relative,body);
  return require('./chok-shimos-talmud-inverse.cjs').restore(relative,restoreZohar(relative,before));
}
function registerAssets(read){
  const next=require('./chok-next-runtime-cohorts.cjs');
  const phase=next.identify(read);
  if(phase)return next.verify(phase,read,module.exports);
  return registerHistoricalAssets(read);
}
function registerHistoricalAssets(read){
  const registry=new Map();
  for(const logical of config.assets){
    const bytes=read(logical.path);
    assert(fits(bytes,logical),'SHIMOS_VERSIONED_ASSET_BODY:'+logical.url);
    const digest=sha(bytes);
    assert.equal(logical.url,'/'+logical.path.slice('public/'.length)+'?v='+digest);
    assert(!registry.has(logical.url),'SHIMOS_VERSIONED_ASSET_COLLISION');
    if(logical.integrity!==null)assert.equal(logical.integrity,'sha384-'+sha(bytes,'sha384','base64'));
    registry.set(logical.url,Object.freeze({...logical,bytes:undefined,body:()=>Buffer.from(bytes)}));
  }
  const markup=read(page);requireCombined(page,markup);
  const current=config.assets[0];
  const tags=[...markup.toString('utf8').matchAll(/<script\b[^>]*\bsrc="\/chok\.js(?:\?[^" ]*)?"[^>]*>/g)];
  assert.equal(tags.length,1,'SHIMOS_VERSIONED_UNIQUE_MAIN');
  assert.equal(tags[0][0],`<script is:inline src="${current.url}" integrity="${current.integrity}" crossorigin="anonymous" defer>`);
  assert(registry.get(current.url).body().includes(Buffer.from(`'${config.assets[1].url.split('?v=')[0]}?v=' + SHIMOS_ZOHAR_SHA256`)));
  assert(registry.get(current.url).body().includes(Buffer.from(`var SHIMOS_ZOHAR_SHA256 = '${config.assets[1].sha256}';`)));
  return Object.freeze({lookup:url=>registry.get(url),urls:()=>[...registry.keys()]});
}
module.exports={requireCombined,restoreZohar,restoreOuter,registerAssets};
