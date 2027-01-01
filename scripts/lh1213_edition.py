"""Canonical Volumes 12–13 inventory shared by Reader search and plain export."""
from hashlib import sha256
import json
from pathlib import Path

from lh18_search import SearchDocument, project

PROJECTION = Path('src/data/lh1213-reader.json')
PIN = '14b06ffc29ea4c548e58dbf3bcd85e6e8d729a229c6e40dacdeec0cdd9098de5'
BOOK = 'likutay-halachos'
PART = '3'
BASE = Path('public/reader') / BOOK / 'part-3'
ROUTES = {f'/reader/{BOOK}/{PART}/{n}': BASE / f'halacha-{n}.json' for n in range(1,14)}


def qualified(root):
    def checked(path, pin):
        raw = path.read_bytes()
        if sha256(raw).hexdigest() != pin:
            raise ValueError(f'Volumes 12–13 pin mismatch: {path}')
        return json.loads(raw)
    edition = checked(root / PROJECTION, PIN)
    chapters = edition['routes'].values()
    if {c['url'] for c in chapters} != set(ROUTES):
        raise ValueError('Volumes 12–13 route inventory mismatch')
    result = {}
    for chapter in chapters:
        url = chapter['url']
        storage = ROUTES[url]
        old = checked(root / storage, chapter['legacySHA256'])
        if old['id'] != chapter['owner'] or str(old['part']) != PART or str(old['torah']) != url.rsplit('/',1)[-1]:
            raise ValueError(f'Volumes 12–13 owner mismatch: {url}')
        result[url] = (chapter, edition['pins'][str(chapter['volume'])])
    return result


class Lh1213SearchDocument(SearchDocument):
    def light_meta(self):
        return {'t': self.title, 'h': self.hebrew_title, 'b': BOOK, 'l': self.route, 'a': self.aliases, 'v1213': PIN}


def search_documents(root, routed):
    if not (root / PROJECTION).exists():
        # Older isolated fixtures do not carry this edition. In production the
        # new route renderer also requires the checked-in projection, with no fallback.
        return {}
    sources = {r.route: r.source for r in routed if r.route in ROUTES}
    if sources != {url:root / path for url,path in ROUTES.items()}:
        raise ValueError('Volumes 12–13 canonical search storage mismatch')
    return project_documents(qualified(root))


def project_documents(chapters):
    result = {}
    for url, (chapter, _) in chapters.items():
        # The existing exact Find adapter handles only numbered teaching rows.
        rows = [row for row in chapter['segments'] if row['sourceReference'] is not None]
        doc = project(url, ' · '.join(u['title'] for u in chapter['units']), ' · '.join(u['hebrewTitle'].strip() for u in chapter['units']),
                      ('Shabbos Shabbat שבת' if chapter['volume']==12 else 'Techumin Eruvin תחומין עירובין'), rows)
        result[url] = Lh1213SearchDocument(**vars(doc))
    return result


def checked_light_catalogs(root, he, en):
    if not (root / PROJECTION).exists():
        if any('v1213' in row for doc in (he,en) for row in doc):
            raise ValueError('Volumes 12–13 search projection missing')
        return {}
    expected = project_documents(qualified(root))
    for lang, rows in (('he',he),('en',en)):
        actual = [r for r in rows if r.get('l') in expected or 'v1213' in r]
        if len(actual) != len(expected) or {r.get('l'):r for r in actual} != {url:d.light_document(lang) for url,d in expected.items()}:
            raise ValueError(f'Stale or malformed Volumes 12–13 {lang} search catalog')
    return expected


def plain_data(chapter, pins):
    rows = chapter['segments']
    units = [dict(unit=u['unit'], title=u['title'], aidAnchor=u['aidAnchor'], recordIndices=u['recordIndices'],
                  editorialAttribution='Translator’s study aids, separate from the original teaching.',
                  editorialAids=[r for r in u['aid'] if r['text']],
                  diagrams=[dict(image,p=r['p'],id=f'lh{chapter["volume"]}-diagram-{r["p"]}',attribution='Translator’s study aid') for r in u['aid'] for image in r['images']])
             for u in chapter['units']]
    return dict(title=chapter['title'],hebrewTitle=chapter['hebrewTitle'],segments=rows,
                readerTransportVersion=2, sourcePublication=dict(schema='lh-authenticated-publication-v1',edition=rows[0]['sourceEdition'],
                volume=chapter['volume'],enSHA256=pins['en'],heSHA256=pins['he'],units=units))


def label_plain_export(out, torah, entry):
    section = out / BOOK / PART / torah
    entry.update(editionVolume=12 if int(torah)<=7 else 13, editionProjectionSHA256=PIN,
                 sectionSHA256={name: sha256((section / name).read_bytes()).hexdigest()
                                for name in ('index.html','index.txt','index.md','index.json')})