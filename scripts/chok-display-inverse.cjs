'use strict';
// Admit only the complete reviewed Chok display delta before historical guards.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function restoreSearchAuditQA(relative,bytes){
 if(relative!=='scripts/chok-optional-commentary.test.cjs'||!Buffer.isBuffer(bytes))return bytes;
 const raw=fs.readFileSync(path.join(__dirname,'chok-search-audit-qa-inverse.json'));
 assert.equal(sha(raw),'7998416336e59164bc278389b6650a47ba80c8270bbd5a6b8dd4d7db1ba2d7c2','CHOK_SEARCH_AUDIT_QA_PIN');
 const bank=JSON.parse(raw);
 assert.equal(bank.path,relative);
 if(sha(bytes)!==bank.afterSHA256)return bytes;
 let restored=bytes, limit=bytes.length;
 for(const {offset,after,before} of bank.edits.slice().reverse()){
  const current=Buffer.from(after,'utf8');
  assert(Number.isSafeInteger(offset)&&offset>=0&&offset+current.length<=limit,'CHOK_SEARCH_AUDIT_QA_OFFSET');
  assert(restored.subarray(offset,offset+current.length).equals(current),'CHOK_SEARCH_AUDIT_QA_DELTA');
  restored=Buffer.concat([restored.subarray(0,offset),Buffer.from(before,'utf8'),restored.subarray(offset+current.length)]);
  limit=offset;
 }
 assert.equal(sha(restored),bank.beforeSHA256,'CHOK_SEARCH_AUDIT_QA_WHOLE_INVERSE');
 return restored;
}
// Separate exact QA-caller inverse; public bytes use the reviewed runtime inverse.
function restoreShimos(relative,bytes){
 if(relative==="scripts/chok-genesis-english.test.cjs"&&Buffer.isBuffer(bytes)&&bytes.length===116226&&sha(bytes)==="093756ca96da3f3a0bd527b16844205dc87e12f2d78a79a8e1c44c93923f969a"){
  let end=bytes.length;for(const [offset,a,b] of [[86871,"  const currentOrder=declaredOrder.map(current37URL).map(u=>Object.keys(currentStatic).find(x=>x.split('?')[0]===u.split('?')[0])||u);\n const mainAt=currentOrder.findIndex(u=>u.startsWith('/chok.js?'));assert.equal(mainAt,currentOrder.length-1);currentOrder.splice(mainAt,0,Object.keys(currentStatic).find(u=>u.startsWith('/chok-display.js?')));\n assert.deepEqual(declarations.map(x=>x.src),currentOrder,'actual complete Astro defer graph and declared order');\n","  assert.deepEqual(declarations.map(x=>x.src),declaredOrder.map(current37URL),'actual complete Astro defer graph and declared order');\n"],[82563,"  if(Object.hasOwn(currentStatic,u)){const raw=readCurrent(spec[0]);assert.equal(raw.length,spec[2],u);assert.equal(reuseSha(raw),spec[1],u);return raw;}\n",""],[80792," const currentStatic={\"/medooyuk.js?v=cdc70013d00d42debf4c3b6cf82819696942fb41f67fc85237ac584ae9545127\":[\"public/medooyuk.js\",\"cdc70013d00d42debf4c3b6cf82819696942fb41f67fc85237ac584ae9545127\",8399,null],\"/chok-source-reader.js?v=mishnas-moharan-shimos-r1\":[\"public/chok-source-reader.js\",\"4a6b22bfd4adb11fce80a6a805a3af439f33e565a6dd44e5fe6330cdfd753f6f\",34317,null],\"/chok-display.js?v=ed78115a5b04057234015a3ac95abf921dd2866c70200a5eb18760c2fb6af6b9\":[\"public/chok-display.js\",\"ed78115a5b04057234015a3ac95abf921dd2866c70200a5eb18760c2fb6af6b9\",4285,\"sha384-YInilN+YpICUnVaUrJoQ3ZOBzTn56A6ED8PnkO+qgKHqC+ew61cczUK9Z8Zr+e9J\"]};\n for(const [u,[path,digest,size,sri]] of Object.entries(currentStatic)){assert(!Object.hasOwn(resources,u));resources[u]=[path,digest,size];scriptIntegrity[u]=sri;}\n",""]]){const raw=Buffer.from(a);assert(offset>=0&&offset+raw.length<=end&&bytes.subarray(offset,offset+raw.length).equals(raw),'SHIMOS_DEFER_QA_SPAN');bytes=Buffer.concat([bytes.subarray(0,offset),Buffer.from(b),bytes.subarray(offset+raw.length)]);end=offset;}assert.equal(sha(bytes),"87359ac3dca360a5080fe224cbd694e9f9b2709567db4ef6bebede63d4e25cd2",'SHIMOS_DEFER_QA_PREIMAGE');
 }
 if(relative==='public/chok.js'||relative==='src/pages/reader/chok.astro')return require('./chok-shimos-runtime-release.cjs').restoreOuter(relative,bytes);
 if(relative!=="scripts/chok-genesis-english.test.cjs"||!Buffer.isBuffer(bytes)||bytes.length!==114952||sha(bytes)!=="87359ac3dca360a5080fe224cbd694e9f9b2709567db4ef6bebede63d4e25cd2")return bytes;
 let limit=bytes.length;
 for(const [offset,after,before] of [[81485, "  const current=currentAssets.lookup(u);if(current){const raw=current.body();assert.equal(raw.length,spec[2]);assert.equal(crypto.createHash('sha256').update(raw).digest('hex'),spec[1],u);assert.deepEqual(Buffer.from(raw.toString('utf8')),raw,'lossless UTF-8 donor: '+u);return raw;}\n", ""], [80792, " for(const u of currentAssets.urls()){const a=currentAssets.lookup(u);assert(!Object.hasOwn(resources,u),'SHIMOS_DISTINCT_CURRENT_ASSET');resources[u]=[a.path,a.sha256,a.body().length];if(a.integrity)scriptIntegrity[u]=a.integrity;}\n", ""], [75230, " const current37URL=u=>{const v=priorCurrent37URL(u),pathname=v.split('?')[0],now=currentAssets.urls().find(x=>x.split('?')[0]===pathname);if(now)return now;const a=[freshCommentaryAsset,optionalCommentaryAsset,saOptionalAsset,...finalJointAssets].find(x=>('/'+x.path.replace(/^public\\//,''))===pathname);return a?a.url:v;};\n", " const current37URL=u=>{const v=priorCurrent37URL(u),pathname=v.split('?')[0],a=[freshCommentaryAsset,optionalCommentaryAsset,saOptionalAsset,...finalJointAssets].find(x=>('/'+x.path.replace(/^public\\//,''))===pathname);return a?a.url:v;};\n"], [41689, " const {until}=require('./qualified-earlier-parsha-test-dom.cjs');\n const readCurrent=p=>fs.readFileSync(path.join(root,p));\n const currentAssets=require('./chok-shimos-runtime-release.cjs').registerAssets(readCurrent);\n const template=readCurrent('src/pages/reader/chok.astro').toString('utf8'),markup=template.slice(template.indexOf('  <div class=\"ck-wrap\"'),template.indexOf('</Layout>'));\n", " const {until}=require('./qualified-earlier-parsha-test-dom.cjs'),template=read('src/pages/reader/chok.astro'),markup=template.slice(template.indexOf('  <div class=\"ck-wrap\"'),template.indexOf('</Layout>'));\n"]]){const part=Buffer.from(after);assert(offset>=0&&offset+part.length<=limit&&bytes.subarray(offset,offset+part.length).equals(part),'SHIMOS_QA_INVERSE_SPAN');bytes=Buffer.concat([bytes.subarray(0,offset),Buffer.from(before),bytes.subarray(offset+part.length)]);limit=offset;}
 assert.equal(bytes.length,114165);assert.equal(sha(bytes),"75a233ac6e7d2c7374d701d3d0d93f53cf4ac497b611ca595d0118760fa43356",'SHIMOS_QA_WHOLE_INVERSE');return bytes;
}
function restore(relative,bytes){
 bytes=restoreShimos(relative,bytes);
 bytes=restoreSearchAuditQA(relative,bytes);
 bytes=require('./genesis-30-20-segoal-inverse.cjs').restore(relative,bytes);
 if(bytes===null)return bytes;
 const raw=fs.readFileSync(path.join(__dirname,'chok-display-admission.json'));
 assert.equal(sha(raw),'1a639cad49f8f61cbd4291e34a1e8041ab8caa37bd14d232b3b14a6ecb0a55ab','CHOK_DISPLAY_ADMISSION_PIN');
 const row=JSON.parse(raw).paths[relative];
 if(!row||sha(bytes)!==row.afterSHA256)return bytes;
 assert.equal(bytes.length,row.afterBytes);let s=bytes.toString('utf8');
 for(const op of row.inverse){assert.equal(s.split(op.after).length,2,'CHOK_DISPLAY_EXACT_DELTA:'+relative);s=s.replace(op.after,op.before);}
 const before=Buffer.from(s);assert.equal(before.length,row.beforeBytes);assert.equal(sha(before),row.beforeSHA256,'CHOK_DISPLAY_WHOLE_INVERSE:'+relative);return before;
}
module.exports={restore};
