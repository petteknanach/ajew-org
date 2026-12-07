import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { decodeLh18, loadLh18, bindLh18Teaching } from '../src/lib/lh18-edition.js';
import { persistSnapshot, snapshotFor, snapshotForIndices } from '../src/lib/lh-publication-reader.js';
import { load } from 'cheerio';
import '../public/my-sefer-storage.js';

const edition = loadLh18();
const api = globalThis.AjewSeferStorage;
const hash = data => createHash('sha256').update(data).digest('hex');
const check = (p, prop) => assert.equal(hash(readFileSync(`public${p}`)), prop.sha256, p);
const languages = ['he', 'en'];
const routes = Object.entries(edition.routes);
const volumeHome = '/reader/likutay-halachos/volume-18';
assert.deepEqual(routes.map(([n]) => +n), Array.from({length:15}, (_,i) => 66+i));
assert.equal(edition.catalogue.length, 31);
assert.equal(Object.keys(edition.ancillary).length, 8);
assert.equal(Object.values(edition.media).filter(a => a.role === 'study_aid_diagram').length, 30);
for (const a of Object.values(edition.media)) check(a.url, a);
const pairs = edition.catalogue.flatMap(item => {
  const section = Object.values(edition.routes).find(r => r.id === item.id) ?? edition.supplements[item.id];
  return section.segments.filter(row => row.sourceReference !== null).map(row => row.sourceReference);
});
assert.deepEqual(pairs, Array.from({length:337}, (_,i) => i+1));
let records = 0;
for (const [n, route] of routes) {
  const originalBytes = readFileSync(`public/reader/likutay-halachos/part-3/halacha-${n}.json`);
  const original = JSON.parse(originalBytes);
  assert.equal(bindLh18Teaching('3', n, route.url, originalBytes, original), route);
  assert.deepEqual(route.legacyAnnotationContext.map(x => x.originalContext), original.segments);
  assert(route.legacyAnnotationContext.every(x => x.noteKey === `${original.id}:${x.index}`));
  assert(route.segments.every(x => x.index.startsWith('v18-') && x.sourceUnit === route.id));
  const snapshot = snapshotFor(route, null, route.url);
  assert.deepEqual(snapshot.qualifiedFullBody.records, route.segments);
  const qualification = snapshot.qualifiedFullBody.qualificationOccurrences;
  for (const [i, row] of route.segments.entries()) {
    const body = snapshot.savedText.split('\n\n────────\n\n')[i];
    assert(body.includes((row.sourceCoordinates.he?.markerLiteral ?? '') + row.he_nikud));
    assert(body.includes((row.sourceCoordinates.en?.markerLiteral ?? '') + row.en));
    assert.deepEqual(qualification[i].orderedFootnoteIds, row.sourceFootnotes.map(note => note.id));
    for (const note of row.sourceFootnotes) assert(body.includes(`${note.text}\n${note.href}`));
  }
  const first = route.segments.find(r => r.sourceReference !== null);
  const second = route.segments.find(r => r.sourceReference === first.sourceReference + 1);
  const selected = snapshotForIndices(route, [second.index, first.index], route.url);
  assert.deepEqual(selected.sourceSelectionIndices, [first.index, second.index]);
  const wire = new Map([['mySefer', JSON.stringify({name:'V18 isolated test',passages:[],createdAt:1,updatedAt:1})]]);
  const store = {getItem: key => wire.get(key) ?? null, setItem: (key,value) => wire.set(key,value)};
  assert.equal(await persistSnapshot(store, api, snapshot, 'http://127.0.0.1'), true);
  const saved = await api.loadAndMigrate(store, 'http://127.0.0.1');
  assert.equal(saved.passages[0].savedText, snapshot.savedText);
  assert.deepEqual(saved.passages[0].qualifiedFullBody, snapshot.qualifiedFullBody);
  const previousWire = wire.get('mySefer');
  assert.equal(await persistSnapshot(store, api, snapshot, 'http://127.0.0.1'), false);
  assert.equal(wire.get('mySefer'), previousWire);
  records += route.segments.length;
}

