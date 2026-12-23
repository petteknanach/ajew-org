#!/usr/bin/env python3
"""Replay the finished LH 6/7 Word source pairs into the bounded Reader routes."""
import argparse
from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import unicodedata
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASE = 'd91b6df79c10afe13dddd10987bd1aa3b7bebff1'
READER = 'public/reader/likutay-halachos/part-2'
MASTER = {
    6: ('Books - Revision Work/LH 06-07 - Whole topics',
        ('English', '84e29309e3832db0186f1879f824e58ccfb7fd8dacf36721f074f8af76e47225'),
        ('Hebrew', '188492706841a85a39999809e3c594262073aeaced5321347655002242308544')),
    7: ('Books - Revision Work/LH 07 - KDP',
        ('Editable masters', '22544317b5bfd915dcb5e51f05c9bec0f8035e58e9c06d29b02b79f0e7a79ede'),
        ('Editable masters', '601926ef0e99fb3d15bf8377c05dd4a247124bbd2d3eabb7152bfabeb87c34bc')),
}
# Zero-based direct body paragraphs. Hebrew lead-ins belong to their named owner,
# except the printed repetition at V7 399–401: both faces keep [239]–[240] in Grace 1.
CUT = {
    6: (1, [109,141,188,283,344,382,425,484,1036],
        [118,156,259,323,357,404,462,1011],
        [64,73,83,137,171,183,200,227,630],
        [64,73,83,137,171,183,200,229], 294),
    7: (9, [115,146,184,246,386,630,688,736,847,1050,1139],
        [123,157,220,353,595,655,705,821,1021,1114],
        [77,88,103,129,213,382,403,416,477,603,652],
        [77,89,103,132,213,382,403,416,477,603], 315),
}
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
MARK = re.compile(r'^[\s\u200e\u200f]*\[(\d+)\][\s\u200e\u200f]+')
ITEM = re.compile(r'^(?:אות\s+[א-ת״׳\"\']+|\d+)[.:]?\s*$')
HIDDEN = {'EnglishInteriorRunningScope', 'EnglishInteriorDraftSingleScope'}


def text(p):
    return ''.join((n.text or '') if n.tag == W+'t' else '\t' if n.tag == W+'tab'
                   else '\n' if n.tag == W+'cr' or n.tag == W+'br' and n.get(W+'type') in (None, 'textWrapping')
                   else '\u2011' if n.tag == W+'noBreakHyphen' else '\u00ad' if n.tag == W+'softHyphen'
                   else '' for n in p.iter())


def digest(x):
    return sha256(x).hexdigest()


class Master:
    def __init__(self, path, expected):
        payload = path.read_bytes()
        assert digest(payload) == expected, str(path)
        self.zip = ZipFile(BytesIO(payload))
        body = ET.fromstring(self.zip.read('word/document.xml')).find(W+'body')
        assert body is not None and not body.findall(W+'tbl'), path
        self.paragraphs = body.findall(W+'p')
        self.styles = ET.fromstring(self.zip.read('word/styles.xml'))
        self.rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(self.zip.read('word/_rels/document.xml.rels'))}
        self.notes = {n.get(W+'id'): [text(p) for p in n.findall(W+'p')]
                      for n in ET.fromstring(self.zip.read('word/footnotes.xml')) if n.get(W+'type') is None}

    def record(self, i):
        p = self.paragraphs[i]
        style = p.find(f'{W}pPr/{W}pStyle')
        style = style.get(W+'val') if style is not None else ''
        t = text(p)
        m = MARK.match(t)
        # Exclude hidden English running heads, proved by style inheritance below.
        if style in HIDDEN:
            styles = {s.get(W+'styleId'): s for s in self.styles}
            node = styles[style]
            while node.find(f'{W}rPr/{W}vanish') is None:
                base = node.find(W+'basedOn')
                assert base is not None
                node = styles[base.get(W+'val')]
            assert not m and not list(p.iter(W+'footnoteReference'))
            return None
        if not t.strip() and not list(p.iter(W+'drawing')):
            return None
        return dict(p=i, style=style, text=t, number=int(m[1]) if m else None,
                    markerLiteral=m[0] if m else None, body=t[m.end():] if m else t)

    def records(self, start, end):
        return [rec for i in range(start, end) if (rec := self.record(i)) is not None]

    def calls(self, i):
        p = self.paragraphs[i]
        for node in p.iter(W+'footnoteReference'):
            # A literal offset in the physical source paragraph, including any [n] prefix.
            before = ET.Element('slice')
            for x in p.iter():
                if x is node:
                    break
                if x.tag in {W+'t',W+'tab',W+'cr',W+'br',W+'noBreakHyphen',W+'softHyphen'}:
                    before.append(x)
            yield node.get(W+'id'), len(text(before))


def split(records):
    groups = defaultdict(list)
    number = None
    for row in records:
        if row['number'] is not None:
            number = row['number']
            assert number not in groups
        groups[number].append(row)
    return groups


