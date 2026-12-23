#!/usr/bin/env python3
"""Read-only Word extraction of the non-index apparatus for Volumes 4 and 5."""
import argparse
import json
import posixpath
import re
from itertools import islice
from pathlib import Path
from runpy import run_path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'src/data/lh45-supplements.json'
BASE = run_path(str(Path(__file__).with_name('lh10-reader.py')))
W, check, sha, projection = (BASE[k] for k in ('W', 'check', 'sha', 'projection'))
PINS = {
    4: ('59ad6b05d3fc8b5360cc932cacb2d936295783289d8243f64d27330e99a33051',
        'df3709803d9a04298e6269fb1c566fae35eead2323ddb6279d4b57a146a15943',
        '910a3c2bc1a303a9f90a9105d6a84576351bd27a6ca11a99376ee281bbb79ac5'),
    5: ('7c0c628a4562d82675c611b11bda8358781d55b8c7a2c35eba4a485d3c4283c0',
        'e2738b094b5175f8e273005a4bfa00d4446eafa3e31bf77f26bd6cb912d3d578',
        '4f4a4d12a05a4165bd2b7ba8d73e0ebab7262581958a0ae06e9dbd38b46695d3'),
}
# Nested main-story paragraph ordinals. End of V5 supplement is the first index heading.
FRONT = {4: (163, 95), 5: (111, 128)}
BACK = {4: (2667, 3185, 3191, 3207, 3220), 5: (1294, 1828, 1834, 1850, 1867)}
SLUGS = ('tikun-haklali', 'short-prayer', 'holy-yearning-soul-factory', 'personal-attention')
TITLE = {4: ('Tikun HaKlali', 'Short Prayer', 'Holy Yearning Soul Factory', 'Rabbi Nachman’s Personal Attention'),
         5: ('Teekoon HaKlali', 'Short Prayer', 'Holy Yearning Soul Factory', 'Rabbi Nachman’s Personal Attention')}
END_TITLES = {4: 'Rabbi Nachman’s Personal Attention', 5: 'Index of Tanach'}
TEXT_DELTAS = {4: {2694, 2787, 2790, 2866, 3013, 3056, 3208}, 5: {1851}}
IMAGE = '/reader/likutay-halachos/volume-11/conclusion/pettek-facsimile.jpeg'
IMAGE_SHA = 'bf5d926924817465b82c322c424b10e484872eb4d98c9c8fffa94cc9a08cee01'
LAYOUT = ('TOC', 'KDPHeaderReference', 'KDPTOCTitle', 'LH5NavigationReference', 'LH5NavigationContentsTitle', 'H5TOCTitle')


def read_doc(path, pin, language, limit=None):
    check(sha(path.read_bytes()) == pin, f'Unexpected Word witness: {path}')
    with ZipFile(path) as z:
        body = ET.fromstring(z.read('word/document.xml')).find(W+'body')
        if body is None:
            raise ValueError(f'Missing Word main story: {path}')
        rels = {r.get('Id'): r.attrib for r in ET.fromstring(z.read('word/_rels/document.xml.rels'))}
        rows = []
        for i, p in enumerate(islice(body.iter(W+'p'), limit)):
            text, _, raw_links, figures = projection(p)
            style = p.find(f'{W}pPr/{W}pStyle')
            style = style.get(W+'val', '') if style is not None else ''
            lang = 'he' if language == 'he' or re.match(r'^\s*\d+\s+[\u0590-\u05ff]', text) or style == 'LH6BackHebrewHeading' or text == 'תִּקּוּן הַכְּלָלִי' else 'en'
            row = dict(p=i, text=text, style=style, lang=lang)
            if raw_links and not style.startswith(LAYOUT):
                url = []
                for a, b, anchor, rid in raw_links:
                    if not anchor and rels[rid]['Target'] == 'mailto:naanaach@gmail.com':
                        url.append([a,b,rels[rid]['Target']])
                if url:
                    row['links'] = url
            if figures:
                row['media'] = [sha(z.read(posixpath.normpath(posixpath.join('word', rels[rid]['Target'])))) for rid, _ in figures]
            rows.append(row)
        return rows


