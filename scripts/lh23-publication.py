#!/usr/bin/env python3
"""Replay the selected, read-only Volume 2/3 DOCX masters into the complete Reader edition."""
import argparse
import hashlib
import io
import json
import posixpath
import re
import struct
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BOOK = '/reader/likutay-halachos'
PUBLIC = ROOT / 'public'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
MASTERS = {
    2: {'en': ('Likutay Halachos English volume 2 - orach chaim 1-2 - 6 Tamuz.docx', '21006c6066de2d89e6ef200ed761e92f975b736f79b5e6cabcf482c7982c442d'),
        'he': ('Likutay Halachos Hebrew volume 2 - Orach Chaim 1-2 - 6 Tamuz.docx', '7dc8bed825a0f904d617b24fe18a03003e94b87065022fcbbae802bba1391954')},
    3: {'en': ('Likutay Halachos English volume 3 - full index 259 pages - 16 Tamuz.docx', '5925dae9ef72f8929a277fb990d55d15d28ee23be307cb69c143c955d5fac4c0'),
        'he': ('Likutay Halachos Hebrew volume 3 Birchas Hashachar - 16 Tamuz.docx', 'cf6855a78a787e86c13e7bb1da64f0cf4942d434038aa1626b213b17b5fa864c')},
}
# Starts are zero-based physical w:p ordinals (including the cached TOC SDT).
# The English aid tail is separated from the body; it has no Hebrew counterpart.
# These cuts are checked against the actual headings and the entire numbered legacy route inventories.
UNITS = {
    2: [(134,134,146,18), (191,149,251,19), (298,235,305,20), (348,244,399,21),
        (485,311,813,22), (1153,727,1337,23), (1474,984,1537,24)],
    3: [(147,126,161,25), (203,136,None,26), (206,139,507,27), (559,419,None,None), (562,422,1271,28)],
}
# Back-matter boundaries follow the actual edition headings, not the index's first matching word.
BACK = {
    2: [(1600,'tanach','Index of Tanach References'), (1881,'oral-torah','Index of the Oral Torah'),
        (2074,'topics','Index of Topics'), (3014,'likutay-moharan','Index of Likutay Moharan Teachings'),
        (3071,'tikun-haklali','Tikun HaKlali'), (3600,'short-prayer','Short Prayer'),
        (3606,'holy-yearning','Holy Yearning Soul Factory'), (3622,'personal-attention','Rabbi Nachman’s Personal Attention')],
    3: [(1327,'tanach','Index of Tanach References'), (1594,'oral-torah','Index of the Oral Torah'),
        (1706,'topics','Index of Topics'), (2168,'likutay-moharan','Index of Likutay Moharan Teachings'),
        (2206,'tikun-haklali','Tikun HaKlali'), (2722,'short-prayer','Short Prayer'),
        (2729,'holy-yearning','Holy Yearning Soul Factory'), (2746,'personal-attention','Rabbi Nachman’s Personal Attention')],
}
HEADER_DRIVERS = {'KDPHeaderReference', 'LHHeaderRef', 'LHRunningHeaderRef'}
NUMBER = re.compile(r'^[\u200e\u200f]?\[(\d+)\]\s*')
VISIBLE = {W+'t', W+'tab', W+'br', W+'cr'}
NOTE_JOIN = {1:(18,104), 2:(18,108), 3:(18,110), 4:(18,114), 5:(19,220), 6:(19,224), 7:(19,258), 8:(20,300)}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def norm(s):
    return ' '.join(s.replace('\u200f', '').split())


def wval(node, path, default=None):
    child = node.find(path)
    return child.get(W+'val') if child is not None else default


def numbered_prefix(row):
    return NUMBER.match(row['text'])


def tag(node):
    return node.tag.split('}')[-1]


def contents(node):
    if node.tag == W+'t':
        return node.text or ''
    if node.tag == W+'tab':
        return '\t'
    if node.tag == W+'cr' or (node.tag == W+'br' and node.get(W+'type', 'textWrapping') == 'textWrapping'):
        return '\n'
    return ''


def url(volume, slug):
    return f'{BOOK}/publication/{volume}/{slug}/'


