#!/usr/bin/env python3
"""Replay the approved Volume 20 Word pair and its Google EPUB link carrier."""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
from html import escape
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASE = '/reader/likutay-halachos'
HOME = BASE + '/volume-20'
MEDIA = '/images/lh-study/volume-20/'
EDITION = 'lh-volume-20-published-bilingual'
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
X = '{http://www.w3.org/1999/xhtml}'
A = '{http://schemas.openxmlformats.org/drawingml/2006/main}'
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
E = '{http://www.idpf.org/2007/ops}type'
XML_LANG = '{http://www.w3.org/XML/1998/namespace}lang'
INPUTS = {
    'en': ('Word/Likutay Halachos - Volume 20 - English.docx', 'ff731b3d58a252a4d6c82793b9f590b81b683de015de0db7365f5ee8d9850340'),
    'he': ('Word/Likutay Halachos - Volume 20 - Hebrew.docx', '3b9e96273c165abcfd06b32abc5dff278bc33b64a1c9600e404e24e5b9427cc0'),
    'epub': ('Ebook/Retailer/Likutay Halachos - Volume 20 - Bilingual - Google.epub', '1359b9a1d362a674bce76e825847ed490c4b0400f20d338d3fe98a12c74b8962'),
}
# These ordered routes follow content, not chapter ordinals. Route 23 starts at
# the attested Products heading; Signs 2 has no matching legacy Part 4 route.
PLAN = [(20,19),(21,20),(22,21),(23,None),(24,22),(24,23),(25,24),(27,25),
        (28,26),(29,27),(30,28),(31,29),(32,30),(33,31),(34,32),(35,33),(36,34)]
PRODUCTS = 'V20ProductsWithinAnimals'
EXPLICIT = {203:114,306:158,485:337,1045:638,1072:641}
SLUGS = dict(zip(('en-front','he-front','en-contents','he-contents','en-V20FM_EN_Tikun',
 'en-V20FM_EN_ShortPrayer','en-V20FM_EN_HolyYearning','en-V20FM_EN_PersonalAttention',
 'en-V20FM_EN_Petek','en-V20SrcScripture','en-V20SrcTalmud','en-V20SrcRabbinic',
 'en-V20SrcLiturgy','en-V20SrcBreslov','en-SubjectIndex','en-notes','nav','retail-cover'),
 ('english-front','hebrew-front','english-contents','hebrew-contents','tikun-haklali',
 'short-prayer','holy-yearning','personal-attention','petek','tanach-index','talmud-index',
 'rabbinic-index','liturgy-index','breslov-index','topic-index','notes','published-navigation','cover'), strict=True))
MARK = re.compile(r'^\[(\d+)\]\t')
TAGS = set('main p span strong em h1 a sup div img bdi h2 aside nav ol li br'.split())
ATTR = set('class id lang dir href src alt role aria-label hidden'.split()) | {E, XML_LANG}


