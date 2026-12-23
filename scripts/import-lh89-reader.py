#!/usr/bin/env python3
"""Reproduce the read-only V8–9 DOCX import from the accepted KDP Source pairs."""
import argparse
from collections import defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
REL = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
NIKUD = re.compile('[\u0591-\u05bd\u05bf\u05c1-\u05c2\u05c4-\u05c5\u05c7]')
MARK = re.compile(r'^[\s\u200e]*\[(\d+)\]\u200e?')
ROUTES = {8: range(19, 29), 9: range(29, 38)}
# Exact DOCX operands of the most recent submitted print bindings.
MASTERS = {8: {'en': 'LH 08-09 - KDP submission handoff 20261220/Volume 8 - English private production - spacing correction 0951def2.docx',
     'he': 'LH 08-11 - Editable drafts - QA incomplete/LH 08 - Hebrew.docx'},
 9: {'en': 'LH 09 - Private combined repair api-9-14/Run-20261218T085943Z-e7c77ad1/English Source.docx',
     'he': 'LH 09 - Direct native candidate api-9-14/Run-20261218T082420Z-f44fc274/Hebrew Source.docx'}}
PINS = {8: {'en': '676df58cdec28a732506382fbfcaafe04794c680471408b0a21d797c37520e25',
     'he': '3aa30ddadc34a6cd95ed17352db7a18e71336c4aff3e5034c5fb8092b7225901'},
 9: {'en': '6135caca3439c5e330df69dfaeba13dd33fa77ea9cff4aaf9c002ce5fd05c2d9',
     'he': '784396df9d4458116291dab4470f0b81a6a38b807e29ab9e1fc3cd551bdc4630'}}
# Book-wide boundaries verified against the numbered print binding witness.
BOUNDS = {8: [100, 111, 125, 162, 213, 312, 326, 351, 380, 626, 668],
          9: [100, 120, 138, 166, 281, 285, 288, 292, 316, 367]}
# These two V9 paragraphs precede the layout heading but name the following teaching.
V9_PREAMBLE = {'he': 669, 'en': 1096}
# A notice has an existing owner, not a new teaching route.
NOTICES = {(8, 'en', 562): 'washing-hands-6', (8, 'he', 356): 'washing-hands-6',
           (9, 'en', 176): 'fragrance-1', (9, 'he', 117): 'fragrance-1',
           (9, 'en', 177): 'fragrance-4', (9, 'he', 118): 'fragrance-4'}


def digest(b):
    return sha256(b).hexdigest()


def text(p):
    # Preserve actual inline line breaks; ignore pagination and paragraph layout tabs.
    out = []
    for run in p.iter(W + 'r'):
        for x in run:
            if x.tag == W + 't':
                out.append(x.text or '')
            elif x.tag == W + 'tab':
                out.append('\t')
            elif x.tag == W + 'br' and x.get(W + 'type', 'textWrapping') == 'textWrapping':
                out.append('\n')
            elif x.tag == W + 'noBreakHyphen':
                out.append('\u2011')
            elif x.tag == W + 'softHyphen':
                out.append('\u00ad')
    return ''.join(out)


def partition(vol, lang, archive):
    heading = 'Heading1' if lang == 'en' else f'HE{vol}Halacha'
    styles = {'EnglishInteriorRunningScope', 'EnglishInteriorDraftSingleScope'}
    root = ET.fromstring(archive.read('word/document.xml')).find(W + 'body')
    assert root is not None
    rel = {x.get('Id'): x.get('Target') for x in ET.fromstring(archive.read('word/_rels/document.xml.rels'))}
    groups, preamble = [], None
    for i, p in enumerate(root):
        prop = p.find(f'{W}pPr/{W}pStyle')
        style = prop.get(W + 'val') if prop is not None else 'p'
        if style == 'EnglishInteriorIndexHeading':
            break
        if style == heading:
            groups.append([])
        if not groups or style in styles:
            continue
        if p.tag == W + 'sectPr':
            continue
        assert p.tag == W + 'p', (vol, lang, i, p.tag)
        assert not any(x.tag in {W + k for k in ('instrText', 'ins', 'del', 'footnoteReference', 'endnoteReference')} for x in p.iter()), (vol, lang, i)
        t = text(p)
        imgs = []
        for d in p.iter(W + 'drawing'):
            props = [x for x in d.iter() if x.tag.endswith('}docPr')]
            links = [x.get(REL + 'embed') for x in d.iter() if x.tag.endswith('}blip')]
            assert lang == 'en' and len(props) == len(links) == 1 and props[0].get('descr')
            target_name = rel[links[0]]
            assert target_name is not None
            target = PurePosixPath(target_name)
            assert target.parent == PurePosixPath('media') and target.suffix.lower() == '.png'
            imgs.append((props[0].get('descr'), archive.read(f'word/{target}')))
        if not t.strip() and not imgs:
            continue
        row = (i, style, t, imgs)
        if vol == 9 and i == V9_PREAMBLE[lang]:
            preamble = row
            continue
        groups[-1].append(row)
    if vol == 9:
        assert preamble is not None
        groups[-1].insert(1, preamble)
    assert len(groups) == len(ROUTES[vol])
    return groups