const s66 = edition.routes['66'];
const path66 = s66.url;
const raw66 = readFileSync('public/reader/likutay-halachos/part-3/halacha-66.json');
const candidate = readFileSync('src/data/lh18-reader.json');
const corruptByte = Buffer.from(candidate);
corruptByte[corruptByte.length - 2] ^= 1;
assert.throws(() => decodeLh18(corruptByte), /projection pin mismatch/);
assert.throws(() => decodeLh18(candidate.subarray(0, -1)), /projection pin mismatch/);
assert.throws(() => bindLh18Teaching('3', '66', path66 + 'x', raw66, JSON.parse(raw66)), /route or earlier/);
assert.throws(() => bindLh18Teaching('3', '66', path66, Buffer.concat([raw66, Buffer.from(' ')]), JSON.parse(raw66)), /route or earlier/);
assert.equal(bindLh18Teaching('3', '81', '', null, null), null);
assert.equal(bindLh18Teaching('03', '66', '', null, null), null);
assert.equal(bindLh18Teaching('3', '066', '', null, null), null);
assert.equal(bindLh18Teaching('2', '66', '', null, null), null);
assert.throws(() => snapshotFor(s66, '1', path66), /Source selection not found/);
const first = s66.segments.find(r => r.sourceReference === 1);
for (const [mutate, error] of [
  [row => delete row.sourceFootnotes, /footnote membership/],
  [row => row.sourceFootnotes[0].href = '/unrelated', /footnote membership/],
  [row => row.sourceFootnotes[0].callHref = '/unrelated#call-1', /footnote membership/],
  [row => row.sourceFootnotes = [], /footnote membership/],
  [row => row.sourceCoordinates.he.markerLiteral = '[999]', /published marker/],
  [row => row.sourceUnit = 'not-owner', /Unqualified source owner/],
]) {
  const row = structuredClone(first);
  mutate(row);
  assert.throws(() => snapshotFor({...s66, segments:[row]}, row.index, path66), error);
}
console.log(JSON.stringify({result:'PASS', dataRoutes: routes.length, records, pairCount: pairs.length,
  realV2StorageRoundTrips:routes.length, candidateSHA256:hash(candidate), rejectionControls:11, routeScopeControls:4}));

