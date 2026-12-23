#!/usr/bin/env python3
"""Verify the OC apparatus against actual Astro HTML (requires lxml)."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, build_opener, urlopen
from lxml import html

ROOT = Path(__file__).resolve().parents[1]
HOME = '/reader/likutay-halachos'
DEVOTIONAL = {'tikun-haklali', 'short-prayer', 'holy-yearning-soul-factory', 'rabbi-nachman-s-personal-attention'}


def verify(origin):
    class NoRedirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    @cache
    def page(path):
        with urlopen(origin + path, timeout=40) as response:
            return html.fromstring(response.read())

    def absent_indexes(tree, removed):
        assert not tree.xpath('//*[@data-lh11-index-line or contains(concat(" ",normalize-space(@class)," ")," lh10-index-entry ")]')
        assert not removed.intersection(urlsplit(href).path.rstrip('/') for href in tree.xpath('//a/@href'))

    def redirect(path, destination):
        try:
            with build_opener(NoRedirect()).open(origin + path + '/', timeout=30) as response:
                nodes = html.fromstring(response.read()).xpath('//meta[translate(@http-equiv,"REFSH","refsh")="refresh"]/@content')
                assert any(urlsplit(urljoin(origin, item.split('=', 1)[1])).path == destination for item in nodes)
        except HTTPError as e:
            assert e.code == 301 and urlsplit(urljoin(origin, e.headers['Location'])).path == destination, (path,e.code)

    summary_data = json.loads((ROOT/'public'/HOME.lstrip('/')/'summaries/index.json').read_text())['items']
    summary_page = page(HOME+'/summaries/')
    apparatus = json.loads((ROOT/'src/data/lh45-supplements.json').read_text())
    supplement_lines = 0
    for vol, edition in [('4','lh-volume-4-supplied-finals-v3'), ('5','lh-volume-5-en13-he2')]:
        base = f'{HOME}/edition/{vol}'
        directory = base+'/contents/'
        assert directory in page(HOME+'/1/').xpath('//a/@href')
        listing = page(directory)
        assert listing.xpath(f'//*[@data-lh45-directory="{vol}"]')
        assert not listing.xpath('//*[self::a or self::h2][contains(.,"Index of")]')
        for slug, section in apparatus[vol]['sections'].items():
            url = f'{base}/{slug}/'
            assert url in listing.xpath('//a/@href')
            restored = page(url)
            assert restored.xpath(f'//*[@data-lh45-apparatus="{slug}"]')
            for lang, rows in section['groups'].items():
                nodes = restored.xpath(f'//*[@data-lh45-group="{lang}"]//*[@data-lh45-line]')
                assert [(int(node.get('data-lh45-line')), node.text_content().strip()) for node in nodes] == [(r['p'],r['text'].strip()) for r in rows if r['text']], url
                assert restored.xpath(f'//*[@data-lh45-group="{lang}"]//img/@src') == [r['image'] for r in rows if 'image' in r]
                supplement_lines += len(nodes)
        units = [row for row in summary_data if row.get('sourceEdition') == edition]
        assert len(units) == {'4':17, '5':14}[vol]
        route_urls = {row['readerUrl'] for row in units}
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(page, route_urls))
        for aid in units:
            route, anchor = aid['studyAidUrl'].split('#')
            source_unit, = page(route).xpath(f'//details[@id="{anchor}"]')
            assert source_unit.xpath('.//summary')
            assert source_unit.xpath('.//figure//img/@src') == [img['url'] for img in aid['diagrams']]
            assert aid['summaryUrl'] in listing.xpath('//a/@href')
            assert aid['studyAidUrl'] in listing.xpath('//a/@href')
            assert summary_page.xpath(f'//*[@id="{aid["summaryUrl"].split("#")[1]}"]')
            assert directory in page(route).xpath('//a/@href')

    all_removed = set()
    for vol in (10, 11):
        base = HOME+f'/volume-{vol}'
        projection = json.loads((ROOT/f'src/data/lh{vol}-reader.json').read_text())
        removed = {base+'/'+slug for slug in projection['ancillary'] if vol == 11 or slug not in DEVOTIONAL}
        for path in removed:
            redirect(path, base+'/')
        absent_indexes(page(base+'/'), removed)
        all_removed.update(removed)
    absent_indexes(page(HOME+'/2/'), all_removed)
    for i in range(38,49):
        absent_indexes(page(f'{HOME}/2/{i}/'), all_removed)
    search = page('/search-enhanced/')
    assert all(search.xpath(f'//*[@id="lh{vol}-search-pin"]/text()') for vol in (10, 11))
    print(f'Verified {supplement_lines} supplement text rows, 31 summary and aid pairs, {len(all_removed)} retired index redirects, and both search edition pins.')


if __name__ == '__main__':
    verify(sys.argv[1].rstrip('/'))
