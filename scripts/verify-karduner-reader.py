#!/usr/bin/env python3
"""Verify both Karduner editions, optional derived artifacts and HTTP render."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BOOK = 'yisroel-karduner'
BASE = f'/reader/{BOOK}'
DIR = ROOT / f'public{BASE}'
SHA = '74474b2e4ef307a0d3f4e8d07023b93aae7d32ce89489af84f8baccc3e94c73e'
LABELS = 'א ב ג ד ה ו ז ח ט י יא יב יג יד טו טז יז יח יט כ כא'.split()


def read(path):
    return json.loads(path.read_bytes())


class Markup(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.ids, self.hrefs, self.images = [], [], []
        self.fields = {}
        self.field, self.div_depth = None, 0
        self.source_body = False
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'a' and a.get('href'):
            self.hrefs.append(a['href'])
        if tag == 'img' and a.get('src'):
            self.images.append(a['src'])
        if tag == 'div':
            if 'v11-text' in (a.get('class') or '').split():
                assert self.field is None
                self.field = (int(a['data-index']), a['lang'])
                assert self.field not in self.fields
                self.fields[self.field] = []
            if self.field is not None:
                self.div_depth += 1
        if self.field is not None and tag in ('p', 'h2'):
            self.source_body = True

    def handle_endtag(self, tag):
        if tag in ('p', 'h2'):
            self.source_body = False
        if tag == 'div' and self.field is not None:
            self.div_depth -= 1
            if not self.div_depth:
                self.field = None

    def handle_data(self, text):
        if self.field is not None and self.source_body:
            self.fields[self.field].append(text)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--http', help='Preview or live HTTP origin')
    parser.add_argument('--artifacts', type=Path, help='Public artifact root for search and plain exports')
    opts = parser.parse_args()
    index = read(DIR / 'index.json')
    source = index['source']
    assert index['hasHebrew'] is True and index['hasEnglish'] is False
    assert source['sha256'] == SHA == hashlib.sha256((DIR / 'source.pdf').read_bytes()).hexdigest()
    assert source['pdfPages'] == 72 and source['publisher'] == 'עמותת ״מלא וגדיש״'
    rows = index['torahs']
    assert [r['number'] for r in rows] == list(range(1, 26))
    catalog = read(ROOT / 'public/reader/catalog.json')
    [book] = [r for r in catalog['books'] if r['id'] == BOOK]
    current = DIR / 'part-2'
    v11 = read(current / 'index.json')
    assert [r['part'] for r in book['parts']] == [2, 1]
    assert book['parts'][0] == v11['parts'][0]
    assert all(book['parts'][1][k] == index['parts'][0][k] for k in ('part', 'indexUrl', 'totalTorahs', 'prefix'))
    assert book['hasHebrew'] is book['hasEnglish'] is True
    assert [r['number'] for r in v11['torahs']] == list(range(1, 27))
    new_sections = [read(current / r['file']) for r in v11['torahs']]
    figures, calls = {}, set()
    for sec in new_sections:
        n = sec['torah']
        assert sec['id'] == f'{BOOK}-2-{n}' and sec['part'] == 2
        segs = sec['segments']
        assert [s['index'] for s in segs] == list(range(1, len(segs) + 1))
        footnotes = {s['noteNumber']: s for s in segs if s['kind'] == 'note'}
        seen_calls = set()
        for s in segs:
            if img := s.get('figure'):
                assert img['src'] not in figures
                raw = (current / img['src'].rsplit('/', 1)[1]).read_bytes()
                assert hashlib.sha256(raw).hexdigest() == img['sha256']
                figures[img['src']] = raw
            refs = s.get('noteRefs', {})
            assert [m['number'] for m in refs.get('he', [])] == [m['number'] for m in refs.get('en', [])]
            for lang, markers in refs.items():
                for m in markers:
                    number, offset = m['number'], m['offset']
                    token = f'[{number}]'
                    assert s[lang][offset:offset + len(token)] == token
                    assert footnotes[number]['back'] == s['index']
                    assert (lang, number) not in seen_calls and (lang, number) not in calls
                    seen_calls.add((lang, number))
        assert seen_calls == {(lang, number) for lang in ('he', 'en') for number in footnotes}
        calls.update(seen_calls)
    assert len(figures) == 8 and calls == {(lang, n) for lang in ('he', 'en') for n in range(1, 36)}
    assert sum(bool(s.get('he') or s.get('en')) for sec in new_sections for s in sec['segments']) == v11['totalSegments'] == 574
    print('26 Volume 11 entries; 574 text rows; 35 bilingual note bindings; eight original assets verified')
    sections = [read(DIR / r['file']) for r in rows]
    assert [r['printedLabel'] for r in sections[2:23]] == LABELS
    assert [s['pdfPage'] for s in sections[0]['segments']] == [1, 1]
    assert sections[23]['pdfPages'] == list(range(54, 72))
    assert sections[24]['pdfPages'] == [72]
    seen, markers = [], []
    note_pages, cite_pages = {}, {}
    note_links = {}
    text = (DIR / 'complete-he.txt').read_text(encoding='utf-8')
    cursor = 0
    for row, sec in zip(rows, sections, strict=True):
        n = row['number']
        assert sec['id'] == f'{BOOK}-1-{n}' and sec['part'] == 1 and sec['torah'] == n
        segs = sec['segments']
        assert [s['index'] for s in segs] == list(range(1, len(segs) + 1))
        pg = [s['pdfPage'] for s in segs]
        assert pg == sorted(pg) and sec['pdfPages'] == sorted(set(pg)) == row['pdfPages']
        seen.extend(pg)
        for s in segs:
            if number := s.get('noteNumber'):
                assert number not in note_pages
                note_pages[number] = s['pdfPage']
                note_links.setdefault(str(number), {})['note'] = [n, s['index']]
            for number in s.get('noteRefs', []):
                assert number not in cite_pages
                cite_pages[number] = s['pdfPage']
                note_links.setdefault(str(number), {})['ref'] = [n, s['index']]
            assert 'en' not in s and not re.search('[\ufff9-\ufffd]', s['he'])
            if 'unpairedMarker' in s:
                markers.append((s['pdfPage'], s['unpairedMarker']))
            cursor = text.index(s['he'], cursor) + len(s['he'])
    assert seen == sorted(seen) and sorted(set(seen)) == list(range(1, 73))
    assert note_pages == cite_pages and set(note_pages) == set(range(1, 36)) and markers == [(8, 1)]
    assert index['noteLinks'] == note_links
    assert sum(len(s['segments']) for s in sections) == index['totalSegments']
    assert book['totalSegments'] == index['totalSegments'] + v11['totalSegments']
    print(f'25 Reader entries; 72 pages; {index["totalSegments"]} ordered segments; 35 source-linked notes; original PDF hash verified')

    if opts.artifacts:
        public = opts.artifacts
        shards = read(public / 'reader-search/meta.json')['items']
        routes = {f'{BASE}/{part}/{n}' for part in (1, 2) for n in range(1, 26)}
        actual = [s['p'].rstrip('/') for s in shards if s.get('c') == BOOK]
        assert len(actual) == len(routes) and set(actual) == routes
        for n, query in [(3, 'כשמשנים דבור אחד'), (20, 'לגבול'), (24, 'ספור הפגישה'), (25, 'מה טוב חלקנו')]:
            [i] = [i for i, s in enumerate(shards) if s.get('p', '').rstrip('/') == f'{BASE}/1/{n}']
            doc = read(public / f'reader-search/docs/{i}.json')
            assert query in doc['he'], (n, query)
        plain = (public / f'reader-plain/{BOOK}/full.txt').read_text(encoding='utf-8')
        for sec in new_sections[:25]:
            n = sec['torah']
            [i] = [i for i, s in enumerate(shards) if s.get('p', '').rstrip('/') == f'{BASE}/2/{n}']
            doc = read(public / f'reader-search/docs/{i}.json')
            assert [m[0] for m in doc['m']] == [s['index'] for s in sec['segments']]
            assert doc['en'] and (doc['he'] or not sec['hasHebrew'])
            for edition in (1, 2):
                item = read(public / f'reader-plain/{BOOK}/{edition}/{n}/index.json')
                assert item['sourceUrl'].rstrip('/') == f'{BASE}/{edition}/{n}'
        order = re.findall(r'^- .*?https://ajew\.org/reader-plain/' + BOOK + r'/(\d+)/(\d+)/index\.txt$', plain, re.M)
        assert order == [('2', str(n)) for n in range(1, 26)], order
        print('50 canonical search documents with Volume 11 segment locations; both plain section rosters and Volume 11 aggregate verified')

    if opts.http:
        origin = opts.http.rstrip('/')
        def load(path):
            with urlopen(origin + path, timeout=25) as response:
                assert response.status == 200
                return response.read()
        def rendered(sec):
            n = sec['torah']
            m = Markup(load(f'{BASE}/1/{n}/').decode())
            assert {x for x in m.ids if x.startswith('pdf-page-')} == {f'pdf-page-{p}' for p in sec['pdfPages']}, n
            segs = sec['segments']
            assert {f'seg-{s["index"]}' for s in segs}.issubset(m.ids), n
            for s in segs:
                if number := s.get('noteNumber'):
                    owner, _ = note_links[str(number)]['ref']
                    assert ('' if owner == n else f'{BASE}/1/{owner}/') + f'#ref-{number}' in m.hrefs
                for number in s.get('noteRefs', []):
                    owner, idx = note_links[str(number)]['note']
                    assert m.ids.count(f'ref-{number}') == 1
                    assert ('' if owner == n else f'{BASE}/1/{owner}/') + f'#seg-{idx}' in m.hrefs
            return n
        with ThreadPoolExecutor(max_workers=4) as pool:
            assert list(pool.map(rendered, sections)) == list(range(1, 26))
        directory = Markup(load(f'{BASE}/1/').decode())
        assert {r.rstrip('/') for r in directory.hrefs if re.fullmatch(BASE + r'/1/\d+/?', r)} == {f'{BASE}/1/{n}' for n in range(1, 26)}
        assert (DIR / 'complete-he.txt').read_bytes() == load(f'{BASE}/complete-he.txt')
        assert hashlib.sha256(load(f'{BASE}/source.pdf')).hexdigest() == SHA
        print('All 25 HTTP Reader entries, directory, notes, original PDF, and text download verified')

        assert f'{BASE}/2/' in load(f'{BASE}/').decode()
        assert f'{BASE}/2/' in directory.hrefs
        current_directory = Markup(load(f'{BASE}/2/').decode())
        assert f'{BASE}/1/' in current_directory.hrefs
        assert {r for r in current_directory.hrefs if re.fullmatch(BASE + r'/2/\d+/', r)} == {r['url'] for r in v11['torahs']}
        for sec in new_sections:
            html = Markup(load(f'{BASE}/2/{sec["torah"]}/').decode())
            expected_fields = {}
            for s in sec['segments']:
                assert html.ids.count(f'seg-{s["index"]}') == 1
                if img := s.get('figure'):
                    assert html.images.count(img['src']) == 1
                if n := s.get('noteNumber'):
                    assert html.ids.count(f'note-{n}') == 1 and html.hrefs.count(f'#note-{n}') == 2
                    assert html.hrefs.count(f'#seg-{s["back"]}') >= 2
                for lang in ('he', 'en'):
                    if text := s.get(lang):
                        for m in reversed(s.get('noteRefs', {}).get(lang, [])):
                            pos, number = m['offset'], str(m['number'])
                            text = text[:pos] + number + text[pos + len(number) + 2:]
                        expected_fields[s['index'], lang] = text
            assert {key: ''.join(chunks) for key, chunks in html.fields.items()} == expected_fields, sec['id']
        for url, raw in figures.items():
            assert load(url) == raw
        print('All 26 Volume 11 HTTP entries, stable anchors, bilingual note links, original asset bytes and edition navigation verified')


if __name__ == '__main__':
    main()
