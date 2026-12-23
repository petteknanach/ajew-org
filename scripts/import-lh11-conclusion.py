#!/usr/bin/env python3
"""Replay only the conclusion of the pinned, final Volume 11 DOCX pair."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'src/data/lh11-conclusion/conclusion.json'
ROUTE = '/reader/likutay-halachos/volume-11/conclusion/'
PLATE = 'pettek-facsimile.jpeg'
PUBLIC = ROOT / 'public' / ROUTE.strip('/') / PLATE
PINS = {
    'English': 'a3130552b97cc463d3b3429dce7a906df0565dff37126850ef6d490e98dac92b',
    'Hebrew': 'e8025d055f78f15f306ef1a5bf3daf51423f5b11546a882f98d665741783c953',
}
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
FIRST, END = 1459, 2011  # Direct, zero-based w:body children; exclusive end.
CHAPTERS = [(16, 1478, 11), (32, 1513, 11), (41, 1548, 14), (42, 1591, 12),
            (59, 1627, 18), (77, 1681, 21), (90, 1745, 17), (105, 1797, 45),
            (137, 1927, 9), (150, 1955, 6)]
# These source paragraphs contain TWO roles, split by the single native Word
# break. They were checked against the preceding numbered Hebrew and the two
# runs' source styles. Do not assume a fixed three-paragraph stride.
JOINED = {1574, 1599, 1613, 1641, 1664, 1704, 1762, 1823, 1825, 1827,
          1832, 1837, 1857, 1925, 1935}


def text(p):
    chunks = []
    for x in p.iter():
        if x.tag == W + 't':
            chunks.append(x.text or '')
        elif x.tag in (W + 'br', W + 'cr') and x.get(W + 'type') not in ('page', 'column'):
            chunks.append('\n')
        elif x.tag == W + 'r':
            assert x.find(W + 'tab') is None, 'Unexpected content tab'
    return ''.join(chunks)


def read_body(doc):
    body = ET.fromstring(doc.read('word/document.xml')).find(W + 'body')
    assert body is not None
    return body


def import_source(source):
    packages = {language: (source / f'LH 11 - {language}.docx').read_bytes() for language in PINS}
    for lang, raw in packages.items():
        assert sha256(raw).hexdigest() == PINS[lang], f'{lang}: unexpected source bytes'
    with ZipFile(BytesIO(packages['Hebrew'])) as doc:
        body = read_body(doc)
        # Hebrew ends with the already-imported Karduner memorial/back cover.
        # This edition's Psalm Hebrew is printed in the English DOCX itself.
        assert len(body) == 870 and text(body[867]).startswith('לע"נ ר\' יִשְׂרָאֵל')
        assert not text(body[868]).strip() and len(list(body[868].iter(A + 'blip'))) == 1
        assert body[869].tag == W + 'sectPr'
    with ZipFile(BytesIO(packages['English'])) as doc:
        body = read_body(doc)
        assert len(body) == END + 1 and body[END].tag == W + 'sectPr'
        assert text(body[FIRST - 1]).startswith('In memory of the soul of Rabbi Yisroel')
        assert all(p.tag == W + 'p' for p in body[FIRST:END])
        forbidden = {W + tag for tag in ('footnoteReference', 'endnoteReference', 'commentReference',
                                        'ins', 'del', 'sdt', 'hyperlink', 'txbxContent', 'sym')}
        assert not any(x.tag in forbidden for p in body[FIRST:END] for x in p.iter())
        images = [(i, x.attrib[R + 'embed']) for i in range(FIRST, END) for x in body[i].iter(A + 'blip')]
        [(photo_at, embed)] = images
        assert photo_at == END - 1 and not text(body[photo_at]).strip()
        relationships = {x.attrib['Id']: x.attrib['Target'] for x in ET.fromstring(doc.read('word/_rels/document.xml.rels'))}
        assert relationships[embed] == 'media/image15.jpeg'
        image = doc.read('word/' + relationships[embed])
        numbering = ET.fromstring(doc.read('word/numbering.xml'))
        for i in (1466, 1467):
            node = body[i].find(f'{W}pPr/{W}numPr')
            assert node is not None
            assert {x.tag.removeprefix(W): x.attrib[W + 'val'] for x in node} == {'numId': '1', 'ilvl': '0'}
        num = next(n for n in numbering.findall(W + 'num') if n.attrib[W + 'numId'] == '1')
        [abstract_id] = [x.attrib[W + 'val'] for x in num.findall(W + 'abstractNumId')]
        abstract = next(n for n in numbering.findall(W + 'abstractNum') if n.attrib[W + 'abstractNumId'] == abstract_id)
        level = abstract.find(W + 'lvl')
        assert level is not None
        assert {x.tag.removeprefix(W): x.attrib.get(W + 'val') for x in level} == {
            'start': '1', 'numFmt': 'decimal', 'lvlText': '%1.', 'lvlJc': 'left', 'pPr': None, 'rPr': None,
        }

    raw = {i: text(body[i]) for i in range(FIRST, photo_at) if text(body[i]).strip()}
    ordered = []

    def field(i, lang='en'):
        ordered.append((i, raw[i]))
        return {'lang': lang, 'at': i, 'text': raw[i]}

    def prose(i, lang='en', kind='prose'):
        return {'id': f'p-{i}', 'kind': kind, 'fields': [field(i, lang)]}

    def pair(i, j, id_):
        return {'id': id_, 'kind': 'parallel', 'fields': [field(i, 'he-Latn'), field(j)]}

    def title(i, id_):
        return {'id': id_, 'titleAt': i, 'title': field(i)['text']}

    tikun = title(FIRST, 'tikun-haklali')
    assert tikun['title'] == 'Tikun HaKlali'
    assert set(range(FIRST + 1, CHAPTERS[0][1])) & raw.keys() == {1460,1462,1463,1465,1466,1467,1469,1470,1471,1472,1474,1475}
    tikun['intro'] = [prose(1460, 'he', 'subheading'), prose(1462, kind='quote'), prose(1463, kind='citation'),
                      prose(1465, kind='note'), {'id': 'transliteration-rules', 'kind': 'list',
                      'fields': [field(1466), field(1467)]}, prose(1469), prose(1470),
                      pair(1471,1472,'binding-prayer'), pair(1474,1475,'opening-psalms')]
    tikun['chapters'] = []
    consumed_joins = set()
    for c, (number, start, count) in enumerate(CHAPTERS):
        label = field(start)['text']
        assert re.fullmatch(rf'Psalm {number}\s+·\s+פרק [א-ת]+', label)
        chapter = {'id': f'psalm-{number}', 'titleAt': start, 'title': label, 'rows': []}
        stop = CHAPTERS[c + 1][1] if c + 1 < len(CHAPTERS) else 1974
        starts = [i for i in range(start + 1, stop) if i in raw and re.match(r'^\d+\s+[א-ת]', raw[i])]
        assert len(starts) == count and starts[0] == start + 1
        for verse, (he, end) in enumerate(zip(starts, starts[1:] + [stop], strict=True), 1):
            assert re.match(rf'^{verse}\s+[א-ת]', raw[he]), (number, verse)
            fields = [field(he, 'he')]
            following = [i for i in range(he + 1, end) if i in raw]
            if len(following) == 1:
                [i] = following
                assert i in JOINED and raw[i].count('\n') == 1
                latin, en = field(i)['text'].split('\n')
                assert latin and en
                consumed_joins.add(i)
                fields.extend([{'lang': 'he-Latn', 'at': i, 'text': latin}, {'lang': 'en', 'at': i, 'text': en}])
            else:
                [latin, en] = following
                assert '\n' not in raw[latin] and '\n' not in raw[en]
                fields.extend([field(latin, 'he-Latn'), field(en)])
            chapter['rows'].append({'id': f'psalm-{number}-{verse}', 'kind': 'verse', 'verse': verse, 'fields': fields})
        tikun['chapters'].append(chapter)
    assert consumed_joins == JOINED
    tikun['closing'] = [prose(1975)]

    sections = [tikun]
    for id_, start, stop, title_text, roles in (
        ('short-prayer', 1976, 1981, 'Short Prayer', {1977: 'note', 1980: 'quote'}),
        ('holy-yearning', 1981, 1996, 'Holy Yearning Soul Factory', {1995: 'signoff'}),
        ('personal-attention', 1996, photo_at, 'Rabbi Nachman’s Personal Attention', {1999: 'quote', 2005: 'subheading'}),
    ):
        sec = title(start, id_)
        assert sec['title'] == title_text
        sec['rows'] = [prose(i, kind=roles.get(i, 'prose')) for i in range(start + 1, stop) if i in raw]
        sections.append(sec)
    assert ordered == list(raw.items()), 'Source paragraph missing, duplicated, or reordered'
    result = {'route': ROUTE, 'sources': PINS, 'sourceParagraphs': [FIRST, photo_at],
              'sections': sections, 'pettek': {'at': photo_at, 'src': ROUTE + PLATE,
              'sha256': sha256(image).hexdigest(), 'width': 361, 'height': 480}}
    return result, image, len(raw)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('docx_dir', type=Path)
    parser.add_argument('--write', action='store_true', help='Regenerate only the conclusion data and plate')
    args = parser.parse_args()
    result, image, n = import_source(args.docx_dir)
    encoded = (json.dumps(result, ensure_ascii=False, indent=2) + '\n').encode()
    outputs = {DATA: encoded, PUBLIC: image}
    if args.write:
        for path, payload in outputs.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(payload)
    for path, payload in outputs.items():
        assert path.read_bytes() == payload, path
    verses = sum(len(chapter['rows']) for chapter in result['sections'][0]['chapters'])
    print(f'{n} nonempty text paragraphs; {verses} verse groups in three forms; {len(JOINED)} native joins; one exact Pettek plate')


if __name__ == '__main__':
    main()
