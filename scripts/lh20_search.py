#!/usr/bin/env python3
"""Bind the exact Volume 20 Reader publication to the search corpus.

Normal builds read a checked-in binding; they never generate or refresh pins.
Only an unbound checkout with no V20 projection retains the old search inputs.
"""
import argparse
from dataclasses import dataclass
import hashlib
import json
from pathlib import Path
import re

from lh18_search import NIKUD, clean, js_length

PROJECTION = Path('src/data/lh20-reader.json')
BINDING = Path('src/data/lh20-search-binding.json')
BOOK = 'likutay-halachos'
READER = Path('public/reader')
PIN = re.compile(r'[0-9a-f]{64}')
NUMERIC_KEYS = {str(i) for i in range(19, 35)}
ADDITIONAL_KEY = 'animal-signs-2'
UNIT = re.compile(r'YD1-H[0-9]{3}(?:-products)?')
STRUCTURAL = {'unit_heading', 'item_marker', 'embedded_subheading', 'source_rubric'}


def route_for(key):
    return f'/reader/{BOOK}/{"volume-20" if key == ADDITIONAL_KEY else "4"}/{key}'


def require(accepted, message):
    if not accepted:
        raise ValueError(f'Volume 20 {message}')


def unique_object(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, f'duplicate JSON key: {key}')
        result[key] = value
    return result


def decode(raw):
    return json.loads(raw, object_pairs_hook=unique_object)


def pinned_json(path, pin):
    require(isinstance(pin, str) and PIN.fullmatch(pin), f'invalid source pin: {path}')
    raw = path.read_bytes()
    require(hashlib.sha256(raw).hexdigest() == pin, f'source pin mismatch: {path}')
    return decode(raw)


def source_path(root, number):
    return root / READER / BOOK / 'part-4' / f'halacha-{number}.json'


@dataclass(frozen=True)
class Document:
    route: str
    source_path: Path | None
    projection_pin: str
    title: str
    hebrew_title: str
    aliases: str
    segments: list
    he: str
    en: str
    locations: list

    def shard_item(self):
        return {'t': self.title, 'h': self.hebrew_title, 'c': BOOK, 'p': self.route,
                'v20': self.projection_pin, 'a': self.aliases}

    def light_document(self, lang):
        return {'t': self.title, 'h': self.hebrew_title, 'b': BOOK, 'l': self.route,
                'a': self.aliases, 'v20': self.projection_pin,
                'x': self.he if lang == 'he' else self.en, 'e': self.en[:500], 'm': self.locations}


def teaching_segments(volume, prior, edition, unit, seen):
    segments = volume['segments']
    publication = volume['sourcePublication']
    chapter = unit.removesuffix('-products')
    require(isinstance(segments, list) and segments
            and volume['id'] == unit and volume['chapterOwner'] == chapter
            and volume['role'] == 'likutay_halachos'
            and publication['edition'] == edition['edition']
            and publication['editionSHA256'] == edition['editionSHA256']
            and type(publication['volume']) is int and publication['volume'] == 20
            and publication['schema'] == 'lh-authenticated-publication-v1'
            and all(publication[f'{lang}SHA256'] == edition['inputs'][lang]['sha256'] for lang in ('he', 'en', 'epub'))
            and len(publication['units']) == 1 and publication['units'][0]['unit'] == chapter
            and publication['units'][0]['recordIndices'] == [row['index'] for row in segments],
            f'publication lineage mismatch: {unit}')
    prior_ids = {f"seg-{row.get('index') or i}" for i, row in enumerate(prior.get('segments', []), 1)}
    teaching = []
    for i, row in enumerate(segments):
        index, ref, anchor = row['index'], row['sourceReference'], row['canonicalAnchor']
        coordinates = row['sourceCoordinates']
        paragraph = coordinates['en']['wordParagraph']
        owner = f"{edition['edition']}:{unit}:{index}"
        if ref is None:
            expected = f'lh20-{unit.lower()}-heading' if i == 0 else f'lh20-row-{paragraph}'
            valid = (index == f'v20-en-{paragraph}' and anchor == expected
                     and row['sourceRole'] in STRUCTURAL | {'source_signoff'})
        else:
            valid = (type(ref) is int and 100 <= ref <= 547 and index == f'v20-ref-{ref}' and
                     anchor == f'lh20-ref-{ref}' and row['sourceRole'] == 'matched_source_paragraph')
        require(valid and row['sourceEdition'] == edition['edition'] and row['sourceUnit'] == chapter
                and row['sourceOwner'] == owner and owner in volume['views'],
                f'unqualified search row: {unit}/{index}')
        for lang in ('he', 'en'):
            coordinate = coordinates[lang]
            stem = volume['members'][lang]['stem']
            word_paragraph = coordinate['wordParagraph']
            block_id = f'd-{lang}-{word_paragraph}'
            span = coordinate['bodySpan']
            text = row['he_nikud'] if lang == 'he' else row['en']
            require(type(word_paragraph) is int and word_paragraph > 0
                    and coordinate['block'] == f'EPUB/{stem}.xhtml#{block_id}'
                    and coordinate['sourceAnchor'] == (block_id if ref is None else f'p{ref}')
                    and volume['views'][owner][lang] is not None
                    and all(len(span[k]) == 2 and all(type(n) is int and n >= 0 for n in span[k])
                            and span[k][1] - span[k][0] == length
                            for k, length in [('cp', len(text)), ('utf8', len(text.encode('utf-8')))]),
                    f'missing source coordinate, body span or view: {unit}/{index}/{lang}')
        ids = {f'seg-{index}', anchor}
        require(not ((seen | prior_ids) & ids), f'colliding search anchor: {unit}/{index}')
        seen.update(ids)
        if row['sourceRole'] != 'source_signoff':
            teaching.append(row)
    require(any(row['sourceReference'] is not None for row in teaching), f'route has no teaching rows: {unit}')
    return teaching


