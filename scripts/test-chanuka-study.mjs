import { test } from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {sichosCommentaryEntry} from '../src/lib/sichos-commentary.mjs';
const load=name=>readFileSync(new URL(`../src/data/chanuka-${name}.json`,import.meta.url));
test('all six independently reviewed bilingual bodies retain their ordered paragraphs and notes',()=>{
 const data=load('halachos');assert.equal(createHash('sha256').update(data).digest('hex'),'7a8097b92ce96cd4c8ceb5a3d3955241725b0618170c04619302b58aff6f0318');const c=JSON.parse(data);
 assert.deepEqual(c.map(x=>[x.number,x.rows.length,x.notes.length]),[[1,13,7],[2,36,50],[3,44,55],[4,28,11],[5,16,12],[6,25,60]]);
 for(const x of c){const calls=[];for(const r of x.rows){assert.match(r.he,/[א-ת]/u);assert.ok(r.en.some(v=>typeof v==='string'&&v.trim()));for(const v of r.en)if(typeof v!=='string')calls.push(v.note);}assert.deepEqual(calls,x.notes.map((_,i)=>i+1));assert.ok(x.notes.every(n=>n.length&&n.every(p=>p.trim())));}
});
test('topical guide and concordance have unique routes and do not send students to the six displaced translations',()=>{
 for(const name of ['library','mentions']){const groups=JSON.parse(load(name));const links=groups.flatMap(g=>g.links);assert.equal(new Set(links.map(l=>l.url)).size,links.length);for(const l of links){assert.ok(l.label.trim());assert.ok(l.url.startsWith('/reader/')||l.url.startsWith('https://pub-81b61511a43c43218e37bc24c20a7a22.r2.dev/'));assert.doesNotMatch(l.url,/\/likutay-halachos\/3\/(68|69|70|71|72|73)(?:\/|$)/);}}});
test('Ebay HaNachal selections point to the printed letters and exact Chanuka paragraphs', () => {
 const rows = JSON.parse(load('ebay-hanachal'));
 const expected = [[1, 31, 5, 'ל.', 'זה שאנו מדליקין נר חנכה'], [1, 60, 4, 'נט.', 'על-ידי אור הקדוש הנפלא והנורא של נר חנכה'], [2, 9, 7, 'ח.', 'ימי חנכה הם ימי הודאה']];
 assert.deepEqual(rows.map(r => [r.part, r.letter, r.segment]), expected.map(r => r.slice(0, 3)));
 for (const [idx, [part, letter, segment, heading, opening]] of expected.entries()) {
  const folder = `../public/reader/ebay-hanachal/part-${part}/`;
  const source = JSON.parse(readFileSync(new URL(`${folder}letter-${letter}.json`, import.meta.url)));
  const catalog = JSON.parse(readFileSync(new URL(`${folder}index.json`, import.meta.url)));
  assert.equal(source.hebrewTitle, heading);
  assert.equal(catalog.torahs.find(x => x.number === letter).hebrewTitle, heading);
  const he = source.segments.find(x => x.index === segment).he;
  assert.ok(he.replace(/[\u0591-\u05c7]/gu, '').startsWith(opening));
  assert.match(rows[idx].english, /Chanuka/);
 }
});
test('Chanuka playlist preserves eight verified video IDs in playlist order, omitting the inverted upload', () => {
 const videos = JSON.parse(load('videos'));
 assert.deepEqual(videos.map(x => x.id), ['updryezTSNw','x6004Sw26uY','d9G-9EPXkm8','gue1Wb3tTGs','3IXD22wWdJk','7kyLiTFAhhs','Zq8VF7MMrAc','wvERGrnzxeY']);
 assert.equal(videos.filter(x => x.source === 'sichos-haran-40').length, 1);
 assert.equal(videos.find(x => x.source === 'sichos-haran-40').id, 'x6004Sw26uY');
 assert.ok(videos.every(x => x.title && !/INVERTED/.test(x.title)));
});
test('Sichos commentary is bound to the opened siman, not to the combined commentary', () => {
 const select = number => sichosCommentaryEntry(number);
 assert.equal(select(1).related_commentaries[0].segmentLimit, 11);
 const forty = select(40);
 assert.equal(forty.subjectLabel, 'Siman 40');
 assert.equal(forty.related_commentaries[0].dataUrl, '/reader/likutay-nanach/volume-4/sichos-40.json');
 assert.equal(forty.related_commentaries[0].segmentLimit, 2);
 assert.equal(forty.related_commentaries[0].hideFullLink, true);
 assert.deepEqual([select(39), select(41), select('40'), select(0)], [null, null, null, null]);
 const debt = select(122).related_commentaries[0];
 assert.equal(debt.sectionTitle, 'מתי יש ללוות');
 assert.equal(debt.segmentLimit, 6);
 // The first independent foreign heading in the old file is another siman, not commentary on 172.
 assert.equal(select(172).related_commentaries[0].segmentLimit, 2);
});
test('Siman 40 retains the complete Hebrew and 29 stable Hebrew–English pair IDs', () => {
 const data = JSON.parse(readFileSync(new URL('../public/reader/sichos-haran/sicha-40.json', import.meta.url)));
 const source = data.segments.map(({index, he, he_nikud}) => ({index, he, he_nikud}));
 assert.deepEqual(source.map(x => x.index), Array.from({length: 29}, (_, i) => i + 1));
 assert.equal(createHash('sha256').update(JSON.stringify(source)).digest('hex'), 'd7be6c641c784e271b9a1ed3d0b5ec452539a42ec8e281b69491d72311556e65');
 for (const s of data.segments) assert.ok(s.en.trim());
 assert.match(data.segments[14].en, /Chanuka is in the aspect of the Holy Temple/);
 assert.match(data.segments[15].en, /Tabernacle and in the Holy Temple/);
 assert.match(data.segments[23].en, /prime matter.*separate being.*sphere.*lowly being/);
 assert.match(data.segments[28].en, /sustains them all, and will renew His world\.$/);
});
