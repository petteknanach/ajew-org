#!/usr/bin/env python3
"""Check the actual Astro static output against all Volume 2/3 Reader records."""
import argparse
import hashlib
import json
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
BOOK = '/reader/likutay-halachos/'


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids, self.refs, self.links, self.images = Counter(), [], [], []
        self.cues, self.texts, self.notes = [], [], []
        self.active = None
        self.ignore_call = False
        self.feed(path.read_text(encoding='utf-8'))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if 'id' in a:
            self.ids[a['id']] += 1
        if 'data-paragraph-reference' in a:
            self.refs.append(int(a['data-paragraph-reference']))
        if tag == 'a':
            self.links.append(a.get('href',''))
            if 'data-note-call' in a:
                self.ignore_call = True
                assert self.active is not None
                self.cues.append([a['id'], a['href'], len(''.join(self.active))])
        if tag == 'img' and a.get('src','').startswith(BOOK+'publication/'):
            self.images.append(a)
        if 'data-source-text' in a:
            self.active = []
        if 'data-note-text' in a:
            self.active = []
            self.in_note = True

    def handle_data(self, data):
        if self.active is not None and not self.ignore_call:
            self.active.append(data)

    def handle_endtag(self, tag):
        if tag == 'a':
            self.ignore_call = False
        if tag == 'span' and self.active is not None:
            self.texts.append(''.join(self.active))
            self.active = None
        if tag == 'p' and self.active is not None and getattr(self, 'in_note', False):
            self.notes.append(''.join(self.active))
            self.active = None
            self.in_note = False


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path)
    args = parser.parse_args()
    dist = args.dist
    base = dist / BOOK.lstrip('/')
    pages, roles = {}, Counter()
    for vol in (2,3):
        data = json.loads((ROOT / f'src/data/lh23-v{vol}.json').read_bytes())
        counters = Counter()
        for sec in data['sections']:
            roles[sec['kind']] += 1
            page_url = f'{BOOK}publication/{vol}/{sec["slug"]}/'
            page = pages[page_url] = Page(dist / page_url[1:] / 'index.html')
            assert all(count == 1 for count in page.ids.values()), page_url
            rows = [r for g in sec['groups'] for lang in ('he','en') for r in g[lang]]
            assert page.texts == [r['text'] for r in rows if r['text'].strip()], page_url
            assert page.refs == [g['ref'] for g in sec['groups'] if 'ref' in g], page_url
            assert all(page.ids[f'p-{ref}'] == 1 for ref in page.refs), page_url
            assert len(page.images) == sum(len(r.get('figures',[])) for r in rows), page_url
            for asset, fig in zip(page.images, (f for r in rows for f in r.get('figures',[]))):
                assert (asset['src'],int(asset['width']),int(asset['height']),asset['alt']) == (fig['src'],fig['width'],fig['height'],fig['caption'])
                assert hashlib.sha256((dist/fig['src'][1:]).read_bytes()).hexdigest() == fig['sha256']
                assert fig['src'] in page.links
            calls = [m for r in rows for m in r.get('marks',[]) if 'note' in m]
            assert page.cues == [[f'fnref-{m["note"]}',f'#fn-{m["note"]}',m['start']] for m in calls]
            assert page.notes == [n['text'] for m in calls for n in data['notes'][str(m['note'])]]
            assert all(f'#fnref-{m["note"]}' in page.links for m in calls)
            counters.update(pairs=len(page.refs), notes=len(calls), diagrams=len(page.images), paragraphs=len(page.texts))
        assert (counters['pairs'],counters['notes'],counters['diagrams']) == {2:(453,8,14),3:(637,0,6)}[vol]
        print(f'V{vol} built: {dict(counters)}')
    assert roles == {'front':2,'teaching':12,'summary':10,'study-aid':10,'appendix':8}, roles
    assert {p.parent for p in (base/'publication').glob('*/*/index.html')} == {dist/p[1:] for p in pages}
    for href in (*pages, BOOK+'1/',BOOK+'summaries/'):
        page = pages[href] if href in pages else Page(dist / href[1:] / 'index.html')
        found = 0
        for link in page.links:
            u = urlsplit(link)
            if u.path in pages and not u.netloc:
                found += 1
                assert not u.fragment or pages[u.path].ids[u.fragment] == 1, (href,link)
            if u.path.startswith(BOOK+'publication/') and not u.netloc:
                assert u.path in pages or (dist/u.path[1:]).is_file(), (href,link)
        assert found, href
    for route in range(18,29):
        links = json.loads((ROOT/'src/data/lh23-links.json').read_bytes())[str(route)]
        summary = Page(base/'summaries'/'index.html')
        assert links['url'] in summary.links
        if 'summary' in links:
            assert links['summary'] in summary.links and links['study-aid'] in summary.links
    print(f'{len(pages)} publication routes; exact source DOM text, note offsets and diagram bytes; no print-index routes')


if __name__ == '__main__':
    main()
