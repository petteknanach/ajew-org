#!/usr/bin/env python3
"""Replay the approved Volume 11 Likutay Halachos selection, not the Karduner insert."""
import argparse
from collections import defaultdict
from pathlib import Path
import json
import posixpath
import re
from runpy import run_path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
# Reuse the existing OOXML run/relationship observer and Hebrew concordance.
BASE = run_path(str(Path(__file__).with_name('lh10-reader.py')))
W, R, POINTS = (BASE[k] for k in ('W', 'R', 'POINTS'))
check, sha, projection, concordance = (BASE[k] for k in ('check', 'sha', 'projection', 'concordance'))
HOME = '/reader/likutay-halachos'
EDITION = 'lh-volume-11-published-bilingual'
PINS = dict(en='a3130552b97cc463d3b3429dce7a906df0565dff37126850ef6d490e98dac92b',
            he='e8025d055f78f15f306ef1a5bf3daf51423f5b11546a882f98d665741783c953')
# Read-only reproduction witness; the approved projection retains its edition pins.
CURRENT_ENGLISH = '19c753d645772aa1e5c9b6b4560dfe1eb175dd38c07f598cb7df79784017dcb1'
START = dict(en=(102,137,173,214,469,511,557), he=(70,79,92,105,326,342,358))
AID = (110,150,186,444,486,529)
REFS = [(100,105),(105,113),(113,119),(119,185),(187,194),(194,203)]
UNITS = ('evening-prayer-1','evening-prayer-2','evening-prayer-3','evening-prayer-4','bedtime-shima-1','bedtime-shima-2')
ROUTES = (45,46,47,48,48,48)
MARK = re.compile(r'^\u200e?\[(\d+)\]\u200e?\t')
NOTICE = dict(en=(442,443), he=(324,325))


def extract(path, lang, *, current_english=False):
    pin = CURRENT_ENGLISH if current_english and lang == 'en' else PINS[lang]
    check(sha(path.read_bytes()) == pin, f'Source pin mismatch: {path}')
    with ZipFile(path) as z:
        check(z.testzip() is None, f'ZIP CRC failure: {path}')
        rels = {r.get('Id'):r.attrib for r in ET.fromstring(z.read('word/_rels/document.xml.rels'))}
        body = ET.fromstring(z.read('word/document.xml')).find(W+'body')
        # Before these boundaries all main-story blocks are paragraphs. Any
        # note reference, revision or embedded drawing in teaching fails closed.
        stop = 940 if lang == 'en' else 358
        check(all(p.tag == W+'p' for p in list(body)[:stop]), 'Unexpected non-paragraph LH content')
        rows, media = [], {}
        targets = {h.get(W+'anchor') for p in list(body)[START[lang][0]:stop] for h in p.iter(W+'hyperlink') if h.get(W+'anchor')}
        for i,p in enumerate(list(body)[:stop]):
            if i >= START[lang][0]:
                unsupported = ('footnoteReference','endnoteReference','ins','del','moveFrom','moveTo')
                check(not any(next(p.iter(W+tag),None) is not None for tag in unsupported), f'Unsupported source layer {lang}/{i}')
            text, marks, links, images = projection(p)
            style = p.find(f'{W}pPr/{W}pStyle')
            row = dict(p=i,text=text,style=style.get(W+'val') if style is not None else '',
                       bookmarks={k:v for k,v in marks.items() if k in targets},links=[],images=[])
            for a,b,anchor,rel in links:
                if i < START[lang][0] and row['style'].startswith('TOC'):
                    continue  # The web TOC is built from actual Reader owners.
                check(0 <= a < b <= len(text) and bool(anchor) != bool(rel), f'Invalid link {lang}/{i}')
                if rel:
                    url = rels[rel]['Target']
                    check(url == 'mailto:naanaach@gmail.com', f'Unexpected external link {url}')
                    row['links'].append([a,b,url])
                else:
                    row['links'].append([a,b,'#lh11-spot-'+anchor])
            for rel,title in images:
                record = rels[rel]
                check(record['Type'].endswith('/image') and not record.get('TargetMode'), 'Nonembedded image')
                key = posixpath.normpath(posixpath.join('word',record['Target']))
                check(key.startswith('word/media/') and Path(key).suffix == '.png' and title and not row['images'], f'Unexpected LH figure {key}')
                raw = z.read(key)
                check(raw[:8] == b'\x89PNG\r\n\x1a\n', key)
                url = f'/images/lh-study/volume-11/figure-{i}.png'
                media[url] = raw
                row['images'].append(dict(url=url,title=title,sha256=sha(raw),width=int.from_bytes(raw[16:20],'big'),height=int.from_bytes(raw[20:24],'big')))
            rows.append(row)
        return rows,media


