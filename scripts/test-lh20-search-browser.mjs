// Browser proof against Astro's actual hydrated search and numeric Reader.
// LH20_FIXTURE is the directory retained by test-lh20-search.py --fixture.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { normalizeSearchText as normalizeForSearch } from '../src/lib/search-mode-core.mjs';

assert.ok(process.env.LH20_FIXTURE && process.env.SEARCH_ORIGIN && process.env.PLAYWRIGHT_MODULE,
  'Set LH20_FIXTURE, SEARCH_ORIGIN and PLAYWRIGHT_MODULE');
const origin = new URL(process.env.SEARCH_ORIGIN).origin;
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/);
const root = process.env.LH20_FIXTURE;
const archive = (version, file) => path.join(root, version, 'public/reader-search', file);
const json = async (version, file) => JSON.parse(await readFile(archive(version, file), 'utf8'));
const meta = await json('current', 'meta.json');
const lh = '/reader/likutay-halachos/4/';
const docId = p => meta.items.findIndex(item => item.p === p);
const doc = p => json('current', `docs/${docId(p)}.json`);
const edition = JSON.parse(await readFile(path.join(root, 'current/src/data/lh20-reader.json'), 'utf8'));
const testRoute = lh + '19';
const testDoc = `docs/${docId(testRoute)}.json`;
const expectedPin = JSON.parse(await readFile(path.join(root, 'current/src/data/lh20-search-binding.json'), 'utf8')).projectionSHA256;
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
  const version = (fault === 'old-meta' && !file.startsWith('docs/')) || (fault === 'old-doc' && file === testDoc)
    ? 'predecessor' : 'current';
  requests.push({ file, version, query: url.search });
  if (file === testDoc && ['no-lineage', 'collision', 'wrong-owner', 'wrong-id'].includes(fault)) {
    const body = await doc(testRoute);
    if (fault === 'no-lineage') delete body.v20;
    if (fault === 'collision') body.m[1][0] = body.m[0][0];
    if (fault === 'wrong-owner') body.p = lh + '20';
    if (fault === 'wrong-id') body.id = -1;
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

async function land(card, route, record, lang, phrase) {
  const fragment = `#seg-${record.index}`;
  assert.equal(card.url.pathname, route);
  assert.equal(card.url.hash, fragment);
  assert.equal(card.url.searchParams.get('q'), phrase);
  assert.ok(normalizeForSearch(card.text).includes(phrase), card.text);
  const link = page.locator('.result-title a').and(page.locator(`a[href=${JSON.stringify(card.href)}]`));
  await Promise.all([page.waitForURL(url => url.pathname.replace(/\/$/, '') === route && url.hash === fragment), link.click()]);
  const row = page.locator(`[id=${JSON.stringify(fragment.slice(1))}]`);
  await row.waitFor({ state: 'attached' });
  assert.equal(await row.count(), 1);
  assert.equal(await row.getAttribute('data-source-owner'), record.sourceOwner);
  assert.equal(await row.getAttribute('data-source-role'), 'matched_source_paragraph');
  assert.equal(await page.locator(`[id=${JSON.stringify(record.canonicalAnchor)}]`).count(), 1);
  const body = normalizeForSearch(await row.locator(`.segment-${lang}`).textContent());
  assert.ok(body.includes(phrase), `${route} ${lang}: ${phrase}`);
  evidence.push({ route, fragment, lang, phrase });
}

try {
  await page.goto(`${origin}/search-enhanced/`, {waitUntil: 'domcontentloaded'});
  const binding = JSON.parse(await page.locator('#lh20-search-binding').textContent());
  assert.equal(binding.pin, expectedPin);
  for (const volume of [...Object.values(edition.routes), ...Object.values(edition.additionalTeaching)]) {
    const data = await doc(volume.url);
    const record = volume.segments.find(row => row.sourceReference !== null);
    for (const lang of ['he', 'en']) {
      const phrase = phraseIn(data, record, lang);
      const cards = await search(phrase);
      const hits = cards.filter(card => card.url.pathname === volume.url);
      assert.equal(hits.length, 1, `${volume.url} ${lang}: ${phrase} ${JSON.stringify(cards)}`);
      assert.equal(hits[0].info, `Volume 20 · [${record.sourceReference}]`);
      await land(hits[0], volume.url, record, lang, phrase);
    }
  }
  const chapter = normalizeForSearch((await doc(testRoute)).a);
  const alias = (await search(chapter)).find(card => card.url.pathname === testRoute);
  assert.ok(alias && !alias.url.hash, 'Earlier chapter label must not invent an anchor');
  assert.equal(alias.info, 'Volume 20 · Chapter title');
  const split = await doc(lh + '23');
  const splitAlias = normalizeForSearch(split.a);
  assert.notEqual(splitAlias, normalizeForSearch(split.h));
  const splitHit = (await search(splitAlias)).find(card => card.url.pathname === split.p);
  assert.ok(splitHit && !splitHit.url.hash && splitHit.info === 'Volume 20 · Chapter title');
  const oldOwner = lh + '29';
  const oldOwnerId = (await json('predecessor', 'meta.json')).items.findIndex(item => item.p === oldOwner);
  const collisionPhrase = 'the torah permitted without slaughter';
  assert.ok(normalizeForSearch((await json('predecessor', `docs/${oldOwnerId}.json`)).en).includes(collisionPhrase));
  const collisionHits = await search(collisionPhrase);
  assert.ok(!collisionHits.some(card => card.url.pathname === oldOwner));
  const currentOwner = collisionHits.find(card => card.url.pathname === split.p);
  assert.ok(currentOwner && currentOwner.info === 'Volume 20 · [321]');
  await land(currentOwner, split.p, edition.routes['23'].segments.find(row => row.sourceReference === 321), 'en', collisionPhrase);
  const controlRoute = lh + '18';
  const control = await doc(controlRoute);
  const controlRow = control.m.find(row => row[5] - row[4] > 100);
  const phrase = phraseIn(control, {index: controlRow[0]}, 'en');
  const prior = (await search(phrase)).find(card => card.url.pathname === controlRoute);
  assert.ok(prior && prior.url.hash === `#seg-${controlRow[0]}` && !prior.info.includes('Volume 20'));
  for (const name of ['old-meta', 'old-doc', 'no-lineage', 'collision', 'wrong-owner', 'wrong-id']) {
    fault = name;
    const cards = await search(chapter);
    assert.ok(requests.some(entry => entry.file === testDoc && entry.version === (name === 'old-doc' ? 'predecessor' : 'current')), name);
    assert.ok(requests.some(entry => entry.file === 'meta.json' && entry.version === (name === 'old-meta' ? 'predecessor' : 'current')), name);
    assert.ok(!cards.some(card => card.url.pathname === testRoute), name);
    evidence.push({ refused: name });
  }
  if (process.env.SEARCH_EVIDENCE) await writeFile(process.env.SEARCH_EVIDENCE, JSON.stringify(evidence, null, 2));
  console.log(`${evidence.filter(row => row.fragment).length} real bilingual arrivals, alias and unchanged control, ${evidence.filter(row => row.refused).length} mixed/invalid cache refusals`);
} finally {
  await browser.close();
}
