#!/usr/bin/env python3
"""Project the pinned V18 EPUB/Word extraction; default is read-only verification."""
import argparse
from collections import Counter, defaultdict
import hashlib
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import quote, urlsplit
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'src/data/lh18-reader.json'
EDITION = 'lh-v18-final-7509a25f56ab'
PIN = '7509a25f56ab0450fc3f71e5d5f37dfac2d9cc2729b1d01e28f28a08dc206d32'
LEDGER = 'd112636808cf25e7f84456d398e8d5719f11411997d57f65dc8e4f3c64968825'
PINS = {'epub': '9759e9c27e4731c7bcf77c99b4c72ce7fa883ac9b8d81f702e5be57b5d2f5847',
        'en': '9cb25a16890c121d01db72228271520a9d72cd289f4fe6aa1921f04865b768e4',
        'he': 'a2a2414c5b22ac750c88f09b0831fd21a8c54d0cea1a7b30fc9bb41e033ec5c7'}
ROUTES = {
    'hoshana-rabbah-1': (66, 'הושענא רבה א'), 'hoshana-rabbah-2': (67, 'הושענא רבה ב'),
    'chanuka-1': (68, 'חנוכה א'), 'chanuka-2': (69, 'חנוכה ב'), 'chanuka-3': (70, 'חנוכה ג'),
    'chanuka-4': (71, 'חנוכה ד'), 'chanuka-5': (72, 'חנוכה ה'), 'chanuka-6': (73, 'חנוכה ו'),
    'four-parsheyoas': (74, "ענין ד' פרשיות"), 'purim-1': (75, 'פורים א'), 'purim-2': (76, 'פורים ב'),
    'purim-3': (77, 'פורים ג'), 'purim-4': (78, 'פורים ד'), 'purim-5': (79, 'פורים ה'), 'purim-6': (80, 'פורים ו'),
}
ANCILLARY = {
    'cover': 'Cover', 'nav': 'Original EPUB navigation', 'en-0000': 'Front matter — English',
    'en-0080': 'Contents — English', 'en-notes': 'Notes — English', 'he-0000': 'Front matter — Hebrew',
    'he-0050': 'Contents — Hebrew', 'he-notes': 'Notes — Hebrew',
}
LANGS = ('he', 'en')
LH = '/reader/likutay-halachos'
VOL = f'{LH}/volume-18'
NS = '{http://www.w3.org/1999/xhtml}'
EPUB_TYPE = '{http://www.idpf.org/2007/ops}type'
TAGS = set('a aside bdi br div em h1 h2 h3 img li nav ol p span strong'.split())
ATTRS = set('id href src alt lang dir role class title hidden aria-label aria-hidden'.split()) | {EPUB_TYPE}
VOID = {'br', 'img'}


def require(value, why):
    if not value:
        raise ValueError(why)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def pinned(path, digest, length=None):
    raw = path.read_bytes()
    require(sha(raw) == digest and (length is None or len(raw) == length), f'pin mismatch: {path.name}')
    return raw


def fragment(member, identity):
    return f'lh18-{Path(member).stem}-{identity}'


def markup_text(node, skip_calls=True):
    if skip_calls and node.attrib.get('class') == 'call':
        return ''
    if node.tag == 'br':
        return '\n'
    return (node.text or '') + ''.join(markup_text(c, skip_calls) + (c.tail or '') for c in node)