def partition(rows, lang, unit):
    start, stop = START[lang][unit:unit+2]
    aid = []
    if lang == 'en':
        aid = rows[AID[unit]:stop]
        stop = AID[unit]
    groups = defaultdict(list)
    item = None
    key = 'heading'
    for p in rows[start:stop]:
        if not p['text'].strip():
            check(not p['images'] and not p['links'] and not p['bookmarks'], f'Unexpected content in blank body row {p}')
            continue
        check(not p['images'], f'Unexpected diagram in body {p}')
        marker = MARK.match(p['text'])
        if p['p'] == NOTICE[lang][0]:
            key = 'cross-reference-5'
        elif p['p'] == NOTICE[lang][1]:
            key = 'cross-reference-6'
        elif unit == 3 and ((lang == 'en' and p['style'] == 'Heading2' and p['text'].isdigit()) or
                             (lang == 'he' and re.fullmatch(r'אות [א-ת]+',p['text']))):
            check(item is None, 'Consecutive traditional markers without shared reference')
            item = dict(p,item=True)
            continue
        else:
            if marker:
                key = int(marker[1])
            elif p['p'] == start+1:
                key = 'preamble'
        if item is not None:
            check(isinstance(key,int) and marker, f'Traditional marker without following shared reference: {item}')
            groups[key].append(item)
            item = None
        groups[key].append(p)
    check(item is None and [k for k in groups if isinstance(k,int)] == list(range(*REFS[unit])), f'{lang}/{unit} shared references')
    return groups, aid


def piece(row):
    m = MARK.match(row['text'])
    prefix = m[0] if m else ''
    a = len(prefix)
    check(all(offset >= a for offset in row['bookmarks'].values()) and all(x >= a for x,_,_ in row['links']), f'Linked prefix at {row["p"]}')
    return dict(p=row['p'],text=row['text'][a:],marker=prefix,
                anchors=sorted([off-a,'lh11-spot-'+name,off] for name,off in row['bookmarks'].items()),
                links=[[s-a,e-a,target] for s,e,target in row['links']],item=row.get('item',False))


def index_folio(slug, row, *, current_english=False):
    """Check the known Word folio preimage and emit the printed folio."""
    if row['p'] != 848:
        return row
    # English Minuchos 29b: Word saved PAGEREF cache 46, but verified live
    # PAGEREF P135G11T0267 and final PDF physical p. 133 give printed folio 45.
    saved_page = '45' if current_english else '46'
    cached = ('Minuchos 29b — [Divine response to Moshe about Rabbi Akiva] '
              '“be silent — thus it arose in thought.”\n\t[132]\xa0\xa0·\xa0\xa0page\xa0' + saved_page)
    check(slug == 'index-of-talmud-references' and row['text'] == cached
          and row['style'] == 'EnglishInteriorIndexEntry' and not row['bookmarks']
          and row['links'] == [[0,len(cached),'#lh11-spot-P135G11T0267']],
          'Unadmitted Minuchos 29b PAGEREF correction preimage')
    return dict(row,text=cached[:-2]+'45')


