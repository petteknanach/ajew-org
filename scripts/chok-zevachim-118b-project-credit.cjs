// Bind the extra exact source credit without changing inherited notice checks.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {documentFor}=require('./qualified-earlier-parsha-test-dom.cjs');
const id='shimos-zevachim-118b',aid='ck-shimos-zevachim-credit';
const hash=s=>createHash('sha256').update(s).digest('hex');
const phases=new Set(['zevachim118bAfterLinks','shimosAll64ReviewedAidsAfterZevachim','shimosLivornoSourceOnlyAfter64','shimosLivornoBoundAidsAfterSourceOnly','authoredMishnaGemaraPilotAfterLivorno','shimosWeekGuides1228','shimosCommentaryLinks1230','chokOptionalDay1230']);
const N=require('./chok-next-runtime-cohorts.cjs');
const hrefs=['https://archive.org/details/talmud-bavli-shas-vilna_images','https://creativecommons.org/publicdomain/mark/1.0/'];
function bind(main,template) {
 const p=N.identify(n=>Buffer.from(n==='public/chok.js'?main:template));
 const all=[...template.matchAll(/<article id="ck-shimos-zevachim-credit"[\s\S]*?<\/article>/g)];
 if(!phases.has(p)){assert.equal(all.length,0);return null;}
 assert.equal(all.length,1);const source=all[0][0];assert.equal(hash(source),'9540060ebcdcc2a3eaad2fa762f47952f67732a2976fd7d282e3fc722159dc27');
 const expected=documentFor('<main>'+source+'</main>').getElementById(aid);
 function check(d){
  const entries=d.querySelectorAll(`[data-project-credit="${id}"]`),z=d.getElementById(aid),previous=d.getElementById('ck-shimos-zohar-credit'),parent=d.getElementById('ck-sources-and-credits');
  assert.equal(entries.length,1);assert.equal(entries[0],z);assert.equal(z.parentNode,parent);assert.equal(previous.parentNode,parent);assert.equal(parent.children[parent.children.indexOf(previous)+1],z);
  assert.equal(z.getAttribute('class'),expected.getAttribute('class'));assert.equal(z.innerHTML,expected.innerHTML);
  assert.deepEqual(z.querySelectorAll('a').map(a=>a.getAttribute('href')),hrefs);return z;
 }
 function controls(d){
  const n=check(d),[scan,license]=n.querySelectorAll('a');
  for(const [el,k,bad] of [[n,'data-project-credit','wrong-owner'],[scan,'href','https://archive.org/'],[license,'href','https://creativecommons.org/licenses/by-sa/4.0/']]){
   const old=el.getAttribute(k);el.setAttribute(k,bad);assert.throws(()=>check(d));el.setAttribute(k,old);check(d);
  }
  const extra=n.cloneNode(true);n.parentNode.appendChild(extra);assert.throws(()=>check(d));extra.remove();check(d);
  return {exactSourceAndPDMark:true,ownershipAndDuplicateRejections:true};
 }
 return {id,check,controls};
}
module.exports={bind};
