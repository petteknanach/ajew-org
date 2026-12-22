"""Canonical Volume 10 inventory shared by Reader search and plain export."""
from hashlib import sha256
import json
from pathlib import Path

from lh18_search import SearchDocument, project

PROJECTION = Path('src/data/lh10-reader.json')
PIN = '071f1cf56b9777130639e7399a30bac22ac9d97c85cebf6d0125f6960159f513'
BOOK = 'likutay-halachos'
PART = '2'
BASE = Path('public/reader') / BOOK / 'part-2'
ROUTES = {f'/reader/{BOOK}/{PART}/{n}': BASE / f'halacha-{n}.json' for n in range(38,45)}


def qualified(root):
    def checked(path, pin):
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != pin:
            raise ValueError(f'Volume 10 pin mismatch: {path}')
        return json.loads(raw)
    edition = checked(root / PROJECTION, PIN)
    chapters = edition['routes'].values()
    if edition['schema'] != 'lh10-reader-projection-v1' or {c['url'] for c in chapters} != set(ROUTES):
        raise ValueError('Volume 10 route inventory mismatch')
    result = {}
    for chapter in chapters:
        url = chapter['url']
        storage = ROUTES[url]
        old = checked(root / storage, chapter['legacySHA256'])
        if old['id'] != chapter['owner'] or str(old['part']) != PART or str(old['torah']) != url.rsplit('/',1)[-1]:
            raise ValueError(f'Volume 10 owner mismatch: {url}')
        result[url] = (chapter, edition['pins'])
    return result


class Lh10SearchDocument(SearchDocument):
    def light_meta(self):
        return {'t': self.title, 'h': self.hebrew_title, 'b': BOOK, 'l': self.route, 'a': self.aliases, 'v10': PIN}


def search_documents(root, routed):
    if not (root / PROJECTION).exists():
        # Older isolated fixtures do not carry this edition. In production the
        # new route renderer also requires the checked-in projection, with no fallback.
        return {}
    sources = {r.route: r.source for r in routed if r.route in ROUTES}
    if sources != {url:root / path for url,path in ROUTES.items()}:
        raise ValueError('Volume 10 canonical search storage mismatch')
    return project_documents(qualified(root))


def project_documents(chapters):
    result = {}
    for url, (chapter, _) in chapters.items():
        # The existing exact Find adapter handles only numbered teaching rows.
        rows = [row for row in chapter['segments'] if row['sourceReference'] is not None]
        doc = project(url, chapter['title'].split('\n')[0], chapter['hebrewTitle'],
                      'Mincha Minchah Afternoon Prayer Tifeellas HaMincha תפילת מנחה תפלת המנחה', rows)
        result[url] = Lh10SearchDocument(**vars(doc))
    return result


def checked_light_catalogs(root, he, en):
    if not (root / PROJECTION).exists():
        if any('v10' in row for doc in (he,en) for row in doc):
            raise ValueError('Volume 10 search projection missing')
        return {}
    expected = project_documents(qualified(root))
    for lang, rows in (('he',he),('en',en)):
        actual = [r for r in rows if r.get('l') in expected or 'v10' in r]
        if len(actual) != len(expected) or {r.get('l'):r for r in actual} != {url:d.light_document(lang) for url,d in expected.items()}:
            raise ValueError(f'Stale or malformed Volume 10 {lang} search catalog')
    return expected


def plain_data(chapter, pins):
    rows = chapter['segments']
    unit = dict(unit=rows[0]['sourceUnit'], title=chapter['title'].split('\n')[0], aidAnchor='lh10-study-aids',
                recordIndices=[r['index'] for r in rows], editorialAttribution='Translator’s study aids, separate from the original teaching.',
                editorialAids=[r for r in chapter['aid'] if r['text']],
                diagrams=[dict(image,id=f'lh10-diagram-{r["p"]}',attribution='Translator’s study aid') for r in chapter['aid'] for image in r['images']])
    return dict(title=chapter['title'],hebrewTitle=chapter['hebrewTitle'],segments=rows,
                readerTransportVersion=2, sourcePublication=dict(schema='lh-authenticated-publication-v1',edition=rows[0]['sourceEdition'],
                volume=10,enSHA256=pins['en'],heSHA256=pins['he'],units=[unit]))


def label_plain_export(out, torah, entry):
    section = out / BOOK / PART / torah
    entry.update(editionVolume=10, editionProjectionSHA256=PIN,
                 sectionSHA256={name: sha256((section / name).read_bytes()).hexdigest()
                                for name in ('index.html','index.txt','index.md','index.json')})
