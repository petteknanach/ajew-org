#!/usr/bin/env python3
"""Replay or check only the Volume 11 Karduner supplement from the two final DOCX files."""
import argparse
from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from typing import Any
import xml.etree.ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BOOK = 'yisroel-karduner'
BASE = f'/reader/{BOOK}'
DEST = ROOT / f'public{BASE}/part-2'
PINS = {
    'en': ('English', 'a3130552b97cc463d3b3429dce7a906df0565dff37126850ef6d490e98dac92b', range(940, 1459)),
    'he': ('Hebrew', 'e8025d055f78f15f306ef1a5bf3daf51423f5b11546a882f98d665741783c953', range(358, 869)),
}
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'

# Manually checked parallel starts (two prefaces, then items ג–כא). Within each
# block the paragraph openings, rubrics, sequence of ideas and note owners agree.
# Uman's separate Hebrew rendering and EN editorial note are explicitly excluded
# from the 1:1 runs; their full text is emitted separately in its own language.
EN_STARTS = [957, 966, 977, 991, 1008, 1026, 1034, 1066, 1087, 1114, 1132,
             1155, 1171, 1194, 1206, 1219, 1237, 1252, 1264, 1274, 1285, 1301]
HE_STARTS = [387, 396, 407, 429, 446, 464, 472, 504, 525, 552, 570,
             593, 609, 632, 644, 657, 675, 690, 702, 712, 723, 739]
LABELS = 'א ב ג ד ה ו ז ח ט י יא יב יג יד טו טז יז יח יט כ כא'.split()
# (name, dimensions, English alt, Hebrew alt). One JPEG is shared by both DOCX.
MEDIA = {
    ('en', 941): ('gravestone.png', 490, 870, 'Rabbi Yisroel Karduner’s gravestone', 'מצבת רבי ישראל קרדונר'),
    ('he', 358): ('front-cover.png', 1419, 1951, 'Hebrew front cover with a photograph of the gravestone', 'עטיפה קדמית עם תצלום המצבה'),
    ('he', 359): ('dedication-emblem.png', 210, 392, '', ''),
    ('he', 372): ('dedication-divider.png', 1554, 49, '', ''),
    ('he', 378): ('notice-divider.png', 42, 35, '', ''),
    ('he', 381): ('publisher-divider.png', 42, 35, '', ''),
    ('en', 1302): ('handwritten-page.jpeg', 1080, 1384, 'Rabbi Yisroel Karduner’s handwritten Sheeveesey page', 'עמוד שויתי בכתב ידו של רבי ישראל קרדונר'),
    ('he', 740): ('handwritten-page.jpeg', 1080, 1384, 'Rabbi Yisroel Karduner’s handwritten Sheeveesey page', 'עמוד שויתי בכתב ידו של רבי ישראל קרדונר'),
    ('he', 868): ('back-cover.png', 1422, 1951, 'Hebrew back cover with a photograph of a handwritten note and a quotation', 'עטיפה אחורית עם תצלום פתק בכתב יד וציטוט'),
}


def emit_text(p):
    """Preserve run text and line breaks; use [n] for the exact live note call."""
    chunks, calls, offset = [], [], 0
    tabs = content_tabs(p)
    for x in p.iter():
        if x.tag == W + 't':
            part = x.text or ''
        elif x.tag in (W + 'br', W + 'cr') and x.get(W + 'type') not in ('page', 'column'):
            part = '\n'
        elif x.tag == W + 'tab' and x in tabs:
            part = '\t'
        elif x.tag == W + 'footnoteReference':
            number = int(x.attrib[W + 'id'])
            calls.append({'number': number, 'offset': offset})
            part = f'[{number}]'
        else:
            continue
        chunks.append(part)
        offset += len(part)
    return ''.join(chunks), calls


def content_tabs(p):
    return {x for r in p.iter(W + 'r') for x in r.findall(W + 'tab')}


def encoded(obj):
    return (json.dumps(obj, indent=2, ensure_ascii=False) + '\n').encode()


