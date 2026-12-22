import fs from 'node:fs';
import assert from 'node:assert/strict';
import { bindLh10Teaching, lh10Transport, loadLh10, lh10PlainEdition } from '../src/lib/lh10-edition.js';
import { editionAwareSnapshot } from '../src/lib/lh-publication-snapshot.js';
import { createReaderPlainAvailability } from '../src/lib/reader-plain-availability.mjs';

const publicDir = process.argv[2];
const plain = publicDir && createReaderPlainAvailability({publicDir, site:'https://ajew.org'});
let cited = 0;
for (const n of ['38','39','40','41','42','43','44']) {
  const raw = fs.readFileSync(`public/reader/likutay-halachos/part-2/halacha-${n}.json`);
  const old = JSON.parse(raw), path = `/reader/likutay-halachos/2/${n}`;
  const chapter = bindLh10Teaching('2', n, path, raw, old);
  const transport = lh10Transport(chapter, old);
  assert.equal(chapter, loadLh10().routes[n]);
  assert.throws(() => bindLh10Teaching('2', n, path, Buffer.concat([raw,Buffer.from('\n')]), old));
  const all = editionAwareSnapshot(transport, null, path);
  assert.deepEqual(all.qualifiedFullBody.records, chapter.segments);
  assert.equal(all.readerUrl, path);
  if (plain) {
    assert.equal(plain(path, lh10PlainEdition(chapter)).state, 'available');
    assert.equal(plain(path).state, 'unavailable');
    assert.equal(plain(path, {...lh10PlainEdition(chapter), projectionSHA256:'old'}).state, 'unavailable');
  }
  for (const row of chapter.segments) {
    const note = row.sourceQualifications.find(note => note.kind === 'author');
    if (!note) continue;
    const one = editionAwareSnapshot(transport, row.index, path);
    assert.equal(one.sourceReference, row.sourceReference);
    assert(one.savedText.includes(note.text));
    assert(one.savedText.includes(row.he_nikud) && one.savedText.includes(row.en));
    assert.equal(one.readerUrl, `${path}#seg-${row.index}`);
    cited++;
  }
}
assert.equal(cited, 2);
console.log(`Seven full-source snapshots and two exact citation snapshots passed${plain ? '; seven section export manifests passed' : ''}. Mutated earlier Reader carriers rejected.`);
