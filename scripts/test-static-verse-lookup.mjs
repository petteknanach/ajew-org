import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { loadReference, parseReference } from '../src/lib/reference-static.mjs';

const cases = [
  ['שמואל ב:א', 'II Samuel', '1', null],
  ['שמואל ב-א', 'II Samuel', '1', null],
  ['שמואל ב,א', 'II Samuel', '1', null],
  ['שמואל ב.א', 'II Samuel', '1', null],
  ['שמואל ב א', 'II Samuel', '1', null],
  ['שמואל ב', 'II Samuel', '1', null],
  ['שמואל א:ב', 'I Samuel', '2', null],
  ['שמואל ג:א', 'I Samuel', '3', 1],
  ['מלכים ב:א', 'II Kings', '1', null],
  ['דברי הימים ב:א', 'II Chronicles', '1', null],
  ['בראשית א-א', 'Genesis', '1', 1],
  ['בראשית:א-א', 'Genesis', '1', 1],
  ['בראשית א,א', 'Genesis', '1', 1],
  ['בראשית א:א', 'Genesis', '1', 1],
  ['בראשית 1-1', 'Genesis', '1', 1],
  ['תהלים קיט א', 'Psalms', '119', 1],
  ['תהלים קי״ט:א׳', 'Psalms', '119', 1],
  ['בראשית ט״ו:א', 'Genesis', '15', 1],
  ['ישעיהו:יא:ט', 'Isaiah', '11', 9],
  ['ברכות ה עמוד ב', 'Berakhot', '5b', null],
  ['ברכות:ה', 'Berakhot', '5a', null],
  ['Genesis.1.1', 'Genesis', '1', 1],
  ['Genesis 1:1', 'Genesis', '1', 1],
  ['II Samuel.1', 'II Samuel', '1', null],
  ['Bava Batra 73a', 'Bava Batra', '73a', null],
  ['Bava.Batra.73a', 'Bava Batra', '73a', null],
  ['ברכות.ה.ב', 'Berakhot', '5b', null],
  ['Berakhot.5.b', 'Berakhot', '5b', null],
  ['ברכות ה ע״ב', 'Berakhot', '5b', null],
  ['ברכות ה.', 'Berakhot', '5a', null],
  ['שבת לא.', 'Shabbat', '31a', null],
  ['סוטה ג.', 'Sotah', '3a', null],
  ['ברכות ה׳.', 'Berakhot', '5a', null],
  ['בראשית א - א', 'Genesis', '1', 1],
  ['בראשית', 'Genesis', '1', null],
  ['שמואל . ב׳:א', 'II Samuel', '1', null]
];
for (const [input, book, key, verse] of cases) {
  test(`parses ${input} as ${book}.${key}${verse ? '.' + verse : ''}`, () => {
    assert.deepEqual(parseReference(input), {book, key, verse});
  });
}
for (const [label, book] of [
  ['שמואל ב', 'II Samuel'], ['מלכים ב', 'II Kings'], ['דברי הימים ב', 'II Chronicles'],
  ['שמואל א', 'I Samuel'], ['מלכים א', 'I Kings'], ['דברי הימים א', 'I Chronicles']
]) {
  for (const mark of ['׳', "'", '’']) {
    for (const separator of [':', '-', ',', '.', ' ']) {
      const input = label + mark + separator + 'א';
      test(`keeps the marked ordinal in ${input}`, () => {
        assert.deepEqual(parseReference(input), {book, key: '1', verse: null});
      });
    }
  }
}
for (const input of [
  'שמותים א', 'שמואל ב:לאפס', 'שמואל ב:א:א:א', 'Genesi 1', 'Genesis -1', 'Bava Batra 73c',
  'שמואל ב׳׳:א', 'מלכים ב״:א', 'דברי הימים ב׳א',
  'בראשית -1', 'בראשית 1:-1', 'בראשית 1 --1', 'בראשית 1--1', 'בראשית 1,-1',
  'בראשית-1', 'בראשית - 1', 'בראשית 1 +1', 'בראשית 1. -1',
  'בראשית -א', 'בראשית א:-א', 'בראשית :', 'בראשית א:', 'בראשית 1׳', 'Genesis 1\'1'
]) {
  test(`does not guess a reference for ${input}`, () => assert.equal(parseReference(input), null));
}

