// Browser proof against Astro's actual hydrated search and numeric Reader.
// LH18_FIXTURE is the directory retained by test-lh18-search.py --fixture.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeSearchText as normalizeForSearch } from '../src/lib/search-mode-core.mjs';

assert.ok(process.env.LH18_FIXTURE && process.env.SEARCH_ORIGIN && process.env.PLAYWRIGHT_MODULE,
  'Set LH18_FIXTURE, SEARCH_ORIGIN and PLAYWRIGHT_MODULE');
const origin = new URL(process.env.SEARCH_ORIGIN).origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const root = process.env.LH18_FIXTURE;
const archive = (version, file) => path.join(root, version, 'public/reader-search', file);
const json = async (version, file) => JSON.parse(await readFile(archive(version, file), 'utf8'));
const meta = await json('current', 'meta.json');
const lh = '/reader/likutay-halachos/3/';
const docId = n => meta.items.findIndex(item => item.p === lh + n);
const doc = n => json('current', `docs/${docId(n)}.json`);
const edition = JSON.parse(await readFile(new URL('../src/data/lh18-reader.json', import.meta.url), 'utf8'));
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || '/usr/bin/google-chrome',
  headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--renderer-process-limit=3'] });
const evidence = [];
const browserErrors = [];
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1100, height: 850 } });
context.setDefaultTimeout(7500);
context.setDefaultNavigationTimeout(15000);
let fault;
let requests = [];
await context.route('**/*', async route => {
  const url = new URL(route.request().url());
  if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort();
  const file = url.pathname.slice('/reader-search/'.length);
  if (!url.pathname.startsWith('/reader-search/')) return route.continue();
  const version = fault === 'old-meta' || (fault === 'old-doc' && file === `docs/${docId(66)}.json`) ? 'predecessor' : 'current';
  requests.push({ file, version, query: url.search });
  if (file === `docs/${docId(66)}.json` && ['no-lineage', 'collision', 'wrong-owner'].includes(fault)) {
    const body = await doc(66);
    if (fault === 'no-lineage') delete body.v18;
    if (fault === 'collision') body.m[1][0] = body.m[0][0];
    if (fault === 'wrong-owner') body.p = lh + '67';
    return route.fulfill({ json: body });
  }
  return route.fulfill({ path: archive(version, file), contentType: file.endsWith('.bin') ? 'application/octet-stream' : 'application/json' });
});
const page = await context.newPage();
page.on('pageerror', error => browserErrors.push(error.message));

function phraseIn(doc, record, lang) {
  const row = doc.m.find(x => x[0] === record.index);
  assert.ok(row);
  const raw = doc[lang];
  const start = lang === 'he' ? 2 : 4;
  const body = normalizeForSearch(raw.slice(row[start], row[start + 1]));
  const text = normalizeForSearch(raw);
  const words = body.split(' ');
  for (let i = 0; i + 4 <= words.length; i++) {
    const candidate = words.slice(i, i + 4).join(' ');
    if (!candidate || candidate.length < 16) continue;
    const first = text.indexOf(candidate);
    if (first >= 0 && text.indexOf(candidate, first + 1) < 0) return candidate;
  }
  throw new Error(`No unique phrase in ${doc.p} ${record.index} ${lang}`);
}

async function search(query) {
  requests = [];
  const errorsBefore = browserErrors.length;
  const res = await page.goto(`${origin}/search-enhanced/?${new URLSearchParams({ q: `"${query}"`, nojev: '1' })}`, { waitUntil: 'domcontentloaded' });
  assert.equal(res.status(), 200);
  await page.waitForFunction(() => document.querySelector('#resultsContainer:not(.hidden), #noResults:not(.hidden)'));
  assert.equal(browserErrors.length, errorsBefore, browserErrors.slice(errorsBefore).join('\n'));
  assert.ok(requests.some(x => x.file === 'meta.json'));
  const cards = await page.locator('.result-item').evaluateAll(nodes => nodes.map(el => ({
    href: el.querySelector('.result-title a').getAttribute('href'),
    title: el.querySelector('.result-title').textContent.trim(),
    info: el.querySelector('.result-match-info')?.textContent.trim(),
    text: el.querySelector('.result-snippet').textContent.trim(),
  })));
  return cards.map(card => ({ ...card, url: new URL(card.href, origin) }));
}

async function land(card, route, fragment, owner, lang, phrase) {
  assert.equal(card.url.pathname, route);
  assert.equal(card.url.hash, `#${fragment}`);
  assert.equal(card.url.searchParams.get('q'), phrase);
  assert.ok(normalizeForSearch(card.text).includes(phrase), card.text);
  const exact = page.locator('.result-title a').and(page.locator(`a[href=${JSON.stringify(card.href)}]`));
  assert.equal(await exact.count(), 1);
  await Promise.all([page.waitForURL(url => url.pathname === route && url.hash === `#${fragment}`), exact.click()]);
  const row = page.locator(`[id=${JSON.stringify(fragment)}]`);
  await row.waitFor({ state: 'attached' });
  assert.equal(await row.count(), 1);
  const reader = page.locator('[data-torah-id]');
  assert.ok((await reader.first().getAttribute('data-torah-id')).endsWith(`-${route.split('/').at(-1)}`));
  if (owner) {
    assert.equal(await row.getAttribute('data-source-owner'), owner);
    assert.equal(await row.getAttribute('data-source-role'), 'matched_source_paragraph');
    assert.equal(await page.locator(`[id=${JSON.stringify(owner)}]`).count(), 1);
  }
  const selected = row.locator(`.segment-${lang}`);
  assert.ok(normalizeForSearch(await (await selected.count() ? selected : row).textContent()).includes(phrase));
  evidence.push({ route, fragment, owner, lang, phrase, location: card.info });
}

