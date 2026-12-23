#!/usr/bin/env python3
"""Check the V6–7 Reader, optional generated search, and all four plain formats."""
import argparse
import gzip
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from tempfile import TemporaryDirectory
import unittest

from lh06_07_search import NIKUD, project
from lh_publication_exports import write_publication

ROOT = Path(__file__).resolve().parents[1]
BOOK = 'likutay-halachos'
PART = ROOT/f'public/reader/{BOOK}/part-2'


class Markup(HTMLParser):
    def __init__(self, value):
        super().__init__()
        self.ids = []
        self.images = []
        self.feed(value)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids.append(a['id'])
        if tag == 'img':
            self.images.append(a.get('src'))


def load(path):
    return json.loads(path.read_bytes())


def utf16_slice(text, a, b):
    return text.encode('utf-16-le')[2*a:2*b].decode('utf-16-le')


def verify(generated):
    refs = {6: [], 7: []}
    notes = {6: 0, 7: 0}
    image_paths = set()
    light_he, light_en, shard = {}, {}, {}
    if generated:
        for lane, out in [('he', light_he), ('en', light_en)]:
            with gzip.open(generated/f'public/data/light-search-index-{lane}.json.gz','rt') as io:
                out.update((d['l'],d) for d in json.load(io))
        sr = generated/'public/reader-search'
        shard = {d['p']:load(sr/f'docs/{i}.json') for i,d in enumerate(load(sr/'meta.json')['items'])}
    with TemporaryDirectory(prefix='lh67-plain-') as temp:
        for route in range(1,19):
            d = load(PART/f'halacha-{route}.json')
            v = 6 if route <= 8 else 7
            url = f'/reader/{BOOK}/2/{route}'
            pub = d['sourcePublication']
            assert pub['volume'] == v and d['hasEnglish'] is True
            unit, = pub['units']
            rows = d['segments']
            assert unit['recordIndices'] == [r['index'] for r in rows]
            assert set(unit['recordIndices']).isdisjoint(c['index'] for c in d['legacyAnnotationContext'])
            assert all(re.fullmatch(fr'{d["id"]}:\d+', c['noteKey']) for c in d['legacyAnnotationContext'])
            ht, et, locations = project(d,url)
            if generated:
                assert light_he[url]['x'] == ht and light_en[url]['x'] == et
                assert light_he[url]['m'] == shard[url]['m'] == locations
                assert (shard[url]['he'],shard[url]['en']) == (ht,et)
            for row, location in zip(rows, locations, strict=True):
                i, n, hs, he, es, ee = location
                assert i == row['index']
                assert utf16_slice(ht, hs, he) == ' '.join(NIKUD.sub('',row['he_nikud']).split())
                assert utf16_slice(et, es, ee) == ' '.join(row['en'].split())
                if n:
                    assert row['canonicalAnchor'] == f'lh{v}-ref-{n}'
                    refs[v].append(n)
                    for lane in ('he','en'):
                        source = row['sourceCoordinates'][lane][0]
                        assert source['number'] == n and source['text'] == source['markerLiteral']+source['body']
                notes[v] += len(row['translatorNotes'])
                for note in row['translatorNotes']:
                    s = note['source']
                    assert any(c['p'] == s.get('afterParagraph', s['paragraph']) for c in row['sourceCoordinates']['en'])
            write_publication(temp, d, BOOK, '2', str(route), url)
            out = Path(temp)/BOOK/'2'/str(route)
            raw = load(out/'index.json')
            assert raw['segments'] == rows and raw['sourcePublication'] == pub
            html = (out/'index.html').read_text()
            txt = (out/'index.txt').read_text()
            md = (out/'index.md').read_text()
            page = Markup(html)
            assert len(page.ids) == len(set(page.ids))
            assert unit['aidAnchor'] in page.ids and url in html
            assert set(d['canonicalAnchor'] for d in rows).issubset(page.ids)
            for row in rows:
                for note in row['translatorNotes']:
                    assert note['id'] in page.ids and note['text'] in txt and note['text'] in md
            for diagram in unit['diagrams']:
                assert diagram['url'] in page.images and diagram['url'] in txt and diagram['url'] in md
                assert sha256((ROOT/('public'+diagram['url'])).read_bytes()).hexdigest() == diagram['imageSHA256']
                image_paths.add(diagram['url'])
            if generated and (built := generated/f'dist{url}/index.html').exists():
                human = Markup(built.read_text())
                assert len(human.ids) == len(set(human.ids)), url
                assert set(f'seg-{r["index"]}' for r in rows).issubset(human.ids)
                assert set(f'seg-{c["index"]}' for c in d['legacyAnnotationContext']).issubset(human.ids)
                assert all(diagram['url'] in human.images for diagram in unit['diagrams'])
        assert refs == {6:list(range(100,295)), 7:list(range(100,316))}
        assert notes == {6:40,7:27} and len(image_paths) == 36
        with unittest.TestCase().assertRaisesRegex(ValueError,'Unsupported LH publication route'):
            write_publication(temp,d,BOOK,'2','19',f'/reader/{BOOK}/2/19')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('--generated',type=Path,help='bounded fixture root after the light and sharded search builds')
    verify(args.parse_args().generated)
    print('18 routes: 411 paired references, 67 notes, 36 diagrams, all formats and source anchors')
