import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const load=name=>readFileSync(new URL(`../src/data/chanuka-${name}.json`,import.meta.url));
test('all six independently reviewed bilingual bodies retain their ordered paragraphs and notes',()=>{
 const data=load('halachos');assert.equal(createHash('sha256').update(data).digest('hex'),'7a8097b92ce96cd4c8ceb5a3d3955241725b0618170c04619302b58aff6f0318');const c=JSON.parse(data);
 assert.deepEqual(c.map(x=>[x.number,x.rows.length,x.notes.length]),[[1,13,7],[2,36,50],[3,44,55],[4,28,11],[5,16,12],[6,25,60]]);
 for(const x of c){const calls=[];for(const r of x.rows){assert.match(r.he,/[א-ת]/u);assert.ok(r.en.some(v=>typeof v==='string'&&v.trim()));for(const v of r.en)if(typeof v!=='string')calls.push(v.note);}assert.deepEqual(calls,x.notes.map((_,i)=>i+1));assert.ok(x.notes.every(n=>n.length&&n.every(p=>p.trim())));}
});
test('topical guide and concordance have unique routes and do not send students to the six displaced translations',()=>{
 for(const name of ['library','mentions']){const groups=JSON.parse(load(name));const links=groups.flatMap(g=>g.links);assert.equal(new Set(links.map(l=>l.url)).size,links.length);for(const l of links){assert.ok(l.label.trim());assert.ok(l.url.startsWith('/reader/')||l.url.startsWith('https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/'));assert.doesNotMatch(l.url,/\/likutay-halachos\/3\/(68|69|70|71|72|73)(?:\/|$)/);}}});
