// Called by test-lh20-plain-exports.py against its actual emitted and predecessor bytes.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, unlinkSync, writeFileSync, symlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createReaderPlainAvailability, lh20PlainEdition, readerPlainAlternates } from '../src/lib/reader-plain-availability.mjs';

const root = process.argv[2];
const read = p => JSON.parse(readFileSync(join(root, p)));
const digest = b => createHash('sha256').update(b).digest('hex');
const manifest = read('src/data/lh20-plain-exports.json');
const projection = read('src/data/lh20-reader.json');
const projectionSHA = digest(readFileSync(join(root, 'src/data/lh20-reader.json')));
const route = projection.routes['19'];
const section = lh20PlainEdition(manifest, route, projectionSHA);
const select = createReaderPlainAvailability({ publicDir: join(root, 'public') });
const catalogPath = join(root, 'public/reader-plain/index.json');
const currentCatalogRaw = readFileSync(catalogPath);
const body = join(root, 'public', section.sectionPath, 'index.txt');
const currentBody = readFileSync(body);
const predecessor = join(root, 'predecessor/likutay-halachos/4/19/index.txt');
const current = () => {
  const access = select(route.url, section);
  assert.equal(access.state, 'available');
  assert.equal(readerPlainAlternates(access).length, 4);
  assert.deepEqual(access.work, { html: null, txt: null, markdown: null });
  assert.equal(select('/reader/likutay-halachos/4/35').state, 'available');
};
const denied = (request = section) => {
  const access = select(route.url, request);
  assert.equal(access.state, 'unavailable');
  assert.deepEqual(readerPlainAlternates(access), []);
};
const mutate = (change, pageChange = () => {}) => {
  const next = JSON.parse(currentCatalogRaw);
  const row = next.entries.find(r => r.sourceUrl === route.url);
  try {
    change(next.entries, row);
    writeFileSync(catalogPath, JSON.stringify({ ...next, total: next.entries.length }));
    pageChange();
    denied();
  } finally {
    writeFileSync(catalogPath, currentCatalogRaw);
    try { unlinkSync(body); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    writeFileSync(body, currentBody);
  }
  current();
};
current();
denied(null); // Older caller does not advertise the current edition.
denied(lh20PlainEdition(null, route, projectionSHA));
denied(lh20PlainEdition(manifest, route, '0'.repeat(64)));
denied({ ...section, sourcePath: route.url + '/' });
mutate((entries, row) => entries.push({ ...row }));
mutate((entries, row) => entries.splice(entries.indexOf(row), 1));
mutate((_, row) => { row.editionProjectionSHA256 = '1'.repeat(64); });
mutate((_, row) => { row.sourceUrl += '/'; });
mutate(() => {}, () => writeFileSync(body, readFileSync(predecessor)));
mutate((_, row) => { row.sectionSHA256['index.txt'] = digest(readFileSync(predecessor)); },
  () => writeFileSync(body, readFileSync(predecessor)));
mutate(() => {}, () => unlinkSync(body));
mutate(() => {}, () => { unlinkSync(body); symlinkSync(predecessor, body); assert.ok(existsSync(body)); });
console.log('PASS: volume resolver exact companion pin, positive restoration and 12 withholding cases');
