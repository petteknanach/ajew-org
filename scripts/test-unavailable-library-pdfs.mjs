import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isUnavailableLibraryPdf } from '../src/lib/unavailable-library-pdfs.mjs';

const read = path => JSON.parse(fs.readFileSync(new URL('../public/' + path, import.meta.url), 'utf8'));
const catalogs = [read('library-catalog.json'), read('library-catalog-categorized.json').categories.flatMap(c => c.files)];

test('each unavailable scan is bound to an exact PDF name and old destination in both catalogs', () => {
  const [a, b] = catalogs.map(rows => rows.filter(row => isUnavailableLibraryPdf(row.name, row.url)));
  const keys = rows => rows.map(({ name, url }) => JSON.stringify([name, url])).sort();
  const flatCatalog = new Map(catalogs[0].map(row => [row.name, row]));
  assert.ok(a.length > 0);
  assert.equal(new Set(keys(a)).size, a.length);
  assert.deepEqual(keys(a), keys(b));
  for (const row of a) {
    assert.equal(row.ext, 'PDF');
    assert.equal(b.find(x => x.name === row.name).condensed, row.condensed);
    assert.equal(b.find(x => x.name === row.name).ext, 'PDF');
    assert.equal(flatCatalog.get(row.name).url, row.url);
    assert.ok(!isUnavailableLibraryPdf(row.name, '/downloads/verified-replacement.pdf'));
    assert.ok(!isUnavailableLibraryPdf(row.name + ' (other edition)', row.url));
    assert.ok(!isUnavailableLibraryPdf(row.name, undefined));
  }
  assert.ok(!isUnavailableLibraryPdf(undefined, undefined));
  for (const row of catalogs[0].filter(r => r.url?.startsWith('/downloads/'))) {
    assert.ok(!isUnavailableLibraryPdf(row.name, row.url));
  }
});
