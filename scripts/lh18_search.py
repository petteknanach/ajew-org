"""Search-only binding to the published Volume 18 Reader projection.

The numeric JSON remains the earlier Reader/annotation carrier, never a search
fallback. Chapter aids and volume apparatus are not primary teaching text and
have no separate search-document contract in the current LH catalog.
"""
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path


PROJECTION = Path('src/data/lh18-reader.json')
PROJECTION_SHA256 = '68f44714b4c76cfc6992a2a1fa266a6a671b77fc98c20a2356fbbfa8f19aa554'
EDITION_SHA256 = '7509a25f56ab0450fc3f71e5d5f37dfac2d9cc2729b1d01e28f28a08dc206d32'
EDITION = 'lh-v18-final-7509a25f56ab'
EARLIER_SHA256 = '607c4a903b0ddde35067cf17dd9126bac133c79ac5d134eb02f862a1cdc107f2'
BOOK = 'likutay-halachos'
ROUTES = {f'/reader/{BOOK}/3/{n}': n for n in range(66, 82)}
NIKUD = re.compile(r'[\u0591-\u05BD\u05BF\u05C1-\u05C2\u05C4-\u05C5\u05C7]')


def source_path(root, number):
    return root / 'public' / 'reader' / BOOK / 'part-3' / f'halacha-{number}.json'


def pinned_json(path, pin):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != pin:
        raise ValueError(f'Volume 18 source pin mismatch: {path}')
    return json.loads(raw)


def clean(text):
    return re.sub(r'\s+', ' ', text).strip()


def js_length(text):
    return len(text.encode('utf-16-le')) // 2


@dataclass
class SearchDocument:
    route: str
    title: str
    hebrew_title: str
    aliases: str
    he: str
    en: str
    locations: list
    segments: list

    def light_meta(self):
        return {'t': self.title, 'h': self.hebrew_title, 'b': BOOK, 'l': self.route,
                'a': self.aliases, 'v18': PROJECTION_SHA256}

    def light_document(self, lang):
        body = self.he if lang == 'he' else self.en
        # This edition carries the same bilingual map in both language artifacts.
        return dict(self.light_meta(), x=body, e=self.en[:500], m=self.locations)


def project(route, title, hebrew_title, aliases, segments, earlier=False):
    parts = [[], []]
    cursors = [0, 0]
    locations = []
    for row in segments:
        fields = (clean(NIKUD.sub('', row.get('he_nikud') or row['he'])), clean(row['en']))
        if not all(fields):
            raise ValueError(f'Volume 18 search language body missing on {route}')
        location = [row['index'], row['index'] if earlier else row['sourceReference']]
        for i, text in enumerate(fields):
            end = cursors[i] + js_length(text)
            location.extend((cursors[i], end))
            cursors[i] = end + 1
            parts[i].append(text)
        locations.append(location)
    return SearchDocument(route, clean(title), clean(hebrew_title), aliases,
                          ' '.join(parts[0]), ' '.join(parts[1]), locations, segments)