class Projection:
    def __init__(self, edition, ledger, source):
        self.e, self.s, self.b = edition, ledger, ledger['blocks']
        self.address = {}
        self.asset = {}
        self.images = {}
        self.targets = set()
        self.emitted = set()
        self.represented = set()
        self.stats = Counter()
        self.notes = {(n['callBlock'], n['callId']): n for n in edition['notes'].values()}
        for asset_id, item in edition['assets'].items():
            name = Path(item['path']).name
            require(re.fullmatch(r'[\w-]+\.(png|jpg|jpeg)', name) and item['path'] == f'assets/{name}', 'asset path')
            base = '/images/lh-study/volume-18' if item['role'] == 'study_aid_diagram' else '/images/lh-volume-18'
            url = f'{base}/{name}'
            raw = pinned(source / item['path'], item['sha256'], item['bytes'])
            self.images[url] = raw
            meta = {key: item[key] for key in ('role', 'sha256', 'bytes')}
            if name.endswith('.png'):
                require(raw[:8] == b'\x89PNG\r\n\x1a\n' and raw[12:16] == b'IHDR', f'PNG signature: {name}')
                meta['width'], meta['height'] = (int.from_bytes(raw[i:i+4], 'big') for i in (16, 20))
                require(all(0 < meta[k] <= 20000 for k in ('width', 'height')), f'PNG dimension: {name}')
            else:
                require(raw[:2] == b'\xff\xd8' and raw[-2:] == b'\xff\xd9', f'JPEG signature: {name}')
            self.asset[asset_id] = {'url': url, **meta}
        for section in edition['sections']:
            sec = section['id']
            url = f'{LH}/3/{ROUTES[sec][0]}' if sec in ROUTES else f'{VOL}/{sec}'
            for member in filter(None, section['members'].values()):
                self.bind_member(member, url)
        for member in edition['ancillaryMembers']:
            name = Path(member).stem
            self.bind_member(member, f'{VOL}/{name}')
        require(set(self.address) == set(ledger['epubSpine']), 'complete member domain')

    def bind_member(self, member, url):
        require(member not in self.address, 'duplicate member owner')
        self.address[member] = url

    def href(self, event, member):
        literal = event['href']
        if event['target'] is None:
            require(urlsplit(literal).scheme in ('https', 'mailto'), 'unsafe external href')
            return literal
        target, identity = event['target']
        require(target in self.address, f'unsupported local link: {member} {literal}')
        self.targets.add((target, identity))
        return f'{self.address[target]}#{quote(fragment(target, identity))}'

    def html(self, ref, span=None, call_ids=()):
        """HTML view of one physical block or a half-open source slice with full inline structure."""
        block = self.b[ref]
        self.represented.add(ref)
        member = block['member']
        events = {tuple(ev['node']): ev for ev in block['events']}
        lo, hi = span or (0, len(block['text']))
        at = 0
        used = set()

        def text(s):
            nonlocal at
            s = s or ''
            start, at = at, at + len(s)
            return escape(s[max(0, lo-start):max(0, hi-start)], quote=False)

        def visit(node, coord):
            nonlocal at
            qtag, original, leading, children, _ = node
            require(qtag.startswith(NS) and qtag[len(NS):] in TAGS and set(original) <= ATTRS, 'unexpected XHTML tag/attribute')
            tag = qtag[len(NS):]
            start = at
            event = events.get(coord)
            call = tag == 'a' and original.get('class') == 'call'
            if call:
                if span is not None and original['id'] not in call_ids:
                    return ''
                require((ref, original['id']) in self.notes and not children and event and event['literal'] == leading, 'note call owner or literal')
                used.add(original['id'])
                body = escape(leading, quote=False)
            elif tag == 'br':
                body = text('\n')
            else:
                body = text(leading) + ''.join(visit(child, coord+(j,)) + text(child[-1]) for j, child in enumerate(children))
            point = lo <= start < hi or start == hi == len(block['text'])
            if span is not None and coord and not (body or (point and (original.get('id') or tag in VOID))):
                return ''
            attrs = dict(original)
            require(attrs.get('lang', 'en') in LANGS and attrs.get('dir', 'ltr') in ('ltr', 'rtl', 'auto'), 'source language or direction')
            if EPUB_TYPE in attrs:
                attrs['data-epub-type'] = attrs.pop(EPUB_TYPE)
            if 'id' in attrs:
                identity = attrs.pop('id')
                if span is None or point or call:
                    require((member, identity) not in self.emitted, f'duplicate source ID: {member} {identity}')
                    self.emitted.add((member, identity))
                    attrs['id'] = fragment(member, identity)
            if tag == 'a':
                if not event or event['kind'] not in ('marker', 'note', 'note_back', 'link') or event['href'] != attrs['href']:
                    raise ValueError('unbound href')
                attrs['data-source-href'] = attrs['href']
                attrs['href'] = self.href(event, member)
                self.stats[event['kind']] += 1
            if tag == 'img':
                if not event or event['kind'] != 'image' or event['src'] != attrs['src'] or event['alt'] != attrs['alt']:
                    raise ValueError('unbound media')
                asset = self.asset[event['asset']]
                attrs.update(src=asset['url'], loading='lazy', decoding='async')
                attrs.update({k: asset[k] for k in ('width', 'height') if k in asset})
            if not coord:
                attrs['data-lh18-block'] = ref
                attrs['data-lh18-role'] = block['role']
                if span is not None:
                    # Do not hand rich publication HTML to legacy paragraph text/regex rewriters.
                    require(tag == 'p', 'numbered XHTML must be a paragraph')
                    tag = 'div'
            attributes = ''.join(f' {key}="{escape(str(value), quote=True)}"' for key, value in attrs.items())
            return f'<{tag}{attributes}/>' if tag in VOID else f'<{tag}{attributes}>{body}</{tag}>'

        view = visit(block['xmlTree'], ())
        require(at == len(block['text']), f'XHTML extent: {ref}')
        if span is not None:
            require(used == set(call_ids), f'inline calls: {ref}/{lo}')
        parsed = ET.fromstring(view)
        require(markup_text(parsed) == block['text'][lo:hi], f'XHTML inverse: {ref}/{lo}')
        return view

    def physical(self, ref):
        b = self.b[ref]
        return {'block': ref, 'role': b['role'], 'html': self.html(ref), 'text': b['text']}

    def member_view(self, member):
        b = self.s['epubMembers'][member]
        require(not (b['bodyLeadingText'] or '').strip(), 'unexpected nonlayout body prefix')
        return {'member': member, 'anchor': fragment(member, ''), 'role': b['role']}

    def layout(self, section, rows):
        before, after = {}, {}
        for lang in LANGS:
            first_index = {}
            for row in rows:
                coord = row['sourceCoordinates'][lang]
                if coord:
                    first_index.setdefault(coord['block'], row['index'])
            pending = []
            for ref in section['blocks'][lang]:
                if ref in first_index and pending:
                    before.setdefault(first_index[ref], {})[lang], pending = pending, []
                if self.b[ref]['role'] == 'layout_empty':
                    require(not self.b[ref]['text'] and all(ev['kind'] == 'anchor' for ev in self.b[ref]['events']), 'non-layout content')
                    pending.append(self.physical(ref))
            if pending:
                after[lang] = pending
        return {'before': before, 'after': after}

    def aligned(self, section):
        sec = section['id']
        orders = {l: defaultdict(list) for l in LANGS}
        rows, views = {}, {}
        struct_role = {'section_heading': 'unit_heading', 'local_item_heading': 'item_marker',
                       'addendum_heading': 'embedded_subheading', 'source_rubric': 'embedded_subheading',
                       'supplement_intro': 'supplement_intro', 'supplement_source_label': 'supplement_source_label',
                       'supplement_credit': 'supplement_credit'}
        for it in section['alignment']:
            n = it['sharedNumber']
            key = f'lh18-ref-{n}'
            require(n not in self.numbers and key not in rows, 'duplicate published reference')
            self.numbers.append(n)
            row = {'sourceRole': 'matched_source_paragraph', 'sourceReference': n, 'sourceCoordinates': {},
                   'sourceFootnotes': [], 'sourceLinks': {}}
            view = {}
            for lang in LANGS:
                fields = it[lang]
                ref, (lo, hi) = fields['block'], fields['span']['cp']
                original = self.b[ref]['text']
                require(original[lo:hi] == fields['markerLiteral'] + fields['text'], 'literal alignment inverse')
                row['he_nikud' if lang == 'he' else lang] = fields['text']
                row['sourceCoordinates'][lang] = {k: fields[k] for k in ('block', 'span', 'bodySpan', 'markerWithSeparator', 'markerLiteral', 'sourceAnchor')}
                view[lang] = self.html(ref, (lo, hi), fields['noteCallIds'])
                row['sourceFootnotes'].extend(self.note(ref, cid) for cid in fields['noteCallIds'])
                row['sourceLinks'][lang] = self.link_records(ref, lo, hi, fields['noteCallIds'])
                orders[lang][ref].append(key)
            rows[key], views[key] = row, view
        for pos, it in enumerate(section['structuralPairs'], 1):
            key = f'lh18-{sec}-structure-{pos}'
            row = {'sourceRole': struct_role[it['role']], 'sourceReference': None,
                   'sourceCoordinates': {}, 'sourceFootnotes': [], 'sourceLinks': {},
                   'structuralCorrespondence': {k: it[k] for k in ('role', 'status', 'afterNumber', 'beforeNumber')}}
            view = {}
            for lang in LANGS:
                ref = it[lang]
                row['sourceCoordinates'][lang] = {'block': ref} if ref else None
                row['he_nikud' if lang == 'he' else lang] = self.b[ref]['text'] if ref else ''
                view[lang] = self.html(ref) if ref else None
                row['sourceLinks'][lang] = []
                if ref:
                    calls = [ev['id'] for ev in self.b[ref]['events'] if ev['kind'] == 'note']
                    row['sourceLinks'][lang] = self.link_records(ref, calls=calls)
                    row['sourceFootnotes'].extend(self.note(ref, cid) for cid in calls)
                    orders[lang][ref].append(key)
            rows[key], views[key] = row, view
        # Stable topological merge of the physical positions; neither source may be reordered.
        lang_keys = {lang: [key for ref in section['blocks'][lang] for key in orders[lang][ref]] for lang in LANGS}
        merged = []
        while any(lang_keys.values()):
            key = next((keys[0] for keys in lang_keys.values() if keys and
                        all(keys[0] not in other[1:] for other in lang_keys.values())), None)
            if key is None:
                raise ValueError(f'language alignment reorders physical blocks: {sec}')
            for keys in lang_keys.values():
                if keys and keys[0] == key:
                    keys.pop(0)
            merged.append({**rows[key], 'index': f'v18-{key.removeprefix("lh18-")}',
                           'sourceEdition': EDITION, 'sourceUnit': sec, 'sourceOwner': key,
                           'canonicalAnchor': key, 'he': rows[key]['he_nikud']})
        require(len(merged) == len(rows), f'incomplete paired rows: {sec}')
        return merged, views

    def note(self, ref, cid):
        m = self.notes[ref, cid]
        call = self.b[ref]['member']
        definition = self.b[m['definition']]
        member = definition['member']
        return {'id': fragment(member, definition['xmlId']), 'language': m['language'], 'number': m['number'], 'text': m['text'],
                'callOffset': m['callOffset'], 'callOffsetUtf8': m['callOffsetUtf8'],
                'href': f'{self.address[member]}#{fragment(member, definition["xmlId"])}',
                'callHref': f'{self.address[call]}#{fragment(call, cid)}'}

    def link_records(self, ref, lo=0, hi=None, calls=()):
        b = self.b[ref]
        hi = len(b['text']) if hi is None else hi
        return [{k: ev[k] for k in ('kind', 'literal', 'href')} | {'readerHref': self.href(ev, b['member'])}
                for ev in b['events'] if ('span' in ev and 'href' in ev and lo <= ev['span'][0] < hi and ev['span'][1] <= hi)
                or (ev['kind'] == 'note' and ev['id'] in calls)]

    def editorial(self, section):
        a = section['studyAid']
        ordered = a['summary'] + a['expanded']
        require(ordered == [ref for ref in section['blocks']['en'] if self.b[ref]['role'].startswith('study_aid')], 'complete ordered aid domain')
        source_blocks = {ref: self.physical(ref) for ref in ordered}
        diagrams = []
        for d in a['diagrams']:
            asset = self.asset[d['asset']]
            require(asset['role'] == 'study_aid_diagram', 'diagram/ornament role collision')
            image = ET.fromstring(source_blocks[d['image']]['html']).find('.//img')
            require(image is not None and image.get('alt') == d['alt'], 'original diagram alternative')
            diagrams.append({'title': d['title'], 'image': d['image'], 'caption': d['caption'],
                             'alt': d['alt'], 'asset': asset})
        result = {'anchor': f'lh18-{section["id"]}-aids', 'credit': a['credit'],
                  'summary': a['summary'], 'expanded': a['expanded'], 'diagrams': diagrams,
                  'blocks': list(source_blocks.values()), 'closing': a['closing']}
        self.stats['study_aid_blocks'] += len(ordered)
        return result

    def run(self):
        self.numbers = []
        routes, supplements, ancillary, catalogue = {}, {}, {}, []
        part = ROOT / 'public/reader/likutay-halachos/part-3'
        directory = json.loads((part / 'index.json').read_bytes())
        for section in self.e['sections']:
            sec = section['id']
            titles = {l: self.b[ref]['text'] if ref else None for l, ref in section['titles'].items()}
            primary = section['members']['en']
            item = {'id': sec, 'title': titles['en'], 'hebrewTitle': titles['he'], 'url': self.address[primary], 'role': section['role']}
            members = {l: self.member_view(m) for l, m in section['members'].items() if m}
            if section['alignment'] or section['structuralPairs']:
                rows, views = self.aligned(section)
            else:
                rows, views = [], {}
            if sec in ROUTES:
                number, title = ROUTES[sec]
                [entry] = [r for r in directory['torahs'] if r['number'] == number]
                require(entry['url'] == item['url'] and entry['hebrewTitle'] == title and part.name == 'part-3', f'index ownership {sec}')
                raw = (part / f'halacha-{number}.json').read_bytes()
                old = json.loads(raw)
                require(old['id'] == f'lh-3-{number}' and old['hebrewTitle'] == title and old['torah'] == number and old['part'] == 3,
                        f'legacy ownership {sec}')
                legacy = []
                old_indices = set()
                for ix, previous in enumerate(old['segments'], 1):
                    index = previous.get('index') or ix  # same effective key as owning Astro route
                    require(type(index) is int and index > 0 and index not in old_indices, f'ambiguous earlier identity: {sec}' )
                    old_indices.add(index)
                    legacy.append({'index': index, 'noteKey': f'{old["id"]}:{index}', 'originalContext': previous,
                                   'contextQualification': 'Earlier Reader context retained under its original link and note identity. No equivalence to the corrected text is asserted.',
                                   'sourceReferences': [], 'sourceReferenceTargets': []})
                aid = self.editorial(section)
                item['aidUrl'] = f'{item["url"]}#{aid["anchor"]}'
                publication = {'schema': 'lh-authenticated-publication-v1', 'edition': EDITION, 'volume': 18,
                               'enSHA256': PINS['en'], 'heSHA256': PINS['he'], 'epubSHA256': PINS['epub'],
                               'editionSHA256': PIN, 'units': [{'unit': sec, 'title': titles['en'], 'aidAnchor': aid['anchor'],
                                                               'recordIndices': [r['index'] for r in rows]}]}
                routes[str(number)] = {'owner': old['id'], 'legacySHA256': sha(raw), **item, 'members': members,
                                       'sourcePublication': publication, 'readerTransportVersion': 2, 'segments': rows,
                                       'legacyAnnotationContext': legacy, 'views': views, 'aid': aid, 'layout': self.layout(section, rows),
                                       'signoff': [self.physical(ref) for ref in section['blocks']['en'] if self.b[ref]['role'] == 'print_and_kindle_ornament'],
                                       'printSignoff': {'lines': self.s['ornamentJoin']['printTextboxBranches'][0],
                                                        'asset': self.asset[self.s['ornamentJoin']['printFlowerAsset']]} if sec == 'chanuka-2' else None}
                self.stats['legacy_contexts'] += len(legacy)
            else:
                require(not section['studyAid'], 'non-teaching section cannot own study aids')
                supplements[sec] = {**item, 'members': members, 'segments': rows, 'views': views,
                                    'blocks': [self.physical(ref) for ref in section['blocks']['en']] if not rows else [],
                                    'psalms': section.get('psalms', []), 'prefaceBlocks': section.get('prefaceBlocks', []),
                                    'postscriptBlocks': section.get('postscriptBlocks', [])}
            catalogue.append(item)
        for member in self.e['ancillaryMembers']:
            slug = Path(member).stem
            ancillary[slug] = {'title': ANCILLARY[slug], 'url': self.address[member],
                               'member': self.member_view(member), 'blocks': [self.physical(ref) for ref in self.s['epubMembers'][member]['blocks']]}
        require(set(self.b) == self.represented, 'unowned physical block')
        self.emitted.update((member, '') for member in self.address)
        require(self.targets <= self.emitted, f'unresolved source targets: {sorted(self.targets-self.emitted)[:20]}')
        source_events = Counter(ev['kind'] for b in self.b.values() for ev in b['events'])
        require(all(self.stats[k] == source_events[k] for k in ('marker', 'note', 'note_back', 'link')), 'source href occurrence loss')
        require(self.numbers == list(range(1, 338)), 'complete ordered published pair domain')
        require(len(routes) == 15 and len(supplements) == 16 and len(ancillary) == 8 and self.stats['study_aid_blocks'] == 378 and
                self.stats['note'] == self.stats['note_back'] == len(self.notes) == 568, 'incomplete edition domains')
        return {'schema': 'lh18-reader-composition-v1', 'edition': EDITION, 'editionSHA256': PIN, 'inputs': PINS,
                'catalogue': catalogue, 'routes': routes, 'supplements': supplements, 'ancillary': ancillary,
                'media': self.asset,
                'counts': dict(self.stats, physicalBlocks=len(self.represented), anchors=len(self.emitted), targets=len(self.targets))}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('extraction', type=Path)
    parser.add_argument('--write', action='store_true', help='regenerate owned candidate files')
    args = parser.parse_args()
    e = json.loads(pinned(args.extraction / 'edition.json', PIN))
    s = json.loads(pinned(args.extraction / 'sources.json', LEDGER))
    require({k: v['sha256'] for k, v in s['sources'].items()} == PINS, 'direct input pins')
    p = Projection(e, s, args.extraction)
    data = p.run()
    raw = (json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n').encode()
    files = {DATA: raw, **{ROOT / 'public' / url.lstrip('/'): image for url, image in p.images.items()}}
    for file, expected in files.items():
        if args.write:
            file.parent.mkdir(parents=True, exist_ok=True)
            require(not file.is_symlink(), 'refuse output symlink')
            file.write_bytes(expected)
        pinned(file, sha(expected), len(expected))
    for directory in {file.parent for file in files if file != DATA}:
        require({file for file in files if file.parent == directory} == set(directory.iterdir()), f'extra media output in {directory.name}')
    print(json.dumps({'result': 'PASS', 'candidateSHA256': sha(raw), 'candidateBytes': len(raw), 'mediaFiles': len(p.images), **data['counts']}))


if __name__ == '__main__':
    main()