def need(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def digest(blob):
    return sha256(blob).hexdigest()


def plain(e, events=None):
    text = e.text or ''
    for child in e:
        cls = child.get('class')
        if cls == 'call':
            if events is not None:
                events.append((child, len(text)))
        elif cls != 'back':
            if child.tag == X+'br':
                text += '\n'
            else:
                nested = [] if events is not None else None
                inner = plain(child, nested)
                if events is not None:
                    events.extend((el, len(text)+at) for el, at in nested)
                text += inner
        text += child.tail or ''
    return text


def word_text(e):
    return ''.join((a.text or '') if a.tag == W+'t' else '\t' if a.tag == W+'tab' else '\n'
                   for a in e.iter() if a.tag in {W+'t',W+'tab',W+'cr'} or
                   a.tag == W+'br' and a.get(W+'type','textWrapping') == 'textWrapping')


def id_for(stem, ident):
    need(re.fullmatch(r'[A-Za-z0-9_.-]+', ident), f'Invalid EPUB ID {ident}')
    return f'lh20-{stem}-{ident}'


def ref(e):
    m = MARK.match(plain(e).lstrip())
    return int(m[1]) if m else None


def heading_bookmarks(e):
    return {x.get('id') for x in e.iter() if x.get('id')}


def pidx(stem, e):
    return int(e.get('id').removeprefix(f'd-{stem[:2]}-'))


def unpoint(text):
    return re.sub('[\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]', '', text)


def grams(text):
    text = re.sub('[^א-ת]', '', text)
    return {text[i:i+11] for i in range(len(text)-10)}


def main(source, write):
    for relative, sha in INPUTS.values():
        need(digest((source/relative).read_bytes()) == sha, f'Unapproved carrier: {relative}')
    edition_hash = digest(''.join(x[1] for x in INPUTS.values()).encode())
    docs = {l: ZipFile(source/INPUTS[l][0]) for l in ('en','he')}
    word = {l: ET.fromstring(doc.read('word/document.xml')).find(W+'body') for l,doc in docs.items()}
    epub = ZipFile(source/INPUTS['epub'][0])
    bod = {Path(fn).stem: ET.fromstring(epub.read(fn)).find(X+'body')
           for fn in epub.namelist() if fn.endswith('.xhtml')}
    titles = {urlsplit(a.get('href')).path.removesuffix('.xhtml'): plain(a).strip()
              for a in bod['nav'].iter(X+'a') if a.get('href') and 'YD1' not in a.get('href')}
    notes = {e.get('id'): e for e in bod['en-notes'].iter(X+'aside')}
    word_notes = {int(e.get(W+'id')): e for e in ET.fromstring(docs['en'].read('word/footnotes.xml')) if int(e.get(W+'id')) > 0}
    need(len(notes) == len(word_notes) == 121, 'Footnote cardinality')
    relations = {e.get('Id'): e.get('Target') for e in ET.fromstring(docs['en'].read('word/_rels/document.xml.rels'))}
    outmedia = {}
    assets = {}
    locations = {}
    member_path = {}
    pages = []
    all_blocks = {}
    word_seen = defaultdict(set)
    seen_notes = set()
    seen_refs = defaultdict(list)

    def locate(stem, elem, path):
        for a in elem.iter():
            ident = a.get('id')
            if ident:
                k = (stem, ident)
                need(k not in locations, f'Duplicate anchor {k}')
                locations[k] = path+'#'+id_for(*k)

    for n, route in PLAN:
        key = f'YD1H{n:03d}_0'
        url = f'{BASE}/4/{route}' if route else HOME+'/animal-signs-2'
        members = {l: f'{l}-{key}' for l in ('he','en')}
        blocks = {}
        for lang, stem in members.items():
            original = list(bod[stem][0])
            all_blocks[stem] = original
            if n == 24:
                cut = next(i for i,b in enumerate(original) if PRODUCTS in heading_bookmarks(b))
                original = original[:cut] if route == 22 else original[cut:]
            blocks[lang] = original
            if route != 23:
                member_path[stem] = url+'#'+id_for(stem,'member')
            for p in original:
                locate(stem, p, url)
        pages.append((n, route, url, members, blocks))
    for stem, slug in SLUGS.items():
        url = HOME+'/'+slug
        member_path[stem] = url+'#'+id_for(stem,'member')
        locate(stem, bod[stem], url)
    need(set(member_path) == set(bod), 'Uncovered EPUB member')

    def href(stem, literal):
        u = urlsplit(literal)
        need(not (u.scheme or u.netloc or u.query) and (not u.path or re.fullmatch(r'[A-Za-z0-9_-]+\.xhtml',u.path)), f'Unadmitted link {literal}')
        target = u.path.removesuffix('.xhtml') if u.path else stem
        k = (target, u.fragment)
        need(k in locations if u.fragment else target in member_path, f'Unresolved link {stem}: {literal}')
        return locations[k] if u.fragment else member_path[target]

    def asset(src):
        need(re.fullmatch(r'(media/en-image\d+\.(?:png|jpeg)|retail-front\.jpg)', src), f'Unadmitted media {src}')
        if src not in assets:
            data = epub.read('EPUB/'+src)
            name = Path(src).name
            outmedia[name] = data
            size = {'width':int.from_bytes(data[16:20],'big'),'height':int.from_bytes(data[20:24],'big')} if name.endswith('.png') and data.startswith(b'\x89PNG\r\n\x1a\n') else {}
            assets[src] = {'url':MEDIA+name,'sha256':digest(data),**size}
        return assets[src]

    def safe(stem, e, demote=False, numbered=False):
        tag = e.tag.removeprefix(X)
        need(tag in TAGS and not (set(e.attrib)-ATTR), f'Unadmitted markup {e.tag}: {e.attrib}')
        attr = {}
        for k,v in e.attrib.items():
            if k in {E,XML_LANG}:
                continue
            attr[k] = id_for(stem,v) if k == 'id' else href(stem,v) if k == 'href' else asset(v)['url'] if k == 'src' else v
        # The shared structured Reader uses these hooks for Find and speech.
        if numbered:
            attr['data-lh18-block'] = e.get('id')
            attr['data-lh18-role'] = 'numbered_source_paragraph'
        if tag == 'a' and attr.get('class') == 'marker':
            attr['class'] = 'marker mark'
        if tag == 'img':
            attr.update({k:v for k,v in asset(e.get('src')).items() if k in ('width','height')})
            attr.update(loading='lazy', decoding='async')
        if demote and tag in {'h1','h2'}:
            tag = 'h2' if tag == 'h1' else 'h3'
        attrs = ''.join(f' {k}="{escape(str(v),quote=True)}"' for k,v in attr.items())
        if tag in {'img','br'}:
            need(not (e.text or len(e)), f'Unexpected void content {tag}')
            return f'<{tag}{attrs}>'
        contents = escape(e.text or '') + ''.join(safe(stem,x,demote) + escape(x.tail or '') for x in e)
        return f'<{tag}{attrs}>{contents}</{tag}>'

    def check_word(stem, e):
        l = stem[:2]
        i = pidx(stem,e)
        p = word[l][i]
        t = word_text(p).strip()
        # The digital contents link directly to headings; the Word TOC retains print folios.
        if stem in {'en-contents','he-contents'}:
            t = re.sub(r'\t\d+$','',t)
        need(p.tag == W+'p' and t == plain(e).strip(), f'Word/EPUB text mismatch {stem}@{i}')
        word_seen[l].add(i)
        if l == 'en':
            wr = [relations[x.get(R+'embed')] for x in p.iter(A+'blip')]
            ep = [x.get('src') for x in e.iter(X+'img')]
            need(len(wr) == len(ep), f'Word image occurrences {stem}@{i}')
            for a,b in zip(wr,ep):
                need(docs['en'].read('word/'+a) == epub.read('EPUB/'+b), f'Image difference {a} vs {b}')
        return p

    def blocks_as_html(stem, blocks):
        return [{'block': b.get('id'), 'text': plain(b).strip(), 'html': safe(stem,b,True)} for b in blocks]

    def note_rows(stem, e, p, body_start):
        events = []
        txt = plain(e,events)
        wr = [int(x.get(W+'id')) for x in p.iter(W+'footnoteReference')]
        need(len(wr) == len(events), f'Footnote occurrence mismatch {stem} {e.get("id")}')
        results = []
        wt = word_text(p)
        for wid,(call,at) in zip(wr,events):
            i = int(call.get('id').removeprefix('call-'))
            nid = f'note-{i}'
            note = notes[nid]
            backlink = next(x for x in note.iter(X+'a') if x.get('class') == 'back')
            need(i not in seen_notes and call.get('href') == f'en-notes.xhtml#{nid}' and
                 backlink.get('href') == f'{stem}.xhtml#call-{i}', f'Note link symmetry {i}')
            note_word = word_notes[wid]
            paragraphs = [word_text(x).strip() for x in note_word.findall(W+'p')]
            note_text = '\n'.join(x for x in paragraphs if x)
            need(re.sub(r'\s+',' ',note_text) == re.sub(r'\s+',' ',plain(note).strip()), f'Note text mismatch {i}')
            partial = ''
            for a in p.iter():
                if a.tag == W+'footnoteReference' and int(a.get(W+'id')) == wid:
                    break
                if a.tag in (W+'t',W+'tab',W+'cr') or a.tag == W+'br' and a.get(W+'type','textWrapping') == 'textWrapping':
                    partial += word_text(a)
            need(len(partial)-(len(wt)-len(wt.lstrip())) == at-(len(txt)-len(txt.lstrip())), f'Note offset mismatch {i}')
            seen_notes.add(i)
            results.append(dict(id=id_for('en-notes',nid), language='en', number=i, text=note_text,
                callOffset=at-body_start, callOffsetUtf8=len(txt[body_start:at].encode()),
                href=href(stem,call.get('href')), callHref=href('en-notes',backlink.get('href')), wordNoteId=wid))
        return results

    routes = {}
    additional = {}
    catalogue = []
    legacy_counts = Counter()
    aid_images = set()
    global_grams = defaultdict(set)
    for stem, elements in all_blocks.items():
        lang = stem[:2]
        indices = {pidx(stem,p) for p in elements}
        need(all(i in indices or not word_text(word[lang][i]).strip() for i in range(min(indices),max(indices)+1)), f'Omitted Word text within {stem}')
        if lang == 'he':
            for p in elements:
                if (number := ref(p)) is not None:
                    for g in grams(plain(p)):
                        global_grams[g].add(number)
    for n, route, url, members, all_page_blocks in pages:
        chapter_id = f'YD1-H{n:03d}'
        unit = chapter_id+('-products' if route == 23 else '')
        for l, pp in all_page_blocks.items():
            for p in pp:
                check_word(members[l],p)
        en_all = all_page_blocks['en']
        aid_at = next((i for i,e in enumerate(en_all) if plain(e).startswith(("Translator's Summary",'Translator’s Summary'))), len(en_all))
        lesson = {'en':en_all[:aid_at], 'he':all_page_blocks['he']}
        aid_anchor = 'lh20-'+chapter_id.lower()+'-aids'
        aid_url = (f'{BASE}/4/23' if route == 22 else url)+'#'+aid_anchor
        aid = None
        if aid_at < len(en_all):
            material = en_all[aid_at:]
            expanded = next(i for i,e in enumerate(material) if plain(e).startswith('Expanded Study Aid'))
            diagram_blocks = []
            for i,e in enumerate(material):
                images = list(e.iter(X+'img'))
                if not images:
                    continue
                need(len(images) == 1 and plain(material[i-1]).startswith('Diagram '), f'Diagram sequence {unit}')
                im = images[0]
                aid_images.add(im.get('src'))
                caption = material[i+1] if i+1 < len(material) and not plain(material[i+1]).startswith(('Diagram ','— End of ')) else None
                diagram_blocks.append(dict(title=material[i-1].get('id'),image=e.get('id'),caption=caption.get('id') if caption is not None else None,
                    alt=im.get('alt'),asset=asset(im.get('src'))))
            need(len(diagram_blocks) == 2, f'English aid diagrams {unit}')
            aid = dict(anchor=aid_anchor, summary=plain(material[0]).strip(), credit=plain(material[1]).strip(),
                       expanded=plain(material[expanded]).strip(), closing=plain(material[-1]).strip(),
                       diagrams=diagram_blocks, blocks=blocks_as_html(members['en'],material))
        else:
            need(route == 22, f'Missing study aid {unit}')
        eng, heb = lesson['en'],lesson['he']
        need(len(eng)==len(heb), f'Bilingual structural count {unit}')
        rows, views = [], {}
        for ep,hp in zip(eng,heb):
            number = ref(ep)
            common = heading_bookmarks(ep) & heading_bookmarks(hp)
            eidx,hidx = pidx(members['en'],ep),pidx(members['he'],hp)
            need(number == ref(hp) and (number is not None or common or EXPLICIT.get(eidx) == hidx), f'Unattested bilingual pair {unit} {eidx}/{hidx}')
            if number is not None:
                seen_refs[chapter_id].append(number)
                kind = 'matched_source_paragraph'
            elif PRODUCTS in common:
                kind = 'embedded_subheading'
            elif ep is eng[0]:
                kind = 'unit_heading'
            elif re.fullmatch(r'\d+',plain(ep).strip()) and plain(hp).strip().startswith('אות '):
                kind = 'item_marker'
            elif eidx == 1045:
                kind = 'source_signoff'
            else:
                kind = 'source_rubric'
            index = f'v20-ref-{number}' if number is not None else f'v20-en-{eidx}'
            canonical = f'lh20-ref-{number}' if number is not None else f'lh20-{unit.lower()}-heading' if ep is eng[0] else f'lh20-row-{eidx}'
            owner = f'{EDITION}:{unit}:{index}'
            record = dict(sourceRole=kind, sourceReference=number, sourceCoordinates={}, sourceFootnotes=[], sourceLinks={},
                          index=index,sourceEdition=EDITION,sourceUnit=chapter_id,sourceOwner=owner,canonicalAnchor=canonical)
            views[owner] = {}
            for l,p in (('en',ep),('he',hp)):
                stem = members[l]
                t = plain(p)
                m = MARK.match(t)
                start = m.end() if m else 0
                raw = t[start:]
                start += len(raw)-len(raw.lstrip())
                value = raw.strip()
                def span(a,b):
                    return {'cp':[a,b],'utf8':[len(t[:a].encode()),len(t[:b].encode())]}
                record['en' if l=='en' else 'he_nikud'] = value
                record['sourceCoordinates'][l] = dict(block=f'EPUB/{stem}.xhtml#{p.get("id")}',
                    wordParagraph=pidx(stem,p), span=span(0,len(t)),bodySpan=span(start,start+len(value)),
                    markerWithSeparator=span(0,start) if m else None,markerLiteral=t[:start] if m else None,
                    sourceAnchor=f'p{number}' if m else p.get('id'))
                record['sourceFootnotes'].extend(note_rows(stem,p,word[l][pidx(stem,p)],start))
                record['sourceLinks'][l] = [dict(kind=a.get('class','source'),literal=plain(a),href=a.get('href'),readerHref=href(stem,a.get('href')))
                    for a in p.iter(X+'a') if a.get('href') and a.get('class')!='call']
                views[owner][l] = safe(stem,p,True,number is not None)
            record['he'] = unpoint(record['he_nikud'])
            rows.append(record)
        refs_here = {row['sourceReference'] for row in rows if row['sourceReference'] is not None}
        legacy_hash, oldid, contexts, evidence = None,None,[],None
        if route:
            raw = (ROOT/f'public/reader/likutay-halachos/part-4/halacha-{route}.json').read_bytes()
            legacy_hash = digest(raw)
            old = json.loads(raw)
            oldid = old['id']
            need(oldid == f'lh-4-{route}', f'Incorrect legacy owner {route}')
            scores = Counter()
            for s in old['segments']:
                matches = Counter(ref for g in grams(s.get('he') or '') for ref in global_grams[g])
                scores.update({ref: val for ref,val in matches.items() if val >= 10})
                selected = sorted(r for r,v in matches.items() if r in refs_here and v>=max(12,max(matches.values(),default=0)*.22))
                contexts.append(dict(index=s['index'], noteKey=f'{oldid}:{s["index"]}',
                    originalContext={k:s.get(k,'') for k in ('he','he_nikud','en')},
                    contextQualification='Earlier Reader text retained verbatim for old links and notes. Source references identify overlapping Hebrew, not equivalent translation selections.',
                    sourceReferences=selected,sourceReferenceTargets=[dict(reference=x,href=f'#lh20-ref-{x}') for x in selected]))
            same = sum(v for k,v in scores.items() if k in refs_here)
            other = sum(v for k,v in scores.items() if k not in refs_here)
            need(same > 5*other and same>100, f'Actual legacy text does not qualify mapping {route}: {same}/{other}')
            evidence = dict(hebrewGramLength=11, matchingWeight=same, otherWeight=other,
                            mappedLegacyParagraphs=sum(bool(c['sourceReferences']) for c in contexts))
            legacy_counts['legacyParagraphs'] += len(contexts)
        title, he_title = rows[0]['en'],rows[0]['he_nikud']
        chapter = dict(owner=oldid,legacySHA256=legacy_hash,id=unit, title=title,hebrewTitle=he_title,url=url,
            role='likutay_halachos',chapterOwner=chapter_id,aidUrl=aid_url,
            members={l:dict(anchor=id_for(stem,PRODUCTS if route==23 else 'member'),stem=stem) for l,stem in members.items()},
            sourcePublication=dict(schema='lh-authenticated-publication-v1',edition=EDITION,volume=20,
                enSHA256=INPUTS['en'][1],heSHA256=INPUTS['he'][1],epubSHA256=INPUTS['epub'][1],editionSHA256=edition_hash,
                units=[dict(unit=chapter_id,title=title,aidAnchor=aid_anchor,recordIndices=[s['index'] for s in rows])]),
            readerTransportVersion=2,segments=rows,legacyAnnotationContext=contexts,views=views,aid=aid,
            layout={'before':{},'after':{}},signoff=[],printSignoff=None,routeEvidence=evidence)
        if route==22:
            chapter['continuationUrl']=f'{BASE}/4/23#lh20-yd1-h024-products-heading'
        if route==23:
            chapter['continuedFromUrl']=f'{BASE}/4/22'
            # Fragment for the attested internal heading lives on its EPUB node.
            for l,stem in members.items():
                chapter['members'][l]['anchor'] = id_for(stem,'continuation')
        (routes if route else additional)[str(route) if route else 'animal-signs-2'] = chapter
        catalogue.append({k:chapter[k] for k in ('id','title','hebrewTitle','url','role','chapterOwner','aidUrl')})
    for i, item in enumerate(catalogue):
        chapter = next(ch for ch in [*routes.values(),*additional.values()] if ch['id']==item['id'])
        chapter['navigation'] = dict(prevUrl=catalogue[i-1]['url'] if i else BASE+'/4/18',
                                     nextUrl=catalogue[i+1]['url'] if i+1<len(catalogue) else BASE+'/4/35')
    ancillary = {}
    for stem,slug in SLUGS.items():
        elements = list(bod[stem][0]) if bod[stem][0].tag in (X+'main',X+'nav') else list(bod[stem])
        for elem in elements:
            if re.fullmatch(r'd-(?:en|he)-\d+',elem.get('id','')):
                check_word(stem,elem)
        title = next((plain(e).strip() for e in elements if e.tag==X+'h1'),None) or titles.get(stem) or {'en-V20FM_EN_Petek':'The Petek facsimile','retail-cover':'Cover'}.get(stem,slug)
        ancillary[slug] = dict(title=title,url=HOME+'/'+slug,lang='he' if stem.startswith('he-') else 'en',
                               member=dict(stem=stem,anchor=id_for(stem,'member')),blocks=blocks_as_html(stem,elements))
    need(list(seen_refs) == [f'YD1-H{n:03d}' for n in range(20,37) if n!=26] and
         [r for rr in seen_refs.values() for r in rr] == list(range(100,548)), 'Complete source-owner/reference roster')
    need(seen_notes == set(range(1,122)) and len(aid_images)==32 and len(assets)==34,'Notes/media coverage')
    result = dict(schema='lh20-reader-projection-v1',edition=EDITION,editionSHA256=edition_hash,
        inputs={k:dict(file=v[0],sha256=v[1]) for k,v in INPUTS.items()},catalogue=catalogue,routes=routes,
        additionalTeaching=additional,supplements={},ancillary=ancillary,media=assets,
        counts=dict(teachingOwners=len(seen_refs),numberedPairs=sum(map(len,seen_refs.values())),notes=len(seen_notes),
                    studyAids=sum(ch['aid'] is not None for ch in [*routes.values(),*additional.values()]),
                    diagrams=len(aid_images),numericRoutes=len(routes),ancillary=len(ancillary),**legacy_counts))
    outputs = {ROOT/'src/data/lh20-reader.json': (json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n').encode(),
               **{ROOT/'public'/MEDIA.strip('/')/name:data for name,data in outmedia.items()}}
    for file,data in outputs.items():
        if write:
            file.parent.mkdir(parents=True,exist_ok=True)
            file.write_bytes(data)
        else:
            need(file.is_file() and file.read_bytes()==data,f'Projection drift: {file}')
    print(json.dumps(result['counts'],sort_keys=True), 'projection SHA256',digest(outputs[ROOT/'src/data/lh20-reader.json']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source',type=Path,default=Path('/mnt/c/Users/Pettek/LH20Release'))
    parser.add_argument('--write',action='store_true',help='regenerate only the Volume 20 projection and media')
    args = parser.parse_args()
    main(args.source,args.write)