for (const [input, wantedRef, wantedAsset, index] of [
  ['שמואל ב׳:א', 'II Samuel.1', '/texts/tanach/ii-samuel/1.json', null],
  ['מלכים ב׳:א', 'II Kings.1', '/texts/tanach/ii-kings/1.json', null],
  ['דברי הימים ב׳:א', 'II Chronicles.1', '/texts/tanach/ii-chronicles/1.json', null],
  ['בראשית א-א', 'Genesis.1.1', '/texts/tanach/genesis/1.json', 1]
]) {
  test(`loads the exact local text for ${input}`, async () => {
    const data = JSON.parse(await readFile(new URL('../public' + wantedAsset, import.meta.url), 'utf8'));
    const catalog = {
      'I Samuel': {'2': 2}, 'II Samuel': {'1': 1}, 'I Kings': {'2': 2}, 'II Kings': {'1': 1},
      'I Chronicles': {'2': 2}, 'II Chronicles': {'1': 1}, Genesis: {'1': 1}
    };
    const requested = [];
    const result = await loadReference(input, catalog, async path => {
      requested.push(path);
      assert.equal(path, wantedAsset);
      return {status: 200, ok: true, json: async () => data};
    });
    assert.deepEqual(requested, [wantedAsset]);
    assert.equal(result.ref, wantedRef);
    assert.equal(result.he, index === null ? data.verses.map(row => `(${row.num}) ${row.he}`).join(' ') : data.verses.find(row => row.num === index).he);
  });
}

for (const input of [
  'בראשית -1', 'בראשית 1:-1', 'בראשית 1-:1', 'בראשית 1::1', 'בראשית 1..1', 'בראשית ...'
]) {
  test(`does not fetch a different passage for ${input}`, async () => {
    const result = await loadReference(input, {Genesis: {'1': 1}}, () => assert.fail('must not fetch'));
    assert.equal(result, null);
  });
}

test('rejects adjacent punctuation pairs at the title and coordinate boundaries', () => {
  for (const a of ['.', ',', ':', '-']) {
    for (const b of ['.', ',', ':', '-']) {
      for (const gap of ['', ' ']) {
        const run = a + gap + b;
        for (const input of [
          `בראשית${run}א`, `בראשית א${run}א`, `בראשית ${run}`,
          `Genesis${run}1`, `Genesis 1${run}1`, `Genesis ${run}`,
          `שמואל${run}ב׳:א`, `ברכות ה${run}ב`, `Berakhot 5${run}b`
        ]) assert.equal(parseReference(input), null, input);
      }
    }
  }
});

test('accepts each single positive separator without changing the locator', () => {
  for (const gap of ['.', ',', ':', ' ', ' . ', ' , ', ' : ']) {
    for (const input of [`בראשית${gap}א${gap}א`, `Genesis${gap}1${gap}1`]) {
      assert.deepEqual(parseReference(input), {book: 'Genesis', key: '1', verse: 1}, input);
    }
  }
});

for (const [input, wantedRef, wantedAsset] of [
  ['ברכות ה.', 'Berakhot.5a', '/texts/bavli/brachot/5a.json'],
  ['שבת לא.', 'Shabbat.31a', '/texts/bavli/shabbat/31a.json'],
  ['סוטה ג.', 'Sotah.3a', '/texts/bavli/sotah/3a.json'],
]) {
  test(`loads the exact amud for the visible label ${input}`, async () => {
    const data = JSON.parse(await readFile(new URL('../public' + wantedAsset, import.meta.url), 'utf8'));
    const [book, daf] = wantedRef.split('.');
    const requests = [];
    const result = await loadReference(input, {[book]: {[daf]: 1}}, async path => {
      requests.push(path);
      return {status: 200, ok: true, json: async () => data};
    });
    assert.deepEqual(requests, [wantedAsset]);
    assert.equal(result.ref, wantedRef);
    assert.equal(result.he, data.text);
  });
}

for (const input of ['ברכות.', 'ברכות ...', 'ברכות ה..', 'ברכות ה .', 'ברכות ה.:', 'ברכות.ה..', 'בראשית א.', 'Genesis.1.']) {
  test(`does not fetch for malformed terminal punctuation in ${input}`, async () => {
    const result = await loadReference(input, {Berakhot: {'1a': 1, '5a': 7}, Genesis: {'1': 1}}, () => assert.fail('must not fetch'));
    assert.equal(result, null);
  });
}