def edition(source, dest, write):
    bodies: dict[str, ET.Element] = {}
    notes: dict[str, dict[int, str]] = {}
    images: dict[tuple[str, int], dict[str, Any]] = {}
    outputs: dict[str, bytes] = {}
    for lang, (language, pin, scope) in PINS.items():
        raw = (source / f'LH 11 - {language}.docx').read_bytes()
        assert sha256(raw).hexdigest() == pin, f'{language}: unexpected source bytes'
        with ZipFile(BytesIO(raw)) as doc:
            body = ET.fromstring(doc.read('word/document.xml')).find(W + 'body')
            assert body is not None
            bodies[lang] = body
            notes[lang] = {int(n.attrib[W + 'id']): '\n'.join(emit_text(p)[0] for p in n.findall(W + 'p'))
                           for n in ET.fromstring(doc.read('word/footnotes.xml')) if n.get(W + 'type') is None}
            rels = {x.attrib['Id']: x.attrib['Target'] for x in ET.fromstring(doc.read('word/_rels/document.xml.rels'))}
            for i in scope:
                p = body[i]
                assert not any(p.find('.//' + W + tag) is not None for tag in
                               ('del', 'ins', 'txbxContent', 'endnoteReference', 'commentReference', 'sym'))
                embeds = [blip.attrib[R + 'embed'] for blip in p.iter(A + 'blip')]
                if not embeds:
                    assert (lang, i) not in MEDIA
                    continue
                [embed] = embeds
                member = 'word/' + rels[embed]
                name, width, height, alt, alt_he = MEDIA[lang, i]
                data = doc.read(member)
                if name in outputs:
                    assert outputs[name] == data, 'The two handwritten image occurrences differ'
                outputs[name] = data
                images[lang, i] = dict(src=f'{BASE}/part-2/{name}', width=width, height=height,
                                      alt=alt, altHe=alt_he, sha256=sha256(data).hexdigest())
    assert set(images) == set(MEDIA)

    def get(lang, i):
        assert i in PINS[lang][2]
        p = bodies[lang][i]
        assert p.tag == W + 'p', (lang, i, p.tag)
        return emit_text(p)

    sections: list[dict[str, Any]] = []
    used, used_calls = {l: Counter() for l in PINS}, {l: Counter() for l in PINS}
    def start(title, he_title, label='—'):
        sections.append(dict(title=title, hebrewTitle=he_title, displayNumber=label, segments=[]))

    def add(kind='prose', *, en=None, he=None, media=(), lang=None, manuscript=False):
        section = sections[-1]
        s: dict[str, Any] = dict(index=len(section['segments']) + 1, kind=kind)
        if lang:
            s['language'] = lang
        for l, i in [('en', en), ('he', he)]:
            if i is None:
                continue
            used[l][i] += 1
            s.setdefault('sourceParagraphs', {})[l] = i
            if manuscript:
                assert l == 'en' and i == 1305
                [row] = bodies[l][i].findall(W + 'tr')
                [cell] = row.findall(W + 'tc')
                manuscript_lines = [emit_text(p)[0] for p in cell.findall(W + 'p')]
                assert len(manuscript_lines) == 21
                s['he'] = '\n'.join(manuscript_lines)
                continue
            text, calls = get(l, i)
            if lang == 'he' and l == 'en':
                s['he'] = text
            else:
                s[l] = text
            if calls:
                s.setdefault('noteRefs', {})[l] = calls
                used_calls[l].update(c['number'] for c in calls)
        if media:
            for l, i in media:
                used[l][i] += 1
                s.setdefault('sourceParagraphs', {})[l] = i
            s['figure'] = images[media[0]]
        assert 'he' in s or 'en' in s or 'figure' in s
        section['segments'].append(s)
        return s

    def finish_notes():
        segs = sections[-1]['segments']
        owners = {l: {} for l in PINS}
        for s in segs:
            for l, calls in s.get('noteRefs', {}).items():
                for c in calls:
                    assert c['number'] not in owners[l]
                    owners[l][c['number']] = s['index']
        assert owners['en'] == owners['he']
        for n, idx in owners['he'].items():
            segs.append(dict(index=len(segs) + 1, kind='note', noteNumber=n, back=idx,
                             he=f'[{n}]' + notes['he'][n], en=f'[{n}]' + notes['en'][n]))

    start('Front cover and gravestone', 'עטיפה קדמית ותצלום המצבה')
    add('heading', en=940)
    add('image', media=(('he', 358),))
    add('image', media=(('en', 941),))
    start('Dedications, publication notices and epigraph', 'הקדשות, פרטי המהדורה ומובאה')
    for h in range(359, 386):
        if ('he', h) in images:
            add('image', media=(('he', h),))
        else:
            add('heading' if h == 373 else 'prose', he=h)
    for e in range(950, 955):
        add('prose', en=e, lang='he')
    add('heading', en=956, he=386)

    for j, label in enumerate(LABELS):
        e0, e1 = EN_STARTS[j:j+2]
        h0, h1 = HE_STARTS[j:j+2]
        assert get('he', h0)[0] == label
        start(get('en', e0)[0], f'{"הקדמה" if j < 2 else "מכתב"} {label}', label)
        e_body = [i for i in range(e0, e1) if i != 990]
        h_body = [i for i in range(h0, h1) if i not in range(420, 429)]
        for e, h in zip(e_body, h_body, strict=True):
            assert style(bodies['he'][h]) == style(bodies['en'][e]), (e, h)
            add('heading' if e == e0 else 'prose', en=e, he=h)
        if j == 2:
            assert get('he', 420)[0].startswith('[ תרגום: 1')
            for h in range(420, 429):
                add('parallel', he=h)
            add('parallel', en=990)
        finish_notes()

    start('Handwritten page, translation and explanation', 'עמוד בכתב יד, תרגום וביאור')
    add('caption', en=1301, he=739)
    add('image', media=(('en', 1302), ('he', 740)))
    for e in range(1303, 1305):
        add('manuscript-label', en=e)
    add('manuscript', en=1305, manuscript=True)
    for e in range(1306, 1331):
        add('heading' if e in (1306, 1325) else 'prose', en=e)

    start('Recollections told by Rabbi Yisroel Odesser', get('he', 741)[0])
    for e, h in zip(range(1332, 1459), range(741, 868), strict=True):
        st = style(bodies['en'][e]); assert st == style(bodies['he'][h]), (e, h)
        add('heading' if st in ('K11division', 'K11subtitle') else 'prose', en=e, he=h)
    finish_notes()
    start('Back cover', 'עטיפה אחורית')
    add('image', media=(('he', 868),))

    print_layout = set(range(943, 948))  # printed TOC replaced by actual web directory
    for l, (_, _, scope) in PINS.items():
        expected = Counter(i for i in scope if ((l, i) in images or i == 1305 and l == 'en'
                           or get(l, i)[0].strip()) and not (l == 'en' and i in print_layout))
        assert used[l] == expected, (l, expected - used[l], used[l] - expected)
        assert list(used[l]) == sorted(expected), f'{l}: source order changed'
        assert used_calls[l] == Counter(range(1, 36)), l

    title = 'Rabbi Yisroel Karduner — Volume 11 edition'
    he_title = 'רבי ישראל קרדונר — מהדורת כרך י״א'
    count = len(sections)
    part = dict(part=2, title=title, hebrewTitle=he_title, totalTorahs=count,
                indexUrl=f'{BASE}/part-2/index.json', prefix='section')
    index: dict[str, Any] = dict(title=title, hebrewTitle=he_title, book=BOOK, part=2,
                 author='Rabbi Yisroel Karduner and Rabbi Yisroel Ber Odesser',
                 description='The two prefaces, nineteen letters, handwritten page and Rabbi Yisroel Ber Odesser’s recollections in the Volume 11 edition, with Hebrew and English and the original illustrations.',
                 hasEnglish=True, hasHebrew=True, totalTorahs=count,
                 totalSegments=sum(bool(s.get('he') or s.get('en')) for sec in sections for s in sec['segments']),
                 parts=[part], torahs=[])
    for n, section in enumerate(sections, 1):
        file = f'section-{n}.json'
        row = {key:section[key] for key in ('title','hebrewTitle','displayNumber')}
        row.update(number=n, file=file, url=f'{BASE}/2/{n}/')
        index['torahs'].append(row)
        section.update(id=f'{BOOK}-2-{n}', book=BOOK, part=2, torah=n,
                       hasEnglish=any(s.get('en') for s in section['segments']),
                       hasHebrew=any(s.get('he') for s in section['segments']))
        outputs[file] = encoded(section)
    outputs['index.json'] = encoded(index)
    if write:
        dest.mkdir(parents=True, exist_ok=True)
        for name, data in outputs.items():
            (dest / name).write_bytes(data)
    assert {p.name for p in dest.iterdir()} == set(outputs)
    for name, data in outputs.items():
        assert (dest / name).read_bytes() == data, name
    print(f'{count} entries; {index["totalSegments"]} text rows; 35 paired footnotes with exact call positions; '
          f'{len(images)} image occurrences, {len(set(x[0] for x in MEDIA.values()))} original byte-exact assets; '
          f'EN {sum(used["en"].values())} / HE {sum(used["he"].values())} source items conserved')


def style(p):
    node = p.find(f'{W}pPr/{W}pStyle')
    assert node is not None
    return node.attrib[W + 'val']


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('docx_dir', type=Path)
    parser.add_argument('--write', action='store_true', help='Regenerate the owned part-2 files before readback')
    args = parser.parse_args()
    edition(args.docx_dir, DEST, args.write)