def selection(rows, *, front=False):
    selected = []
    for row in rows:
        if row['style'].startswith(LAYOUT) or not (row['text'].strip() or 'media' in row):
            continue
        if front and (row['text'] == 'תוכן העניינים' or re.fullmatch('_+', row['text'].strip())):
            continue
        out = {k: row[k] for k in ('p', 'text', 'lang')}
        if 'links' in row:
            out['links'] = row['links']
        if row['style'] == 'LH6BackPsalmHeading' or row['text'].startswith('Psalm ') and ' · פרק ' in row['text']:
            out['heading'] = True
        if 'media' in row:
            check(row['media'] == [IMAGE_SHA], f'Unexpected apparatus image at {row["p"]}')
            out['image'] = IMAGE
        selected.append(out)
    return selected


def compile_volume(home, volume):
    directory = home / f'Books - Publication Masters/Likutay Halachos/Volume {volume:02d}/Word'
    corrections = home / f'Books - Revision Work/Earlier volumes - Private corrections/LH {volume:02d} - English - private revision.docx'
    src_names = ({'en': 'Likutay Halachos ENGLISH Volume 4 - BILINGUAL ALIGNED FINAL.docx',
                  'he': 'Likutay Halachos HEBREW Volume 4 - FINAL JOIN READY FIXED V2.docx'} if volume == 4 else
                 {lang: f'Likutay Halachos - Volume 5 - {name} - FINAL INTERIOR.docx' for lang,name in [('en','ENGLISH'),('he','HEBREW')]})
    en_pin, he_pin, revision_pin = PINS[volume]
    en_end, he_end = FRONT[volume]
    en = read_doc(directory / src_names['en'], en_pin, 'en')
    he = read_doc(directory / src_names['he'], he_pin, 'he', he_end)
    revised = read_doc(corrections, revision_pin, 'en')
    revised_delta = {i for i, (a,b) in enumerate(zip(en,revised,strict=True)) if a['text'] != b['text']}
    check(revised_delta == TEXT_DELTAS[volume], f'Unexpected corrected Word text delta: V{volume}')
    # Apply only the saved, print-corroborated corrections to the original projection.
    for i in revised_delta:
        en[i]['text'] = revised[i]['text']
    front = dict(title='Front matter', groups={lang: selection(rows[:end],front=True)
                for lang, rows,end in [('en',en,en_end),('he',he,he_end)]})
    sections = {'front-matter': front}
    limits = BACK[volume]
    check(len(en) == limits[-1] if volume == 4 else en[limits[-1]]['text'] == END_TITLES[volume], 'Unknown apparatus boundary')
    for slug, title, start, stop in zip(SLUGS,TITLE[volume],limits[:-1],limits[1:],strict=True):
        check(en[start]['text'] == title, f'Unknown V{volume} supplement: {slug}')
        sections[slug] = dict(title=title, groups={'en':selection(en[start+1:stop])})
    check(sum('image' in row for entry in sections.values() for group in entry['groups'].values() for row in group) == 1, 'Pettek plate missing')
    return dict(pins=dict(en=en_pin, he=he_pin, supplementCorrection=revision_pin), sections=sections)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pc_home', type=Path)
    parser.add_argument('--write', action='store_true', help='regenerate the Reader JSON only; never write Word')
    args = parser.parse_args()
    check(sha((ROOT / 'public' / IMAGE.lstrip('/')).read_bytes()) == IMAGE_SHA, 'Published Pettek asset is not the original')
    result = {n:compile_volume(args.pc_home,n) for n in (4,5)}
    raw = (json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    if args.write:
        OUT.write_bytes(raw)
    check(OUT.read_bytes() == raw, 'Supplement replay differs')
    print(sha(raw), {n:{slug:sum(map(len,section['groups'].values())) for slug,section in vol['sections'].items()} for n,vol in result.items()})


if __name__ == '__main__':
    main()
