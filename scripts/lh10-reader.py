#!/usr/bin/env python3
"""Replay the Volume 10 Reader import from the selected, read-only OOXML pair."""
import argparse
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import posixpath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
HOME = '/reader/likutay-halachos'
EDITION = 'lh-volume-10-published-bilingual'
PINS = dict(en='53462fba674d465e8e399cff05c357d09b58d4055593ec9045bd72a75846cb29',
            he='fef93beb70aea0524572580aa3f61405d4c4e1d85144df4c58ee4773cda2fe74')
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
MARK = re.compile(r'^\u200e?\[(\d+)\]\u200e?\t')
POINTS = re.compile(r'[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]')
START = {'en': (103,142,202,247,334,422,515,921), 'he': (69,77,105,119,153,197,264,564)}
LEAD = {'en': (107,144,203,248,336,424,518), 'he': (72,79,106,120,155,199,267)}
REF = (100,102,111,116,134,150,174,304)
SEAMS = {('en',814): (276,'evening-prayer'), ('he',500): (276,'evening-prayer'),
         ('en',563): (191,'purim-outline'), ('he',308): (191,'purim-outline'),
         ('en',874): (291,'first-outline'), ('he',538): (291,'first-outline'),
         ('en',887): (299,'second-outline'), ('he',552): (299,'second-outline')}
CITATIONS = {1880: (167,473,'P135G10T0837','Shabbos 17a (on the making of the calf)',
                    'The folio concerns the making of the calf; it does not give the quoted wording about the breaking of the Loochoas.'),
             2268: (287,859,'P135G10T0754','Zohar; see Nachmanides on Biraishis 2:7 and Degel Machaneh Efreye’im, Biraishis',
                    'The teaching cites the Zohar for the saying; no Zohar folio is identified.')}

def check(ok, msg):
    if not ok:
        raise ValueError(msg)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def projection(par):
    out, marks, links, images, size = [], {}, [], [], 0
    def visit(node):
        nonlocal size
        tag = node.tag
        if tag in {W+'pPr', W+'rPr'}:
            return
        if tag in {W+'ins',W+'del',W+'endnoteReference',W+'footnoteReference',W+'txbxContent',W+'pict',W+'sym'}:
            raise ValueError(f'Unexpected content node {tag}')
        token = (node.text or '') if tag == W+'t' else '\t' if tag == W+'tab' else (
            '\n' if tag == W+'cr' or tag == W+'br' and node.get(W+'type') in (None,'textWrapping') else '')
        if token:
            out.append(token)
            size += len(token)
        if tag == W+'bookmarkStart':
            marks[node.get(W+'name')] = size
        if tag == W+'drawing':
            props = [n for n in node.iter() if n.tag.endswith('}docPr')]
            embeds = [n.get(R+'embed') for n in node.iter() if n.tag.endswith('}blip')]
            check(len(props) == len(embeds) == 1 and embeds[0], 'Unexpected image shape')
            images.append((embeds[0], props[0].get('descr')))
            return
        start = size
        for child in node:
            visit(child)
        if tag == W+'hyperlink':
            links.append((start,size,node.get(W+'anchor'),node.get(R+'id')))
    visit(par)
    return ''.join(out), marks, links, images


def extract(path, pin):
    check(sha(path.read_bytes()) == pin, f'Source pin mismatch: {path}')
    with ZipFile(path) as package:
        rels = {r.get('Id'):r.attrib for r in ET.fromstring(package.read('word/_rels/document.xml.rels'))}
        body = ET.fromstring(package.read('word/document.xml')).find(W+'body')
        check(all(x.tag in {W+'p',W+'sectPr'} for x in body), 'Non-paragraph body content')
        for key in ('footnotes','endnotes'):
            check(all(x.get(W+'type') in {'separator','continuationSeparator'} for x in ET.fromstring(package.read(f'word/{key}.xml'))), key)
        rows, media = [], {}
        for i, par in enumerate(body.findall(W+'p')):
            text, bookmarks, links, images = projection(par)
            style = par.find(f'{W}pPr/{W}pStyle')
            row = dict(p=i,text=text,style=style.get(W+'val') if style is not None else '',
                       bookmarks=bookmarks,links=links,images=[])
            for rel, title in images:
                record = rels[rel]
                check(record['Type'].endswith('/image') and not record.get('TargetMode'), 'Nonembedded image')
                key = posixpath.normpath(posixpath.join('word',record['Target']))
                check(key.startswith('word/media/'), key)
                raw = package.read(key)
                ext = Path(key).suffix
                file = f'/images/lh-study/volume-10/figure-{i}{ext}'
                media[file] = raw
                row['images'].append(dict(url=file,title=title or 'Closing illustration',sha256=sha(raw)))
            for _,_,anchor,rel in links:
                check(bool(anchor) != bool(rel), 'Unknown hyperlink type')
                if rel:
                    check(rels[rel].get('Target') == 'mailto:naanaach@gmail.com', 'Unverified external link')
            rows.append(row)
        return rows, media


