"""Pinned V8–9 canonical projection for search and plain exports."""
from hashlib import sha256
import json
from pathlib import Path

from lh18_search import SearchDocument, clean, js_length

PROJECTION = Path('src/data/lh89-reader.json')
PIN = '0ab4f04f8c8d292dafa9fb6e0654f3d7dbfb2ebe01ac434eff6799125e5bc95c'
BOOK, PART = 'likutay-halachos', '2'
ROUTES = {f'/reader/{BOOK}/{PART}/{n}': Path(f'public/reader/{BOOK}/part-{PART}/halacha-{n}.json')
          for n in range(19, 38)}


def qualified(root):
    raw = (root / PROJECTION).read_bytes()
    edition = json.loads(raw)
    if (sha256(raw).hexdigest() != PIN or edition['schema'] != 'lh89-reader-projection-v1'
            or {c['url'] for c in edition['routes'].values()} != ROUTES.keys()):
        raise ValueError('Unqualified Volume 8–9 projection')
    result = {}
    for key, chapter in edition['routes'].items():
        url = chapter['url']
        prior = (root / ROUTES[url]).read_bytes()
        old = json.loads(prior)
        if (str(old['torah']) != key or str(old['part']) != PART or old['id'] != chapter['owner']
                or sha256(prior).hexdigest() != chapter['legacySHA256']):
            raise ValueError(f'Volume 8–9 owner mismatch: {url}')
        result[url] = chapter
    return result


def teaching_data(chapter):
    return dict(title=chapter['title'], hebrewTitle=chapter['hebrewTitle'], segments=chapter['segments'],
                readerTransportVersion=2, sourcePublication=chapter['publication'])


class Lh89SearchDocument(SearchDocument):
    def light_meta(self):
        return dict(t=self.title, h=self.hebrew_title, b=BOOK, l=self.route, a=self.aliases, v89=PIN)


def project_documents(chapters):
    documents = {}
    for url, c in chapters.items():
        rows = c['segments']
        parts, positions, locations = [[], []], [0, 0], []
        for row in rows:
            loc = [row['index'], row['sourceReference'] if row['sourceReference'] is not None else row['index']]
            for i, k in enumerate(('he', 'en')):
                body = clean(row[k])
                start = positions[i] + bool(body and parts[i])
                end = start + js_length(body)
                loc.extend((start, end))
                if body:
                    parts[i].append(body)
                    positions[i] = end
            locations.append(loc)
        documents[url] = Lh89SearchDocument(url, clean(c['title']), clean(c['hebrewTitle']),
                                           'Likutay Halachos Orach Chaim אורח חיים',
                                           ' '.join(parts[0]), ' '.join(parts[1]), locations, rows)
    return documents


def search_documents(root, routed):
    if not (root / PROJECTION).exists():
        # Older isolated build fixtures do not contain the import.
        return {}
    paths = {r.route: r.source.resolve() for r in routed if r.route in ROUTES}
    if paths != {url: (root / path).resolve() for url, path in ROUTES.items()}:
        raise ValueError('Volume 8–9 search storage mismatch')
    return project_documents(qualified(root))


def checked_light_catalogs(root, he, en):
    expected = project_documents(qualified(root)) if (root / PROJECTION).exists() else {}
    for lang, rows in [('he', he), ('en', en)]:
        actual = [r for r in rows if r.get('l') in expected or 'v89' in r]
        if len(actual) != len(expected) or {r.get('l'): r for r in actual} != {url: doc.light_document(lang) for url, doc in expected.items()}:
            raise ValueError(f'Stale or malformed Volume 8–9 {lang} search catalog')
    return expected


def label_plain_export(out, chapter, entry):
    number = chapter['url'].rsplit('/', 1)[-1]
    section = out / BOOK / PART / number
    if entry['sourceUrl'] != chapter['url']:
        raise ValueError('Volume 8–9 export owner mismatch')
    entry.update(editionVolume=chapter['publication']['volume'], editionProjectionSHA256=PIN,
                 sectionSHA256={name: sha256((section / name).read_bytes()).hexdigest()
                                for name in ('index.html', 'index.txt', 'index.md', 'index.json')})
