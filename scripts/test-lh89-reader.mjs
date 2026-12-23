import assert from 'node:assert/strict';
import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import { bindLh89Teaching, lh89PlainEdition, lh89ProjectionSHA256, lh89StudyAidLinks, lh89Transport } from '../src/lib/lh89-edition.js';
import { editionAwareSnapshot } from '../src/lib/lh-publication-snapshot.js';

const artifacts = process.argv[2];
const book = 'likutay-halachos';
const read = reference => fs.readFileSync(reference, 'utf8');
const items = artifacts ? JSON.parse(read(`${artifacts}/public/reader-search/meta.json`)).items : [];
const page = read('src/pages/search-enhanced.astro');
const checkShard = runInNewContext(`${page.slice(page.indexOf('      function lh89RouteNumber'), page.indexOf('      function lh10RouteNumber'))}\nadmissibleLh89Doc;`, { lh89Pin: lh89ProjectionSHA256 });
const links = lh89StudyAidLinks();
assert.equal(links.length, 19);
let checked = 0;
for (let n = 18; n <= 38; ++n) {
  const url = `/reader/${book}/2/${n}`;
  const bytes = fs.readFileSync(`public/reader/${book}/part-2/halacha-${n}.json`);
  const prior = JSON.parse(bytes);
  const route = bindLh89Teaching('2', String(n), url, bytes, prior);
  if (n === 18 || n === 38) {
    assert.equal(route, null);
    continue;
  }
  const data = lh89Transport(route, prior);
  assert.equal(data.segments, data.aligned_segments);
  assert.deepEqual(data.legacyAnnotationContext.map(c => c.originalContext), prior.segments);
  assert.equal(lh89PlainEdition(route).projectionSHA256, lh89ProjectionSHA256);
  assert.equal(links[n - 19].href, `${url}#${route.publication.units[0].aidAnchor}`);
  const ref = data.segments.find(row => row.sourceReference !== null);
  const snapshot = editionAwareSnapshot(data, ref.index, url);
  assert.ok(snapshot.savedText.includes(ref.he_nikud) && snapshot.savedText.includes(ref.en));
  const noted = data.segments.find(row => row.translatorNotes.length);
  if (noted) {
    const saved = editionAwareSnapshot(data, noted.index, url);
    assert.ok(noted.translatorNotes.every(note => saved.savedText.includes(note.text)));
  }
  assert.throws(() => bindLh89Teaching('2', String(n), url, Buffer.concat([bytes, Buffer.from(' ')]), prior));
  if (artifacts) {
    const html = read(`${artifacts}/dist${url}/index.html`);
    for (const row of data.segments) {
      assert.equal(html.split(`id="${row.canonicalAnchor}"`).length, 2, `${url}/${row.index}`);
      for (const note of row.translatorNotes) assert.equal(html.split(`id="${note.id}"`).length, 2);
    }
    for (const diagram of route.publication.units[0].diagrams) {
      assert.ok(html.includes(`id="${diagram.id}"`));
      assert.ok(fs.existsSync(`${artifacts}/dist${diagram.url}`));
    }
    const id = items.findIndex(x => x.p === url);
    assert.notEqual(id, -1);
    const shard = JSON.parse(read(`${artifacts}/public/reader-search/docs/${id}.json`));
    assert.equal(checkShard(id, items[id], shard, n), true);
    assert.equal(checkShard(id, items[id], { ...shard, v89: undefined }, n), false);
    assert.equal(checkShard(id, items[id], { ...shard, m: shard.m.slice(1) }, n), false);
  }
  checked++;
}
assert.equal(checked, 19);
console.log(`Passed: ${checked} route transports, annotations, snapshots and aid links${artifacts ? ', plus all rendered routes and shard admission' : ''}.`);