def teaching_links(vol, archive, chapters):
    root = ET.fromstring(archive.read('word/document.xml')).find(W + 'body')
    assert root is not None
    destinations, links = {}, defaultdict(list)
    for route, chapter in zip(ROUTES[vol], chapters, strict=True):
        for pos, _, literal, _ in chapter:
            if match := MARK.match(literal):
                for b in root[pos].iter(W + 'bookmarkStart'):
                    name = b.get(W + 'name')
                    if name:
                        assert name not in destinations
                        destinations[name] = (route, int(match[1]))
    for chapter in chapters:
        for pos, _, literal, _ in chapter:
            p = root[pos]
            offset = 0
            assert len(list(p.iter(W + 'hyperlink'))) == len(p.findall(W + 'hyperlink'))
            for item in p:
                span = text(item)
                if item.tag == W + 'hyperlink':
                    bookmark = item.get(W + 'anchor')
                    assert bookmark in destinations
                    target_route, number = destinations[bookmark]
                    assert span.strip() == f'(see [{number}])' and literal[offset:offset+len(span)] == span
                    links[pos].append((offset, offset + len(span), target_route, number))
                offset += len(span)
            assert offset == len(literal)
    assert sum(map(len, links.values())) == (19 if vol == 8 else 0)
    return links


def intervals(rows):
    numbered, following, notes, aids = {}, defaultdict(list), defaultdict(list), []
    ref, last = 0, None
    for pos, style, t, images in rows[1:]:
        if style.startswith(('Aid', 'Bedtime1KDPSummary', 'Bedtime1KDPDiagram')) or images:
            aids.append((pos, style, t, images))
        elif style == 'Note':
            assert last is not None and t.strip().startswith('[')
            notes[last].append((pos, t))
        elif m := MARK.match(t):
            ref = int(m[1]); assert ref not in numbered
            numbered[ref] = (pos, style, t)
            last = pos
        else:
            following[ref].append((pos, style, t))
            last = pos
    return numbered, following, notes, aids


