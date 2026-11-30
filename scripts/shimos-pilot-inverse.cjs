'use strict';
// QA only: replay the single reviewed Shimos pilot delta before historical checks.
// Baseline d1c6d9d98c91ff521522b5f30f368170939c3969.
// Whole current hash + length and literal byte spans; no normalized comparison.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
// [current bytes, current SHA-256, parent bytes, parent SHA-256, descending byte splices]
const rows = new Map([
  ["public/chok-source-reader.js",[34317,"4a6b22bfd4adb11fce80a6a805a3af439f33e565a6dd44e5fe6330cdfd753f6f",33515,"edab4f903dec95cb4d62662827b002b6c6f50dd77cf49539c0d368b6939e4a2f",[[32649,"+mishnasMoharanForVerse(week,slug,chapter,verse)",""],[31238,"  var mishnasMoharanTemplates;\n  function mishnasMoharanForVerse(week, slug, chapter, verse) {\n    if (!mishnasMoharanTemplates) {\n      mishnasMoharanTemplates = new Map();\n      document.querySelectorAll('template[data-mm-chok-week]').forEach(function(template) {\n        var d = template.dataset;\n        var key = JSON.stringify([d.mmChokWeek, d.mmChokBook, d.mmChokChapter, d.mmChokVerse]);\n        var entries = mishnasMoharanTemplates.get(key) || [];\n        entries.push(template);\n        mishnasMoharanTemplates.set(key, entries);\n      });\n    }\n    var key = JSON.stringify([week, slug, String(chapter), String(verse)]);\n    return (mishnasMoharanTemplates.get(key) || []).map(function(template) { return template.innerHTML; }).join('');\n  }\n",""]]]],
  ["src/components/MishnasMoharan.astro",[6693,"48dedc2d30b722510812d85d43cde43fb6e60c59e973e3b57e5191db0ea8bb4f",null,null,null]],
  ["src/data/mishnas-moharan.json",[1658219,"39b01411f205f13de0131b66ef53fb1fbdd36c2607464a5113f130a71764a8c9",null,null,null]],
  ["src/pages/parsha/[slug].astro",[53934,"f4dbfa2fa10ad9936f65fb6135fb7b709c5e3cd376fe87b511b254b9dbb50eea",53811,"0947de38481871c8dfc1dff797bfeb4ace6c29a5b045f137023a1d3209d86f90",[[30537,"      <MishnasMoharan target=\"parsha\" slug={slug} />\r\n",""],[280,"import MishnasMoharan from '../../components/MishnasMoharan.astro';\r\n",""]]]],
  ["src/pages/reader/chok.astro",[47694,"1dfc4fed2c9c3db65dbddb4754c4c0ed34e75bc46c3bde35c070847eeb5d06ee",47597,"dc97be67945d2213df635bd9c3889928aa19215cba6e2b78df2cf81e231d2b44",[[11727,"mishnas-moharan-shimos","chok-live-corrections-20261020"],[10887,"    <MishnasMoharan target=\"chok\" />\n",""],[53,"import MishnasMoharan from '../../components/MishnasMoharan.astro';\n",""]]]],
  ["src/pages/reader/chumash-lh/[part]/[torah].astro",[19128,"f2ec8fa36a7127393c8c8880acb80fa2b3eac46731ba02a9486777de24bf77bf",18906,"4b3663d98c1bc3d999743ad75005cfd6eba7bba6348539df8e32bb6de5865652",[[14796,"      <MishnasMoharan target=\"chumash\" slug={`${partNum}/${torahNum}`} />\n",""],[6468,"      <MishnasMoharan target=\"chumash\" slug={`${partNum}/${torahNum}`} />\n",""],[209,"import MishnasMoharan from '../../../../components/MishnasMoharan.astro';\n",""]]]],
  ["src/pages/reader/tanach-shemos/[part]/[torah].astro",[12758,"95de591ce2d855244f5dc5f80ca234dbcaa76f94df0d996c5b1dcd03b04b688e",12537,"7e617f02d6e5aa49e403e0a44975f625f3512acea1250fe408b5c1cb56dee087",[[8914,"          <MishnasMoharan target=\"chapter\" slug=\"tanach-shemos\" chapter={torahNum} verse={seg.index} />\n          </Fragment>\n",""],[8274,"          <Fragment>\n",""],[284,"import MishnasMoharan from '../../../../components/MishnasMoharan.astro';\n",""]]]],
]);
function accepted(row, bytes) {
  return !!row && Buffer.isBuffer(bytes) && bytes.length === row[0] && sha(bytes) === row[1];
}
function reverse(relative, row, bytes) {
  if (row[4] === null) return null; // Git-absent parent of an exact new member.
  for (const [offset, literal, oldLiteral] of row[4]) {
    const after = Buffer.from(literal), before = Buffer.from(oldLiteral);
    assert.deepEqual(bytes.subarray(offset, offset + after.length), after, 'SHIMOS_LITERAL_INVERSE:' + relative);
    bytes = Buffer.concat([bytes.subarray(0, offset), before, bytes.subarray(offset + after.length)]);
  }
  assert.equal(bytes.length, row[2], 'SHIMOS_PARENT_BYTES:' + relative);
  assert.equal(sha(bytes), row[3], 'SHIMOS_PARENT_PIN:' + relative);
  return bytes;
}
function restore(relative, bytes) {
  const row = rows.get(relative);
  return accepted(row, bytes) ? reverse(relative, row, bytes) : bytes;
}
function requireCurrent(relative, bytes) {
  const row = rows.get(relative);
  assert(accepted(row, bytes), 'SHIMOS_REQUIRED_CURRENT:' + relative);
  return reverse(relative, row, bytes);
}
module.exports = {restore, requireCurrent};
