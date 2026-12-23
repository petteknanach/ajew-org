#!/usr/bin/env python3
"""Verify the compiled, optionally served, Volume 11 conclusion against the DOCX."""
import argparse
from collections import defaultdict
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.request import urlopen
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
ROUTE = '/reader/likutay-halachos/volume-11/conclusion/'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'


class Page(HTMLParser):
    def __init__(self, raw):
        super().__init__()
        self.fields = defaultdict(list)
        self.active = None
        self.ids = set()
        self.roles = defaultdict(dict)
        self.ref = None
        self.links = []
        self.choices = []
        self.plate = None
        self.feed(raw.decode())

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if id_ := a.get('id'):
            if id_ in self.ids and (id_.startswith('psalm-') or a.get('data-source-paragraph')):
                raise AssertionError(f'Duplicate source anchor {id_}')
            self.ids.add(id_)
            if re.fullmatch(r'psalm-\d+-\d+', id_):
                self.ref = id_
        if tag == 'a' and a.get('href'):
            self.links.append(a['href'])
        if tag == 'input' and a.get('name') == 'tikun-language':
            self.choices.append((a.get('value'), 'checked' in a))
        if tag == 'img' and 'data-source-paragraph' in a:
            assert self.plate is None
            self.plate = a
        elif at := a.get('data-source-paragraph'):
            assert self.active is None, at
            self.active = (tag, int(at), [])
            if role := a.get('data-role'):
                assert a.get('lang') == role
                assert a.get('dir') == ('rtl' if role == 'he' else 'ltr')
                if self.ref and tag == 'p':
                    # Anchored verse rows have exactly three source-bearing fields.
                    assert role not in self.roles[self.ref]
                    self.roles[self.ref][role] = int(at)

    def handle_endtag(self, tag):
        if self.active and self.active[0] == tag:
            _, at, content = self.active
            self.fields[at].append(''.join(content))
            self.active = None
        if tag == 'div' and self.ref:
            self.ref = None

    def handle_data(self, data):
        if self.active:
            self.active[2].append(data)


def original_text(docx):
    with ZipFile(docx) as doc:
        body = ET.fromstring(doc.read('word/document.xml')).find(W + 'body')
        assert body is not None
        def take(p):
            return ''.join((node.text or '') if node.tag == W + 't' else '\n'
                           for node in p.iter() if node.tag in (W + 't', W + 'br', W + 'cr')
                           and node.get(W + 'type') not in ('page', 'column'))
        fields = {i: take(body[i]) for i in range(1459, 2010)}
        return {i: value for i, value in fields.items() if value.strip()}, doc.read('word/media/image15.jpeg')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('english_docx', type=Path)
    ap.add_argument('dist', type=Path)
    ap.add_argument('--http', help='Private preview origin')
    args = ap.parse_args()
    data = json.loads((ROOT / 'src/data/lh11-conclusion/conclusion.json').read_bytes())
    assert sha256(args.english_docx.read_bytes()).hexdigest() == data['sources']['English']
    original, source_plate = original_text(args.english_docx)
    html = (args.dist / ROUTE.strip('/') / 'index.html').read_bytes()
    page = Page(html)
    assert page.choices == [('all', True), ('he', False), ('he-Latn', False), ('en', False)]
    assert page.plate is not None and page.plate['data-source-paragraph'] == '2010'
    assert page.plate['src'] == data['pettek']['src']
    assert (page.plate['width'], page.plate['height']) == ('361', '480')
    image = (args.dist / page.plate['src'].strip('/')).read_bytes()
    assert image == source_plate and sha256(image).hexdigest() == data['pettek']['sha256']
    assert list(page.fields) == list(original)
    for at, text in original.items():
        assert '\n'.join(page.fields[at]) == text, at
    assert len(page.roles) == 164
    for id_, roles in page.roles.items():
        assert set(roles) == {'he', 'he-Latn', 'en'}, id_
        assert re.match(r'^' + id_.rsplit('-', 1)[1] + r'\s+[א-ת]', original[roles['he']]), id_
    assert sum(len(values) == 2 for values in page.fields.values()) == 15
    for anchor in ('tikun-haklali', 'transliteration-rules', 'p-1463', 'p-1465', 'p-1977', 'short-prayer',
                   'holy-yearning', 'personal-attention', 'pettek', 'p-1999'):
        assert anchor in page.ids
    assert '#p-1999' in page.links and data['pettek']['src'] in page.links
    assert all(h[1:] in page.ids for h in page.links if h.startswith('#') and h != '#')
    if args.http:
        for path, payload in ((ROUTE, html), (page.plate['src'], image)):
            with urlopen(args.http.rstrip('/') + path, timeout=15) as response:
                assert response.status == 200 and response.read() == payload
    print(f'Verified in source order: {len(original)} exact text paragraphs, {len(page.roles)} verse anchors, notes, four controls and the original Pettek image')


if __name__ == '__main__':
    main()