try {
  for (const n of Object.keys(edition.routes).map(Number)) {
    const data = await doc(n);
    const source = edition.routes[String(n)];
    const record = source.segments.find(r => r.sourceReference !== null);
    for (const lang of ['he', 'en']) {
      const phrase = phraseIn(data, record, lang);
      const cards = await search(phrase);
      const hits = cards.filter(card => card.url.pathname === data.p);
      assert.equal(hits.length, 1, `${n} ${lang}: ${phrase} ${JSON.stringify(cards)}`);
      assert.equal(hits[0].info, `Volume 18 · [${record.sourceReference}]`);
      await land(hits[0], data.p, `seg-${record.index}`, record.sourceOwner, lang, phrase);
    }
  }
  const earlier = await doc(81);
  for (const lang of ['he', 'en']) {
    const phrase = phraseIn(earlier, { index: 4 }, lang);
    const cards = await search(phrase);
    const hit = cards.find(card => card.url.pathname === lh + '81');
    assert.ok(hit, `missing earlier hit: ${phrase}`);
    assert.match(hit.title, /Earlier Reader text/);
    assert.equal(hit.info, 'Earlier Reader text · Segment 4');
    await land(hit, earlier.p, 'seg-4', null, lang, phrase);
  }
  const chapter = await search('פורים ו');
  for (const n of [80, 81]) assert.equal(chapter.filter(card => card.url.pathname === lh + n).length, 1);
  assert.doesNotMatch(chapter.find(card => card.url.pathname === lh + '80').title, /Earlier Reader text/);
  assert.match(chapter.find(card => card.url.pathname === lh + '81').title, /Earlier Reader text/);
  evidence.push({ label: 'פורים ו', hits: chapter.filter(card => [lh + '80', lh + '81'].includes(card.url.pathname)) });

  const title66 = await search('הושענא רבה א');
  assert.equal(title66.filter(card => card.url.pathname === lh + '66').length, 1);
  const title74 = await search("ענין ד' פרשיות");
  const alias74 = title74.find(card => card.url.pathname === lh + '74');
  assert.ok(alias74 && !alias74.url.hash, 'Earlier chapter label must resolve to the current chapter, not a guessed row');
  evidence.push({ historicalChapterLabel: "ענין ד' פרשיות", href: alias74.href });
  const purim = await doc(80);
  const displaced = edition.routes['80'].segments.find(row => row.sourceReference === 333);
  const prior66 = await json('predecessor', `docs/${docId(66)}.json`);
  const displacedPhrase = phraseIn(purim, displaced, 'en');
  assert.ok(normalizeForSearch(prior66.en).includes(displacedPhrase), 'Verify the old-owner collision operand');
  const displacedHits = await search(displacedPhrase);
  assert.ok(!displacedHits.some(card => card.url.pathname === lh + '66'));
  const correctedHit = displacedHits.find(card => card.url.pathname === lh + '80');
  assert.ok(correctedHit);
  await land(correctedHit, purim.p, `seg-${displaced.index}`, displaced.sourceOwner, 'en', displacedPhrase);
  for (const [name, query] of [['old-meta', 'הושענא רבה א'], ['old-doc', 'הושענא רבה א'],
    ['no-lineage', 'הושענא רבה א'], ['collision', 'הושענא רבה א'], ['wrong-owner', 'הושענא רבה א']]) {
    fault = name;
    const cards = await search(query);
    assert.ok(requests.some(x => x.file === `docs/${docId(66)}.json`), name);
    assert.ok(!cards.some(card => card.url.pathname === lh + '66'), name);
    assert.ok(!cards.some(card => card.url.pathname === lh + '67' && card.url.hash === '#seg-1'), name);
    evidence.push({ refused: name, requests: requests.filter(x => x.file === 'meta.json' || x.file.startsWith('docs/')) });
  }
  fault = undefined;
  for (const [route, id] of [[lh + '66', 'seg-4'], [lh + '80', 'seg-3'], [lh + '81', 'seg-4']]) {
    await page.goto(`${origin}${route}#${id}`, { waitUntil: 'domcontentloaded' });
    assert.equal(await page.locator(`#${id}`).count(), 1, `${route}#${id}`);
    assert.equal(new URL(page.url()).pathname, route);
    evidence.push({ preserved: `${route}#${id}` });
  }
  for (let n = 1; n <= 6; n++) {
    const route = `/chanuka/${n}/`;
    const response = await page.goto(origin + route + '#p-1', { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    assert.equal(new URL(page.url()).pathname, route);
    assert.ok((await page.locator('main').textContent()).trim().length > 1500, route);
    assert.equal(await page.locator('#p-1').count(), 1);
    assert.equal(new URL(page.url()).hash, '#p-1');
    assert.equal(await page.locator('[data-source-owner^="lh18-"]').count(), 0);
    evidence.push({ festival: route });
  }
} finally {
  if (process.env.SEARCH_EVIDENCE) await writeFile(process.env.SEARCH_EVIDENCE, JSON.stringify(evidence, null, 2) + '\n');
  await browser.close();
}
console.log(`${evidence.filter(x => x.fragment).length} actual bilingual Search→Reader arrivals; ${evidence.filter(x => x.refused).length} stale/invalid refusals; ${evidence.filter(x => x.festival).length} independent festival pages`);
