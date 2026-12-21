import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bindLh20Teaching, decodeLh20, isLh20Teaching, lh20Transport, loadLh20 } from '../src/lib/lh20-edition.js';
import { persistSnapshot, snapshotFor } from '../src/lib/lh-publication-reader.js';
import '../public/my-sefer-storage.js';

const { routes, additionalTeaching } = loadLh20();
const teaching = [...Object.values(routes), ...Object.values(additionalTeaching)];
let notes = 0;
for (const chapter of teaching) {
  const transport = lh20Transport(chapter);
  const snapshot = snapshotFor(transport, null, chapter.url);
  assert.deepEqual(snapshot.qualifiedFullBody.records, chapter.segments);
  for (const [i, row] of chapter.segments.entries()) {
    assert.deepEqual(snapshot.qualifiedFullBody.qualificationOccurrences[i].orderedFootnoteIds,
      row.sourceFootnotes.map(note => note.id));
    const body = snapshot.savedText.split('\n\n────────\n\n')[i];
    for (const [lang, text] of [['he', row.he_nikud], ['en', row.en]]) {
      assert(body.includes((row.sourceCoordinates[lang].markerLiteral ?? '') + text), row.sourceOwner);
    }
    for (const note of row.sourceFootnotes) {
      assert(body.includes(`${note.text}\n${note.href}`), note.id);
      notes++;
    }
  }
  const cache = new Map([['mySefer', JSON.stringify({name:'V20 isolated test',passages:[],createdAt:1,updatedAt:1})]]);
  const storage = {getItem:key => cache.get(key) ?? null, setItem:(key,value) => cache.set(key,value)};
  const api = globalThis.AjewSeferStorage;
  assert(await persistSnapshot(storage, api, snapshot, 'http://127.0.0.1'));
  const saved = (await api.loadAndMigrate(storage, 'http://127.0.0.1')).passages[0];
  assert.equal(saved.savedText, snapshot.savedText);
  assert.deepEqual(saved.qualifiedFullBody, snapshot.qualifiedFullBody);
}
assert.equal(notes,121);
const chapter = routes['19'];
const row = chapter.segments.find(row => row.sourceFootnotes.length);
for (const mutate of [
  note => note.href = '/wrong#'+note.id,
  note => note.callHref = chapter.url+`#lh20-en-YD1H021_0-call-${note.number}`,
  note => note.callOffsetUtf8 += 1,
]) {
  const altered = structuredClone(row);
  mutate(altered.sourceFootnotes[0]);
  assert.throws(() => snapshotFor({...lh20Transport(chapter),segments:[altered]}, null, chapter.url), /footnote membership/);
}
const raw = readFileSync('public/reader/likutay-halachos/part-4/halacha-19.json');
assert.equal(bindLh20Teaching('4','19',chapter.url+'/',raw,JSON.parse(raw)),chapter);
assert.throws(() => bindLh20Teaching('4','19',routes['20'].url,raw,JSON.parse(raw)), /preimage/);
assert.throws(() => bindLh20Teaching('4','19',chapter.url,Buffer.concat([raw,Buffer.from(' ')]),JSON.parse(raw)), /preimage/);
assert.throws(() => decodeLh20(Buffer.from('{}')), /pin mismatch/);
assert.equal(isLh20Teaching('4','019'),false);
console.log(`${teaching.length} Volume 20 My Sefer storage round trips, ${notes} serialized notes, and seven rejection controls passed`);