def project(route, source, pin, volume, prior, segments):
    parts, cursors, locations = [[], []], [0, 0], []
    for row in segments:
        fields = (clean(NIKUD.sub('', row.get('he_nikud') or row['he'])), clean(row['en']))
        require(all(fields), f'missing bilingual body: {route}/{row["index"]}')
        location = [row['index'], row['sourceReference']]
        for i, text in enumerate(fields):
            end = cursors[i] + js_length(text)
            location.extend((cursors[i], end))
            cursors[i] = end + 1
            parts[i].append(text)
        locations.append(location)
    title, hebrew_title, aliases = map(clean, (volume['title'], volume['hebrewTitle'], prior.get('hebrewTitle', '')))
    require(title and hebrew_title and (bool(aliases) == (source is not None)), f'incomplete title identity: {route}')
    return Document(route, source, pin, title, hebrew_title, aliases, segments,
                    ' '.join(parts[0]), ' '.join(parts[1]), locations)


def make_binding(root, projection_pin, edition_pin, route_units, refs):
    """Validate independent pins, route→unit map and ordered reference roster.

    Return (binding, documents) without writing. `route_units` uses string keys.
    Keep the compact binding with the release; never derive it in a build.
    """
    require(isinstance(edition_pin, str) and PIN.fullmatch(edition_pin), 'invalid edition pin')
    require(set(route_units) == NUMERIC_KEYS | {ADDITIONAL_KEY}
            and all(UNIT.fullmatch(u) for u in route_units.values())
            and len(set(route_units.values())) == len(route_units), 'invalid route/unit inventory')
    require(isinstance(refs, list) and all(type(n) is int for n in refs)
            and refs == list(range(100, 548)), 'invalid ordered reference roster')
    edition = pinned_json(root / PROJECTION, projection_pin)
    require(edition['schema'] == 'lh20-reader-projection-v1'
            and edition['edition'] == 'lh-volume-20-published-bilingual'
            and edition['editionSHA256'] == edition_pin and set(edition['routes']) == NUMERIC_KEYS
            and set(edition['additionalTeaching']) == {ADDITIONAL_KEY}
            and all(PIN.fullmatch(edition['inputs'][lang]['sha256']) for lang in ('he', 'en', 'epub')),
            'Reader projection identity or route roster mismatch')
    volumes = edition['routes'] | edition['additionalTeaching']
    expected_catalogue = {route_for(key): unit for key, unit in route_units.items()}
    catalogue = [(item['url'], item['id']) for item in edition['catalogue']]
    require(len(catalogue) == len(expected_catalogue) and dict(catalogue) == expected_catalogue,
            'Reader catalogue differs from bound route identities')
    routes, docs, seen, observed_refs = {}, {}, set(), []
    for route, unit in catalogue:
        key = route.rsplit('/', 1)[-1]
        volume = volumes[key]
        require(volume['url'] == route, f'route mismatch: {route}')
        if key in NUMERIC_KEYS:
            source = source_path(root, key)
            prior = pinned_json(source, volume['legacySHA256'])
            require(prior['id'] == volume['owner'] == f'lh-4-{key}', f'earlier owner mismatch: {route}')
        else:
            source, prior = None, {}
            require(volume['owner'] is None and volume['legacySHA256'] is None and not volume['legacyAnnotationContext'],
                    f'unexpected earlier owner: {route}')
        segments = teaching_segments(volume, prior, edition, unit, seen)
        observed_refs.extend(row['sourceReference'] for row in segments if row['sourceReference'] is not None)
        doc = docs[route] = project(route, source, projection_pin, volume, prior, segments)
        routes[route] = {'unit': unit, 't': doc.title, 'h': doc.hebrew_title, 'a': doc.aliases, 'm': doc.locations}
    require(observed_refs == refs, 'source references missing, extra, or out of order')
    return {'schema': 'lh20-search-binding-v1', 'projectionSHA256': projection_pin,
            'editionSHA256': edition_pin, 'references': refs, 'routes': routes}, docs