def make_route(vol, number, he, en, expected, root, source_links):
    prefix = f'lh{vol}'
    edition = f'lh-volume-{vol}-published-bilingual'
    unit = f'{prefix}-{number}'
    url = f'/reader/likutay-halachos/2/{number}'
    legacy_path = root / f'public/reader/likutay-halachos/part-2/halacha-{number}.json'
    raw = legacy_path.read_bytes()
    old = json.loads(raw)
    assert old['id'] == f'lh-2-{number}'
    hn, hf, hnotes, ha = intervals(he)
    sn, sf, snotes, sa = intervals(en)
    assert not hnotes and not ha
    assert list(hn) == list(sn) == expected
    rows, images, aids = [], {}, []

    def record(role, tag, h, e, ref=None):
        anchor = f'{prefix}-{tag}'
        coords, values, notes, links = {}, {}, [], []
        for lang, members in [('he', h), ('en', e)]:
            texts = []
            coords[lang] = []
            for pos, sty, literal in members:
                match = MARK.match(literal) if ref is not None else None
                assert ref is None or match is not None
                marker = match[0] if match else ''
                body = literal[len(marker):]
                assert marker + body == literal
                if lang == 'en':
                    base = sum(len(x) + 2 for x in texts) - len(marker)
                    for start, end, route, refnum in source_links.get(pos, []):
                        assert start >= len(marker)
                        links.append([base + start, base + end, f'/reader/likutay-halachos/2/{route}#{prefix}-ref-{refnum}'])
                texts.append(body)
                location = dict(paragraph=pos, style=sty, markerLiteral=marker)
                if lang == 'en':
                    for p, txt in snotes[pos]:
                        notes.append(dict(id=f'{prefix}-note-{p}', text=txt, sourceParagraph=p, afterParagraph=pos))
                coords[lang].append(location)
            values[lang] = '\n\n'.join(texts)
        rows.append(dict(index=anchor, sourceEdition=edition, sourceUnit=unit, sourceOwner=anchor,
                         canonicalAnchor=anchor, sourceRole=role, sourceReference=ref,
                         he_nikud=values['he'], he=NIKUD.sub('', values['he']), en=values['en'],
                         translatorNotes=notes, sourceCoordinates=coords))
        if links:
            rows[-1]['sourceInlineLinks'] = links

    record('unit_heading', f'{number}-heading', [he[0][:3]], [en[0][:3]])
    for ref in [0, *expected]:
        if ref:
            record('matched_source_paragraph', f'ref-{ref}', [hn[ref]], [sn[ref]], ref)
        hh, ee = hf[ref], sf[ref]
        hnots, enots = [], []
        for lang, members, notices in [('he', hh, hnots), ('en', ee, enots)]:
            while members and (key := NOTICES.get((vol, lang, members[-1][0]))):
                notices.insert(0, (key, members.pop()))
        if hh or ee:
            record('source_interval', f'{number}-interval-{ref}', hh, ee)
        assert [x[0] for x in hnots] == [x[0] for x in enots]
        for (key, h), (_, e) in zip(hnots, enots):
            record('source_redirect_notice', f'{number}-notice-{key}', [h], [e])
    assert sum(len(row['translatorNotes']) for row in rows) == sum(map(len, snotes.values()))
    for pos, style, literal, imgs in sa:
        if literal.strip():
            aids.append(dict(style=style, text=literal, sourceParagraph=pos))
        for i, (caption, img) in enumerate(imgs, 1):
            assert img[:8] == b'\x89PNG\r\n\x1a\n'
            slug = f'{number}-{pos}-{i}'
            asset = f'/images/lh-study/volume-{vol}/{slug}.png'
            title, _, detail = caption.partition('\n')
            images[asset] = img
            aids.append(dict(id=f'{prefix}-diagram-{slug}', url=asset, title=title,
                             attribution=detail or 'Translator’s study aid', sourceParagraph=pos, sha256=digest(img)))
    assert len(images) == 2 and any('text' in aid for aid in aids)
    # Each route must share substantive Hebrew with its original owner, never English.
    def words(value):
        return re.findall('[א-ת]+', NIKUD.sub('', value))
    def shingles(value):
        tokens = words(value)
        return set(zip(*(tokens[i:] for i in range(8))))
    old_he = [shingles(s['he']) for s in old['segments']]
    new_he = {r['sourceReference']: shingles(r['he']) for r in rows if r['sourceReference'] is not None}
    assert len(set.union(*old_he) & set.union(*new_he.values())) >= 8, (vol, number)
    legacy = {str(s['index']): [ref for ref, grams in new_he.items() if len(g & grams) >= 3]
              for s, g in zip(old['segments'], old_he)}
    title, hebrew_title = en[0][2].strip(), he[0][2].strip()
    return dict(url=url, owner=old['id'], legacySHA256=digest(raw), legacyReferences=legacy,
                title=title, hebrewTitle=hebrew_title, segments=rows,
                publication=dict(schema='lh-authenticated-publication-v1', edition=edition, volume=vol,
                                 **{f'{k}SHA256': v for k, v in PINS[vol].items()}, units=[dict(
                                     unit=unit, title=title, recordIndices=[r['index'] for r in rows],
                                     aidAnchor=f'{prefix}-study-aids', editorialAttribution='Translator’s study aids, separate from the original teaching.',
                                     editorialAids=[x for x in aids if 'text' in x], diagrams=[x for x in aids if 'url' in x],
                                     aidOrder=[x.get('id', x['sourceParagraph']) for x in aids])])), images


def generate(root, books):
    result, files = {}, {}
    for vol, routes in ROUTES.items():
        release = books / f'LH {vol:02} - KDP'
        cuts = {}
        with (release / 'Binding/Paired markers.csv').open(encoding='utf-8-sig') as f:
            markers = list(csv.DictReader(f))
        for lang, name in [('he', 'Hebrew'), ('en', 'English')]:
            source = books / MASTERS[vol][lang]
            assert digest(source.read_bytes()) == PINS[vol][lang], source
            with ZipFile(source) as archive:
                assert archive.testzip() is None
                cuts[lang] = partition(vol, lang, archive)
                if lang == 'en':
                    links = teaching_links(vol, archive, cuts[lang])
            refs = [int(r['marker']) for r in markers if r['edition'] == name]
            assert refs == list(range(BOUNDS[vol][0], BOUNDS[vol][-1]))
        for i, route in enumerate(routes):
            chapter, images = make_route(vol, route, cuts['he'][i], cuts['en'][i],
                                         list(range(*BOUNDS[vol][i:i+2])), root, links)
            result[str(route)] = chapter
            files.update(images)
    files['/src/data/lh89-reader.json'] = (json.dumps(dict(schema='lh89-reader-projection-v1', routes=result), ensure_ascii=False, separators=(',', ':')) + '\n').encode()
    # Images are rooted under public; the edition projection is build-time input.
    return {(root / ('public' + p if p.startswith('/images/') else p[1:])): value for p, value in files.items()}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('books', type=Path, help='Books - Revision Work directory')
    parser.add_argument('--check', action='store_true', help='Compare generated bytes instead of writing them')
    args = parser.parse_args()
    output = generate(Path(__file__).resolve().parents[1], args.books)
    for path, contents in output.items():
        if args.check:
            assert path.read_bytes() == contents, path
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(contents)
    print(f'{len(ROUTES[8]) + len(ROUTES[9])} routes, {len(output)-1} diagrams, projection {digest(list(output.values())[-1])}')


if __name__ == '__main__':
    main()