def partition(language, rows, unit):
    i = unit - 1
    a,z = START[language][i:i+2]
    groups = defaultdict(list)
    key = 'heading'
    aid, running, refs = [], [], []
    for row in rows[a:z]:
        p,t,s = row['p'],row['text'],row['style']
        if s == 'EnglishInteriorRunningScope':
            running.append(p)
            continue
        if not t and not row['images']:
            continue
        if language == 'en' and (aid or t.startswith('Translator’s study aid: Summary')):
            aid.append(row)
            continue
        if p == a:
            check(s == ('Heading1' if language == 'en' else 'HE10Halacha'), 'Missing chapter heading')
        elif p < LEAD[language][i]:
            key = 'preamble'
        if (language,p) in SEAMS:
            expected,key = SEAMS[language,p]
            check(refs and refs[-1] == expected-1, f'Invalid section seam {key}')
        marker = MARK.match(t)
        if marker:
            key = int(marker[1]); refs.append(key)
        # A standalone item heading at the end of an interval precedes the
        # next numbered passage, except where genuine unnumbered text follows it.
        groups[key].append(row)
    check(refs == list(range(*REF[i:i+2])), f'{language} {unit} marker order')
    if language == 'en':
        check(len([r for r in aid if r['images']]) == 2, f'{unit} diagrams')
    return groups,aid,running


def pieces(row, prefix, targets):
    text = row['text'][len(prefix):]
    anchors = [(max(0, offset-len(prefix)), 'lh10-spot-'+name, offset) for name,offset in row['bookmarks'].items() if name in targets]
    check(all(0 <= offset <= len(text) for offset,_,_ in anchors), 'Invalid bookmark position')
    links = [[a-len(prefix),b-len(prefix),'lh10-spot-'+target] for a,b,target,_ in row['links'] if target]
    check(all(0 <= a < b <= len(text) for a,b,_ in links), f'Invalid link span at {row["p"]}')
    return dict(p=row['p'], text=text, marker=prefix, anchors=sorted(anchors), links=links,
                item=bool(re.fullmatch(r'\d+|אות [א-ת"׳״\']+',text.strip()) and row['style'] in ('Heading2','Body')))


def concordance(old, segments):
    # Positional-free exact Hebrew window overlap. A contextual hint only;
    # repeated or heavily divergent passages may have no unique destination.
    def words(text):
        return re.findall(r'[א-ת]+', POINTS.sub('',text))
    def windows(text):
        w = words(text)
        return set(zip(*(w[i:] for i in range(7))))
    bank = defaultdict(set)
    for row in segments:
        if row['sourceReference'] is not None:
            for gram in windows(row['he_nikud']):
                bank[gram].add(row['sourceReference'])
    result = {}
    for seg in old['segments']:
        hits = Counter(ref for gram in windows(seg['he']) for ref in bank[gram] if len(bank[gram]) == 1)
        result[str(seg['index'])] = sorted(ref for ref,count in hits.items() if count >= 2)
    return result