def read_docx(source, volume, lang, assets):
    filename, digest = MASTERS[volume][lang]
    raw = (source / filename).read_bytes()
    assert sha(raw) == digest, filename
    with ZipFile(io.BytesIO(raw)) as z:
        assert z.testzip() is None
        parse = lambda name: ET.fromstring(z.read(f'word/{name}.xml'))
        relationships = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('word/_rels/document.xml.rels'))}
        styles = {s.get(W+'styleId'): s for s in parse('styles').findall(W+'style')}
        numbering = parse('numbering') if 'word/numbering.xml' in z.namelist() else ET.Element('empty')
        nums = {n.get(W+'numId'): n for n in numbering.findall(W+'num')}
        abstracts = {n.get(W+'abstractNumId'): n for n in numbering.findall(W+'abstractNum')}
        counters = Counter()

        def marker(p, style):
            num = p.find(f'{W}pPr/{W}numPr')
            if num is None and style in styles:
                num = styles[style].find(f'{W}pPr/{W}numPr')
            if num is None:
                return None
            key = wval(num, W+'numId')
            if key in (None, '0'):
                return None
            assert wval(num, W+'ilvl', '0') == '0'
            spec = nums[key]
            abstract = abstracts[wval(spec, W+'abstractNumId')]
            level = abstract.find(f"{W}lvl[@{W}ilvl='0']")
            override = spec.find(f"{W}lvlOverride[@{W}ilvl='0']")
            start = int(wval(level, W+'start', '1'))
            if override is not None:
                start = int(wval(override, W+'startOverride', str(start)))
                assert override.find(W+'lvl') is None
            fmt = wval(level, W+'numFmt')
            assert fmt in {'bullet', 'decimal'}
            count = start + counters[key]
            counters[key] += 1
            return '•' if fmt == 'bullet' else wval(level, W+'lvlText').replace('%1', str(count))

        def line(p, i):
            text, marks, figures = [], [], []
            def visit(n):
                offset = sum(map(len, text))
                if n.tag == W+'pPr':
                    return
                if n.tag in VISIBLE:
                    text.append(contents(n))
                    return
                if n.tag == W+'footnoteReference':
                    marks.append({'start': offset, 'end': offset, 'note': int(n.get(W+'id'))})
                    return
                if n.tag == W+'drawing':
                    for image in (a for a in n.iter() if tag(a) == 'blip'):
                        rid = image.get(R+'embed')
                        member = posixpath.normpath(posixpath.join('word', relationships[rid]))
                        assert re.fullmatch(r'word/media/image\d+\.png', member)
                        img = z.read(member)
                        assert img[:16] == b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR'
                        width, height = struct.unpack('>II', img[16:24])
                        asset_url = f'{BOOK}/publication/v{volume}/{posixpath.basename(member)}'
                        if asset_url in assets:
                            assert assets[asset_url] == img
                        assets[asset_url] = img
                        figures.append({'src': asset_url, 'width': width, 'height': height, 'source': member, 'relationship': rid, 'sha256': sha(img)})
                    return
                for child in n:
                    visit(child)
                if n.tag == W+'hyperlink':
                    target = relationships.get(n.get(R+'id'), '')
                    if target.startswith('mailto:'):
                        marks.append({'start': offset, 'end': sum(map(len, text)), 'href': target})
                    elif n.get(W+'anchor') and not target:
                        marks.append({'start': offset, 'end': sum(map(len, text)), 'bookmark': n.get(W+'anchor')})
            visit(p)
            style = wval(p, f'{W}pPr/{W}pStyle', '')
            row = {'p': i, 'text': ''.join(text)}
            if style:
                row['style'] = style
            label = marker(p, style)
            if label:
                row['marker'] = label
            if marks:
                row['marks'] = marks
            if figures:
                row['figures'] = figures
            # Independent direct run-text census; layout-only page breaks aren't text.
            assert row['text'] == ''.join(contents(n) for n in p.iter() if n.tag != W+'tab' or n in list(p.iterfind(f'.//{W}r/{W}tab')))
            return row

        body = parse('document').find(W+'body')
        assert all(child.tag in {W+'p',W+'sdt',W+'sectPr'} for child in body)
        assert not ({'ins','del','pict','txbxContent','tbl','altChunk','object','oMath','sym','softHyphen','noBreakHyphen','endnoteReference'} & {tag(n) for n in body.iter()})
        ps = list(body.iter(W+'p'))
        rows = [line(p, i) for i,p in enumerate(ps)]
        bookmarks = {n.get(W+'name'): i for i,p in enumerate(ps) for n in p.iter(W+'bookmarkStart')}
        notes = {}
        if 'word/footnotes.xml' in z.namelist():
            for n in parse('footnotes'):
                if n.get(W+'type') in ('separator', 'continuationSeparator'):
                    continue
                number = int(n.get(W+'id'))
                assert number > 0 and number not in notes
                notes[number] = [line(p,i) for i,p in enumerate(n.iter(W+'p'))]
        declared_media = {m for m in z.namelist() if m.startswith('word/media/')}
        assert declared_media == {f['source'] for row in rows for f in row.get('figures', [])}
        return rows, notes, bookmarks