def role(row):
    t = row['body'].strip()
    if ITEM.fullmatch(t):
        return 'item_marker'
    if row['style'] in {'Heading1','Heading2','HE6Topical','HE7Topical',
                       'EnglishInteriorIndexHeading','V06SourceSubsection'} or t == 'Appended Original Outline (Washing Hands and Breaking Bread)':
        return 'embedded_subheading'
    return 'source_continuation'


def build_unit(v, route, en, he, ec, hc, he_title, emit):
    stem = f'lh{v}-r{route}'
    unit = f'LH{v}-R{route:02}'
    ed = f'lh-volume-{v}-finished-bilingual'
    english = en.records(ec[0],ec[1]); hebrew = he.records(*hc)
    en_head = english.pop(0); assert en_head['style'] == 'Heading1'
    he_head = next(r for r in hebrew if r['p'] == he_title)
    assert he_head['style'] == f'HE{v}Halacha'
    # Keep any visible Hebrew lead-in before the main heading within the heading
    # record. Metadata retains the original ordered paragraphs and their styles.
    he_heads = hebrew[:hebrew.index(he_head)+1]
    hebrew = hebrew[len(he_heads):]
    notes = defaultdict(list)
    en_body = []
    for row in english:
        p = row['p']
        if row['style'] == 'Note':
            previous = en_body[-1] if en_body else en_head
            notes[previous['p']].append(dict(id=f'{stem}-note-p{p}', text=row['text'], lang='en',
                source={'kind':'inline','paragraph':p,'afterParagraph':previous['p']}))
            continue
        for nid, offset in en.calls(p):
            notes[p].append(dict(id=f'{stem}-footnote-{nid}', text='\n'.join(en.notes[nid]), lang='en',
                source={'kind':'footnote','wordId':nid,'paragraph':p,'callOffset':offset}))
        en_body.append(row)
    eg, hg = split(en_body), split(hebrew)
    refs = [n for n in eg if n is not None]
    assert refs and refs == [n for n in hg if n is not None], (v,route,list(eg),list(hg))
    records = []

    def add(en_rows, he_rows, kind, ref=None):
        if not en_rows and not he_rows:
            return
        i = 6_000_000 + v * 100_000 + route * 3000 + len(records)
        e = '\n\n'.join(r['body'] for r in en_rows)
        h = '\n\n'.join(r['body'] for r in he_rows)
        anchor = f'lh{v}-ref-{ref}' if ref is not None else f'{stem}-row-{len(records)+1}'
        records.append(dict(index=i, sourceEdition=ed, sourceUnit=unit, sourceOwner=anchor,
            sourceRole=kind, sourceReference=ref, canonicalAnchor=anchor, he_nikud=h,
            he=''.join(c for c in h if not (0x0591 <= ord(c) <= 0x05c7 and unicodedata.category(c) == 'Mn')),
            en=e, sourceCoordinates={'en':en_rows, 'he':he_rows},
            translatorNotes=[n for r in en_rows for n in notes[r['p']]], sourceQualifications=[]))

    def unpaired(lane, rows):
        pending = []
        for row in rows:
            r = role(row)
            if r == 'source_continuation':
                pending.append(row)
                continue
            if pending:
                add(pending if lane == 'en' else [], pending if lane == 'he' else [], 'source_continuation')
                pending = []
            add([row] if lane == 'en' else [], [row] if lane == 'he' else [], r)
        if pending:
            add(pending if lane == 'en' else [], pending if lane == 'he' else [], 'source_continuation')

    def prefix(rows):
        # First direct paragraph has the shared reference. The following prose
        # belongs to this reference interval up to any explicit new heading/item.
        return next((j for j, row in enumerate(rows[1:],1) if role(row) != 'source_continuation'), len(rows))

    add([en_head],he_heads,'unit_heading')
    unpaired('he',hg.get(None, [])); unpaired('en',eg.get(None, []))
    for ref in refs:
        e,h = eg[ref],hg[ref]
        ep,hp = prefix(e),prefix(h)
        add(e[:ep],h[:hp],'numbered_source_passage',ref)
        unpaired('he',h[hp:]); unpaired('en',e[ep:])
    assert [r for row in records for r in row['sourceCoordinates']['en']] == [en_head,*en_body]
    assert [r for row in records for r in row['sourceCoordinates']['he']] == [*he_heads,*hebrew]
    assert sorted(n['id'] for row in records for n in row['translatorNotes']) == sorted(n['id'] for ns in notes.values() for n in ns)
    aids, diagrams = [], []
    for row in en.records(ec[1],ec[2]):
        p = en.paragraphs[row['p']]
        drawings = list(p.iter(W+'drawing'))
        if row['text'].strip():
            assert row['style'] in {'AidHeading','AidBody'}, (v, route, row)
            aids.append(row)
        for drawing in drawings:
            embed = [x.get(R+'embed') for x in drawing.iter() if x.get(R+'embed')]
            descr = [x.get('descr') for x in drawing.iter() if x.tag.endswith('}docPr')]
            assert len(embed) == len(descr) == 1 and descr[0], (v,route,row)
            asset = en.rels[embed[0]]
            assert PurePosixPath(asset).parent == PurePosixPath('media') and asset.endswith('.png')
            image = en.zip.read('word/'+asset)
            assert image.startswith(b'\x89PNG\r\n\x1a\n')
            anchor = f'{stem}-diagram-{len(diagrams)+1}'
            url = f'/images/lh-study/volume-{v}/{anchor}.png'
            emit('public'+url,image)
            diagrams.append(dict(id=anchor,title=descr[0],url=url,attribution='Translator’s study aid; not part of the original teaching.',
                                 p=row['p'], imageSHA256=digest(image), wordRelationship=embed[0]))
    assert len(diagrams) == 2 and aids and all(row['number'] is None for row in aids)
    title = en_head['text'].splitlines()[0].strip()
    name = he_head['text'].strip().rstrip(':')
    publication = dict(schema='lh-authenticated-publication-v1', edition=ed, volume=v,
        enSHA256=MASTER[v][1][1], heSHA256=MASTER[v][2][1],
        pairAuthority='Selected finished editable masters; exact bilingual bracket-number endpoints and ordered source paragraphs.',
        alignmentQualification='Shared bracket markers bind the numbered source intervals, not every unnumbered paragraph or traditional item. Visible one-language structure is retained without an invented counterpart.',
        units=[dict(unit=unit,title=title,hebrewTitle=name,recordIndices=[r['index'] for r in records],
                    editorialAids=aids,diagrams=diagrams,aidAnchor=stem+'-study-aids',
                    editorialAttribution='Translator’s summary and study aids; not part of the original teaching.')])
    return dict(title=title,hebrewTitle=name,sourcePublication=publication,segments=records)