def render_data(sources, author):
    rows, media = {}, {}
    for lang in ('en','he'):
        rows[lang], assets = extract(sources[lang],PINS[lang]); media.update(assets)
    check(len(rows['en']) == 3226 and len(rows['he']) == 564, 'Unexpected OOXML extent')
    check(author.get('english') == PINS['en'] and author.get('hebrew') == PINS['he'] and author.get('author_questions_open') == [], 'Author selection mismatch')
    targets = {a for row in rows['en'][START['en'][0]:] for _,_,a,_ in row['links'] if a}
    destinations, routes, citations, running = {}, {}, {}, []
    for index,(ref,p,bookmark,caption,limit) in CITATIONS.items():
        entry = rows['en'][index]; src = rows['en'][p]
        check(len(entry['links']) == 1 and entry['links'][0][2] == bookmark and bookmark in src['bookmarks'], 'Author occurrence mismatch')
        start,end,_,_ = entry['links'][0]
        cue = src['text'][src['bookmarks'][bookmark]:]
        excerpt = ('"and that day on which machloakess arose was like the day on which the Loochoas were broken"'
                   if ref == 167 else '‘one who breathes, breathes from within himself,’')
        check(cue.startswith(excerpt) and entry['text'][start:end].startswith(caption+' — '+excerpt) and f'[{ref}]' in entry['text'][start:end], 'Author citation does not bind the intended occurrence')
        check(author['changes'][len(citations)][1].startswith(caption), 'Author citation wording mismatch')
        citations[p] = dict(id=f'lh10-author-{ref}',text=f'{caption} — {excerpt} {limit}', p=p,
                            kind='author', at=bookmark, sourceReference=ref)
    for unit in range(1,8):
        route = unit+37
        url = f'{HOME}/2/{route}'
        he,_,_ = partition('he',rows['he'],unit)
        en,aid,run = partition('en',rows['en'],unit)
        running.extend(run)
        check(list(en) == list(he), f'Bilingual section structure mismatch in {unit}: {list(en)} / {list(he)}')
        segments = []
        for key in en:
            ref = key if isinstance(key,int) else None
            name = str(key)
            idx = 'v10-ref-'+name if ref else f'v10-{unit}-{name}'
            canonical = 'lh10-ref-'+name if ref else f'lh10-{unit}-{name}' if key in ('heading','preamble') else 'lh10-'+name
            notes = []
            row = dict(index=idx,canonicalAnchor=canonical,sourceReference=ref,sourceEdition=EDITION,
                       sourceUnit=f'mincha-{unit}',sourceOwner=idx,
                       sourceRole='matched_source_paragraph' if ref else 'unit_heading' if key=='heading' else 'embedded_subheading' if key!='preamble' else 'source_preamble', parts={})
            for lang, grouped in (('he',he),('en',en)):
                for item in grouped[key]:
                    if item['style'] == 'Note':
                        check(lang == 'en', 'Unexpected Hebrew note')
                        note = pieces(item,'',targets)
                        for _,anchor,_ in note['anchors']:
                            check(anchor not in destinations, f'Duplicate bookmark {anchor}')
                            destinations[anchor] = url+'#'+anchor
                        notes.append(dict(id=f'lh10-note-{item["p"]}',kind='translator',**note))
                    if item['p'] in citations and lang == 'en':
                        check(ref == citations[item['p']]['sourceReference'], 'Author note attached to wrong group')
                        notes.append(citations[item['p']])
                parts = [pieces(item, m[0] if (m:=MARK.match(item['text'])) else '', targets) for item in grouped[key] if item['style'] != 'Note']
                check(bool(parts), f'Empty source group {unit}/{key}/{lang}')
                row['parts'][lang] = parts
                for part in parts:
                    for _,anchor,_ in part['anchors']:
                        check(anchor not in destinations, f'Duplicate bookmark {anchor}')
                        destinations[anchor] = url+'#'+anchor
                text = '\n'.join(part['text'] for part in parts)
                row['he_nikud' if lang == 'he' else 'en'] = text
            row['he'] = POINTS.sub('',row['he_nikud'])
            row['sourceQualifications'] = notes
            segments.append(row)
        oldfile = ROOT/f'public/reader/likutay-halachos/part-2/halacha-{route}.json'
        raw = oldfile.read_bytes(); old = json.loads(raw)
        check(old['part'] == 2 and old['torah'] == route and old['hebrewTitle'].strip().rstrip(':') == segments[0]['he_nikud'].strip().rstrip(':'), 'Unauthenticated legacy route')
        projected_aid = []
        for a in aid:
            projected_aid.append(dict(p=a['p'],style=a['style'],text=a['text'],images=a['images']))
        routes[str(route)] = dict(title=segments[0]['en'],hebrewTitle=segments[0]['he_nikud'],segments=segments,
                                  legacySHA256=sha(raw),owner=old['id'],legacyReferences=concordance(old,segments),url=url,
                                  aid=projected_aid)
    # Each printed index heading has an independent web location. Index links
    # keep their exact cited occurrence, including repeated text on one page.
    ancillary = {}
    page = None
    for item in rows['en'][921:]:
        if item['style'] in ('EnglishInteriorIndexHeading','EnglishInteriorBackHeading'):
            slug = re.sub(r'[^a-z0-9]+','-',item['text'].lower()).strip('-')
            page = ancillary[slug] = dict(title=item['text'], rows=[])
        if not item['text'] and not item['images']:
            continue
        print_row = dict(**pieces(item,'',targets),style=item['style'],images=item['images'])
        page['rows'].append(print_row)
        for b in item['bookmarks'].keys() & targets:
            anchor = 'lh10-spot-'+b
            check(anchor not in destinations, f'Duplicate apparatus bookmark {b}')
            destinations[anchor] = f'{HOME}/volume-10/{slug}#{anchor}'
    linked_rows = [row for page in ancillary.values() for row in page['rows']]
    for route in routes.values():
        for segment in route['segments']:
            linked_rows.extend(row for parts in segment['parts'].values() for row in parts)
            linked_rows.extend(note for note in segment['sourceQualifications'] if note['kind'] == 'translator')
    for row in linked_rows:
        for link in row['links']:
            check(link[2] in destinations, f'Unresolved internal destination {link[2]}')
            link[2] = destinations[link[2]]
    front = {lang:[dict(p=r['p'],text=r['text']) for r in rows[lang][:START[lang][0]]
                   if r['text'] and not r['style'].startswith(('TOC','EnglishInteriorRunningScope')) and r['style'] not in ('ContentsTitle', 'Heading1')]
             for lang in rows}
    return dict(schema='lh10-reader-projection-v1',pins=PINS,routes=routes,ancillary=ancillary,front=front),media