def load_documents(root, routed_sources=None):
    path = root / BINDING
    bound = decode(path.read_bytes()) if path.exists() else {}
    if bound == {} and not (root / PROJECTION).exists():
        return {}
    require(isinstance(bound, dict) and bound.get('schema') == 'lh20-search-binding-v1',
            'search binding missing or invalid; cannot fall back to earlier Reader text')
    units = {route.rsplit('/', 1)[-1]: row['unit'] for route, row in bound['routes'].items()}
    expected, docs = make_binding(root, bound['projectionSHA256'], bound['editionSHA256'], units, bound['references'])
    # Canonical serialization distinguishes bool, float and integer offsets.
    require(json.dumps(bound, sort_keys=True) == json.dumps(expected, sort_keys=True), 'search binding differs from source projection')
    if routed_sources is not None:
        discovered = [(r.route, r.source) for r in routed_sources if r.route in docs]
        stored = {r: d.source_path for r, d in docs.items() if d.source_path is not None}
        require(len(discovered) == len(stored) and dict(discovered) == stored,
                'search route inventory or canonical storage path mismatch')
    return docs


def scoped(rows, docs, route_key):
    return [row for row in rows if str(row.get(route_key, '')).rstrip('/') in docs or 'v20' in row]


def checked_light_catalogs(root, he, en, docs=None):
    if docs is None:
        docs = load_documents(root)
    for lang, catalog in (('he', he), ('en', en)):
        rows = scoped(catalog, docs, 'l')
        require(len(rows) == len(docs) and {row['l'] for row in rows} == docs.keys(),
                f'{lang} light catalog requires every scoped route exactly once and no foreign V20 stamp')
        for row in rows:
            require(json.dumps(row, sort_keys=True) == json.dumps(docs[row['l']].light_document(lang), sort_keys=True),
                    f'stale {lang} light document: {row["l"]}')
    return docs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--projection-sha256', required=True)
    parser.add_argument('--edition-sha256', required=True)
    parser.add_argument('--route', metavar='KEY=UNIT', action='append', required=True)
    parser.add_argument('--references', required=True, help='Ordered comma-separated references or inclusive ranges (e.g. 1-5,8,11-16)')
    args = parser.parse_args()
    units, refs = {}, []
    for value in args.route:
        number, sep, unit = value.partition('=')
        require(sep and number not in units, f'invalid or duplicate route operand: {value}')
        units[number] = unit
    for term in args.references.split(','):
        require(re.fullmatch(r'[1-9][0-9]*(?:-[1-9][0-9]*)?', term), f'invalid reference operand: {term}')
        ends = [int(n) for n in term.split('-')]
        require(100 <= ends[0] <= ends[-1] <= 547, f'invalid reference range: {term}')
        refs.extend(range(ends[0], ends[-1] + 1))
    binding, _ = make_binding(args.root, args.projection_sha256, args.edition_sha256, units, refs)
    print(json.dumps(binding, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()