import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  SIACH_EXTERNAL_INDEX_URL,
  normalizeSiachText,
  prepareSiachIndex,
  searchSiachExternal,
  siachExternalEligible,
} from '../src/lib/siach-external-search.mjs';

const payload = JSON.parse(readFileSync(new URL('../public/search-external/siach-sarfei-kodesh-7-8.json', import.meta.url), 'utf8'));
const index = prepareSiachIndex(payload);
const search = (query, advanced = {}, filters = {}) => searchSiachExternal(index, query, advanced, filters);

test('external Siach 7-8 index is complete and linked to Breslev.info PDFs', () => {
  assert.equal(payload.version, 1);
  assert.equal(payload.book, 'siach-sarfei-kodesh');
  assert.equal(SIACH_EXTERNAL_INDEX_URL, '/search-external/siach-sarfei-kodesh-7-8.json');
  assert.equal(payload.docs.length, 959);
  for (const [volume, count, pages] of [[7, 553, 216], [8, 406, 142]]) {
    const rows = payload.docs.filter(doc => doc.v === volume);
    assert.equal(rows.length, count);
    assert.equal(Math.max(...rows.map(doc => doc.pg)), pages);
    assert.deepEqual(rows.map(doc => doc.n), Array.from({length: count}, (_, i) => i + 1));
    for (const doc of rows) {
      assert.match(doc.m, new RegExp(`^${volume === 7 ? 'ז' : 'ח'}-`));
      assert.match(doc.u, /^https:\/\/www\.breslev\.info\/shishak\/.+\.pdf#page=\d+$/);
      assert.ok(doc.u.endsWith(`#page=${doc.pg}`));
      assert.ok(doc.t.startsWith(`Siach Sarfei Kodesh — Volume ${volume}, ${doc.n}`));
      assert.ok(doc.h.startsWith('שיח שרפי קודש — כרך '));
      assert.ok(doc.x.length > 20);
    }
  }
  const urls = new Set(payload.docs.map(doc => doc.u));
  assert.equal(urls.size, 326); // one PDF page can hold several numbered paragraphs
});

test('exact phrase finds the paragraph in both external volumes', () => {
  const v7 = search('המחשבה יש לה כח גדול', {searchType: 'exact'});
  assert.equal(v7.total, 1);
  assert.equal(v7.results[0].volume, 7);
  assert.equal(v7.results[0].num, 1);
  assert.equal(v7.results[0].marker, 'ז-א');
  assert.equal(v7.results[0].page, 3);
  assert.ok(v7.results[0].url.endsWith('#page=3'));
  assert.ok(v7.results[0].snippet.includes('המחשבה יש לה כח גדול'));

  const v8 = search('פרשיות התפלין שלו', {searchType: 'exact'});
  assert.equal(v8.total, 1);
  assert.equal(v8.results[0].volume, 8);
  assert.equal(v8.results[0].num, 51);
  assert.equal(v8.results[0].marker, 'ח-נא');
  assert.equal(v8.results[0].title, 'Siach Sarfei Kodesh — Volume 8, 51');
  assert.equal(v8.results[0].hebrewTitle, 'שיח שרפי קודש — כרך ח, נא');
});

test('google mode ranks phrase matches and returns both volumes', () => {
  const phrase = search('אדוננו מורנו ורבנו');
  assert.equal(phrase.total, 2);
  assert.deepEqual(phrase.results.map(result => `${result.volume}:${result.num}`), ['7:1', '7:9']);
  const exactSubstring = search('אדוננו מורנו ורבנו', {searchType: 'exact'});
  assert.equal(exactSubstring.total, 3);
  assert.deepEqual(exactSubstring.results.map(result => `${result.volume}:${result.num}`), ['7:1', '7:3', '7:9']);

  const twoVolumes = search('אדוננו התפלין', {searchType: 'any'});
  const keys = new Set(twoVolumes.results.map(result => `${result.volume}:${result.num}`));
  assert.ok(keys.has('7:1'));
  assert.ok(keys.has('8:51'));
  assert.equal(twoVolumes.total >= 4, true);
});

test('all key search modes work off the external index', () => {
  assert.equal(search('אדוננו מורנו ורבנו', {searchType: 'all'}).results[0].num, 1);
  assert.deepEqual(search('אין שום יאוש').results.map(r => `${r.volume}:${r.num}`).sort(), ['7:5', '7:7']);
  const boolean = search('אדוננו OR התפלין', {searchType: 'boolean'});
  assert.ok(boolean.results.some(r => r.volume === 7 && r.num === 1));
  assert.ok(boolean.results.some(r => r.volume === 8 && r.num === 51));
  assert.equal(search('שהמחשבה כח', {searchType: 'proximity', proximity: 4}).results[0].num, 1);
  assert.equal(search('אדוננ', {searchType: 'startsWith'}).results[0].num, 1);
  assert.equal(search('דוננו', {searchType: 'endsWith'}).results[0].num, 1);
});

test('result snippets stay short and results are bounded', () => {
  const many = search('מאד');
  assert.ok(many.total > 20);
  assert.equal(many.results.length, 20);
  for (const result of many.results) {
    assert.ok(result.snippet.length <= 580, 'snippet len ' + result.snippet.length);
    assert.ok(result.snippet.includes('מאד'));
    assert.ok(!result.url.includes('?q='));
    assert.ok(result.extraInfo.includes('Breslev.info'));
  }
});

test('external lane is eligible only for Hebrew, unrestricted Siach book scope', () => {
  assert.equal(siachExternalEligible('שלום', {}, {}), true);
  assert.equal(siachExternalEligible('peace', {}, {}), false);
  assert.equal(siachExternalEligible('שלום', {language: 'en'}, {}), false);
  assert.equal(siachExternalEligible('שלום', {language: 'he'}, {}), true);
  assert.equal(siachExternalEligible('שלום', {}, {books: null}), true);
  assert.equal(siachExternalEligible('שלום', {}, {books: ['siach-sarfei-kodesh']}), true);
  assert.equal(siachExternalEligible('שלום', {}, {books: ['likutay-moharan']}), false);
  assert.equal(siachExternalEligible('שלום', {}, {books: []}), false);
  assert.equal(search('שלום', {books: ['likutay-moharan']}, {}).total, 0);
  assert.equal(search('שלום', {books: []}, {}).total, 0);
  assert.equal(search('שלום', {}, {language: 'en'}).total, 0);
  assert.equal(search('peace').total, 0);
});

test('search page wires external results separately with safe external links', () => {
  const page = readFileSync(new URL('../src/pages/search-enhanced.astro', import.meta.url), 'utf8');
  for (const needle of [
    "from '../lib/siach-external-search.mjs'",
    'id="externalResults"',
    'displayExternalResults(externalPayload, query)',
    'showExternalOnly(externalPayload, query)',
    'hideExternalResults();',
    'target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"',
    'External · Breslev.info',
  ]) assert.ok(page.includes(needle), 'missing ' + needle);
  // External links bypass local resultLink (no query parameter appended).
  const externalBlock = page.slice(page.indexOf('function displayExternalResults'), page.indexOf('function showExternalOnly'));
  assert.ok(externalBlock.includes('escapeAttr(result.url'));
  assert.ok(!externalBlock.includes('resultLink('));
  // Clear, new search, loading, no-results and welcome all hide the lane.
  for (const fn of ['showLoading', 'showNoResults', 'showWelcome']) {
    const at = page.indexOf('function ' + fn + '(');
    const body = page.slice(at, at + 900);
    assert.ok(body.includes('hideExternalResults();'), fn + ' does not hide external results');
  }
});

test('normalization matches local search word boundaries', () => {
  assert.equal(normalizeSiachText('שָׁלוֹם״־עוֹלָם!'), 'שלום עולם');
  assert.equal(normalizeSiachText('  רבי   נחמן  '), 'רבי נחמן');
});