// Optional bounded HTTP proof: use only the actual app on loopback, never a served/public site.
if (process.argv[2]) {
  const origin = new URL(process.argv[2]);
  assert.equal(origin.protocol, 'http:');
  assert.equal(origin.hostname, '127.0.0.1');
  const urls = [...edition.catalogue.map(x => x.url), ...Object.values(edition.ancillary).map(x => x.url), volumeHome];
  const pages = new Map();
  for (const url of urls) {
    const response = await fetch(new URL(url, origin), {redirect:'error'});
    assert.equal(response.status, 200, url);
    const $ = load(await response.text());
    assert.equal($('main.lh18-apparatus, .lh18-reader').length, 1, `owning SSR markup ${url}`);
    pages.set(url, $);
  }
  const seen = new Map();
  const sourceLinks = [];
  let notes = 0, diagrams = 0, htmlPairs = 0, oldAnchors = 0;
  const text = node => node.type === 'text' ? node.data : node.name === 'br' ? '\n'
    : node.attribs?.class === 'call' ? '' : (node.children ?? []).map(text).join('');
  for (const [url, $] of pages) {
    const source = $('.lh18-reader, .lh18-apparatus').first();
    const localIds = source.find('[id]').map((_,el) => el.attribs.id).get();
    assert.equal(localIds.length, new Set(localIds).size, `duplicate source ID on ${url}`);
    seen.set(url, new Set(localIds));
    for (const link of source.find('[data-source-href]').get()) sourceLinks.push(link.attribs);
    const item = edition.catalogue.find(item => item.url === url);
    const standalone = Object.values(edition.ancillary).find(item => item.url === url) ?? edition.supplements[item?.id];
    if (standalone?.blocks.length) {
      const blocks = source.find('[data-lh18-block]').get();
      assert.deepEqual(blocks.map(block => block.attribs['data-lh18-block']), standalone.blocks.map(block => block.block));
      assert.deepEqual(blocks.map(text), standalone.blocks.map(block => block.text));
    }
    if (!item) continue;
    const route = routes.find(([,value]) => value.id === item.id)?.[1];
    const section = route ?? edition.supplements[item.id];
    const actualRows = source.find('.lh18-row');
    assert.deepEqual(actualRows.map((_,el) => el.attribs['data-source-owner']).get(), section.segments.map(row => row.sourceOwner), url);
    for (const [i, row] of section.segments.entries()) {
      if (row.sourceReference !== null) htmlPairs++;
      for (const lang of languages) {
        const field = actualRows.eq(i).children(`.lh18-side[lang=${lang}]`);
        if (!row.sourceCoordinates[lang]) {
          assert.equal(field.length, 0, 'invented language side');
          continue;
        }
        assert.equal(field.length, 1);
        const block = field.children('[data-lh18-block]').last();
        assert.equal(block.attr('data-lh18-block'), row.sourceCoordinates[lang].block);
        assert.equal(text(block[0]), (row.sourceCoordinates[lang].markerLiteral ?? '') + row[lang === 'he' ? 'he_nikud' : 'en']);
      }
    }
    if (route) {
      const plain = $('meta[name="ajew-reader-plain-access"]');
      const expectsPlain = process.env.LH18_INTEGRATED_PLAIN === '1';
      assert.equal(plain.attr('data-state'), expectsPlain ? 'available' : 'unavailable');
      if (expectsPlain) assert.equal(new URL(plain.attr('data-section')).pathname, url.replace('/reader/', '/reader-plain/') + '/');
      assert.equal($('script[src="/reader-v2.js"]').length, 0, 'earlier edition unscoped painter must not execute');
      for (const old of route.legacyAnnotationContext) {
        const id = $(`[id="seg-${old.index}"]`);
        assert.equal(id.length, 1);
        assert.equal(id.attr('data-legacy-note-key'), old.noteKey);
        assert.deepEqual(id.children('p.lh-earlier-text').map((_,el) => $(el).text()).get(), [old.originalContext.he, old.originalContext.en]);
        oldAnchors++;
      }
      const aid = source.find('.lh18-aid');
      assert.equal(aid.attr('id'), route.aid.anchor);
      assert.deepEqual(aid.find('[data-lh18-block]').map((_,el) => el.attribs['data-lh18-block']).get(), route.aid.blocks.map(x => x.block));
      for (const [i, diagram] of route.aid.diagrams.entries()) {
        const image = aid.find('figure img').eq(i);
        const { url: path, width, height, sha256 } = diagram.asset;
        assert.deepEqual([image.attr('src'), image.attr('alt'), +image.attr('width'), +image.attr('height')], [path,diagram.alt,width,height]);
        assert.equal(image.closest('a').attr('href'), path);
        const body = await fetch(new URL(path, origin), {redirect:'error'});
        assert.equal(body.status, 200, path);
        assert.equal(hash(Buffer.from(await body.arrayBuffer())), sha256);
        diagrams++;
      }
    }
  }
  for (const link of sourceLinks) {
    const { href, 'data-source-href': original } = link;
    if (/^(https:|mailto:)/.test(original)) assert.equal(href, original);
    else {
      const target = new URL(href, origin);
      assert.equal(target.origin, origin.origin);
      assert(seen.get(target.pathname)?.has(decodeURIComponent(target.hash.slice(1))), `unresolved emitted target ${href}`);
    }
    if (link.class === 'call') notes++;
  }
  assert.equal(sourceLinks.length, 3462);
  assert.equal(notes, 568);
  assert.equal(diagrams, 30);
  assert.equal(oldAnchors, 111);
  assert.equal(htmlPairs, 337);
  const tikun = pages.get(`${volumeHome}/tikun-haklali`);
  assert.equal(tikun('[data-lh18-verse]').length, 164);
  for (const verse of tikun('[data-lh18-verse]').get()) {
    assert.deepEqual(tikun(verse).children().map((_,block) => block.attribs['data-lh18-role']).get(),
      ['psalm_hebrew', 'psalm_transliteration', 'psalm_english']);
  }
  assert.equal(pages.get(volumeHome)('nav[aria-label="Volume 18 sections"] > ol > li').length, 31);
  console.log(JSON.stringify({result:'PASS_ASTRO_SSR', pages:pages.size, htmlPairs, oldAnchors, sourceLinks:sourceLinks.length, footnotes:notes, verifiedDiagramHttpBodies:diagrams, psalmTriplets:164}));
}
