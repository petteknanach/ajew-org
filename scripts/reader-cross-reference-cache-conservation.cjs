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
// Undo only the reviewed LH10 and LH20 route-template edits, newest first.
// The older LH18, Reader query, and audio/source proofs still see their own bytes.
const lhReaderPath = 'src/pages/reader/likutay-halachos/[part]/[torah].astro';
const lh11ReaderSuccessor = ["d91b6df79c10afe13dddd10987bd1aa3b7bebff1", 19221, "a7616930078d295677ada4f485e74f3484ef85459171fca530829da528e680d9", 18786, "33dccdfe7a0e4d60cd3454498f87c6610d3c93a686aeac37565491b7c6698694", [[5, ["import { bindLh11Teaching, isLh11Teaching, lh11PlainEdition, lh11Transport } from '../../../../lib/lh11-edition.js';"], []], [52, ["let volume11 = null;"], []], [61, ["  volume11 = bindLh11Teaching(part, torah, Astro.url.pathname, raw, torahData);"], []], [69, ["  if (volume11) torahData = lh11Transport(volume11, torahData);"], []], [72, ["  if (isLh11Teaching(part, torah) || isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"], ["  if (isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"]], [83, ["    if (!volume11 && !volume10 && !volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    if (!volume10 && !volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]], [101, ["const structuredSource = volume11 || volume10 || volume18 || volume20;"], ["const structuredSource = volume10 || volume18 || volume20;"]], [123, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume11 ? lh11PlainEdition(volume11) : volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"]], [242, ["          {torahData.segments.filter(seg => !(volume11 || volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["          {torahData.segments.filter(seg => !(volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"]], [272, ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume11={volume11 ?? undefined} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("], ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("]]]];
const lh1ReaderSuccessor = ["fc873ce7062c3de4a3ddd3bfeafa06c0d76351e1", 19784, "051b9d5ec7e43d19eaf3b372893385213cb764ad9c03f1a114708e231621a664", 19221, "a7616930078d295677ada4f485e74f3484ef85459171fca530829da528e680d9", [
  [206, ["          {(torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' || torahData.lh1BookSource?.volume === 1) && <><button class=\"reader-btn\" data-mode=\"english\">English</button><button class=\"reader-btn\" data-mode=\"both\">Both</button></>}"], ["          {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' && <><button class=\"reader-btn\" data-mode=\"english\">English</button><button class=\"reader-btn\" data-mode=\"both\">Both</button></>}"]],
  [243, ["            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)} dir=\"auto\">{seg.lh1Role ? (seg.en || seg.he_nikud).split('\\n')[0].slice(0, 65) : volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"]],
  [274, ["        {torahData.lh1BookSource?.volume === 1 && <p><a href={`/reader/likutay-halachos/volume-1/${torahData.lh1BookSource.studyAid ? '#' + torahData.lh1BookSource.studyAid : ''}`}>Book study aids and supplements</a></p>}"], []],
  [277, ["          <div class:list={['reader-segment-pair', {'lh1-unnumbered': seg.lh1Role}]} id={`seg-${seg.index}`}>"], ["          <div class=\"reader-segment-pair\" id={`seg-${seg.index}`}>"]],
  [279, ["              {!seg.lh1Role && <span class=\"segment-number\">{seg.index}</span>}", "              <p data-nikud={torahData.lh1BookSource?.volume === 1 ? seg.he_nikud : seg.he}>{seg.he}</p>"], ["              <span class=\"segment-number\">{seg.index}</span>", "              <p data-nikud={seg.he}>{seg.he}</p>"]],
  [283, ["              {!seg.lh1Role && <span class=\"segment-number\">{seg.index}</span>}", "              <p>{seg.en || (seg.lh1Role ? '' : 'Translation not yet available')}</p>"], ["              <span class=\"segment-number\">{seg.index}</span>", "              <p>{seg.en || 'Translation not yet available'}</p>"]],
  [363, ["<style>", "  .lh1-unnumbered p { white-space: pre-wrap; }", "</style>"], []],
]];
const lhReaderSuccessors = [
  ["ad2c534a236a87d8e6760b2b78b3964f48c7cec8", 21638, "7e69cdbc059850774bb8d6011196eb9f2d8c299d5d5b71d7f8e044fe203f8aca", 21161, "fa9ebf8a7008721c7190c4d6f14dcc22b5492893357e6b36f1d0ca6c12e927af", [[7, ["import { bindLh1213Teaching, isLh1213Teaching, lh1213PlainEdition, lh1213Transport } from '../../../../lib/lh1213-edition.js';"], []], [55, ["let volume1213 = null;"], []], [66, ["  volume1213 = bindLh1213Teaching(part, torah, Astro.url.pathname, raw, torahData);"], []], [76, ["  if (volume1213) torahData = lh1213Transport(volume1213, torahData);"], []], [81, ["  if (isLh89Teaching(part, torah) || isLh1213Teaching(part, torah) || isLh11Teaching(part, torah) || isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"], ["  if (isLh89Teaching(part, torah) || isLh11Teaching(part, torah) || isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"]], [98, ["    if (!volume1213 && !volume89 && !volume20 && !wholeTopicsEdition) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    if (!volume89 && !volume20 && !wholeTopicsEdition) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]], [116, ["const structuredSource = volume1213 || volume11 || volume10 || volume18 || volume20;"], ["const structuredSource = volume11 || volume10 || volume18 || volume20;"]], [138, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume89 ? lh89PlainEdition(volume89) : volume1213 ? lh1213PlainEdition(volume1213) : volume11 ? lh11PlainEdition(volume11) : volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume89 ? lh89PlainEdition(volume89) : volume11 ? lh11PlainEdition(volume11) : volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"]], [259, ["          {torahData.segments.filter(seg => wholeTopicsEdition ? seg.sourceReference != null || ['unit_heading','embedded_subheading'].includes(seg.sourceRole) : !(volume1213 || volume11 || volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)} dir=\"auto\">{seg.lh1Role ? (seg.en || seg.he_nikud).split('\\n')[0].slice(0, 65) : wholeTopicsEdition ? (seg.sourceReference != null ? `[${seg.sourceReference}]` : (seg.en || seg.he_nikud).split('\\n')[0]) : volume1213 || volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["          {torahData.segments.filter(seg => wholeTopicsEdition ? seg.sourceReference != null || ['unit_heading','embedded_subheading'].includes(seg.sourceRole) : !(volume11 || volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)} dir=\"auto\">{seg.lh1Role ? (seg.en || seg.he_nikud).split('\\n')[0].slice(0, 65) : wholeTopicsEdition ? (seg.sourceReference != null ? `[${seg.sourceReference}]` : (seg.en || seg.he_nikud).split('\\n')[0]) : volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"]], [289, ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} earlierSummaries={earlierSummaries} volume1213={volume1213 ?? undefined} volume11={volume11 ?? undefined} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("], ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} earlierSummaries={earlierSummaries} volume11={volume11 ?? undefined} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("]]]],
  ["9d4ca95358d9d6c44f476045d9c0cae313199929", 21161, "fa9ebf8a7008721c7190c4d6f14dcc22b5492893357e6b36f1d0ca6c12e927af", 21187, "4f8141c5065c56e870ac12e2b72502e4fa833dc86af3d2df98298d32f519e524", [[94, ["    if (!volume89 && !volume20 && !wholeTopicsEdition) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    if (!volume89 && !volume11 && !volume10 && !volume20 && !wholeTopicsEdition) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]]]],
  ["b8b46be93c044d8e7393b76e397a3b51ebb6b3df", 21187, "4f8141c5065c56e870ac12e2b72502e4fa833dc86af3d2df98298d32f519e524", 19784, "051b9d5ec7e43d19eaf3b372893385213cb764ad9c03f1a114708e231621a664", [[5, ["import earlierSummaryBank from '../../../../data/lh6-9-earlier-summaries.json';", "import { bindLh89Teaching, isLh89Teaching, lh89PlainEdition, lh89Transport } from '../../../../lib/lh89-edition.js';"], []], [56, ["let volume89 = null;"], []], [66, ["  volume89 = bindLh89Teaching(part, torah, Astro.url.pathname, raw, torahData);"], []], [75, ["  if (volume89) torahData = lh89Transport(volume89, torahData);"], []], [77, ["  if (isLh89Teaching(part, torah) || isLh11Teaching(part, torah) || isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"], ["  if (isLh11Teaching(part, torah) || isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"]], [82, ["", "const wholeTopicsEdition = part === '2' && [6, 7].includes(torahData?.sourcePublication?.volume)", "  && torahData.sourcePublication.edition === `lh-volume-${torahData.sourcePublication.volume}-finished-bilingual`;", "const earlierSummaries = wholeTopicsEdition || volume89", "  ? (earlierSummaryBank as Record<string, { id: string; title: string; paragraphs: string[] }[]>)[torah] ?? []", "  : [];"], []], [94, ["    if (!volume89 && !volume11 && !volume10 && !volume20 && !wholeTopicsEdition) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    if (!volume11 && !volume10 && !volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]], [134, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume89 ? lh89PlainEdition(volume89) : volume11 ? lh11PlainEdition(volume11) : volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume11 ? lh11PlainEdition(volume11) : volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"]], [237, ["          {(structuredSource || wholeTopicsEdition) && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"], ["          {structuredSource && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"]], [252, ["        {(wholeTopicsEdition || volume89) && <a href={`#${torahData.sourcePublication.units[0].aidAnchor}`}>Summary &amp; study aids</a>}", "        {earlierSummaries.length > 0 && <a href=\"#lh-earlier-summaries\">Earlier translator’s summaries</a>}"], []], [255, ["          {torahData.segments.filter(seg => wholeTopicsEdition ? seg.sourceReference != null || ['unit_heading','embedded_subheading'].includes(seg.sourceRole) : !(volume11 || volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)} dir=\"auto\">{seg.lh1Role ? (seg.en || seg.he_nikud).split('\\n')[0].slice(0, 65) : wholeTopicsEdition ? (seg.sourceReference != null ? `[${seg.sourceReference}]` : (seg.en || seg.he_nikud).split('\\n')[0]) : volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["          {torahData.segments.filter(seg => !(volume11 || volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)} dir=\"auto\">{seg.lh1Role ? (seg.en || seg.he_nikud).split('\\n')[0].slice(0, 65) : volume11 || volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"]], [285, ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} earlierSummaries={earlierSummaries} volume11={volume11 ?? undefined} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("], ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume11={volume11 ?? undefined} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("]], [379, [], [""]]]],
  lh1ReaderSuccessor, lh11ReaderSuccessor,
  ["b6fea7fee22498afa92f7382bad64650b62d62f8", 18786, "33dccdfe7a0e4d60cd3454498f87c6610d3c93a686aeac37565491b7c6698694", 18331, "54e140ec3cb2b63dab0c6c7833f1f601c572346b111262432e45f2853a27b1ca", [
    [5, ["import { bindLh10Teaching, isLh10Teaching, lh10PlainEdition, lh10Transport } from '../../../../lib/lh10-edition.js';"], []],
    [51, ["let volume10 = null;"], []],
    [59, ["  volume10 = bindLh10Teaching(part, torah, Astro.url.pathname, raw, torahData);"], []],
    [66, ["  if (volume10) torahData = lh10Transport(volume10, torahData);"], []],
    [68, ["  if (isLh10Teaching(part, torah) || isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"], ["  if (isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"]],
    [79, ["    if (!volume10 && !volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    if (!volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]],
    [97, ["const structuredSource = volume10 || volume18 || volume20;"], []],
    [119, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume10 ? lh10PlainEdition(volume10) : volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"]],
    [197, ["{structuredSource ? <script is:inline src=\"/unified-audio.js?v=lh18-structured-speech-1\" defer></script> : <script src=\"/unified-audio.js?v=english-device-20261105-r1\" defer></script>}"], ["{(volume18 || volume20) ? <script is:inline src=\"/unified-audio.js?v=lh18-structured-speech-1\" defer></script> : <script src=\"/unified-audio.js?v=english-device-20261105-r1\" defer></script>}"]],
    [219, ["          <button class=\"reader-btn reader-btn-icon\" id=\"btn-search\">{structuredSource ? 'Find' : 'Search'}</button>"], ["          <button class=\"reader-btn reader-btn-icon\" id=\"btn-search\">{(volume18 || volume20) ? 'Find' : 'Search'}</button>"]],
    [222, ["          {structuredSource && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"], ["          {(volume18 || volume20) && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"]],
    [238, ["          {torahData.segments.filter(seg => !(volume10 || volume20) || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume10 || volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["          {torahData.segments.filter(seg => !volume20 || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"]],
    [268, ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume10={volume10 ?? undefined} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("], ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("]],
    [351, ["      {structuredSource ? <script is:inline src=\"/reader-script.js?v=lh18-browser-1\" defer></script> : <script src=\"/reader-script.js?v=xref-recognition-98deb332e54c\" defer></script>}", "      {!structuredSource && <script src=\"/reader-v2.js\" defer></script>}"], ["      {(volume18 || volume20) ? <script is:inline src=\"/reader-script.js?v=lh18-browser-1\" defer></script> : <script src=\"/reader-script.js?v=xref-recognition-98deb332e54c\" defer></script>}", "      {!volume18 && !volume20 && <script src=\"/reader-v2.js\" defer></script>}"]],
  ]],
  ["e114b659c517d772ae99922441ca6e3efaa57fac", 18331, "54e140ec3cb2b63dab0c6c7833f1f601c572346b111262432e45f2853a27b1ca", 18130, "119199c781437564bb4681f3166d4bef9ce791d8fbdfff17df7b0ead214dbe50", [
    [6, ["import { bindLh20Teaching, isLh20Teaching, lh20ProjectionSHA256, lh20Transport } from '../../../../lib/lh20-edition.js';", "import { lh20PlainEdition } from '../../../../lib/reader-plain-availability.mjs';", "import lh20ExportBinding from '../../../../data/lh20-plain-exports.json';"], ["import { bindLh20Teaching, isLh20Teaching, lh20PlainEdition, lh20Transport } from '../../../../lib/lh20-edition.js';"]],
    [114, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(lh20ExportBinding, volume20, lh20ProjectionSHA256) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(volume20) : undefined}>"]],
  ]],
  ["0eb4a6713ea0ad01b2aee3c29b2d091d9e6e6409", 18130, "119199c781437564bb4681f3166d4bef9ce791d8fbdfff17df7b0ead214dbe50", 17530, "dff318f521c8987444955f5387b57a16e44cb27ef0845350ce041fc3f4d4ed2e", [
    [6, ["import { bindLh20Teaching, isLh20Teaching, lh20PlainEdition, lh20Transport } from '../../../../lib/lh20-edition.js';"], []],
    [49, ["let volume20 = null;"], []],
    [56, ["  volume20 = bindLh20Teaching(part, torah, Astro.url.pathname, raw, torahData);"], []],
    [60, ["  if (volume20) torahData = lh20Transport(volume20);"], []],
    [62, ["  if (isLh18Teaching(part, torah) || isLh20Teaching(part, torah)) throw e;"], ["  if (isLh18Teaching(part, torah)) throw e;"]],
    [73, ["    if (!volume20) summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"], ["    summaryEntries = (summaryIndex.items || []).filter((item) => item.part === partNum && (item.torah === torahNum || item.readerAliases?.includes(torahNum)));"]],
    [112, ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume18 ? lh18PlainEdition(volume18) : volume20 ? lh20PlainEdition(volume20) : undefined}>"], ["<Layout title={pageTitle} description={pageDesc} readerPlainEdition={volume18 ? lh18PlainEdition(volume18) : undefined}>"]],
    [190, ["{(volume18 || volume20) ? <script is:inline src=\"/unified-audio.js?v=lh18-structured-speech-1\" defer></script> : <script src=\"/unified-audio.js?v=english-device-20261105-r1\" defer></script>}"], ["{volume18 ? <script is:inline src=\"/unified-audio.js?v=lh18-structured-speech-1\" defer></script> : <script src=\"/unified-audio.js?v=english-device-20261105-r1\" defer></script>}"]],
    [212, ["          <button class=\"reader-btn reader-btn-icon\" id=\"btn-search\">{(volume18 || volume20) ? 'Find' : 'Search'}</button>"], ["          <button class=\"reader-btn reader-btn-icon\" id=\"btn-search\">{volume18 ? 'Find' : 'Search'}</button>"]],
    [215, ["          {(volume18 || volume20) && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"], ["          {volume18 && <button class=\"reader-btn reader-btn-icon\" type=\"button\" data-lh-save=\"\">Save teaching with notes</button>}"]],
    [231, ["          {torahData.segments.filter(seg => !volume20 || ['unit_heading','item_marker','embedded_subheading'].includes(seg.sourceRole)).map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{volume20 ? seg.en.split('\\n')[0] : seg.index}</a></li>"], ["          {torahData.segments.map((seg, i) => (", "            <li><a href={`#seg-${seg.index}`} data-index={String(seg.index)}>{seg.index}</a></li>"]],
    [261, ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume18={volume18 ?? undefined} volume20={volume20 ?? undefined} /> : ("], ["      {torahData.sourcePublication?.schema === 'lh-authenticated-publication-v1' ? <LhPublication data={torahData} volume18={volume18 ?? undefined} /> : ("]],
    [344, ["      {(volume18 || volume20) ? <script is:inline src=\"/reader-script.js?v=lh18-browser-1\" defer></script> : <script src=\"/reader-script.js?v=xref-recognition-98deb332e54c\" defer></script>}", "      {!volume18 && !volume20 && <script src=\"/reader-v2.js\" defer></script>}"], ["      {volume18 ? <script is:inline src=\"/reader-script.js?v=lh18-browser-1\" defer></script> : <script src=\"/reader-script.js?v=xref-recognition-98deb332e54c\" defer></script>}", "      {!volume18 && <script src=\"/reader-v2.js\" defer></script>}"]],
  ]],
];
function restoreLhVolumes(relative, bytes) {
  if (relative !== lhReaderPath || !Buffer.isBuffer(bytes)) return bytes;
  for (const [commit, afterBytes, afterSHA, beforeBytes, beforeSHA, edits] of lhReaderSuccessors) {
    if (sha(bytes) !== afterSHA) continue;
    assert.equal(bytes.length, afterBytes, 'LH_READER_AFTER_BYTES:' + commit);
    const lines = bytes.toString('utf8').split('\n');
    for (const [start, after, before] of edits.slice().reverse()) {
      assert.deepEqual(lines.slice(start, start + after.length), after, 'LH_READER_EXACT_HUNK:' + commit);
      lines.splice(start, after.length, ...before);
    }
    bytes = Buffer.from(lines.join('\n'));
    assert.equal(bytes.length, beforeBytes, 'LH_READER_BEFORE_BYTES:' + commit);
    assert.equal(sha(bytes), beforeSHA, 'LH_READER_WHOLE_INVERSE:' + commit);
  }
  return bytes;
}
function beforeLh18Template(relative, bytes) {
  // Callers for unrelated owners need no Volume 18 fixture.
  if (relative !== lhReaderPath) return bytes;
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
  bytes = beforeLh18Template(relative, restoreLhVolumes(relative, bytes));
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
  bytes = beforeLh18Template(relative, restoreLhVolumes(relative, bytes));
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
  const currentAstro = execFileSync('git', ['grep', '-l', '-z', '-F', 'reader-script.js?v=', 'HEAD', '--', 'src'], {cwd:root})
    .toString().split('\0').filter(Boolean).map(p=>p.slice(5)).filter(p=>p.endsWith('.astro')).sort();
  // The added named LH20 route only uses the separately admitted LH18 browser
  // URL. Account for it explicitly without changing the historical domain.
  const namedLh20 = 'src/pages/reader/likutay-halachos/volume-20/[section].astro';
  const namedSource = fs.readFileSync(path.join(root, namedLh20));
  const admitNamedLh20 = bytes => {
    assert.equal(bytes.length, 2988, 'LH20_NAMED_LENGTH');
    assert.equal(sha(bytes), '113893d6e5c5e2a6c374bf1efb9dbb539569e160c182256ccd53b379e9579fb2', 'LH20_NAMED_SOURCE');
    const source = bytes.toString('utf8');
    assert.equal(source.split('reader-script.js?v=').length, 2, 'LH20_NAMED_SINGLE_RUNTIME');
    assert(source.includes('    <script is:inline src="/reader-script.js?v=lh18-browser-1" defer></script>'), 'LH20_NAMED_RUNTIME');
  };
  admitNamedLh20(namedSource);
  assert.throws(() => admitNamedLh20(Buffer.concat([namedSource, Buffer.from(' ')])), /LH20_NAMED_LENGTH/);
  assert.throws(() => admitNamedLh20(Buffer.from(namedSource.toString().replace('lh18-browser-1', 'lh18-browser-2'))), /LH20_NAMED_SOURCE/);
  assert.deepEqual(currentAstro, [...paths.filter(p=>p.endsWith('.astro')), namedLh20].sort());
  const actual = currentAstro.filter(p => p !== namedLh20);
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
  let negativeControls = 2, lhSuccessorPositives = 0;
  for (const relative of paths) {
    const currentBody = fs.readFileSync(path.join(root, relative));
    const beforeEbay = restoreEbayHeading(relative, currentBody);
    const beforeLhVolumes = restoreLhVolumes(relative, beforeEbay);
    let b = beforeLh18Template(relative, beforeLhVolumes);
    const lh18 = b !== beforeLhVolumes;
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
    if (relative === lhReaderPath) {
      // Physical checkout must be a reviewed deployment tip, not a historical fixture.
      assert(lhReaderSuccessors.slice(0, 1).some(row => row[2] === sha(currentBody)), 'LH_READER_REQUIRED_CURRENT_TIP');
      assert.deepEqual(currentBody, execFileSync('git', ['show', 'HEAD:' + relative], {cwd:root}), 'LH_READER_REQUIRED_HEAD_BYTES');
      const [firstLh20Commit] = lhReaderSuccessors.at(-1);
      const historicalLh18 = execFileSync('git', ['show', firstLh20Commit + '^:' + relative], {cwd:root});
      assert.deepEqual(beforeLhVolumes, historicalLh18, 'LH_READER_INDEPENDENT_GIT_INVERSE');
      // Use real stage bytes; the private volume-10 commit need not be a Git
      // ancestor when testing just the verifier on the already-published LH20 source.
      const stageBytes = [currentBody, ...lhReaderSuccessors.slice(1).map(([commit]) =>
        execFileSync('git', ['show', commit + ':' + relative], {cwd:root}))];
      for (const successor of new Map(stageBytes.map(bytes => [sha(bytes), bytes])).values()) {
        assert.deepEqual(restoreLhVolumes(relative, successor), historicalLh18, 'LH_READER_STAGE_INVERSE');
        const mid = Buffer.from(successor);
        mid[Math.floor(mid.length / 2)] ^= 1;
        const line = successor.toString('utf8').split('\n').find(line => line.startsWith('let volume20 ='));
        assert.equal(line, 'let volume20 = null;');
        for (const modified of [mid, Buffer.concat([successor, Buffer.from(' ')]),
          Buffer.from(successor.toString('utf8').replace(line + '\n', '')),
          Buffer.from(successor.toString('utf8').replace(line, () => line + '\n' + line))]) {
          assert.equal(restore(relative, modified), modified, 'LH_READER_UNADMITTED_BYTES');
          assert.throws(() => requireCurrent(relative, modified), /XREF_QUERY_REQUIRED_CURRENT:/);
          negativeControls++;
        }
        assert.equal(restore('unselected/source', successor), successor, 'LH_READER_WRONG_OWNER');
        negativeControls++;
        assert.deepEqual(requireCurrent(relative, successor), old, 'LH_READER_FRESH_POSITIVE');
        lhSuccessorPositives++;
      }
    }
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
  console.log(JSON.stringify({gate:'XREF_QUERY_ONLY_CONSERVATION',paths:paths.length,astro:actual.length,structuredAstro:currentAstro.length-actual.length,staticHTML:2,producers:8,negativeControls,freshPositives:paths.length,lhSuccessorPositives,runtimeSHA256:sha(candidate),workerResults}));
})().catch(e=>{console.error(e);process.exitCode=1;});
