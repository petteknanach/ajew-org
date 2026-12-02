#!/usr/bin/env python3
"""Verify the 5782 Karduner edition's roster, source, exports, and optional HTTP render."""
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
        self.ids, self.hrefs, self.text = [], [], []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'a' and a.get('href'):
            self.hrefs.append(a['href'])

    def handle_data(self, text):
        self.text.append(text)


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
    assert index['parts'] == book['parts'] and book['parts'][0]['totalTorahs'] == len(rows)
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
    assert sum(len(s['segments']) for s in sections) == index['totalSegments'] == book['totalSegments']
    print(f'25 Reader entries; 72 pages; {index["totalSegments"]} ordered segments; 35 source-linked notes; original PDF hash verified')

    if opts.artifacts:
        public = opts.artifacts
        shards = read(public / 'reader-search/meta.json')['items']
        assert {s['p'].rstrip('/') for s in shards if s.get('c') == BOOK} == {f'{BASE}/1/{n}' for n in range(1, 26)}
        for n, query in [(3, 'כשמשנים דבור אחד'), (20, 'לגבול'), (24, 'ספור הפגישה'), (25, 'מה טוב חלקנו')]:
            [i] = [i for i, s in enumerate(shards) if s.get('p', '').rstrip('/') == f'{BASE}/1/{n}']
            doc = read(public / f'reader-search/docs/{i}.json')
            assert query in doc['he'], (n, query)
        plain = (public / f'reader-plain/{BOOK}/full.txt').read_text(encoding='utf-8')
        order = re.findall(r'^- .*?https://ajew\.org/reader-plain/' + BOOK + r'/1/(\d+)/index\.txt$', plain, re.M)
        assert list(map(int, order)) == list(range(1, 26)), order
        print('25 canonical search documents and complete plain export in edition order')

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


if __name__ == '__main__':
    main()