def visible(rows):
    return [r for r in rows if r.get('style') not in HEADER_DRIVERS and (r['text'].strip() or r.get('figures') or r.get('marks'))]


def paired(en, he):
    """Keep each language's unnumbered occurrences separate without asserting a translation join."""
    def split(rows):
        runs = [[]]
        for row in rows:
            ref = numbered_prefix(row)
            if ref:
                runs.extend([(int(ref[1]), row), []])
            else:
                runs[-1].append(row)
        return runs
    aa, bb = split(en), split(he)
    assert len(aa) == len(bb)
    out = []
    for en_row, he_row in zip(aa, bb):
        if isinstance(en_row, tuple):
            assert isinstance(he_row, tuple) and en_row[0] == he_row[0]
            out.append({'ref': en_row[0], 'en': [en_row[1]], 'he': [he_row[1]]})
        elif en_row or he_row:
            assert isinstance(he_row,list)
            out.append({'en': en_row, 'he': he_row})
    for lang, original in [('en',en), ('he',he)]:
        assert [row for group in out for row in group[lang]] == original
    return out


def edition(source, vol, assets, links):
    en, notes, en_marks = read_docx(source, vol, 'en', assets)
    he, he_notes, he_marks = read_docx(source, vol, 'he', assets)
    assert not he_notes
    assert set(notes) == (set(NOTE_JOIN) if vol == 2 else set())
    sections, refs, consumed_notes = [], {}, set()
    address = {'en': {}, 'he': {}}
    assert len(en) == {2:3634,3:2763}[vol] and len(he) == {2:1073,3:1070}[vol]

    def append(slug, title, kind, e, h=(), *, route=None, reference=None):
        e, h = visible(e), visible(h)
        groups = paired(e,h)
        section = {'slug':slug,'title':title,'kind':kind,'groups':groups}
        if route:
            section['reader'] = f'{BOOK}/1/{route}'
        if reference:
            section['reference'] = reference
        for group in groups:
            if 'ref' in group:
                ref = group['ref']
                assert ref not in refs
                refs[ref] = url(vol,slug)+f'#p-{ref}'
            for lang in ('en','he'):
                for row in group[lang]:
                    i = row['p']
                    assert i not in address[lang]
                    address[lang][i] = url(vol,slug)+f'#{lang}-{i}'
        sections.append(section)
        return section

    units = UNITS[vol]
    print_only = set(range(BACK[vol][0][0],BACK[vol][4][0]))
    print_only.update(r['p'] for r in en[:units[0][0]] if r.get('style','').startswith('TOC')
                      and re.match(r'^(?:Indices|Index of )',r['text']))
    append('contents', 'Front matter and contents', 'front', [r for r in en[:units[0][0]] if r['p'] not in print_only], he[:units[0][1]])
    for unit, (e,h,aid,route) in enumerate(units,1):
        nxt_e,nxt_h = units[unit][:2] if unit < len(units) else (BACK[vol][0][0],len(he))
        title = f"{'Laws of Tefillin' if vol == 2 else 'Laws of the Morning Blessings'} — Halacha {unit}"
        assert norm(en[e]['text']).replace(' ','').endswith(f'Halacha{unit}') and he[h].get('style') == ('Heading2' if vol == 2 else 'Heading1')
        slug = f'halacha-{unit}'
        reference = None
        if vol == 3 and unit in {2,4}:
            reference = f'{BOOK}/1/2' if unit == 2 else url(2,'halacha-6')
        sec = append(slug,title,'teaching',en[e:aid or nxt_e],he[h:nxt_h],route=route,reference=reference)
        if route:
            links[str(route)] = {'url':url(vol,slug),'volume':vol}
        if aid:
            extended = [r['p'] for r in en[aid:nxt_e] if r.get('style') in {'Heading1','KDPSummaryHeading'} and r['text'].startswith('Expanded Study Aid')]
            assert len(extended) == 1 and 'Summary' in en[aid]['text']
            for role, start, end in [('summary',aid,extended[0]), ('study-aid',extended[0],nxt_e)]:
                append(f'{slug}-{role}',norm(en[start]['text']),role,en[start:end]);
                links[str(route)][role] = url(vol,f'{slug}-{role}')
        native = []
        for group in sec['groups']:
            if 'ref' not in group:
                continue
            ref = group['ref']
            erow,hrow = group['en'][0],group['he'][0]
            native.append({'index':ref,'en':norm(erow['text'][numbered_prefix(erow).end():]),'he_nikud':norm(hrow['text'][numbered_prefix(hrow).end():])})
            for mark in erow.get('marks', []):
                if 'note' not in mark:
                    continue
                note = mark['note']
                assert NOTE_JOIN[note] == (route,ref) and note not in consumed_notes
                consumed_notes.add(note)
                paragraphs = [n['text'] for n in notes[note]]
                assert len(paragraphs) == 1 and paragraphs[0].strip()
                links[str(route)].setdefault('notes', {})[str(ref)] = {'number':note,'paragraphs':paragraphs,'url':url(vol,slug)+f'#fn-{note}'}
        if route == 26:
            native = [{'index':200,'en':norm(en[205]['text']),'he_nikud':norm(he[137]['text'])}]
        if route:
            legacy = json.loads((PUBLIC / f'reader/likutay-halachos/part-1/halacha-{route}.json').read_bytes())
            assert [s['index'] for s in legacy['segments']] == [s['index'] for s in native], (vol,route)
            for old,new in zip(legacy['segments'], native):
                assert all(norm(old[k]) == new[k] for k in ('en','he_nikud')), (vol,route,old['index'])

    for j,(start,slug,title) in enumerate(BACK[vol]):
        end = BACK[vol][j+1][0] if j+1 < len(BACK[vol]) else len(en)
        assert norm(en[start]['text']) == ('Indices' if vol == 2 and j == 0 else title)
        if j >= 4:
            append(slug,title,'appendix',en[start:end])
    assert len(refs) == {2:453,3:637}[vol] and consumed_notes == set(notes)
    for lang, all_rows, bookmarks in [('en',en,en_marks),('he',he,he_marks)]:
        assert list(address[lang]) == [r['p'] for r in visible(all_rows) if lang != 'en' or r['p'] not in print_only], (vol,lang)
        for row in visible(all_rows):
            if row['p'] not in address[lang]:
                continue
            for fig in row.get('figures', []):
                caption = all_rows[row['p']-1]
                assert caption['text'].startswith('Diagram ')
                fig['caption'] = caption['text']
            marks = row.get('marks',[])
            for m in marks[:]:
                if 'bookmark' in m:
                    p = bookmarks.get(m.pop('bookmark'))
                    if p in address[lang]:
                        m['href'] = address[lang][p]
                    else:
                        marks.remove(m)
            if marks:
                marks.sort(key=lambda m:(m['start'],m['end']))
                assert all(a['end'] <= b['start'] for a,b in zip(marks, marks[1:]))
                row['marks'] = marks
            else:
                row.pop('marks',None)
    print(f'Volume {vol}: {len(refs)} exact numbered pairs vs both masters and numeric Reader; '
          f'{len(address["en"])} English and {len(address["he"])} Hebrew visible source blocks; '
          f'{len(notes)} notes; {sum(len(row.get("figures", [])) for row in en)} diagrams; '
          f'{len(sections)} sections')
    return {'volume':vol,'title':'Laws of Tefillin' if vol == 2 else 'Laws of the Morning Blessings',
            'sections':sections,'notes':notes}


