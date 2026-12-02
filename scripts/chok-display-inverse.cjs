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
function restore(relative,bytes){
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
