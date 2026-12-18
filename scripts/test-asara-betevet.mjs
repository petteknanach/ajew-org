import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = p => fs.readFileSync(new URL('..' + p, import.meta.url), 'utf8');
const mentions = JSON.parse(read('/src/data/asara-betevet-mentions.json'));
const page = read('/src/pages/asara-betevet.astro');
const refs = read('/src/pages/asara-betevet/references.astro');
const home = read('/src/pages/index.astro');
const doorway = read('/src/components/AsaraBeTevetDoorway.astro');

const links = mentions.flatMap(g => g.links);
const breslov = mentions.filter(g => g.category === 'Breslov');
const wider = mentions.filter(g => g.category === 'Wider library');
assert.equal(mentions.length, 18, '18 collections');
assert.equal(links.length, 37, '37 passages naming 10 Tevet');
assert.equal(breslov.reduce((n, g) => n + g.links.length, 0), 32, '32 Breslov passages');
assert.equal(wider.reduce((n, g) => n + g.links.length, 0), 5, '5 wider-library passages');
assert.ok(links.every(l => l.url.startsWith('/reader/')), 'Reader links only');
assert.ok(links.every(l => !/\/letter-|\/story-/.test(l.url)), 'canonical route parameters');
assert.equal(new Set(links.map(l => l.url)).size, links.length, 'no duplicate routes');
assert.ok(links.some(l => l.url === '/reader/likutay-halachos/1/32' && l.he.includes('עשרה בטבת')));
assert.ok(links.some(l => l.url === '/reader/parparos-lechochma/1/49' && l.he.includes('עשרה בטבת')));
assert.ok(links.some(l => l.url === '/reader/alim-litrufa/2/128'));

for (const marker of ['#fast', '#yahrzeit', '#customs', '#letters', '#library', '/reader/likutay-halachos/1/32/#seg-4000222', '/reader/parparos-lechochma/1/49/#seg-36', '/reader/saba-tape-transcripts/1/113-a/#seg-4', '/reader/yimay-shmuel/1/15/#seg-10', '/reader/alim-litrufa/2/128/', '/asara-betevet/references/']) {
  assert.ok(page.includes(marker), `page includes ${marker}`);
}
assert.ok(page.includes('10 Tevet 5787 begins Saturday night, 19 December 2026'));
assert.ok(refs.includes('10 Tevet in the Hebrew sources'));
assert.ok(refs.includes('groups.filter') || refs.includes('category ==='));
assert.ok(home.includes("import AsaraBeTevetDoorway") && home.includes('<AsaraBeTevetDoorway />'));
assert.ok(!home.includes('ChanukaDoorway'), 'homepage Chanuka button replaced');
assert.ok(page.includes('href="/chanuka/"'), 'displaced Chanuka page remains discoverable');
assert.ok(doorway.includes('href="/asara-betevet/"') && doorway.includes('הילולת רבי נתן'));

console.log('Asara B\'Tevet page tests passed:', links.length, 'mentions in', mentions.length, 'collections');