def verify_note_receipt(receipt, projection):
    expected = receipt['packageInventories']['2']['english']['footnotes']
    calls = [(str(mark['note']), group['ref'], row['p'])
             for section in projection['sections'] for group in section['groups']
             for row in group['en'] for mark in row.get('marks', []) if 'note' in mark]
    assert calls == [(note['noteId'], note['label'], note['sourceP']) for note in expected]
    for note in expected:
        paragraphs = projection['notes'][int(note['noteId'])]
        assert len(paragraphs) == note['paragraphCount']
        assert sha('\n'.join(p['text'] for p in paragraphs).encode()) == note['sourceNoteTextSha256']
    print(f'Volume 2: {len(calls)} native note IDs, source paragraph bindings and text hashes match the alignment receipt')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('masters', type=Path, help='directory containing the four selected DOCX files')
    parser.add_argument('--write', action='store_true', help='regenerate instead of verifying existing output')
    args = parser.parse_args()
    assets, links, output = {}, {}, {}
    for vol in (2,3):
        output[ROOT / f'src/data/lh23-v{vol}.json'] = edition(args.masters,vol,assets,links)
    receipt = json.loads((args.masters / 'READER-V01-V03-ALIGNMENT-RECEIPT.json').read_bytes())
    verify_note_receipt(receipt, output[ROOT / 'src/data/lh23-v2.json'])
    output[ROOT / 'src/data/lh23-links.json'] = links
    output = {file:(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n').encode() for file,data in output.items()}
    output.update({PUBLIC / name.lstrip('/'): data for name,data in assets.items()})
    assert len(assets) == 20
    for path, raw in output.items():
        if args.write:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(raw)
        else:
            assert path.read_bytes() == raw, path
    for filename,digest in (pair for langs in MASTERS.values() for pair in langs.values()):
        assert sha((args.masters / filename).read_bytes()) == digest


if __name__ == '__main__':
    main()
