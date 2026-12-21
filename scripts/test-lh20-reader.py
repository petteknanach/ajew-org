#!/usr/bin/env python3
"""Verify Volume 20 against real Astro HTTP. Run with a local dev server URL."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
BASE = '/reader/likutay-halachos'
HOME = BASE+'/volume-20'


class HTML(HTMLParser):
    def __init__(self, raw):
        super().__init__()
        self.ids = Counter()
        self.links = Counter()
        self.images = Counter()
        self.sources = Counter()
        self.notes = Counter()
        self.feed(raw.decode())

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if ident := a.get('id'):
            self.ids[ident] += 1
        if tag == 'a' and (href := a.get('href')):
            self.links[href] += 1
        if tag == 'img' and (src := a.get('src')):
            self.images[src] += 1
        if owner := a.get('data-source-owner'):
            self.sources[owner] += 1
        if tag == 'aside' and a.get('role') == 'doc-footnote':
            self.notes[a['id']] += 1


def main(origin):
    def get(path):
        with urlopen(origin+path, timeout=80) as reply:
            assert reply.status == 200, path
            return reply.read()

    data = json.loads((ROOT/'src/data/lh20-reader.json').read_bytes())
    routes = data['routes']
    assert list(routes) == [str(i) for i in range(19,35)]
    teaching = {x['url']:x for x in [*routes.values(),*data['additionalTeaching'].values()]}
    ancillary = {x['url']:x for x in data['ancillary'].values()}
    path_list = [*teaching,*ancillary,HOME+'/',BASE+'/4/',BASE+'/4/18',BASE+'/4/35',BASE+'/3/66']
    with ThreadPoolExecutor(max_workers=4) as pool:
        pages = dict(zip(path_list, pool.map(lambda p: HTML(get(p)), path_list)))
        assets = {v['url']:v['sha256'] for v in data['media'].values()}
        bodies = dict(zip(assets, pool.map(get, assets)))
    assert all(sha256(body).hexdigest() == assets[p] for p,body in bodies.items())
    for p in (BASE+'/4/18',BASE+'/4/35',BASE+'/3/66'):
        assert not any(x.startswith('lh20-') for x in pages[p].ids), p
        assert pages[p].ids['btn-search'] == 1, p
    refs = Counter()
    notes = Counter()
    legacy = Counter()
    aid_count = 0
    for path, chapter in teaching.items():
        page = pages[path]
        assert page.sources == Counter(row['sourceOwner'] for row in chapter['segments']), path
        assert all(page.ids[m['anchor']] == 1 for m in chapter['members'].values()), path
        for row in chapter['segments']:
            assert page.ids['seg-'+row['index']] == page.ids[row['canonicalAnchor']] == 1, (path,row['index'])
            if row['sourceReference'] is not None:
                refs[row['sourceReference']] += 1
            for foot in row['sourceFootnotes']:
                notes[foot['number']] += 1
                assert page.links[foot['href']] >= 1, foot
                target = urlsplit(foot['href'])
                assert pages[target.path].notes[target.fragment] == 1 and pages[target.path].links[foot['callHref']] >= 1, foot
        for context in chapter['legacyAnnotationContext']:
            assert page.ids['seg-'+str(context['index'])] == 1, path
            legacy[context['noteKey']] += 1
        if aid := chapter['aid']:
            assert page.ids[aid['anchor']] == 1 and len(aid['diagrams']) == 2, path
            assert all(page.links[d['asset']['url']] >= 1 and page.images[d['asset']['url']] == 1 for d in aid['diagrams']), path
            aid_count += 1
        assert all(page.links[p] >= 1 for p in chapter['navigation'].values()), path
    assert refs == Counter(range(100,548)) and notes == Counter(range(1,122))
    assert len(legacy) == 186 and set(legacy.values()) == {1} and aid_count == 16
    assert teaching[BASE+'/4/22']['segments'][-1]['sourceReference'] == 320
    continuation = teaching[BASE+'/4/23']
    assert continuation['segments'][0]['sourceRole'] == 'embedded_subheading'
    assert (continuation['segments'][1]['en'],continuation['segments'][1]['he_nikud']) == ('36','אות ל')
    assert continuation['segments'][2]['sourceReference'] == 321
    links_checked = 0
    for path in [*teaching,*ancillary,HOME+'/']:
        for string, count in pages[path].links.items():
            link = urlsplit(string)
            if link.fragment.startswith('lh20-'):
                assert not link.netloc and not link.scheme, (path,string)
                assert pages[link.path or path].ids[link.fragment] == 1, (path,string)
                links_checked += count
        for ident, count in pages[path].ids.items():
            if re.match(r'lh20-|seg-v20-',ident):
                assert count == 1, (path,ident,count)
    assert all(pages[HOME+'/'].links[p] >= 1 for p in teaching)
    assert all(pages[BASE+'/4/'].links[p] >= 1 for p in [*teaching,HOME+'/'])
    print(f'{len(teaching)} teaching URLs, {len(ancillary)} apparatus URLs, {len(refs)} pairs, {len(notes)} reciprocal notes, '
          f'{len(legacy)} legacy anchors, {aid_count} aids, {len(assets)} byte-exact images, {links_checked} source-fragment link occurrences')


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('origin', help='Astro server origin, e.g. http://127.0.0.1:4397')
    main(args.parse_args().origin.rstrip('/'))