def encoded(x):
    return (json.dumps(x,ensure_ascii=False,indent=2)+'\n').encode('utf8')


def baseline(p):
    return json.loads(subprocess.check_output(['git','show',f'{BASE}:{p}'],cwd=ROOT))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--pc-user',type=Path,default=Path('/mnt/c/Users/Pettek'))
    ap.add_argument('--write',action='store_true',help='write the bounded outputs; default is byte-for-byte replay check')
    args = ap.parse_args()
    outputs = {}

    def emit(p, payload):
        assert p not in outputs
        outputs[p] = payload

    current = {}
    for v,(first,es,aid,hs,ht,last) in CUT.items():
        prefix, (en_dir, eh), (he_dir, hh) = MASTER[v]
        en = Master(args.pc_user/prefix/en_dir/f'LH {v:02} - English.docx',eh)
        he = Master(args.pc_user/prefix/he_dir/f'LH {v:02} - Hebrew.docx',hh)
        seen,note_ids = [],[]
        for j,route in enumerate(range(first,first+len(aid))):
            chap = build_unit(v,route,en,he,(es[j],aid[j],es[j+1]),(hs[j],hs[j+1]),ht[j],emit)
            seen.extend(r['sourceReference'] for r in chap['segments'] if r['sourceReference'] is not None)
            note_ids.extend(n['id'] for r in chap['segments'] for n in r['translatorNotes'])
            assert route not in current
            current[route] = chap
        assert seen == list(range(100,last+1))
        assert len(note_ids) == len(set(note_ids)) == {6:40,7:27}[v]
        print(f'V{v}: {len(seen)} paired bracket references, {len(note_ids)} notes, {len(aid)*2} diagrams')
    assert list(current) == list(range(1,19))
    index_path = READER+'/index.json'
    index = json.loads((ROOT/index_path).read_bytes())
    for route,chap in current.items():
        path = f'{READER}/halacha-{route}.json'
        original = baseline(path)
        legacy = [dict(index=row['index'],noteKey=f"{original['id']}:{row['index']}",originalContext=row,
                       sourceReferences=[],sourceReferenceTargets=[],
                       contextQualification='Earlier Reader text and personal-note key; not a source-alignment claim.')
                  for row in original['segments']]
        data = dict(original,**chap,readerTransportVersion=2,legacyAnnotationContext=legacy,
                    totalParagraphs=len(chap['segments']),hasEnglish=True,hasNikud=True)
        data.pop('aligned_segments',None)
        emit(path,encoded(data))
        entry = next(e for e in index['torahs'] if e['number'] == route)
        entry.update(title=data['title'],hebrewTitle=data['hebrewTitle'],paragraphs=data['totalParagraphs'],hasEnglish=True)
    emit(index_path,encoded(index))
    for name,payload in outputs.items():
        dest = ROOT/name
        if args.write:
            dest.parent.mkdir(parents=True,exist_ok=True)
            dest.write_bytes(payload)
        elif not dest.is_file() or dest.read_bytes() != payload:
            ap.error(f'source replay mismatch: {name}')
    print(f'{len(outputs)} outputs; 18 current routes')


if __name__ == '__main__':
    main()
