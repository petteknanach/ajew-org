#!/usr/bin/env python3
"""Check real combined Part 2 Astro output and generated search/plain artifacts."""
import argparse
import gzip
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
READER = '/reader/likutay-halachos'


def load(path):
    return json.loads(path.read_bytes())


def dom(path):
    return BeautifulSoup(path.read_bytes(), 'html.parser', from_encoding='utf-8')


def compact(text):
    return ' '.join(text.split())


def utf16_piece(text, start, end):
    return text.encode('utf-16-le')[2 * start:2 * end].decode('utf-16-le')


def run(dist, artifacts):
    bank = load(ROOT / 'src/data/lh6-9-earlier-summaries.json')
    assert set(bank) == {str(n) for n in range(1, 23)}
    public = artifacts / 'public'
    meta = load(public / 'reader-search/meta.json')['items']
    owners = {item['p']: i for i, item in enumerate(meta)}
    light = {lang: {doc['l']: doc for doc in json.loads(gzip.decompress(
        (public / f'data/light-search-index-{lang}.json.gz').read_bytes()))}
        for lang in ('he', 'en')}
    summary_index = dom(dist / READER[1:] / 'summaries/index.html')
    directory = dom(dist / READER[1:] / '2/index.html')
    counts = Counter()
    expected_links = set()
    for n in range(1, 39):
        url = f'{READER}/2/{n}'
        page = dom(dist / url[1:] / 'index.html')
        actual = page.select_one('#lh-earlier-summaries')
        groups = bank.get(str(n), [])
        assert bool(actual) == bool(groups), url
        if n == 38:
            assert not page.select_one('a[href="#lh-earlier-summaries"]')
            assert not any('#lh-earlier-summaries' in node['href'] for node in summary_index.select(f'a[href^="{url}#"]'))
            continue
        chapter = page.select_one('[data-lh-publication]')
        assert chapter is not None, url
        data = json.loads(page.select_one('#lh-publication-data').string)
        assert not chapter.select('[data-print-index], .lh-print-index'), url
        labels = [str(s['sourceReference']) for s in data['segments'] if s.get('sourceReference') is not None]
        assert [p.get_text() for p in chapter.select('.segment-he .lh-published-reference')] == [f'[{r}]' for r in labels], url
        assert [p.get_text() for p in chapter.select('.segment-en .lh-published-reference')] == [f'[{r}]' for r in labels], url
        for s in data['segments']:
            owner = chapter.find(id=f"seg-{s['index']}")
            assert owner and owner.find(id=s['canonicalAnchor']), (url, s['index'])
            for note in s.get('translatorNotes', []) + s.get('sourceQualifications', []):
                assert owner.find(id=note['id']).get_text() == note['text'], (url, note['id'])
                counts['notes'] += 1
        for unit in data['sourcePublication']['units']:
            aid_anchor = unit['aidAnchor']
            expected_links.add(url + '#' + aid_anchor)
            aid_path = chapter.find(id=aid_anchor).select_one('.lh-aid-path')
            position = 'sourceParagraph' if unit.get('aidOrder') else 'p'
            expected = [(aid[position], 'text', aid.get('displayText', aid['text'])) for aid in unit['editorialAids']]
            expected += [(fig[position], 'figure', fig) for fig in unit['diagrams']]
            children = aid_path.find_all(recursive=False)
            assert len(children) == len(expected), (url, aid_anchor)
            for node, (_, kind, value) in zip(children, sorted(expected, key=lambda item: item[0])):
                if kind == 'text':
                    assert node.name in ('p', 'h3') and node.get_text() == value, (url, aid_anchor)
                    counts['aid rows'] += 1
                else:
                    img = node.find('img')
                    assert node['id'] == value['id'] and img['src'] == value['url'] and img['alt'] == value['title'], (url, aid_anchor)
                    assert int(img['width']) > 0 and int(img['height']) > 0 and (dist / img['src'][1:]).read_bytes().startswith(b'\x89PNG\r\n\x1a\n')
                    counts['diagrams'] += 1
        if groups:
            assert [section['id'] for section in actual.find_all('section', recursive=False)] == [group['id'] for group in groups]
            assert page.select_one('a[href="#lh-earlier-summaries"]'), url
            expected_links.add(url + '#lh-earlier-summaries')
            for group in groups:
                section = actual.find(id=group['id'])
                assert section.h3.get_text() == group['title'], (url, group['id'])
                assert [p.get_text() for p in section.find_all('p')] == group['paragraphs'], (url, group['id'])
                counts['earlier groups'] += 1
        shard = load(public / f'reader-search/docs/{owners[url]}.json')
        for lang, col in [('he', 2), ('en', 4)]:
            light_doc = light[lang][url]
            assert shard[lang] == light_doc['x'] and shard['m'] == light_doc.get('m', light['he'][url]['m']), (url, lang)
            for row in shard['m']:
                if row[col] < row[col + 1]:
                    anchor = str(row[0]) if n >= 19 else f'seg-{row[0]}'
                    node = chapter.find(id=anchor)
                    assert node is not None, (url, anchor)
                    if n >= 19:
                        node = node.parent
                    rendered = node.select_one('.segment-he p[data-lh-plain]') if lang == 'he' else None
                    text = rendered['data-lh-plain'] if rendered else node.get_text()
                    needle = utf16_piece(shard[lang], *row[col:col + 2])
                    if lang == 'he':
                        text, needle = (re.sub(r'[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]', '', s) for s in (text, needle))
                    assert compact(needle) in compact(text), (url, anchor, lang)
        for context in data['legacyAnnotationContext']:
            legacy = page.find(id=f"seg-{context['index']}")
            assert legacy and legacy.get('data-legacy-note-key') == context['noteKey'] and not chapter.find(id=legacy['id']), (url, context['index'])
        section = public / 'reader-plain' / url.removeprefix('/reader/')
        raw = load(section / 'index.json')
        assert raw['segments'] == data['segments'] and raw['sourcePublication'] == data['sourcePublication'], url
        assert raw.get('earlierTranslatorSummaries', []) == groups, url
        for name in ('index.txt', 'index.md', 'index.html'):
            file = section / name
            text = file.read_text() if name != 'index.html' else dom(file).get_text()
            assert bool('Earlier translator' in text) == bool(groups), (url, name)
            for group in groups:
                assert all(compact(p) in compact(text) for p in [group['title'], *group['paragraphs']]), (url, name, group['id'])
        counts['routes'] += 1
        counts['references'] += len(labels)
    links = set()
    for volume in ('6-7', '8-9'):
        assert directory.select_one(f'a[href*="summaries#volumes-{volume}"]')
        listing = summary_index.find(id=f'volumes-{volume}')
        assert listing
        links.update(a['href'] for a in listing.select('a[href]') if urlsplit(a['href']).path.startswith(READER + '/2/'))
    assert links == expected_links, (links ^ expected_links)
    assert (counts['routes'], counts['references'], counts['diagrams'], counts['earlier groups']) == (37, 1246, 74, 41), counts
    print(dict(counts), '| Search map arrivals, four section formats, summary links and historical anchors passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('dist', type=Path, help='Astro output containing Part 2 routes 1–38 and summary directory')
    parser.add_argument('artifacts', type=Path, help='Built fixture with light and sharded search and plain output under public/')
    options = parser.parse_args()
    run(options.dist, options.artifacts)