def companion(path):
    raw = path.read_bytes()
    check(sha(raw) == '8021ddae4387540f2497eee45edeb5a0d856c7dd960d6463f9babb6f05ba2758', 'Reading companion pin mismatch')
    _, separator, notes = raw.decode('utf-8-sig').replace('\r\n','\n').partition('PASSAGES AND SOURCES\n\n')
    notes, closing, _ = notes.partition('\nOPTIONAL: TWO EXACT SOURCE REQUESTS')
    check(separator and closing, 'Reading companion boundary mismatch')
    introduction, *sections = notes.strip().split('\n\n')
    entries = []
    for section in sections:
        heading, _, text = section.partition('\n')
        if not text:
            check(bool(entries), 'Reading companion continuation without heading')
            entries[-1]['text'] += '\n\n'+section
        else:
            refs = list(dict.fromkeys(int(r) for r in re.findall(r'\[(\d+)\]',heading)))
            check(refs and all(100 <= r <= 303 for r in refs), 'Reading companion reference mismatch')
            entries.append(dict(heading=heading,text=text,references=refs))
    return dict(introduction=introduction,entries=entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('publication',type=Path,help='Volume 10 - Publication directory')
    parser.add_argument('--write',action='store_true')
    args = parser.parse_args()
    sources = {lang:args.publication/'Masters'/f'LH 10 - {label}.docx' for lang,label in [('en','English'),('he','Hebrew')]}
    author = json.loads((args.publication/'AUTHOR_SOURCES.json').read_bytes())
    result,media = render_data(sources,author)
    result['companion'] = companion(args.publication.parent/'Volume 10 - Author Review'/'LH 10 - Reading notes.txt')
    data = (json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    outputs = {ROOT/'src/data/lh10-reader.json':data, **{ROOT/'public'/url.lstrip('/'):raw for url,raw in media.items()}}
    for path,raw in outputs.items():
        if args.write:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(raw)
        check(path.read_bytes() == raw, f'Projection differs: {path}')
    print(f'{sha(data)}: {len(result["routes"])} routes, {sum(r["sourceReference"] is not None for d in result["routes"].values() for r in d["segments"])} shared references, {len(media)} images, {len(result["ancillary"])} apparatus sections')


if __name__ == '__main__':
    main()