def compile_volume(sources, *, current_english=False):
    rows, media = {}, {}
    for lang,path in sources.items():
        rows[lang], assets = extract(path,lang,current_english=current_english)
        media.update(assets)
    routes, ancillary, front = {}, {}, {}
    for unit, (slug, route) in enumerate(zip(UNITS,ROUTES,strict=True)):
        url = f'{HOME}/2/{route}'
        en, aid = partition(rows['en'],'en',unit)
        he, _ = partition(rows['he'],'he',unit)
        check(list(en) == list(he), f'Mismatched source groups: {slug}: {list(en)} / {list(he)}')
        segments = []
        for key in en:
            ref = key if isinstance(key,int) else None
            idx = f'v11-ref-{ref}' if ref else f'v11-{slug}-{key}'
            anchor = 'lh11-'+('ref-'+str(ref) if ref else slug if key == 'heading' else slug+'-'+key)
            role = 'matched_source_paragraph' if ref else 'unit_heading' if key == 'heading' else 'source_preamble'
            parts, notes = {}, []
            for lang,group in (('he',he),('en',en)):
                parts[lang] = []
                for raw in group[key]:
                    p = piece(raw)
                    if raw['style'] == 'Note':
                        check(lang == 'en' and parts[lang], 'Orphan translator note')
                        p.update(id=f'lh11-note-{p["p"]}',kind='translator',afterParagraph=parts[lang][-1]['p'])
                        notes.append(p)
                    else:
                        parts[lang].append(p)
                check(bool(parts[lang]), f'Missing source body: {lang}/{slug}/{key}')
            h = '\n'.join(p['text'] for p in parts['he'])
            e = '\n'.join(p['text'] for p in parts['en'])
            target = f'{HOME}/2/{43 if key == "cross-reference-5" else 44}/' if str(key).startswith('cross-reference-') else None
            segments.append(dict(index=idx,canonicalAnchor=anchor,sourceReference=ref,sourceEdition=EDITION,
                                 sourceUnit=slug,sourceOwner=idx,sourceRole=role,parts=parts,he=POINTS.sub('',h),
                                 he_nikud=h,en=e,sourceQualifications=notes,relatedTeaching=target))
        projected = []
        for a in aid:
            if a['text'].strip() or a['images']:
                projected.append(dict(**piece(a),style=a['style'],images=a['images']))
        check(sum(len(r['images']) for r in projected) == 2, f'Diagram coverage {slug}')
        chapter = routes.setdefault(str(route),dict(url=url,title=segments[0]['en'],hebrewTitle=segments[0]['he_nikud'],segments=[],units=[]))
        chapter['segments'].extend(segments)
        chapter['units'].append(dict(unit=slug,title=segments[0]['en'].split('\n')[0],hebrewTitle=segments[0]['he_nikud'],
                                     anchor=segments[0]['canonicalAnchor'], aidAnchor=f'lh11-aid-{slug}',
                                     recordIndices=[s['index'] for s in segments], aid=projected,refs=list(range(*REFS[unit]))))
    for n,chapter in routes.items():
        path = ROOT/f'public/reader/likutay-halachos/part-2/halacha-{n}.json'
        raw = path.read_bytes(); old = json.loads(raw)
        strip = lambda s: s.strip().rstrip(':')
        check(old['part'] == 2 and str(old['torah']) == n and strip(old['hebrewTitle']) == strip(chapter['hebrewTitle']), f'Unauthenticated legacy route {n}')
        if n == '48':
            oldhe = {s['index']:s['he'] for s in old['segments']}
            check(oldhe[105] == 'קריאת שמע שעל המטה א' and oldhe[116].startswith('ליקוטי הלכות אורח חיים קריאת שמע שעל המטה ב'), 'Bedtime owners missing from 2/48')
            # Validate evidence by unit, so a correctly titled but unrelated
            # legacy route cannot be silently replaced.
        legacy = concordance(old,chapter['segments'])
        for u in chapter['units']:
            check(any(set(refs) & set(u['refs']) for refs in legacy.values()), f'No legacy Hebrew body witness: {n}/{u["unit"]}')
        chapter.update(legacySHA256=sha(raw), owner=old['id'], legacyReferences=legacy)
    for row in rows['en'][557:940]:
        if row['style'] == 'EnglishInteriorIndexHeading':
            slug = re.sub(r'[^a-z0-9]+','-',row['text'].lower()).strip('-')
            check(slug not in ancillary, f'Duplicate index slug {slug}')
            ancillary[slug] = dict(title=row['text'], rows=[])
        if row['text'].strip():
            folio = index_folio(slug,row,current_english=current_english)
            ancillary[slug]['rows'].append(dict(**piece(folio),style=row['style']))
    for lang in ('en','he'):
        front[lang] = [piece(r) for r in rows[lang][:START[lang][0]] if r['text'].strip() and not r['style'].startswith(('TOC','ContentsTitle')) and r['p'] != (79 if lang == 'en' else 58)]
    destinations, placed = {}, []
    def place(url, p):
        placed.append(p)
        for _,anchor,_ in p['anchors']:
            check(anchor not in destinations, f'Duplicate source occurrence {anchor}')
            destinations[anchor] = url+'/#'+anchor
    for c in routes.values():
        for row in c['segments']:
            for p in [*(p for group in row['parts'].values() for p in group),*row['sourceQualifications']]:
                place(c['url'],p)
        for unit in c['units']:
            for p in unit['aid']:
                place(c['url'],p)
    for slug,page in ancillary.items():
        for p in page['rows']:
            place(f'{HOME}/volume-11/{slug}',p)
    for items in front.values():
        for p in items:
            place(f'{HOME}/volume-11/front-matter',p)
    for p in placed:
        for link in p['links']:
            if link[2].startswith('#'):
                check(link[2][1:] in destinations, f'Unresolved index target {link[2]} from p{p["p"]}')
                link[2] = destinations[link[2][1:]]
    check(len(media) == 12, 'Unexpected media coverage')
    return dict(schema='lh11-reader-projection-v1', pins=PINS,routes=routes,ancillary=ancillary,front=front),media


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--write',action='store_true')
    mode.add_argument('--current-english',action='store_true',
                      help='verify the approved projection from the current Word pair; never write')
    args = parser.parse_args()
    sources = {key:args.source/f'LH 11 - {language}.docx' for key,language in [('en','English'),('he','Hebrew')]}
    data,media = compile_volume(sources,current_english=args.current_english)
    raw = (json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    outputs = {ROOT/'src/data/lh11-reader.json':raw, **{ROOT/'public'/u.lstrip('/'):b for u,b in media.items()}}
    for path, content in outputs.items():
        if args.write:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(content)
        check(path.read_bytes() == content, f'Replay differs: {path}')
    print(sha(raw),len(data['routes']),'routes',sum(len(c['units']) for c in data['routes'].values()),'units',
          sum(s['sourceReference'] is not None for c in data['routes'].values() for s in c['segments']),'shared intervals',
          sum(len(s['sourceQualifications']) for c in data['routes'].values() for s in c['segments']),'translator notes',len(media),'diagrams',len(data['ancillary']),'index headings')


if __name__ == '__main__':
    main()
