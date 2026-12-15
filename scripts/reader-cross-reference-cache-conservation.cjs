'use strict';
// Exact query-only outer inverse. No source body, old fixture or old pin is rebased.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), {createHash} = require('node:crypto');
const sha = b => createHash('sha256').update(b).digest('hex');
// Remove only the three teaching-clip edits before the historical Reader inverses.
function restoreSeferHaMidosClips(relative, bytes) {
  if (relative !== "src/pages/reader/sefer-hamidos/[part]/[torah].astro" || !Buffer.isBuffer(bytes) || sha(bytes) !== "e4c6f6b941bbde446025bf37ad8f1c5daa254e8610ed0fcc9bc666e54901a426") return bytes;
  assert.equal(bytes.length, 72027, 'SH_CLIPS_AFTER_BYTES');
  let source = bytes.toString('utf8');
  const inserts = [
    ["import path from 'node:path';\nimport shortClips from '../../../../data/sefer-hamidos-clips.json';\nimport SeferHaMidosClip from '../../../../components/SeferHaMidosClip.astro';\n", "import path from 'node:path';\n"],
    ["const partNum = parseInt(part);\nconst clipsBySegment = (shortClips as Record<string, Record<string, any>>)[torah];\n", "const partNum = parseInt(part);\n"],
    ["            {clipsBySegment?.[String(seg.index)] && (\n                <SeferHaMidosClip clip={clipsBySegment[String(seg.index)]} />\n              )}\n              {mediaBySegment.has(Number(seg.index)) && (\n", "            {mediaBySegment.has(Number(seg.index)) && (\n"],
  ];
  for (const [after, before] of inserts) {
    assert.equal(source.split(after).length, 2, 'SH_CLIPS_UNIQUE_INSERTION');
    source = source.replace(after, () => before);
  }
  const predecessor = Buffer.from(source);
  assert.equal(predecessor.length, 71647, 'SH_CLIPS_BEFORE_BYTES');
  assert.equal(sha(predecessor), "9cf46c1b48d506fb6ba72b5d44dbc342debc70e3cf358d43bd06fbcffac7b575", 'SH_CLIPS_WHOLE_INVERSE');
  return predecessor;
}
// Joy's displayed order is additive to the stable segment identity contract.
function restoreJoyReadingOrder(relative, bytes) {
  if (relative !== 'src/pages/reader/sefer-hamidos/[part]/[torah].astro' || !Buffer.isBuffer(bytes) || sha(bytes) !== '9cf46c1b48d506fb6ba72b5d44dbc342debc70e3cf358d43bd06fbcffac7b575') return bytes;
  let text = bytes.toString('utf8');
  const edits = [
    ["const storedSegments = torahData?.segments || [];\n// A restored teaching can use a new stable index without moving stored rows.\nconst readingSegments = torahData?.segmentOrder === 'source'\n  ? [...storedSegments].sort((a, b) => a.sourcePart - b.sourcePart || a.sourceNumber - b.sourceNumber)\n  : storedSegments;\nconst topicTotal = readingSegments.length;", 'const topicTotal = torahData?.segments?.length || 0;'],
    ['          {readingSegments.map((seg) => (', '          {torahData.segments.map((seg, i) => ('],
    ['\n{readingSegments.map((seg) => (', '\n{torahData.segments.map((seg) => ('],
  ];
  for (const [after, before] of edits) {
    assert.equal(text.split(after).length, 2, 'JOY_READING_ORDER_UNIQUE_EDIT');
    text = text.replace(after, () => before);
  }
  const predecessor = Buffer.from(text);
  assert.equal(sha(predecessor), '3c3f7cab34cfba977bfd8ddee634d5f08b5b33ae7f33679c0f31802a03d5f57a', 'JOY_READING_ORDER_WHOLE_INVERSE');
  return predecessor;
}
function sourceInverse(method, relative, bytes) {
  // Historical definitions-only fixtures for disjoint owners need no new donor.
  // For either changed owner a missing/altered helper always fails closed.
  if (!['src/pages/reader/otzar-hayirah/[part]/[torah].astro', 'src/pages/reader/sefer-hamidos/[part]/[torah].astro'].includes(relative)) return bytes;
  const sourceHelper = path.join(__dirname, 'reader-source-successor-inverse.cjs');
  assert.equal(sha(fs.readFileSync(sourceHelper)), 'd8cfc5b3bce55d8341a7f0b577039d1db0c75cbdae3451c482bb1814dd0d29e6', 'SOURCE_SUCCESSOR_HELPER_PIN');
  return require(sourceHelper)[method](relative, restoreJoyReadingOrder(relative, restoreSeferHaMidosClips(relative, bytes)));
}
const guardHelper = path.join(__dirname, 'reader-optional-commentary-guard-conservation.cjs');
assert.equal(sha(fs.readFileSync(guardHelper)), '1cedf0cbf99372fc985ffcf0d4174f7857820d1d4acff35a64d9c805763074f5', 'OPTIONAL_GUARD_HELPER_PIN');
const optionalGuard = require(guardHelper);
const raw = fs.readFileSync(path.join(__dirname, 'reader-cross-reference-cache-delta.json'));
assert.equal(sha(raw), 'f2fe87303dc58496d37f671b9316bd7c42a3caf7a186007d59ffa25ab731a89a', 'XREF_QUERY_AUTHORITY_PIN');
const delta = JSON.parse(raw);
assert.equal(Object.keys(delta.paths).length, 258, 'XREF_EXACT_QUERY_DOMAIN');
// Independently scoped inverse of the two additive Story 1 film insertions in b0a552831.
function restoreLostPrincessFilm(relative, bytes) {
  if (relative !== "src/pages/reader/sipurey-maasiyos/[part]/[torah].astro" || !Buffer.isBuffer(bytes) || sha(bytes) !== "ef0db297bbaff31e0e915a37329a5fef2ebcd564e5d60155bb8e835fed6b264c") return bytes;
  assert.equal(bytes.length, 17890, "STORY_FILM_AFTER_BYTES");
  const storyFilmBlock1 = Buffer.from("\n<style>\n  .story-film-link {\n    margin: 0 auto 1rem;\n    padding: .75rem 1rem;\n    max-width: 700px;\n    border: 1px solid var(--reader-border, #d8d9df);\n    border-radius: .6rem;\n    background: var(--reader-bg-secondary, #f8f5f0);\n    color: var(--reader-text, #222);\n    font: .9rem/1.5 'Open Sans', sans-serif;\n  }\n  .story-film-link p { margin: 0 0 .25rem; }\n  .story-film-link a {\n    display: inline-flex;\n    align-items: center;\n    flex-wrap: wrap;\n    gap: .45em;\n    min-height: 44px;\n    color: inherit;\n    text-decoration: underline;\n    text-underline-offset: .18em;\n    font-weight: 700;\n  }\n  .story-film-link [lang='he'] { margin-inline-start: .35em; }\n  .story-film-link a:focus-visible { outline: 2px solid currentColor; outline-offset: 3px; }\n</style>\n");
  assert.deepEqual(bytes.subarray(17114, 17890), storyFilmBlock1, "STORY_FILM_EXACT_INSERTION");
  bytes = Buffer.concat([bytes.subarray(0, 17114), bytes.subarray(17890)]);
  const storyFilmBlock2 = Buffer.from("      {part === '1' && torah === '1' && (\n        <aside id=\"lost-princess-film\" class=\"story-film-link\" aria-labelledby=\"lost-princess-film-heading\">\n          <p id=\"lost-princess-film-heading\"><strong>The Lost Princess</strong> <span lang=\"he\" dir=\"rtl\">מאבדת בת מלך</span></p>\n          <p>Film adaptation by <bdi>liner-design</bdi> · 7:12 · Higgsfield</p>\n          <a href=\"https://higgsfield.ai/@liner-design/projects/the-lost-princess-contest\" target=\"_blank\" rel=\"noopener noreferrer\">\n            <span aria-hidden=\"true\">▶</span> Watch on Higgsfield <span lang=\"he\" dir=\"rtl\">לצפייה בסרט</span>\n          </a>\n        </aside>\n      )}\n\n");
  assert.deepEqual(bytes.subarray(12027, 12699), storyFilmBlock2, "STORY_FILM_EXACT_INSERTION");
  bytes = Buffer.concat([bytes.subarray(0, 12027), bytes.subarray(12699)]);
  assert.equal(sha(bytes), "1d2d9fc7540e39ce3e66eafcab2c8c0c2513aa8d45fb0b52e903cdbbbabdbda4", "STORY_FILM_WHOLE_INVERSE");
  return bytes;
}
function restoreShimosReader(relative, bytes) {
  if (!['src/pages/reader/chumash-lh/[part]/[torah].astro', 'src/pages/reader/tanach-shemos/[part]/[torah].astro'].includes(relative)) return bytes;
  return require('./shimos-pilot-inverse.cjs').restore(relative, bytes);
}
function restoreSichosSiman(relative, bytes) {
  if (relative !== 'src/pages/reader/sichos-haran/[part]/[torah].astro') return bytes;
  const helper = path.join(__dirname, 'sichos-siman-reader-inverse.cjs');
  assert.equal(sha(fs.readFileSync(helper)), 'ad05b9ffd59ae512980ca490dee0cf1bfd710dfb8ddd2f902700c6c559031e18', 'SICHOS_READER_SUCCESSOR_HELPER_PIN');
  return require(helper).restore(relative, bytes);
}
function beforeLh18Template(relative, bytes) {
  // Callers for unrelated owners need no Volume 18 fixture.
  if (relative !== 'src/pages/reader/likutay-halachos/[part]/[torah].astro') return bytes;
  return require('./reader-lh18-citation-qa.cjs').beforeLh18Reader(relative, bytes);
}
// Admit the exact presentation delta without rewriting the historical query proof.
const ebayReaderPath = 'src/pages/reader/ebay-hanachal/[part]/[torah].astro';
function restoreEbayHeading(relative, bytes) {
  if (relative !== ebayReaderPath || !Buffer.isBuffer(bytes) || sha(bytes) !== 'fce9639322543c94f63fc0423ea9c0443d6ac2885d6b7bf9ba608bd33b94a1d0') return bytes;
  const additions = [
    ["const repeatedHebrewTitle = torahData?.hebrewTitle && torahData.hebrewTitle.trim() === torahData.title?.trim();\nconst numeral = repeatedHebrewTitle && torahData.hebrewTitle.trim().match(/^([א-ת]{1,3})\\.$/)?.[1];\nconst numeralLetters = 'אבגדהוזחטיכלמנסעפצקרשת';\nconst numeralValues = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 200, 300, 400];\nconst printedLetterNumber = numeral && [...numeral].reduce((sum, letter) => sum + numeralValues[numeralLetters.indexOf(letter)], 0);\nconst heading = printedLetterNumber ? `${itemName} ${printedLetterNumber}` : torahData?.title;\nconst hebrewHeadingOnly = repeatedHebrewTitle && !printedLetterNumber;\n", ''],
    ["        {torahData.hebrewTitle && !hebrewHeadingOnly && (\n          <div class=\"hebrew-title\" lang=\"he\" dir=\"rtl\">{torahData.hebrewTitle}</div>\n        )}\n        {hebrewHeadingOnly ? <h1 class=\"hebrew-title\" lang=\"he\" dir=\"rtl\">{heading}</h1> : <h1>{heading}</h1>}\n", "        {torahData.hebrewTitle && <div class=\"hebrew-title\">{torahData.hebrewTitle}</div>}\n        <h1>{torahData.title}</h1>\n"],
  ];
  let text = bytes.toString('utf8');
  for (const [after, before] of additions) {
    assert.equal(text.split(after).length, 2, 'EBAY_HEADER_UNIQUE_DELTA');
    text = text.replace(after, () => before);
  }
  const predecessor = Buffer.from(text);
  assert.equal(sha(predecessor), '6743fa0f4d148734562062a893ea387bd50d801a9915cb6d90de7de7d98a434d', 'EBAY_HEADER_WHOLE_INVERSE');
  return predecessor;
}
function restore(relative, bytes) {
  bytes = restoreEbayHeading(relative, bytes);
  bytes = beforeLh18Template(relative, bytes);
  bytes = restoreSichosSiman(relative, bytes);
  bytes = restoreShimosReader(relative, bytes);
  bytes = restoreLostPrincessFilm(relative, bytes);
  bytes = sourceInverse('restore', relative, bytes);
  bytes = optionalGuard.restore(relative, bytes);
  const d = delta.paths[relative];
  if (!d || !Buffer.isBuffer(bytes) || sha(bytes) !== d.afterSHA256) return bytes;
  assert.equal(bytes.length, d.afterBytes, 'XREF_QUERY_AFTER_BYTES:' + relative);
  const s = bytes.toString('utf8');
  assert.equal(s.split(delta.url).length, 2, 'XREF_QUERY_UNIQUE:' + relative);
  const before = Buffer.from(s.replace(delta.url, d.previousURL));
  assert.equal(before.length, d.beforeBytes);
  assert.equal(sha(before), d.beforeSHA256, 'XREF_QUERY_WHOLE_INVERSE:' + relative);
  return before;
}
function requireCurrent(relative, bytes) {
  bytes = restoreEbayHeading(relative, bytes);
  bytes = beforeLh18Template(relative, bytes);
  bytes = restoreSichosSiman(relative, bytes);
  bytes = restoreShimosReader(relative, bytes);
  bytes = restoreLostPrincessFilm(relative, bytes);
  bytes = sourceInverse('requireCurrent', relative, bytes);
  bytes = optionalGuard.requireCurrent(relative, bytes);
  const d = delta.paths[relative];
  assert(d, 'XREF_QUERY_SELECTED_PATH:' + relative);
  assert.equal(sha(bytes), d.afterSHA256, 'XREF_QUERY_REQUIRED_CURRENT:' + relative);
  // The outer admission has already run; restore the authenticated inner body.
  return restore(relative, bytes);
}
module.exports = {restore, requireCurrent, delta};
if (require.main === module) (async () => {
  const root = path.resolve(__dirname, '..'), {execFileSync} = require('node:child_process');
  const {beforeLh18Reader} = require('./reader-lh18-citation-qa.cjs');
  const paths = Object.keys(delta.paths);
  const predecessorCommit = '6a25210908f78164e4b570a9a80db46d49fd1d69', predecessorURL = '/reader-script.js?v=xref-membership-7630cd78fcb4';
  const actual = execFileSync('git', ['grep', '-l', '-z', '-F', 'reader-script.js?v=', 'HEAD', '--', 'src'], {cwd:root})
    .toString().split('\0').filter(Boolean).map(p=>p.slice(5)).filter(p=>p.endsWith('.astro')).sort();
  assert.equal(actual.length, 248);
  assert.equal(sha(actual.join('\n')), 'a04df1b755ef33557e632d32891c8adc9ada75a147fd8335b0f5d12234b0c6f7');
  assert.deepEqual(paths.filter(p=>p.endsWith('.astro')), actual);
  const scan = (needle, area) => execFileSync('git', ['grep', '-l', '-z', '-F', needle, 'HEAD', '--', area], {cwd:root})
    .toString().split('\0').filter(Boolean).map(p=>p.slice(5)).sort();
  // Scan the same recursive .html domain directly, without loading discarded media blobs.
  const staticHTML = scan('reader-script.js?v=', ':(glob)public/**/*.html').filter(p=>p.endsWith('.html'));
  // Operative generator sources, not frozen JSON/HTML fixtures or test assertions.
  const producers = scan('<script src="' + '/reader-script.js?v=', 'scripts')
    .filter(p=>/\.(?:cjs|mjs|js|py)$/.test(p) && !/(?:^|\/)(?:test[-_]|.*\.test\.)/.test(p));
  assert.equal(staticHTML.length, 2);
  assert.equal(producers.length, 8);
  assert.deepEqual(paths.filter(p=>p.startsWith('public/')), staticHTML);
  assert.deepEqual(paths.filter(p=>p.startsWith('scripts/')), producers);
  // Check the current pointing-version pins before replaying this historical,
  // query-only proof on the exact pre-pointing templates.
  const pointing = require('./genesis-30-20-segoal-inverse.cjs');
  const pointingPins = require('./genesis-30-37-patach-admission.json').paths;
  const shoorook = require('./genesis-32-18-shoorook-inverse.cjs');
  let negativeControls = 0;
  for (const relative of paths) {
    const currentBody = fs.readFileSync(path.join(root, relative));
    const beforeEbay = restoreEbayHeading(relative, currentBody);
    let b = beforeLh18Template(relative, beforeEbay);
    const lh18 = b !== beforeEbay;
    if (pointingPins[relative]) {
      const current = restoreShimosReader(relative, b);
      assert.equal(sha(current), shoorook.paths[relative].after, 'SHOOROOK_REQUIRED_CURRENT:' + relative);
      assert.equal(sha(shoorook.restore(relative,current)), pointingPins[relative][1], 'POINTING_REQUIRED_PREDECESSOR:' + relative);
      b = pointing.restore(relative, current);
      assert.notEqual(b, current, 'POINTING_INVERSE_REQUIRED:' + relative);
      const changed = Buffer.concat([current, Buffer.from(' ')]);
      assert.equal(pointing.restore(relative, changed), changed, 'UNADMITTED_POINTING_BYTES');
      negativeControls++;
    }
    const d = delta.paths[relative];
    const queryCurrent = optionalGuard.requireCurrent(relative, sourceInverse('requireCurrent', relative, restoreLostPrincessFilm(relative, restoreShimosReader(relative, restoreSichosSiman(relative, b)))));
    const old = requireCurrent(relative, b);
    const predecessor = execFileSync('git', ['show', predecessorCommit + ':' + relative], {cwd:root,maxBuffer:8*1024*1024});
    assert.equal(predecessor.toString().split(predecessorURL).length, 2);
    assert.deepEqual(Buffer.from(predecessor.toString().replace(predecessorURL, delta.url)), queryCurrent, 'INDEPENDENT_CURRENT_PARENT_QUERY_ONLY:' + relative);
    assert.deepEqual(Buffer.from(queryCurrent.toString().replace(delta.url, predecessorURL)), predecessor, 'CURRENT_PARENT_QUERY_INVERSE:' + relative);
    if (optionalGuard.delta.paths[relative]) {
      const gitGuardOld = execFileSync('git', ['show', optionalGuard.delta.sourceCommit + ':' + relative], {cwd:root});
      assert.deepEqual(queryCurrent, gitGuardOld, 'INDEPENDENT_GIT_GUARD_PREIMAGE:' + relative);
      assert.throws(()=>requireCurrent(relative, queryCurrent), assert.AssertionError, 'MISSING_CURRENT_GUARD'); negativeControls++;
    }
    const gitOld = execFileSync('git', ['show', delta.sourceCommit + ':' + relative], {cwd:root,maxBuffer:8*1024*1024});
    assert.deepEqual(old, gitOld, 'INDEPENDENT_GIT_QUERY_PREIMAGE:' + relative);
    assert.equal(old.toString().split(d.previousURL).length, 2);
    assert.deepEqual(Buffer.from(old.toString().replace(d.previousURL, delta.url)), queryCurrent, 'QUERY_FORWARD:' + relative);
    const corrupt = Buffer.from(b); corrupt[Math.floor(b.length/2)] ^= 1;
    for (const bad of [old, corrupt, Buffer.concat([b,Buffer.from(' ')]), Buffer.from(b.toString().replace(delta.url,delta.url+'-wrong')), Buffer.from(b.toString().replace(delta.url,delta.url+' '+delta.url))]) {
      assert.equal(restore(relative,bad), bad, 'UNADMITTED_QUERY_BYTES');
      assert.throws(()=>requireCurrent(relative,bad), assert.AssertionError); negativeControls++;
    }
    assert.equal(restore('unselected/source',b), b); negativeControls++;
    assert.deepEqual(requireCurrent(relative,b), old, 'FRESH_QUERY_POSITIVE');
    if (relative === ebayReaderPath) {
      assert.notEqual(beforeEbay, currentBody, 'EBAY_CURRENT_HEADER_REQUIRED');
      assert.deepEqual(requireCurrent(relative, currentBody), old, 'EBAY_CURRENT_HEADER_POSITIVE');
      const altered = Buffer.concat([currentBody, Buffer.from(' ')]);
      assert.equal(restore(relative, altered), altered, 'EBAY_UNKNOWN_TEMPLATE_UNCHANGED');
      assert.throws(() => requireCurrent(relative, altered), assert.AssertionError);
      negativeControls++;
    }
    if (lh18) {
      assert.deepEqual(requireCurrent(relative, currentBody), old, 'LH18_CURRENT_TEMPLATE_POSITIVE');
      const extra = Buffer.concat([currentBody, Buffer.from(' ')]);
      assert.equal(restore(relative, extra), extra, 'LH18_UNKNOWN_TEMPLATE_UNCHANGED');
      assert.throws(() => requireCurrent(relative, extra), assert.AssertionError);
      negativeControls++;
    }
  }
  const candidate = beforeLh18Reader('public/reader-script.js', fs.readFileSync(path.join(root,'public/reader-script.js')));
  assert.equal(sha(candidate), delta.runtimeSHA256, 'XREF_RUNTIME_BYTE_BOUND_URL');
  // Actual frozen cache-first workers, warmed with every historical query key.
  // No installed worker, browser, cache policy or global cache name is changed.
  const vm = require('node:vm'), origin='https://ajew.org', warmed=[...new Set(paths.map(p=>delta.paths[p].previousURL)), '/reader-script.js', predecessorURL, '/reader-script.js?v=xref-recognition-947964bb91d9'];
  const workerResults=[];
  for (const worker of ['public/sw.js','public/sw-v2.js']) {
    const listeners={}, store=new Map(warmed.map(u=>[origin+u,new Response('HISTORICAL:'+u)])), network=[];
    const cache={match:async r=>store.get(typeof r==='string'?r:r.url),put:async(r,v)=>store.set(r.url,v),addAll:async()=>{}};
    const box={URL,Response,console,importScripts(){},self:{location:{origin},addEventListener:(k,f)=>listeners[k]=f},caches:{match:cache.match,open:async()=>cache},fetch:async r=>{network.push(r.url);return new Response(candidate);}};
    vm.runInNewContext(fs.readFileSync(path.join(root,worker),'utf8'),box,{filename:worker});
    async function get(u){let result;listeners.fetch({request:{url:origin+u,method:'GET',headers:{get:()=>null}},respondWith:p=>result=p});assert(result);return (await result).text();}
    for (const u of warmed) assert.equal(await get(u),'HISTORICAL:'+u);
    assert.equal(network.length,0,'OLD_KEYS_STAY_CACHED');
    assert.equal(await get(delta.url), candidate.toString());
    assert.deepEqual(network,[origin+delta.url],'FRESH_QUERY_FETCHES_EXACT_RUNTIME');
    await new Promise(r=>setImmediate(r));
    assert.equal(await get(delta.url),candidate.toString());assert.equal(network.length,1,'FRESH_QUERY_REUSED');
    workerResults.push({worker,warmedKeys:warmed.length,newNetworkRequests:network.length});
  }
  console.log(JSON.stringify({gate:'XREF_QUERY_ONLY_CONSERVATION',paths:paths.length,astro:actual.length,staticHTML:2,producers:8,negativeControls,freshPositives:paths.length,runtimeSHA256:sha(candidate),workerResults}));
})().catch(e=>{console.error(e);process.exitCode=1;});
