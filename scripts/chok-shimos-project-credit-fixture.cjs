'use strict';
// This checks the emitted domain, not just presence of the additional ID.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {createHash}=require('node:crypto');
const {documentFor}=require('./qualified-earlier-parsha-test-dom.cjs');
const id='shimos-zohar-originals', articleId='ck-shimos-zohar-credit';
const path='public/reader/chok/shimos-zohar-originals-v1.json';
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;').replace(/>/g,'&gt;');
const sha=b=>createHash('sha256').update(b).digest('hex');
const wiki='https://he.wikisource.org/w/index.php?';
const params=(title,k,v)=>wiki+new URLSearchParams({title,[k]:v});
const history=t=>params(t,'action','history');
const sections=['טו','יא','יד','יז','יח'].map(t=>'זוהר חלק '+t);
const expectedArticleSHA='c284c2fe3d92e35a5a1d82adb030d4253555cfec45d03ef12134ef3d997071c7';
const expectedOwners=[['שמות|יום שלישי',[476833,476834]],['משפטים|יום רביעי',[477040,477041]],['תרומה|יום רביעי',[477057,477058]],['פקודי|יום ראשון',[477279]],['תצוה|יום רביעי',[477191]],['כי תשא|יום חמישי',[477215,477216]],['פקודי|יום שלישי',[477358]]];
const anchor=(href,text,language='')=>`<a href="${esc(href)}"${language?' lang="'+language+'"':''}>${esc(text)}</a>`;
function bind(template){
 const re=new RegExp(`<article id="${articleId}"[\\s\\S]*?<\\/article>`,'g');
 const found=[...template.matchAll(re)];assert.equal(found.length,1);
 assert.equal(sha(found[0][0]),expectedArticleSHA,'exact authored Astro article/expressions');
 assert(template.includes("import shimosZohar from '../../../public/reader/chok/shimos-zohar-originals-v1.json';"));
 const raw=fs.readFileSync(path), t=Buffer.from(template);
 const {requireCombined}=require('./chok-shimos-runtime-release.cjs');
 requireCombined(path,raw);requireCombined('src/pages/reader/chok.astro',require('./chok-next-runtime-cohorts.cjs').toHistorical('src/pages/reader/chok.astro',t));
 const data=JSON.parse(raw),c=data.credits;
 assert.equal(c.work,'זוהר · Zohar');assert.equal(c.provider,'Hebrew Wikisource contributors');
 assert.equal(c.license,'CC BY-SA 4.0');assert.equal(c.licenseURL,'https://creativecommons.org/licenses/by-sa/4.0/');
 assert.deepEqual(Object.entries(c.owners).map(([k,p])=>[k,p.map(v=>v.revision)]),expectedOwners);
 assert.deepEqual(new Set(Object.keys(c.owners)),new Set(Object.keys(data.days)));
 const owners=Object.entries(c.owners).map(([key,pages])=>{
   assert.equal(data.days[key].key,key);assert.equal(data.days[key].fieldRole,'original-source');
   for(const p of pages){assert.equal(p.url,params(p.title,'oldid',p.revision));assert.equal(p.history,history(p.title));assert(sections.includes(p.transcludedFrom));}
   return `<li data-shimos-credit-owner="${esc(key)}"><bdi lang="he">${esc(key.replace('|',' · '))}</bdi>: ${pages.map(p=>`${anchor(p.url,p.title,'he')} (${anchor(p.history,'history')})`).join('; ')}</li>`;
 }).join('');
 assert.deepEqual(new Set(Object.values(c.owners).flat().map(p=>p.transcludedFrom)),new Set(sections));
 const html=`<article id="${articleId}" class="ck-project-credit" data-project-credit="${id}"><p><strong lang="he">מקור קריאות הזוהר</strong> · ${esc(c.work)} — ${esc(c.provider)} · ${anchor(c.licenseURL,c.license)}</p><p lang="he" dir="rtl">${esc(c.changes.he)}</p><p lang="en">${esc(c.changes.en)}</p><ul>${owners}</ul><p>Contributors to the transcluded text · תורמי דפי המקור: ${sections.map(t=>anchor(history(t),t,'he')).join('; ')}</p></article>`;
 const expected=documentFor('<main>'+html+'</main>').getElementById(articleId);
 const render=markup=>{assert.equal(markup.split(found[0][0]).length,2);return markup.replace(found[0][0],()=>html);};
 function check(d){
   const all=d.querySelectorAll(`[data-project-credit="${id}"]`),own=d.getElementById(articleId),bank=d.getElementById('ck-project-credit-bank'),section=d.getElementById('ck-sources-and-credits');
   assert.equal(all.length,1);assert.equal(all[0],own);assert.equal(own.parentNode,section);assert.equal(bank.parentNode,section);
   assert.equal(section.children[section.children.indexOf(bank)+1],own,'immediately after the complete inherited bank');
   assert.equal(own.getAttribute('class'),expected.getAttribute('class'));assert.equal(own.innerHTML,expected.innerHTML,'entire certified source, license, applicability, changes and contributor links');
   return own;
 }
 function controls(d){
   const n=check(d),bad=(el,k,v)=>{const old=el.getAttribute(k);el.setAttribute(k,v);assert.throws(()=>check(d));el.setAttribute(k,old);check(d);};
   bad(n,'data-project-credit','foreign-credit');
   const a=n.querySelectorAll('a'),o=n.querySelectorAll('[data-shimos-credit-owner]');
   assert.equal(o.length,expectedOwners.length);assert.equal(a.length,1+2*expectedOwners.flatMap(p=>p[1]).length+sections.length);
   bad(a[0],'href','https://creativecommons.org/licenses/by/4.0/');
   bad(o[0],'data-shimos-credit-owner',o[1].getAttribute('data-shimos-credit-owner'));
   bad(a[1],'href',a[3].getAttribute('href'));bad(a[a.length-1],'href',a[2].getAttribute('href'));
   const extra=n.cloneNode(true);n.parentNode.appendChild(extra);assert.throws(()=>check(d));extra.remove();check(d);
   return {changedLicenseRejected:true,wrongOwnerRejected:true,changedRevisionLinkRejected:true,changedHistoryRejected:true,duplicateRejected:true,exactFreshRestoration:true};
 }
 return {id,render,check,controls};
}
module.exports={bind};