def teaching_segments(volume, prior, edition, seen):
    unit = volume['id']
    segments = volume['segments']
    publication = volume['sourcePublication']
    if (volume['role'] not in ('likutay_halachos', 'likutay_halachos_special_reading')
            or publication['edition'] != EDITION
            or publication['editionSHA256'] != EDITION_SHA256 or publication['volume'] != 18
            or publication['schema'] != 'lh-authenticated-publication-v1'
            or any(publication[f'{lang}SHA256'] != edition['inputs'][lang] for lang in ('he', 'en', 'epub'))
            or len(publication['units']) != 1 or publication['units'][0]['unit'] != unit
            or publication['units'][0]['recordIndices'] != [row['index'] for row in segments]):
        raise ValueError(f'Missing Volume 18 publication lineage: {unit}')
    prior_ids = {f"seg-{row['index']}" for row in prior['segments']}
    for row in segments:
        ref = row['sourceReference']
        index = row['index']
        anchor = row['canonicalAnchor']
        if ref is None:
            match = re.fullmatch(rf'v18-{re.escape(unit)}-structure-([1-9][0-9]*)', index)
            valid_role = (match and anchor == f'lh18-{unit}-structure-{match[1]}'
                          and row['sourceRole'] in ('unit_heading', 'item_marker', 'embedded_subheading'))
        else:
            valid_role = (type(ref) is int and index == f'v18-ref-{ref}' and anchor == f'lh18-ref-{ref}'
                          and row['sourceRole'] == 'matched_source_paragraph')
        if (not valid_role or row['sourceEdition'] != EDITION or row['sourceUnit'] != unit
                or row['sourceOwner'] != anchor or row['sourceOwner'] not in volume['views']):
            raise ValueError(f'Unqualified Volume 18 search row: {unit}/{index}')
        for lang in ('he', 'en'):
            coordinates = row['sourceCoordinates'][lang]
            member = volume['members'][lang]['member']
            if not re.fullmatch(re.escape(member) + r'@[0-9]+', coordinates['block']):
                raise ValueError(f'Missing Volume 18 source coordinates: {unit}/{index}/{lang}')
            if ref is not None and (coordinates.get('sourceAnchor') != f'ref-{ref}' or not coordinates.get('bodySpan')):
                raise ValueError(f'Missing Volume 18 numbered source span: {unit}/{index}/{lang}')
        ids = {f'seg-{index}', anchor}
        if (seen | prior_ids) & ids:
            raise ValueError(f'Colliding Volume 18 search anchor: {unit}/{index}')
        seen.update(ids)
    return segments


def load_documents(root):
    edition = pinned_json(root / PROJECTION, PROJECTION_SHA256)
    if (edition['schema'] != 'lh18-reader-composition-v1' or edition['edition'] != EDITION
            or edition['editionSHA256'] != EDITION_SHA256
            or set(edition['routes']) != {str(n) for n in range(66, 81)}):
        raise ValueError('Unqualified Volume 18 search projection')
    docs, seen, refs = {}, set(), []
    for route, n in ROUTES.items():
        volume = edition['routes'].get(str(n))
        prior = pinned_json(source_path(root, n), EARLIER_SHA256 if n == 81 else volume['legacySHA256'])
        if prior['id'] != f'lh-3-{n}' or (volume and (volume['owner'] != prior['id'] or volume['url'] != route)):
            raise ValueError(f'Volume 18 route or earlier owner mismatch: {route}')
        if n == 81:
            docs[route] = project(route, 'Purim VI — Earlier Reader text',
                                  'פורים ו — נוסח קודם של הקורא', '', prior['segments'], earlier=True)
            continue
        segments = teaching_segments(volume, prior, edition, seen)
        refs.extend(row['sourceReference'] for row in segments if row['sourceReference'] is not None)
        # Historical chapter *labels* remain searchable, not their displaced prose.
        docs[route] = project(route, volume['title'], volume['hebrewTitle'], clean(prior['hebrewTitle']), segments)
    if refs != [*range(1, 161), *range(182, 338)]:
        raise ValueError('Volume 18 search teaching references missing, extra, or out of order')
    return docs


def wanted(root, observed):
    """Unrelated/source-only fixture builds need not borrow Volume 18 inputs."""
    return ((root / PROJECTION).exists() or any(str(p).rstrip('/') in ROUTES for p in observed)
            or any(source_path(root, n).exists() for n in ROUTES.values()))


def checked_light_catalogs(root, he, en):
    """Reject stale or incomplete light artifacts before resetting shard output."""
    def scoped(catalog):
        return [doc for doc in catalog if str(doc.get('l', '')).rstrip('/') in ROUTES]
    pairs = {'he': scoped(he), 'en': scoped(en)}
    if not wanted(root, (d.get('l') for docs in pairs.values() for d in docs)):
        return {}
    expected = load_documents(root)
    for lang, docs in pairs.items():
        if len(docs) != len(expected) or {doc['l'] for doc in docs} != expected.keys():
            raise ValueError(f'Volume 18 {lang} light catalog requires every scoped route exactly once')
        for doc in docs:
            if doc != expected[doc['l']].light_document(lang):
                raise ValueError(f"Stale Volume 18 {lang} light document: {doc['l']}")
    return expected
