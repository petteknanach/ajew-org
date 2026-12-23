#!/usr/bin/env python3
"""Verify V8–9 source coverage, with optional isolated compiled consumer artifacts."""
import argparse
from collections import Counter
import gzip
from hashlib import sha256
from importlib import import_module
import json
from pathlib import Path
import xml.etree.ElementTree as ET
from zipfile import ZipFile

import lh89_edition as edition

source = import_module('import-lh89-reader')
ROOT = Path(__file__).resolve().parents[1]


def run(books, artifacts):
    chapters = edition.qualified(ROOT)
    counts = Counter()
    for volume, paths in source.MASTERS.items():
        for lang, rel in paths.items():
            with ZipFile(books / rel) as archive:
                body = ET.fromstring(archive.read('word/document.xml')).find(source.W + 'body')
                assert body is not None
                doc = list(body)
                parts = source.partition(volume, lang, archive)
            for number, part in zip(source.ROUTES[volume], parts, strict=True):
                chapter = chapters[f'/reader/{edition.BOOK}/2/{number}']
                rows = chapter['segments']
                unit, = chapter['publication']['units']
                seen = []
                for row in rows:
                    members = row['sourceCoordinates'][lang]
                    value = row['he_nikud' if lang == 'he' else lang]
                    expected = []
                    for loc in members:
                        pos, marker = loc['paragraph'], loc['markerLiteral']
                        literal = source.text(doc[pos]); assert literal.startswith(marker)
                        if marker:
                            assert source.MARK.match(literal)[1] == str(row['sourceReference'])
                        expected.append(literal[len(marker):]); seen.append(pos)
                    assert value == '\n\n'.join(expected)
                    if lang == 'en':
                        for note in row['translatorNotes']:
                            assert note['text'] == source.text(doc[note['sourceParagraph']])
                            assert note['afterParagraph'] in [x['paragraph'] for x in members]
                            seen.append(note['sourceParagraph']); counts['notes'] += 1
                        counts['references'] += row['sourceReference'] is not None
                        for a, z, href in row.get('sourceInlineLinks', []):
                            dest, anchor = href.split('#')
                            assert any(s['canonicalAnchor'] == anchor for s in chapters[dest]['segments'])
                            assert value[a:z].strip() == f"(see [{anchor.split('-')[-1]}])"
                            counts['links'] += 1
                    else:
                        assert row['he'] == source.NIKUD.sub('', value)
                if lang == 'en':
                    for aid in unit['editorialAids']:
                        assert aid['text'] == source.text(doc[aid['sourceParagraph']])
                    seen.extend(set(x['sourceParagraph'] for x in unit['editorialAids'] + unit['diagrams']))
                    for image in unit['diagrams']:
                        assert image['sha256'] == sha256((ROOT / ('public' + image['url'])).read_bytes()).hexdigest()
                        counts['diagrams'] += 1
                    counts['aids'] += len(unit['editorialAids'])
                assert Counter(seen) == Counter(p for p, *_ in part), (volume, number, lang)
    assert counts['references'] == 835 and counts['notes'] == 86 and counts['diagrams'] == 38 and counts['links'] == 19, counts
    if artifacts:
        public = artifacts / 'public'
        def load(path):
            return json.loads(path.read_bytes())
        catalogs = [json.loads(gzip.decompress((public / f'data/light-search-index-{lang}.json.gz').read_bytes())) for lang in ('he', 'en')]
        docs = edition.checked_light_catalogs(artifacts, *catalogs)
        meta = load(public / 'reader-search/meta.json')['items']
        entries = {row['sourceUrl']: row for row in load(public / 'reader-plain/index.json')['entries']}
        for i, item in enumerate(meta):
            url = item['p']
            shard = load(public / f'reader-search/docs/{i}.json')
            if url not in chapters:
                assert 'v89' not in shard and 'v89' not in item
                continue
            chapter = chapters[url]
            assert item['v89'] == shard['v89'] == edition.PIN
            expected = docs[url]
            assert (shard['he'], shard['en'], shard['m']) == (expected.he, expected.en, expected.locations)
            section = public / ('reader-plain/' + url.removeprefix('/reader/'))
            raw = load(section / 'index.json')
            assert raw['segments'] == chapter['segments'] and raw['sourcePublication'] == chapter['publication']
            assert set(entries[url]['sectionSHA256']) == {'index.html', 'index.txt', 'index.md', 'index.json'}
            assert all(sha256((section / f).read_bytes()).hexdigest() == h for f, h in entries[url]['sectionSHA256'].items())
            assert entries[url]['editionProjectionSHA256'] == edition.PIN
        assert {i['p'] for i in meta if 'v89' in i} == chapters.keys()
        assert {x['sourceUrl'] for x in entries.values() if x.get('editionVolume') in (8,9)} == chapters.keys()
    print(f'{len(chapters)} routes, {dict(counts)}; source comparison passed' + ('; search and section export checks passed' if artifacts else ''))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('books', type=Path)
    parser.add_argument('--artifacts', type=Path)
    options = parser.parse_args()
    run(options.books, options.artifacts)
