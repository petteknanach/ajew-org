'use strict';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {restore, requireCurrent} = require('./chok-shimos-talmud-inverse.cjs');
const root = join(__dirname, '..');
const read = p => readFileSync(join(root,p));
const hash = (b, alg = 'sha256', enc = 'hex') => createHash(alg).update(b).digest(enc);
const mainPath = 'public/chok.js';
const pagePath = 'src/pages/reader/chok.astro';
// Complete visible bodies from the independently reviewed Shimos source replay.
const expected = [
  ['יתרו', 'יום רביעי', 'מציעא', 71, 1, 'גמרא — בבא מציעא דף ע״א ע״א–ע״ב', 3, 14, '03a8e30918cbcc270c679da1b9711a9214cfad0558581924263c9455c0f1c001', 'ccf89be8ff05228872cea1695f26f02a788d6cf8d5ca8bbc7383b6e623e6cac4'],
  ['כי תשא', 'יום שישי', 'נדה', 89, 1, 'גמרא — נדה דף י״ט ע״ב', 1, 4, '7b0e0117b580620fff41f453888e0fbb1d74ae0b5c34c8f8e6c14e1edb4bec9e', '21d865f26c888c2d52cee5da8e2bba4bd0b43bbb1cf2af6ce03a0213057951cc'],
  ['פקודי', 'יום שישי', 'נדה', 119, 2, 'גמרא — נדה דף י״ט ע״ב–כ׳ ע״א', 2, 5, 'e5201bdfaa0331b6f75db8b3859df790275a4399bf43f7c09fd8095fe26e2ad3', '773ae22df60fb9a669a46a3f3b4ab3577d90abcecae71ec7e4af316ca7c078b4'],
];
const physicalRead = read;
async function verify(read = physicalRead) {
  const main = read(mainPath), page = read(pagePath), mainText = main.toString(), pageText = page.toString();
  const pin = `/chok.js?v=${hash(main)}`;
  const sri = `sha384-${hash(main, 'sha384', 'base64')}`;
  const tags = [...pageText.matchAll(/<script\b[^>]*\bsrc="\/chok\.js(?:\?[^" ]*)?"[^>]*>/g)];
  assert.equal(tags.length, 1, 'SHIMOS_TALMUD_ONE_CURRENT_MAIN');
  assert.equal(tags[0][0], `<script is:inline src="${pin}" integrity="${sri}" crossorigin="anonymous" defer>`);
  for (const [relative, current] of [[mainPath, main], [pagePath, page]]) {
    const predecessor = requireCurrent(relative, current);
    assert.notDeepEqual(predecessor, current);
    assert.deepEqual(restore(relative, current), predecessor);
    for (const offset of [0, Math.floor(current.length / 2), current.length - 1]) {
      const bad = Buffer.from(current); bad[offset] ^= 1;
      assert.strictEqual(restore(relative, bad), bad);
      assert.throws(() => requireCurrent(relative, bad), /SHIMOS_TALMUD_REQUIRED_CURRENT/);
    }
    assert.strictEqual(restore(relative, predecessor), predecessor);
    assert.throws(() => requireCurrent(relative, predecessor), /SHIMOS_TALMUD_REQUIRED_CURRENT/);
    assert.strictEqual(restore('foreign-owner', current), current);
    assert.throws(() => requireCurrent('foreign-owner', current), /SHIMOS_TALMUD_REQUIRED_CURRENT/);
  }
  new vm.Script(mainText, {filename: mainPath});
  assert.equal(mainText.split('var shimosTalmud = shimosTalmudSelection(wk, dayE);').length, 2);
  assert.equal(mainText.split('gemaraHTML(d.gemara, vayetzeiFriday, shimosTalmud)').length, 2);
  assert.equal(mainText.split('voiceBox(!shimosTalmud && !biraishisTalmud && !vayetzeiFriday &&').length, 2);
  const start = mainText.indexOf('  var SHIMOS_TALMUD_SELECTIONS = {');
  const end = mainText.indexOf('\n  }', mainText.indexOf('  function gemaraHTML(', start));
  assert(start > 0 && end > start);
  const failFetch = () => assert.fail('selected or rejected exact owner must not fetch fallback');
  const env = vm.createContext({fetchJSON: failFetch, comm: failFetch,
    applyMode: x => x, richText: x => x, esc: x => x, commDetails: (label, body) => `<details class="ck-comm"><summary>${label}</summary>${body}</details>`});
  vm.runInContext(mainText.slice(start, end + 4), env);
  const scheduleBytes = read('public/reader/chok/schedule.json');
  assert.equal(hash(scheduleBytes), '1849b9a7f4df8528f4571905d7be97b343e61fff1fe937932833324783e19b3c');
  const {weeks} = JSON.parse(scheduleBytes);
  const keyOf = (week,day) => `${week}|${day}`;
  const keys = expected.map(([week,day]) => keyOf(week,day));
  assert.deepEqual(Object.keys(env.SHIMOS_TALMUD_SELECTIONS), keys);
  let conserved = 0;
  for (const [week, w] of Object.entries(weeks)) for (const day of Object.keys(w.days)) {
    if (keys.includes(keyOf(week,day))) continue;
    assert.equal(env.shimosTalmudSelection(week,day), null, keyOf(week,day));
    conserved++;
  }
  const extract = (html, name) => [...html.matchAll(new RegExp(`<div class="${name}">([^<]*)</div>`, 'g'))].map(m => m[1]);
  for (const [week,day,masechet,daf,amud,title,ng,nr,hg,hr] of expected) {
    const oldPointer = weeks[week].days[day].gemara;
    assert.deepEqual(oldPointer, {masechet,daf,amud});
    const selected = env.shimosTalmudSelection(week,day);
    const html = await env.gemaraHTML(oldPointer, false, selected);
    assert(html.startsWith(`<details class="ck-layer ck-gemara"><summary>${title}</summary>`));
    assert(html.includes('<details class="ck-comm"><summary>רש״י על הגמרא</summary>'));
    const g = extract(html, 'ck-gemara-line'), r = extract(html, 'ck-comm-body');
    assert.deepEqual([g.length,r.length], [ng,nr]);
    assert.equal(hash(g.join('\n')), hg, `${week} Gemara`);
    assert.equal(hash(r.join('\n')), hr, `${week} Rashi`);
    for (const wrong of [null,{...oldPointer,masechet:'wrong'},{...oldPointer,daf:daf+1},{...oldPointer,amud:3-amud}]) {
      const refused = await env.gemaraHTML(wrong, false, selected);
      assert.match(refused, /^<p class="ck-source-unavailable">[^<]+<\/p>$/);
    }
  }
  console.log(JSON.stringify({gate:'SHIMOS_TALMUD_CURRENT', exactOwners:keys.length, unaffectedScheduleKeys:conserved, stalePointersRejected:keys.length*4, mainSHA256:hash(main), templateSHA256:hash(page)}));
}
module.exports = {verify};
if (require.main === module) verify().catch(error => {console.error(error); process.exitCode=1;});
